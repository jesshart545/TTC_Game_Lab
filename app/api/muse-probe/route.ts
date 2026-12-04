import { NextResponse } from "next/server";
import { requireCreator } from "../../../lib/auth/server";
import { isSiteOwner } from "../../../lib/site-owner";
import { getAssetUrl, putAsset } from "../../../lib/object-storage";
import { AGNES_VIDEO_MODEL, submitAgnesVideo } from "../../../lib/agnes-media";

/**
 * TEMPORARY Muse probe #2 (site owner, 2026-12-04) — DELETE AFTER USE.
 *
 * Same reason as the first probe: the site's real Meta API key lives
 * only inside this runtime (Vercel sensitive values cannot be read
 * back out), so a Muse Image call with the site's key can only happen
 * in here. The prompt comes from the caller — the point of the test
 * is to run short, plain, style-first prompts of the kind the owner
 * uses with Muse directly, instead of the site's built-in engineered
 * art prompts:
 *
 *   ?step=image&prompt=<text>        — one muse-image-1.0 generation
 *                                      from exactly that prompt text,
 *                                      stored in the site's storage.
 *   ?step=animate&key=...&motion=... — that stored image animated
 *                                      through the site's own
 *                                      image-to-video ladder, in the
 *                                      generate-asset order (fal
 *                                      turbo → Runway gen4.5 → Agnes
 *                                      Flash).
 *
 * Locked twice over, and invisible without both: the caller must be
 * the signed-in SITE OWNER (lib/site-owner — Jessica's account alone,
 * not other admins) AND carry the MUSE_PROBE_TOKEN query param. The
 * token env var is set only for the test and removed right after, so
 * the route is inert before and after — and this file is deleted as
 * soon as the test has run.
 */
export const runtime = "nodejs";
// The animate step waits synchronously on provider jobs, so the route
// takes the same 300s ceiling as generate-asset.
export const maxDuration = 300;

const PROBE_IMAGE_KEY = "projects/probe/muse-style-test.png";
const DEFAULT_PROMPT = "cinematic quality cartoon image of a mermaid and an underwater kingdom";
const DEFAULT_MOTION = "gentle magical motion, soft glowing light shimmers and drifts, everything else stays still";

