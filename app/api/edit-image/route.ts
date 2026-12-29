import { NextResponse } from "next/server";
import { recordFailure } from "../../../lib/failure-log";
import { MUSE_IMAGE_MODEL, generateMuseImage } from "../../../lib/muse-media";
import { signedInUserMayGenerate } from "../../../lib/membership-server";
import { SUBSCRIBE_PATH, subscriptionRequiredMessage } from "../../../lib/membership";

export const runtime = "nodejs";

function readSecret(name: string) {
  const raw = process.env[name] || "";
  return raw.trim().replace(/^(['"])|(['"])$/g, "");
}

function jsonError(message: unknown, status = 500) {
  const text = typeof message === "string" ? message : (() => { try { return JSON.stringify(message); } catch { return "AI image edit failed."; } })();
  return NextResponse.json({ error: text }, { status });
}

async function imageAsDataUri(source: string) {
  if (source.startsWith("data:image/")) return source;
  const response = await fetch(source);
  if (!response.ok) throw new Error("Could not load the source image for AI editing.");
  const type = response.headers.get("content-type") || "image/png";
  const bytes = Buffer.from(await response.arrayBuffer());
  return `data:${type};base64,${bytes.toString("base64")}`;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const imageUrl = typeof body?.imageUrl === "string" ? body.imageUrl.trim() : "";
    // Paid memberships (Jessica, 2026-12-28): a generative image edit
    // is a new generation — refused for a trial ended unpaid, before
    // any provider is called.
    if (!(await signedInUserMayGenerate())) {
      return NextResponse.json({ subscriptionRequired: true, subscribeUrl: SUBSCRIBE_PATH, error: subscriptionRequiredMessage("generate") }, { status: 402 });
    }
    if (!prompt) return jsonError("An edit instruction is required.", 400);
    if (!imageUrl) return jsonError("A source image is required.", 400);

    // Muse Image edits are the primary for this image+prompt flow
    // (owner-directed 2026-12-04): the source image and the prompt
    // travel together to the edits endpoint. On ANY Muse failure the
    // fal edit below — the provider Muse replaces here — is the
    // first fallback, exactly as before.
    if (readSecret("META_API_KEY")) {
      try {
        const muse = await generateMuseImage({ prompt, referenceImage: imageUrl });
        return NextResponse.json({ url: muse.url, type: "image", model: MUSE_IMAGE_MODEL, provider: "muse" });
      } catch (museError) {
        console.error(`[muse-image] edit primary failed: ${museError instanceof Error ? museError.message : String(museError)}`);
      }
    }

    const key = readSecret("FAL_KEY");
    if (!key) {
      await recordFailure({ kind: "generation-image", source: "edit-image", status: 503, message: "FAL_KEY is not configured in Vercel." });
      return jsonError("FAL_KEY is not configured in Vercel.", 503);
    }

    const image = await imageAsDataUri(imageUrl);
    const model = "fal-ai/nano-banana-2/edit";
    const response = await fetch(`https://fal.run/${model}`, {
      method: "POST",
      headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        image_urls: [image],
        num_images: 1,
        aspect_ratio: body?.aspectRatio || "auto",
        output_format: "png",
        resolution: body?.resolution || "1K",
        limit_generations: true,
      }),
      cache: "no-store",
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      await recordFailure({ kind: "generation-image", source: "edit-image", status: response.status, message: String(payload?.detail || payload?.error || payload?.message || "Nano Banana 2 image edit failed.") });
      return jsonError(payload?.detail || payload?.error || payload?.message || "Nano Banana 2 image edit failed.", response.status);
    }
    const url = payload?.images?.[0]?.url || "";
    if (!url) {
      await recordFailure({ kind: "generation-image", source: "edit-image", status: 502, message: "Nano Banana 2 returned no edited image." });
      return jsonError("Nano Banana 2 returned no edited image.", 502);
    }
    return NextResponse.json({ url, type: "image", model, provider: "fal" });
  } catch (error) {
    await recordFailure({ kind: "generation-image", source: "edit-image", message: error instanceof Error ? error.message : "AI image edit failed." });
    return jsonError(error instanceof Error ? error.message : "AI image edit failed.");
  }
}
