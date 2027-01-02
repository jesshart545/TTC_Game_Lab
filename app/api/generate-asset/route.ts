import { videoDuration } from "../../../lib/video-duration";
import { musicDuration } from "../../../lib/music-duration";
import { isCreditError, notifyAdminOfCreditIssue } from "../../../lib/admin-alerts";
import { signedInUserMayGenerate } from "../../../lib/membership-server";
import { SUBSCRIBE_PATH, subscriptionRequiredMessage } from "../../../lib/membership";
import { noteOperationSuccess, recordFailure } from "../../../lib/failure-log";
import { ACE_STEP_MODEL, KOKORO_MODEL, generateKokoroVoice, submitAceStepMusic } from "../../../lib/gradio-space";
import { buildVoiceToolRequest, generatorVoiceTool, voiceToolAudioUrl } from "../../../lib/generator-voices";
import { AGNES_IMAGE_MODEL, AGNES_VIDEO_MODEL, encodeAgnesImageResultId, generateAgnesImage, submitAgnesVideo } from "../../../lib/agnes-media";
import { MUSE_IMAGE_MODEL, generateMuseImage } from "../../../lib/muse-media";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
// The fallback branches wait synchronously on their providers: an Agnes
// image generation can take up to its 150s abort bound (lib/agnes-media)
// and a Kokoro voice generation up to 150s (the voice branch below). This
// route previously exported no maxDuration, so those waits ran under the
// platform default and the function was killed mid-wait — the client saw
// a dropped connection ("Failed to fetch"), never a response. 300s is
// the same ceiling the other long-wait routes use (music-status, assets);
// both generate-asset clients allow the image/voice POST 180s, which
// exceeds the 150s worst-case fallback wait.
export const maxDuration = 300;

function providerMessage(payload: any): string {
  return String(payload?.detail || payload?.error || payload?.message || "");
}

/**
 * fal.ai failures: credit/quota problems go to the admin only. The creator
 * sees a generic message and is never told about balances or top-ups.
 */
async function falError(source: string, status: number, payload: any, fallback: string) {
  const message = providerMessage(payload);
  if (isCreditError(status, message)) {
    await notifyAdminOfCreditIssue(`generate-asset/${source}`, `fal.ai request failed (HTTP ${status}): ${message || "no detail"}`);
    return jsonError("This generation is temporarily unavailable. The site administrator has been notified.", 502);
  }
  // Provider-side failures (outages, rate limits, 5xx) are recorded
  // for the admin's failure audit; input problems (400/404/422) are
  // the creator's to fix and are not failures of the site.
  if (isProviderOutage(status, message)) await recordGenerationFailure(source, status, message || fallback);
  return jsonError(message || fallback, status);
}

/**
 * Failure-audit recording (2026-11-30): generation failures are
 * recorded as they happen and reach the admin batched in the 4-hour
 * "Failure audit from Jewel". This route carries no account or
 * project context, so its failures honestly record as not tied to a
 * project. Recording never changes a response; a later success of the
 * same kind marks earlier failures of that kind self-resolved.
 */
async function recordGenerationFailure(source: string, status: number | undefined, message: string) {
  await recordFailure({ kind: `generation-${source}`, source: `generate-asset/${source}`, status, message });
}

async function noteGenerationSuccess(source: string) {
  await noteOperationSuccess({ kind: `generation-${source}` });
}

/**
 * Provider-side failures that justify switching a generation to the free
 * fallback: payment/lock/quota responses and provider 5xx (callers add
 * connection failures, where fetch itself throws). Input problems
 * (400/422), unknown models (404), and bad keys (401) are NOT outages —
 * they stay on the primary path and surface exactly as before.
 */
function isProviderOutage(status: number, message: string): boolean {
  if (status === 402 || status === 403 || status === 429 || status >= 500) return true;
  return isCreditError(status, message);
}

/** Account-lock failures (e.g. fal's "User is locked. Reason: TOP_UP"). */
function isLockError(message: string): boolean {
  return /lock|top.?up/i.test(message);
}

function jsonError(message: unknown, status = 500) {
  const format = (value: unknown): string => {
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.map(format).filter(Boolean).join(" | ");
    if (value && typeof value === "object") {
      const item = value as Record<string, unknown>;
      const location = Array.isArray(item.loc) ? item.loc.join(".") : Array.isArray(item.path) ? item.path.join(".") : "";
      const detail = typeof item.msg === "string" ? item.msg : typeof item.message === "string" ? item.message : "";
      if (detail) return location ? `${location}: ${detail}` : detail;
      try { return JSON.stringify(value); } catch { return "Unknown API error"; }
    }
    return String(value ?? "Unknown API error");
  };
  return NextResponse.json({ error: format(message) }, { status });
}