function readSecret(name: string) {
  const raw = process.env[name] || "";
  return raw.trim().replace(/^(['"])|(['"])$/g, "");
}

function providerMessage(payload: any): string {
  return String(payload?.detail || payload?.error?.message || payload?.error || payload?.message || "");
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function notFound() {
  return new NextResponse(null, { status: 404 });
}

async function stepImage(prompt: string) {
  const key = readSecret("META_API_KEY");
  if (!key) {
    return NextResponse.json({ ok: false, status: 503, error: { message: "META_API_KEY is not configured." } });
  }
  let response: Response | null = null;
  let payload: any = {};
  try {
    response = await fetch("https://api.meta.ai/v1/images/generations", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "muse-image-1.0", prompt, n: 1 }),
      cache: "no-store",
    });
    payload = await response.json().catch(() => ({}));
  } catch (error) {
    return NextResponse.json({
      ok: false, status: 0,
      error: { message: error instanceof Error ? error.message : "The Muse Image request could not be sent." },
    });
  }
  if (!response.ok) {
    return NextResponse.json({ ok: false, status: response.status, error: payload?.error ?? payload });
  }
  const item = Array.isArray(payload?.data) ? payload.data[0] : payload?.data;
  let bytes: Uint8Array | null = null;
  let contentType = "image/png";
  if (item?.b64_json) {
    bytes = new Uint8Array(Buffer.from(String(item.b64_json), "base64"));
  } else if (item?.url) {
    const media = await fetch(String(item.url), { cache: "no-store" }).catch(() => null);
    if (!media || !media.ok) {
      return NextResponse.json({ ok: false, status: 502, error: { message: "Meta returned an image URL that could not be fetched." } });
    }
    contentType = media.headers.get("content-type") || contentType;
    bytes = new Uint8Array(await media.arrayBuffer());
  }
  if (!bytes) {
    return NextResponse.json({ ok: false, status: 502, error: { message: "Meta returned no image data." } });
  }
  await putAsset(PROBE_IMAGE_KEY, bytes, contentType);
  const url = await getAssetUrl(PROBE_IMAGE_KEY);
  return NextResponse.json({ ok: true, key: PROBE_IMAGE_KEY, url, prompt });
}

/**
 * Rung 1 — fal wan turbo image-to-video, submitted with exactly the
 * request generate-asset's turbo branch sends, then polled the way
 * the generate-asset status route polls fal.
 */
async function attemptFalTurbo(imageUrl: string, motion: string): Promise<{ url?: string; error: string }> {
  const key = readSecret("FAL_KEY");
  if (!key) return { error: "FAL_KEY is not configured." };
  const model = "fal-ai/wan/v2.2-a14b/image-to-video/turbo";
  let response: Response | null = null;
  let payload: any = {};
  try {
    response = await fetch(`https://queue.fal.run/${model}`, {
      method: "POST",
      headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        image_url: imageUrl,
        prompt: motion,
        resolution: "720p",
        aspect_ratio: "16:9",
        enable_output_safety_checker: true,
        video_quality: "maximum",
        enable_safety_checker: true,
        enable_prompt_expansion: false,
      }),
      cache: "no-store",
    });
    payload = await response.json().catch(() => ({}));
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The fal request could not be sent." };
  }
  if (!response.ok) return { error: providerMessage(payload) || `fal request failed (HTTP ${response.status}).` };
  const statusUrl = payload?.status_url;
  const resultUrl = payload?.response_url;
  if (!payload?.request_id || !statusUrl || !resultUrl) return { error: "fal accepted the request but returned an incomplete task." };
  const headers = { Authorization: `Key ${key}` };
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const statusResponse = await fetch(statusUrl, { headers, cache: "no-store" }).catch(() => null);
    const statusPayload: any = statusResponse ? await statusResponse.json().catch(() => ({})) : {};
    if (!statusResponse || !statusResponse.ok) {
      return { error: providerMessage(statusPayload) || "Unable to check fal animation progress." };
    }
    if (statusPayload?.error || ["FAILED", "CANCELED", "CANCELLED"].includes(statusPayload?.status)) {
      return { error: String(statusPayload?.error || "fal animation failed.") };
    }
    if (statusPayload?.status === "COMPLETED") {
      const resultResponse = await fetch(resultUrl, { headers, cache: "no-store" }).catch(() => null);
      const output: any = resultResponse ? await resultResponse.json().catch(() => ({})) : {};
      if (!resultResponse || !resultResponse.ok || !output?.video?.url) {
        return { error: String(output?.detail || output?.error || "fal animation finished without a video.") };
      }
      return { url: String(output.video.url), error: "" };
    }
    await sleep(3000);
  }
  return { error: "fal animation did not finish within the probe's wait." };
}

/**
 * Rung 2 — the Runway backup, submitted exactly as generate-asset's
 * animation backup rung submits it (gen4.5 image_to_video, 1280:720,
 * the 5s default duration), then polled the way the generate-asset
 * video route polls Runway tasks.
 */
async function attemptRunwayBackup(imageUrl: string, motion: string): Promise<{ url?: string; error: string }> {
  const key = readSecret("RUNWAYML_API_SECRET");
  if (!key) return { error: "RUNWAYML_API_SECRET is not configured." };
  const headers = {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    "X-Runway-Version": "2024-11-06",
  };
  let response: Response | null = null;
  let payload: any = {};
  try {
    response = await fetch("https://api.dev.runwayml.com/v1/image_to_video", {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: "gen4.5",
        promptText: motion,
        promptImage: imageUrl,
        ratio: "1280:720",
        duration: 5,
      }),
      cache: "no-store",
    });
    payload = await response.json().catch(() => ({}));
  } catch (error) {
    return { error: error instanceof Error ? error.message : "The Runway request could not be sent." };
  }
  if (!response.ok) return { error: providerMessage(payload) || `Runway request failed (HTTP ${response.status}).` };
  const id = payload?.id || payload?.taskId || "";
  if (!id) return { error: "Runway accepted the request but returned no task id." };
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const statusResponse = await fetch(`https://api.dev.runwayml.com/v1/tasks/${encodeURIComponent(String(id))}`, {
      headers: { Authorization: `Bearer ${key}`, "X-Runway-Version": "2024-11-06" },
      cache: "no-store",
    }).catch(() => null);
    const statusPayload: any = statusResponse ? await statusResponse.json().catch(() => ({})) : {};
    if (!statusResponse || !statusResponse.ok) {
      return { error: providerMessage(statusPayload) || "Unable to check Runway animation progress." };
    }
    const status = String(statusPayload?.status || "").toUpperCase();
    if (status === "SUCCEEDED") {
      const outputUrl = Array.isArray(statusPayload?.output) ? statusPayload.output[0] : statusPayload?.output;
      if (!outputUrl) return { error: "Runway finished but returned no video URL." };
      return { url: String(outputUrl), error: "" };
    }
    if (["FAILED", "CANCELLED", "CANCELED"].includes(status)) {
      return { error: providerMessage(statusPayload) || "Runway video generation failed." };
    }
    await sleep(3000);
  }
  return { error: "Runway animation did not finish within the probe's wait." };
}

