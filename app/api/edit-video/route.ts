import { NextResponse } from "next/server";
import { recordFailure } from "../../../lib/failure-log";
import { signedInUserMayGenerate } from "../../../lib/membership-server";
import { SUBSCRIBE_PATH, subscriptionRequiredMessage } from "../../../lib/membership";

export const runtime = "nodejs";
export const maxDuration = 60;

function secret() { return (process.env.FAL_KEY || "").trim().replace(/^(['"])|(['"])$/g, ""); }
function error(message: unknown, status=500) { return NextResponse.json({ error: typeof message === "string" ? message : "AI video edit failed." }, { status }); }

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    const videoUrl = typeof body.videoUrl === "string" ? body.videoUrl.trim() : "";
    // Paid memberships (Jessica, 2026-12-28): a generative video edit
    // is a new generation — refused for a trial ended unpaid, before
    // any provider is called.
    if (!(await signedInUserMayGenerate())) {
      return NextResponse.json({ subscriptionRequired: true, subscribeUrl: SUBSCRIBE_PATH, error: subscriptionRequiredMessage("generate") }, { status: 402 });
    }
    if (!prompt) return error("Tell me what you want changed.", 400);
    if (!videoUrl) return error("A source video is required.", 400);
    const key = secret();
    if (!key) {
      await recordFailure({ kind: "generation-video", source: "edit-video", status: 503, message: "FAL_KEY is not configured in Vercel." });
      return error("FAL_KEY is not configured in Vercel.", 503);
    }

    const model = "fal-ai/wan-vace-apps/video-edit";
    const response = await fetch(`https://queue.fal.run/${model}`, {
      method: "POST",
      headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, video_url: videoUrl }),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      await recordFailure({ kind: "generation-video", source: "edit-video", status: response.status, message: String(payload?.detail || payload?.error || payload?.message || "AI video edit failed.") });
      return error(payload?.detail || payload?.error || payload?.message || "AI video edit failed.", response.status);
    }
    if (!payload?.request_id || !payload?.status_url || !payload?.response_url) {
      await recordFailure({ kind: "generation-video", source: "edit-video", status: 502, message: "The video editor returned an incomplete task." });
      return error("The video editor returned an incomplete task.", 502);
    }
    const videoId = Buffer.from(JSON.stringify({
      id: payload.request_id, status: payload.status_url, result: payload.response_url,
    })).toString("base64url");
    return NextResponse.json({ status: "processing", videoId, type: "video/mp4", model, provider: "fal" });
  } catch (e) {
    await recordFailure({ kind: "generation-video", source: "edit-video", message: e instanceof Error ? e.message : "AI video edit failed." });
    return error(e instanceof Error ? e.message : "AI video edit failed.");
  }
}