function readSecret(name: string) {
  const raw = process.env[name] || "";
  return raw.trim().replace(/^(['"])|(['"])$/g, "");
}

/**
 * One fal queue run for the voice-clone call. F5-TTS is a queue-only
 * model — its synchronous fal.run endpoint answers "This endpoint is
 * deprecated and no longer available" — so the job is submitted to
 * queue.fal.run and polled here until it completes: the voice branch's
 * client contract is a finished audio URL in this response, unlike
 * image/music, whose clients poll their own status routes. The poll
 * waits ~2s between status reads and gives up at ~240s, inside this
 * route's 300s ceiling. The submit payload's status/result URLs are
 * used only when they point back at the queue host for this request
 * (the image-status route's validation); the constructed queue URLs
 * are the fallback.
 */
const FAL_CLONE_QUEUE_POLL_DEFAULT_MS = 2000;
const FAL_CLONE_QUEUE_DEADLINE_DEFAULT_MS = 240000;

function falCloneQueueTiming(): { pollMs: number; deadlineMs: number } {
  // FAL_CLONE_QUEUE_POLL_MS / FAL_CLONE_QUEUE_DEADLINE_MS override the
  // waits, mainly so tests do not sit through the real ones (the
  // AGNES_VIDEO_RETRY_WAITS_MS pattern in lib/agnes-media.ts).
  const poll = Number(String(process.env.FAL_CLONE_QUEUE_POLL_MS || "").trim());
  const deadline = Number(String(process.env.FAL_CLONE_QUEUE_DEADLINE_MS || "").trim());
  return {
    pollMs: Number.isFinite(poll) && poll > 0 ? poll : FAL_CLONE_QUEUE_POLL_DEFAULT_MS,
    deadlineMs: Number.isFinite(deadline) && deadline >= 0 ? deadline : FAL_CLONE_QUEUE_DEADLINE_DEFAULT_MS,
  };
}

type FalCloneQueueOutcome =
  | { kind: "completed"; payload: any }
  | { kind: "http"; status: number; payload: any }
  | { kind: "connection" }
  | { kind: "failed"; payload: any }
  | { kind: "timeout" }
  | { kind: "no-request-id"; payload: any };

async function runFalCloneQueue(model: string, key: string, body: Record<string, unknown>): Promise<FalCloneQueueOutcome> {
  let submitResponse: Response | null = null;
  let submitPayload: any = {};
  try {
    submitResponse = await fetch(`https://queue.fal.run/${model}`, {
      method: "POST",
      headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    submitPayload = await submitResponse.json().catch(() => ({}));
  } catch { return { kind: "connection" }; }
  if (!submitResponse || !submitResponse.ok) return { kind: "http", status: submitResponse?.status ?? 0, payload: submitPayload };
  const requestId = submitPayload?.request_id;
  if (!requestId) return { kind: "no-request-id", payload: submitPayload };
  const base = `https://queue.fal.run/${model}/requests/${encodeURIComponent(String(requestId))}`;
  const safeQueueUrl = (provided: unknown, fallback: string): string => {
    if (typeof provided !== "string" || !provided) return fallback;
    try {
      const parsed = new URL(provided);
      if (parsed.protocol !== "https:" || parsed.hostname !== "queue.fal.run" || parsed.username || parsed.password ||
        !parsed.pathname.includes("/requests/" + requestId)) return fallback;
      return parsed.toString();
    } catch { return fallback; }
  };
  const statusUrl = safeQueueUrl(submitPayload?.status_url, base + "/status");
  const resultUrl = safeQueueUrl(submitPayload?.response_url, base);
  const { pollMs, deadlineMs } = falCloneQueueTiming();
  const deadline = Date.now() + deadlineMs;
  for (;;) {
    let statusResponse: Response | null = null;
    let statusPayload: any = {};
    try {
      statusResponse = await fetch(statusUrl, { headers: { Authorization: `Key ${key}` }, cache: "no-store" });
      statusPayload = await statusResponse.json().catch(() => ({}));
    } catch { return { kind: "connection" }; }
    if (!statusResponse || !statusResponse.ok) return { kind: "http", status: statusResponse?.status ?? 0, payload: statusPayload };
    if (statusPayload?.status === "FAILED") return { kind: "failed", payload: statusPayload };
    if (statusPayload?.status === "COMPLETED") {
      let resultResponse: Response | null = null;
      let resultPayload: any = {};
      try {
        resultResponse = await fetch(resultUrl, { headers: { Authorization: `Key ${key}` }, cache: "no-store" });
        resultPayload = await resultResponse.json().catch(() => ({}));
      } catch { return { kind: "connection" }; }
      if (!resultResponse || !resultResponse.ok) return { kind: "http", status: resultResponse?.status ?? 0, payload: resultPayload };
      return { kind: "completed", payload: resultPayload };
    }
    const remaining = deadline - Date.now();
    if (remaining <= 0) return { kind: "timeout" };
    await new Promise(resolve => setTimeout(resolve, Math.min(pollMs, remaining)));
  }
}

function extractImageUrl(payload: any) {
  const item = Array.isArray(payload?.data) ? payload.data[0] : payload?.data;
  if (item?.b64_json) return `data:image/png;base64,${item.b64_json}`;
  if (item?.url) return String(item.url);
  if (payload?.url) return String(payload.url);
  return "";
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
  const type = typeof body?.type === "string" ? body.type : "image";
  // Paid memberships (Jessica, 2026-12-28): a trial ended unpaid
  // cannot create new generations — image, video, voice, music or
  // sound effects. The refusal happens before any provider is called,
  // so no generation credit is spent. The 402 carries the subscribe
  // prompt (never a billing detail) and the /subscribe path.
  if (!(await signedInUserMayGenerate())) {
    return NextResponse.json({ subscriptionRequired: true, subscribeUrl: SUBSCRIBE_PATH, error: subscriptionRequiredMessage("generate") }, { status: 402 });
  }
  if (!prompt) return jsonError("A prompt is required.", 400);

  if (type === "image") {
    const referenceImage = typeof body?.promptImage === "string" ? body.promptImage.trim() : "";
    if (referenceImage && !/^https:\/\//i.test(referenceImage) && !/^data:image\//i.test(referenceImage)) return jsonError("Image reference must be an HTTPS URL or image data URI.",400);
    // Caliber: 2K default so full-bleed overlay art stays sharp on the 1920×1080 canvas.
    const allowedResolutions = ["0.5K", "1K", "2K", "4K"];
    const resolution = allowedResolutions.includes(String(body?.resolution)) ? String(body.resolution) : "2K";
    // Muse Image is the primary still-image generator (owner-directed
    // 2026-12-04), for text-to-image and image+prompt alike — the
    // reference image rides to the edits endpoint, never dropped.
    // On ANY Muse failure the chain falls through in order: Agnes —
    // the generator Muse replaces as the site's image workhorse — is
    // the first fallback, answered in the same shapes its fal-outage
    // fallback below uses; then the fal path runs exactly as before.
    // When no Meta key is configured the Muse rung is skipped and
    // the chain is the old one, unchanged.
    if (readSecret("META_API_KEY")) {
      try {
        const muse = await generateMuseImage({
          prompt,
          ...(referenceImage ? { referenceImage } : {}),
        });
        await noteGenerationSuccess("image");
        return NextResponse.json({ type: "image", url: muse.url, model: MUSE_IMAGE_MODEL, provider: "muse" });
      } catch (museError) {
        console.error(`[muse-image] primary failed: ${museError instanceof Error ? museError.message : String(museError)}`);
        try {
          const fallback = await generateAgnesImage({
            prompt,
            ...(referenceImage ? { referenceImage } : {}),
            resolution,
            aspectRatio: typeof body?.aspectRatio === "string" ? body.aspectRatio : undefined,
          });
          if (fallback.url.startsWith("data:")) {
            // Base64 result: hand it to the client directly, like the
            // synchronous voice/music results — there is no job to poll.
            await noteGenerationSuccess("image");
            return NextResponse.json({ type: "image", url: fallback.url, model: AGNES_IMAGE_MODEL, provider: "agnes" });
          }
          // URL result: the clients poll image-status by request id, so
          // the finished URL travels as the id and that route's Agnes
          // branch answers completed — no client change needed.
          await noteGenerationSuccess("image");
          return NextResponse.json({
            type: "image",
            status: "processing",
            requestId: encodeAgnesImageResultId(fallback.url),
            statusUrl: "",
            responseUrl: "",
            model: AGNES_IMAGE_MODEL,
            provider: "agnes",
          });
        } catch (fallbackError) {
          console.error(`[agnes-image] fallback failed after Muse image failure: ${fallbackError instanceof Error ? fallbackError.message : String(fallbackError)}`);
        }
      }
    }
    const key = readSecret("FAL_KEY");
    if (!key) return jsonError("FAL_KEY is not configured in Vercel.", 503);
    const model = referenceImage ? "fal-ai/nano-banana-2/edit" : "fal-ai/nano-banana-2";
    // Queue the request instead of waiting synchronously: image jobs can run for
    // minutes, and a synchronous wait hangs the UI with no progress or errors.
    let submitResponse: Response | null = null;
    let submitPayload: any = {};
    let connectionFailed = false;
    try {
      submitResponse = await fetch(`https://queue.fal.run/${model}`, {
        method: "POST",
        headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          ...(referenceImage ? { image_urls: [referenceImage] } : {}),
          num_images: 1,
          aspect_ratio: body?.aspectRatio || "16:9",
          output_format: "png",
          resolution,
          limit_generations: true,
        }),
        cache: "no-store",
      });
      submitPayload = await submitResponse.json().catch(() => ({}));
    } catch { connectionFailed = true; }
    if (connectionFailed || !submitResponse || !submitResponse.ok) {
      const status = submitResponse?.status ?? 0;
      const message = providerMessage(submitPayload);
      // Same fallback discipline as music/voice: provider outages switch
      // to the Agnes image model; billing failures alert the admin once,
      // here, even when Agnes serves the creator; input-class failures
      // stay on the fal path byte-for-byte.
      const billingFailure = isCreditError(status, message) || isLockError(message);
      if (connectionFailed || isProviderOutage(status, message)) {
        if (billingFailure) {
          await notifyAdminOfCreditIssue("generate-asset/image", `fal.ai request failed (HTTP ${status}): ${message || "no detail"}`);
        }
        try {
          const fallback = await generateAgnesImage({
            prompt,
            ...(referenceImage ? { referenceImage } : {}),
            resolution,
            aspectRatio: typeof body?.aspectRatio === "string" ? body.aspectRatio : undefined,
          });
          if (fallback.url.startsWith("data:")) {
            // Base64 result: hand it to the client directly, like the
            // synchronous voice/music results — there is no job to poll.
            await noteGenerationSuccess("image");
            return NextResponse.json({ type: "image", url: fallback.url, model: AGNES_IMAGE_MODEL, provider: "agnes" });
          }
          // URL result: the clients poll image-status by request id, so
          // the finished URL travels as the id and that route's Agnes
          // branch answers completed — no client change needed.
          await noteGenerationSuccess("image");
          return NextResponse.json({
            type: "image",
            status: "processing",
            requestId: encodeAgnesImageResultId(fallback.url),
            statusUrl: "",
            responseUrl: "",
            model: AGNES_IMAGE_MODEL,
            provider: "agnes",
          });
        } catch (fallbackError) {
          // The primary failure below is the honest answer for the
          // creator, but the fallback's own reason belongs in the server
          // log so the next outage is diagnosable from Vercel logs.
          console.error(`[agnes-image] fallback failed after fal image failure (HTTP ${status}): ${fallbackError instanceof Error ? fallbackError.message : String(fallbackError)}`);
        }
        if (connectionFailed || billingFailure) {
          if (!billingFailure) await recordGenerationFailure("image", connectionFailed ? 504 : status, `fal.ai request failed (HTTP ${status}): ${message || "no detail"}`);
          return jsonError("This generation is temporarily unavailable. The site administrator has been notified.", 502);
        }
      }
      return falError("image", status, submitPayload, "Nano Banana 2 image generation failed.");
    }
    const requestId = submitPayload?.request_id;
    if (!requestId) { await recordGenerationFailure("image", 502, "fal accepted the image request but returned no request id."); return jsonError("fal accepted the image request but returned no request id.", 502); }
    await noteGenerationSuccess("image");
    return NextResponse.json({
      type: "image",
      status: "processing",
      requestId: String(requestId),
      statusUrl: submitPayload.status_url || "",
      responseUrl: submitPayload.response_url || "",
      model,
      provider: "fal",
    });
  }

  if (type === "video") {
    const promptImage = typeof body?.promptImage === "string" ? body.promptImage.trim() : "";
    if (promptImage && !/^https:\/\//i.test(promptImage) && !/^data:image\//i.test(promptImage)) {
      return jsonError("Video reference image must be an HTTPS URL or image data URI.", 400);
    }
    let durationSeconds: number;
    try { durationSeconds = videoDuration(prompt, body?.durationSeconds); }
    catch (error) { return jsonError(error instanceof Error ? error.message : "Invalid video length.", 400); }
    /**
     * One attempt at the fal video rung. Returns { response } when the
     * outcome is final exactly as it has always been (success, missing
     * configuration, input-class failures, incomplete tasks), or an
     * outage description when fal failed provider-side. On an outage the
     * caller alerts the admin once on billing failures and tries the
     * fallback rungs (the Runway backup for animation, then Agnes Flash)
     * before surfacing failureResponse, which is byte-identical to what
     * this rung used to return on its own.
     */
    async function attemptFalVideo(): Promise<
      | { response: NextResponse; outage?: undefined }
      | { response?: undefined; outage: { status: number; message: string; billing: boolean; failureResponse: NextResponse } }
    > {
      const key = readSecret("FAL_KEY");
      if (!key) return { response: jsonError("Video generation at this length is unavailable because fal.ai is not configured.", 503) };
      const turbo = Boolean(promptImage) && durationSeconds === 5;
      const model = turbo ? "fal-ai/wan/v2.2-a14b/image-to-video/turbo"
        : `alibaba/wan-3.0/${promptImage ? "image-to-video" : "text-to-video"}`;
      if (!turbo && prompt.length > 5000) return { response: jsonError("Keep the video description to 5,000 characters or fewer.", 400) };
      let response: Response | null = null;
      let payload: any = {};
      let connectionFailed = false;
      try {
        response = await fetch(`https://queue.fal.run/${model}`, {
          method: "POST",
          headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            // Caliber: full 1080p on wan-3.0 so clips match the 1920×1080 overlay; turbo tops out at 720p, so push its quality to maximum instead.
            ...(promptImage ? turbo ? { image_url: promptImage } : { start_image_url: promptImage } : {}), prompt, resolution: turbo ? "720p" : "1080p",
            aspect_ratio: "16:9",
            ...(turbo ? { enable_output_safety_checker: true, video_quality: "maximum" } : { duration: durationSeconds, audio: false }),
            enable_safety_checker: true,
            enable_prompt_expansion: false,
          }),
          cache: "no-store",
        });
        payload = await response.json().catch(() => ({}));
      } catch { connectionFailed = true; }
      if (connectionFailed || !response || !response.ok) {
        const status = response?.status ?? 0;
        const message = String(payload?.detail || payload?.error || payload?.message || "");
        const billing = isCreditError(status, message) || isLockError(message);
        if (connectionFailed || isProviderOutage(status, message)) {
          // Outages used to leave no server-side trace of fal's own status
          // or reason (only the Agnes rung behind it logged), which made a
          // two-provider failure look like an Agnes-only one in the logs.
          console.error(`[fal-video] outage (HTTP ${status}): ${message || "no provider message"}`);
          return {
            outage: {
              status, message, billing,
              failureResponse: billing || connectionFailed
                ? jsonError("Video generation is temporarily unavailable. The site administrator has been notified.", 502)
                : jsonError(payload?.detail || payload?.error || payload?.message || "Image animation failed.", status),
            },
          };
        }
        return { response: jsonError(payload?.detail || payload?.error || payload?.message || "Image animation failed.", status) };
      }
      if (!payload?.request_id || !payload?.status_url || !payload?.response_url) { await recordGenerationFailure("video", 502, "The animation provider returned an incomplete task."); return { response: jsonError("The animation provider returned an incomplete task.", 502) }; }
      const videoId = Buffer.from(JSON.stringify({
        id: payload.request_id, status: payload.status_url, result: payload.response_url,
      })).toString("base64url");
      await noteGenerationSuccess("video");
      return { response: NextResponse.json({ type, status: "processing", videoId, model, provider: "fal", durationSeconds }) };
    }
    /**
     * The Runway backup rung for ANIMATION requests, entered only from a
     * fal provider-side outage: while fal is down (e.g. locked for an
     * exhausted balance), Runway's image-to-video takes the animation
     * before the free Agnes rung is tried — the animation chain is
     * fal → Runway → Agnes. Returns the processing response when Runway
     * accepts the job, or null when the backup cannot take it (not
     * configured, any HTTP error, a connection failure, or an acceptance
     * with no task id), in which case the caller moves on to Agnes
     * exactly as fal outages always have. Every backup failure is logged
     * in the same style as the fal/Agnes rungs so a multi-provider
     * outage stays diagnosable from Vercel logs. No duplicate-job guard
     * applies here: fal has already failed definitively and the rung
     * behind this one is free, so an ambiguous Runway failure must not
     * strand the creator — the paid-rung guard on the Runway → fal text
     * path below is unchanged.
     */
    async function attemptRunwayAnimationBackup(): Promise<NextResponse | null> {
      const key = readSecret("RUNWAYML_API_SECRET");
      if (!key) {
        console.error("[runway-video] backup rung unavailable: RUNWAYML_API_SECRET is not configured");
        return null;
      }
      const model = "gen4.5";
      let response: Response | null = null;
      let payload: any = {};
      let connectionFailure = "";
      try {
        response = await fetch("https://api.dev.runwayml.com/v1/image_to_video", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
            "X-Runway-Version": "2024-11-06",
          },
          body: JSON.stringify({
            model,
            promptText: prompt,
            promptImage,
            ratio: "1280:720",
            duration: durationSeconds,
          }),
          cache: "no-store",
        });
        payload = await response.json().catch(() => ({}));
      } catch (error) {
        connectionFailure = error instanceof Error ? error.message : String(error);
      }
      if (connectionFailure || !response || !response.ok) {
        const status = response?.status ?? 0;
        const message = connectionFailure || String(payload?.error?.message || payload?.error || payload?.message || "");
        console.error(`[runway-video] backup failed (HTTP ${status}): ${message || "no provider message"}`);
        return null;
      }
      const videoId = payload?.id || payload?.taskId || "";
      if (!videoId) {
        console.error("[runway-video] backup failed (HTTP 200): Runway accepted the request but returned no task id");
        return null;
      }
      const url = `/api/generate-asset/video?id=${encodeURIComponent(String(videoId))}&model=${encodeURIComponent(model)}&provider=runway`;
      await noteGenerationSuccess("video");
      return NextResponse.json({ type, status: "processing", videoId: String(videoId), url, model, provider: "runway", durationSeconds });
    }
    /**
     * The fal video rung with its fallback rungs behind it (the overall
     * chain is Runway → fal → Agnes Flash; behind a fal outage, animation
     * requests get the Runway backup rung before Agnes, so their chain
     * is fal → Runway → Agnes): a provider-side fal failure alerts the
     * admin once when it is a billing failure, then the next rung gets
     * its chance; only when no fallback can take the request does the
     * fal failure surface, unchanged.
     */
    async function submitFalVideo() {
      const outcome = await attemptFalVideo();
      if (outcome.response) return outcome.response;
      const { outage } = outcome;
      if (outage.billing) {
        await notifyAdminOfCreditIssue("generate-asset/video", `fal.ai request failed (HTTP ${outage.status}): ${outage.message || "no detail"}`);
      }
      // Animation only: Runway backs up fal before Agnes is tried.
      // Text-to-video behavior is exactly as before — its requests reach
      // this rung only from the primary Runway branch's guarded
      // fall-through or the >10s entry, always without a prompt image.
      if (promptImage) {
        const runwayBackup = await attemptRunwayAnimationBackup();
        if (runwayBackup) return runwayBackup;
      }
      const fallback = await submitAgnesVideo({ prompt, promptImage, durationSeconds });
      if (fallback) {
        const url = `/api/generate-asset/video?id=${encodeURIComponent(fallback.videoId)}&model=${encodeURIComponent(AGNES_VIDEO_MODEL)}&provider=agnes`;
        await noteGenerationSuccess("video");
        return NextResponse.json({ type, status: "processing", videoId: fallback.videoId, url, model: AGNES_VIDEO_MODEL, provider: "agnes", durationSeconds: fallback.durationSeconds });
      }
      // Every rung failed: record the fal outage for the failure
      // audit (billing failures were already recorded by the alert).
      if (!outage.billing) await recordGenerationFailure("video", outage.status || 504, outage.message || "fal video request failed");
      return outage.failureResponse;
    }
    if (promptImage || durationSeconds > 10) return submitFalVideo();
    const runwayKey = readSecret("RUNWAYML_API_SECRET");
    if (!runwayKey && readSecret("FAL_KEY")) return submitFalVideo();
    if (!runwayKey) return jsonError("RUNWAYML_API_SECRET is not configured in Vercel.", 503);
    if (prompt.length > 1000) return jsonError("Keep the short text-to-video description to 1,000 characters or fewer.", 400);
    const model = "gen4.5";
    // Text-only requests must use text_to_video; image_to_video requires promptImage.
    const runwayEndpoint = promptImage ? "image_to_video" : "text_to_video";
    const response = await fetch(`https://api.dev.runwayml.com/v1/${runwayEndpoint}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${runwayKey}`,
        "Content-Type": "application/json",
        "X-Runway-Version": "2024-11-06",
      },
      body: JSON.stringify({
        model,
        promptText: prompt,
        ...(promptImage ? { promptImage } : {}),
        ratio: "1280:720",
        duration: durationSeconds,
      }),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const providerError = String(payload?.error?.message || payload?.error || payload?.message || "");
      // A 429, like the credit failures, is an explicit rejection before
      // Runway creates any job, so the fal rung can safely take the
      // request. Ambiguous Runway failures (5xx, connection errors) keep
      // surfacing instead: a job may exist provider-side, and submitting
      // a second billable job elsewhere is worse than the error.
      if ((response.status === 402 || response.status === 429 || /(?:not have enough|insufficient|not enough) credits/i.test(providerError)) && readSecret("FAL_KEY")) {
        return submitFalVideo();
      }
      if (response.status >= 500) await recordGenerationFailure("video", response.status, providerError || "Runway video generation failed.");
      return jsonError(
        payload?.issues || payload?.errors || payload?.detail || (typeof payload?.error === "string" ? payload.error : payload?.error?.message || payload?.message) || "Runway video generation failed.",
        response.status,
      );
    }

    const videoId = payload?.id || payload?.taskId || "";
    if (!videoId) { await recordGenerationFailure("video", 502, "Runway accepted the video request but returned no task id."); return jsonError("Runway accepted the video request but returned no task id.", 502); }

    const url = `/api/generate-asset/video?id=${encodeURIComponent(String(videoId))}&model=${encodeURIComponent(model)}&provider=runway`;
    await noteGenerationSuccess("video");
    return NextResponse.json({ type, status: "processing", videoId: String(videoId), url, model, provider: "runway", durationSeconds });
  }

  if (type === "voice") {
    const key = readSecret("FAL_KEY");
    if (!key) return jsonError("FAL_KEY is not configured in Vercel.", 503);

    // One shared voice source (lib/generator-voices.ts): the tool named
    // in the request picks the fal model and the request shape. No tool
    // named is the Eleven v3 route this branch has always run.
    const tool = generatorVoiceTool(body?.voiceTool);
    const voice = typeof body?.voice === "string" && body.voice.trim() ? body.voice.trim() : "Aria";

    if (tool.kind === "clone") {
      // Voice cloning (F5-TTS): the prompt is spoken in the voice of a
      // reference clip from the creator's own library, given the clip's
      // URL and the exact words spoken in it. There is no preset-voice
      // substitute for a clone — Kokoro cannot copy a real voice — so a
      // provider failure takes this route's usual never-show-the-creator
      // path: the admin is alerted on a billing failure, the failure is
      // recorded, and the creator sees the generic unavailable message.
      // The call itself runs on fal's queue (runFalCloneQueue): F5-TTS
      // has no synchronous endpoint.
      const cloneBody = buildVoiceToolRequest(tool, {
        text: prompt,
        referenceAudioUrl: typeof body?.referenceAudioUrl === "string" ? body.referenceAudioUrl : "",
        referenceText: typeof body?.referenceText === "string" ? body.referenceText : "",
      });
      if (!cloneBody) return jsonError("Voice cloning needs a reference clip and the exact words spoken in it.", 400);
      const outcome = await runFalCloneQueue(tool.model, key, cloneBody);
      if (outcome.kind === "completed") {
        const cloneUrl = voiceToolAudioUrl(outcome.payload);
        if (!cloneUrl) { await recordGenerationFailure("voice", 502, "Voice cloning returned no audio output."); return jsonError("Voice cloning returned no audio output.", 502); }
        await noteGenerationSuccess("voice");
        return NextResponse.json({ type, url: cloneUrl, model: tool.model, provider: tool.provider });
      }
      if (outcome.kind === "failed" || outcome.kind === "timeout" || outcome.kind === "no-request-id") {
        // A queued job that failed, outlived its wait, or never started
        // has no creator-actionable answer: the never-show-the-creator
        // path above — the admin is alerted when the job died of a
        // billing problem, the failure is recorded, and the creator
        // sees the generic unavailable message.
        const message = outcome.kind === "failed" ? providerMessage(outcome.payload) : "";
        if (isCreditError(0, message) || isLockError(message)) {
          await notifyAdminOfCreditIssue("generate-asset/voice", `fal.ai voice cloning job failed: ${message || "no detail"}`);
        } else if (outcome.kind === "timeout") {
          await recordGenerationFailure("voice", 504, "fal.ai voice cloning job did not finish in time.");
        } else if (outcome.kind === "no-request-id") {
          await recordGenerationFailure("voice", 502, "fal accepted the voice cloning request but returned no request id.");
        } else {
          await recordGenerationFailure("voice", 502, `fal.ai voice cloning job failed: ${message || "no detail"}`);
        }
        return jsonError("This generation is temporarily unavailable. The site administrator has been notified.", 502);
      }
      // A direct fal HTTP or connection failure (on submit, status, or
      // result): the handling the old synchronous call always had.
      const cloneConnectionFailed = outcome.kind === "connection";
      const clonePayload: any = outcome.kind === "http" ? outcome.payload : {};
      const status = outcome.kind === "http" ? outcome.status : 0;
      const message = providerMessage(clonePayload);
      const billingFailure = isCreditError(status, message) || isLockError(message);
      if (cloneConnectionFailed || isProviderOutage(status, message)) {
        if (billingFailure) {
          await notifyAdminOfCreditIssue("generate-asset/voice", `fal.ai request failed (HTTP ${status}): ${message || "no detail"}`);
        } else {
          await recordGenerationFailure("voice", cloneConnectionFailed ? 504 : status, `fal.ai request failed (HTTP ${status}): ${message || "no detail"}`);
        }
        return jsonError("This generation is temporarily unavailable. The site administrator has been notified.", 502);
      }
      return falError("voice", status, clonePayload, "Voice cloning through fal failed.");
    }

    const model = tool.model;
    let response: Response | null = null;
    let payload: any = {};
    let connectionFailed = false;
    try {
      response = await fetch(`https://fal.run/${model}`, {
        method: "POST",
        headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(buildVoiceToolRequest(tool, {
          text: prompt,
          voice,
          stability: typeof body?.stability === "number" ? body.stability : undefined,
        })),
        cache: "no-store",
      });
      payload = await response.json().catch(() => ({}));
    } catch { connectionFailed = true; }
    if (connectionFailed || !response || !response.ok) {
      const status = response?.status ?? 0;
      const message = providerMessage(payload);
      // Credit and account-lock failures are billing events: the admin is
      // alerted once (here, not again in falError), and the creator is
      // served by the free Kokoro fallback when it can answer.
      const billingFailure = isCreditError(status, message) || isLockError(message);
      if (connectionFailed || isProviderOutage(status, message)) {
        if (billingFailure) {
          await notifyAdminOfCreditIssue("generate-asset/voice", `fal.ai request failed (HTTP ${status}): ${message || "no detail"}`);
        }
        try {
          const fallback = await generateKokoroVoice(prompt, voice, 150000);
          await noteGenerationSuccess("voice");
          return NextResponse.json({ type, url: fallback.url, voice: fallback.voice, model: KOKORO_MODEL, provider: "huggingface-kokoro" });
        } catch { /* the primary failure below is the honest answer */ }
        if (connectionFailed || billingFailure) {
          if (!billingFailure) await recordGenerationFailure("voice", connectionFailed ? 504 : status, `fal.ai request failed (HTTP ${status}): ${message || "no detail"}`);
          return jsonError("This generation is temporarily unavailable. The site administrator has been notified.", 502);
        }
      }
      return falError("voice", status, payload, `${tool.label} voice generation through fal failed.`);
    }
    const url = voiceToolAudioUrl(payload);
    if (!url) { await recordGenerationFailure("voice", 502, `${tool.label} returned no audio output.`); return jsonError(`${tool.label} returned no audio output.`, 502); }
    await noteGenerationSuccess("voice");
    return NextResponse.json({ type, url, voice, model, provider: tool.provider });
  }

  if (type === "sfx") {
    const key = readSecret("FAL_KEY");
    if (!key) return jsonError("FAL_KEY is not configured in Vercel.", 503);

    const model = "fal-ai/elevenlabs/sound-effects/v2";
    const response = await fetch(`https://fal.run/${model}`, {
      method: "POST",
      headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text: prompt, duration_seconds: Math.max(1, Math.min(30, Number(body?.durationSeconds) || 5)), prompt_influence: 0.4, output_format: "mp3_44100_128" }),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) return falError("sfx", response.status, payload, "ElevenLabs sound-effect generation through fal failed.");
    const url = payload?.audio?.url || "";
    if (!url) { await recordGenerationFailure("sfx", 502, "ElevenLabs sound-effects returned no audio output."); return jsonError("ElevenLabs sound-effects returned no audio output.", 502); }
    await noteGenerationSuccess("sfx");
    return NextResponse.json({ type: "sfx", url, model, provider: "fal-elevenlabs" });
  }

  if (type === "music") {
    const key = readSecret("FAL_KEY");
    if (!key) return jsonError("FAL_KEY is not configured in Vercel.", 503);

    const lyrics: string = typeof body?.lyrics === "string" ? body.lyrics.trim() : "";
    if (lyrics.length > 3500) return jsonError("Lyrics must be 3,500 characters or fewer.", 400);
    const duration = musicDuration(prompt, body?.durationSeconds);
    if (duration !== null && (!Number.isInteger(duration) || duration < 3 || duration > 120)) {
      return jsonError("Choose a short music length from 3 to 120 seconds, or choose Full song.", 400);
    }
    if (lyrics.split(/\r?\n/).some(line => line.length > 200)) return jsonError("Keep each lyric line to 200 characters or fewer.", 400);
    const model = duration !== null ? "minimax/music-3" : "fal-ai/minimax-music/v2.6";
    const stylePrompt = prompt.length >= 10 ? prompt.slice(0, 2000) : `${prompt} cinematic music`;
    const instrumental = body?.instrumental === true || /instrumental|no vocals?|without vocals?|no singing|no voice/i.test(prompt);

    if (duration !== null && !instrumental && !lyrics) return jsonError("Paste the lyrics for your short song into the Lyrics field, or request instrumental music.", 400);

    let submitResponse: Response | null = null;
    let submitPayload: any = {};
    let connectionFailed = false;
    try {
      submitResponse = await fetch(`https://queue.fal.run/${model}`, {
        method: "POST",
        headers: {
          Authorization: `Key ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...(duration !== null ? {
            prompt: `${stylePrompt}. Create a complete short intro of no more than ${duration} seconds, with a concise ending.`,
            lyrics: instrumental ? "[instrumental]" : lyrics,
            duration,
          } : {
            prompt: stylePrompt, lyrics,
            lyrics_optimizer: !lyrics && !instrumental, is_instrumental: instrumental,
            audio_setting: { sample_rate: 44100, bitrate: 256000, format: "mp3" },
          }),
        }),
        cache: "no-store",
      });
      submitPayload = await submitResponse.json().catch(() => ({}));
    } catch { connectionFailed = true; }

    if (connectionFailed || !submitResponse || !submitResponse.ok) {
      const status = submitResponse?.status ?? 0;
      const message = providerMessage(submitPayload);
      // Credit and account-lock failures are billing events: the admin is
      // alerted once (here, not again in falError), and the creator is
      // served by the free ACE-Step fallback when it can answer. Polling a
      // fallback job works exactly like a fal job — the music-status route
      // recognizes the fallback model id.
      const billingFailure = isCreditError(status, message) || isLockError(message);
      if (connectionFailed || isProviderOutage(status, message)) {
        if (billingFailure) {
          await notifyAdminOfCreditIssue("generate-asset/music", `fal.ai request failed (HTTP ${status}): ${message || "no detail"}`);
        }
        try {
          const fallback = await submitAceStepMusic(
            stylePrompt,
            instrumental ? "[instrumental]" : lyrics,
            duration !== null ? Math.min(duration, 240) : 240,
          );
          await noteGenerationSuccess("music");
          return NextResponse.json({
            type: "music",
            status: "processing",
            requestId: fallback.requestId,
            statusUrl: fallback.statusUrl,
            responseUrl: "",
            model: ACE_STEP_MODEL,
            provider: "huggingface",
            durationSeconds: duration,
          });
        } catch { /* the primary failure below is the honest answer */ }
        if (connectionFailed || billingFailure) {
          if (!billingFailure) await recordGenerationFailure("music", connectionFailed ? 504 : status, `fal.ai request failed (HTTP ${status}): ${message || "no detail"}`);
          return jsonError("This generation is temporarily unavailable. The site administrator has been notified.", 502);
        }
      }
      return falError("music", status, submitPayload, "fal music generation failed.");
    }

    const requestId = submitPayload?.request_id;
    if (!requestId) { await recordGenerationFailure("music", 502, "fal accepted the music request but returned no request id."); return jsonError("fal accepted the music request but returned no request id.", 502); }

    await noteGenerationSuccess("music");
    return NextResponse.json({
      type: "music",
      status: "processing",
      requestId: String(requestId),
      statusUrl: submitPayload.status_url || "",
      responseUrl: submitPayload.response_url || "",
      model,
      provider: "fal",
      durationSeconds: duration,
    });
  }

  return jsonError("Unsupported asset type. Use image, video, voice, music, or sfx.", 400);
}