function extractVideoUrl(payload: any): string {
  return String(
    payload?.metadata?.url ||
    payload?.url ||
    payload?.video_url ||
    payload?.output_url ||
    payload?.data?.metadata?.url ||
    payload?.data?.url ||
    "",
  );
}

/**
 * Rung 3 — Agnes Flash, submitted through lib/agnes-media's own
 * submitAgnesVideo, then polled the way the generate-asset video
 * route polls Agnes.
 */
async function attemptAgnesFlash(imageUrl: string, motion: string): Promise<{ url?: string; error: string }> {
  const submitted = await submitAgnesVideo({ prompt: motion, promptImage: imageUrl, durationSeconds: 5 });
  if (!submitted) return { error: "Agnes could not take the request (its reason is in the server logs)." };
  const token = readSecret("AGNES_API_KEY");
  if (!token) return { error: "AGNES_API_KEY is not configured." };
  for (let attempt = 0; attempt < 45; attempt += 1) {
    const response = await fetch(
      `https://apihub.agnes-ai.com/agnesapi?video_id=${encodeURIComponent(submitted.videoId)}&model_name=${encodeURIComponent(AGNES_VIDEO_MODEL)}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
    ).catch(() => null);
    if (!response) { await sleep(2000); continue; }
    const payload: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 429) { await sleep(5000); continue; }
      return { error: providerMessage(payload) || `Unable to check Agnes video status (HTTP ${response.status}).` };
    }
    const status = String(payload?.status || "").toLowerCase();
    const outputUrl = extractVideoUrl(payload);
    if (["failed", "error", "cancelled", "canceled"].includes(status)) {
      return { error: String(payload?.error || "Agnes video generation failed.") };
    }
    if (["completed", "succeeded", "success", "done"].includes(status) && outputUrl) {
      return { url: outputUrl, error: "" };
    }
    await sleep(2000);
  }
  return { error: "Agnes animation did not finish within the probe's wait." };
}

async function stepAnimate(storageKey: string, motion: string) {
  if (!storageKey) return NextResponse.json({ ok: false, failures: ["No storage key was provided."] });
  const imageUrl = await getAssetUrl(storageKey).catch(() => "");
  if (!imageUrl) return NextResponse.json({ ok: false, failures: ["The stored image could not be resolved to a URL."] });
  const failures: string[] = [];
  const fal = await attemptFalTurbo(imageUrl, motion);
  if (fal.url) return NextResponse.json({ ok: true, provider: "fal", videoUrl: fal.url });
  failures.push(`fal: ${fal.error}`);
  const runway = await attemptRunwayBackup(imageUrl, motion);
  if (runway.url) return NextResponse.json({ ok: true, provider: "runway", videoUrl: runway.url });
  failures.push(`runway: ${runway.error}`);
  const agnes = await attemptAgnesFlash(imageUrl, motion);
  if (agnes.url) return NextResponse.json({ ok: true, provider: "agnes", videoUrl: agnes.url });
  failures.push(`agnes: ${agnes.error}`);
  return NextResponse.json({ ok: false, failures });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  // Gate 2 first because it is cheap: without the token env var set, or
  // with a mismatched param, the route does not exist.
  const expectedToken = readSecret("MUSE_PROBE_TOKEN");
  if (!expectedToken || url.searchParams.get("t") !== expectedToken) return notFound();
  // Gate 1: the signed-in site owner, and nobody else — not other
  // admins, not regular accounts.
  const user = await requireCreator();
  if (!user || !isSiteOwner(user)) return notFound();
  const step = url.searchParams.get("step");
  if (step === "image") return stepImage(url.searchParams.get("prompt") || DEFAULT_PROMPT);
  if (step === "animate") return stepAnimate(url.searchParams.get("key") || "", url.searchParams.get("motion") || DEFAULT_MOTION);
  return NextResponse.json({ ok: false, error: "Unknown step." }, { status: 400 });
}
