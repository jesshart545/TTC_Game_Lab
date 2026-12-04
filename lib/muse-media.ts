/**
 * Muse Image generation (Meta Model API) — the primary still-image
 * provider in app/api/generate-asset/route.ts (owner-directed,
 * 2026-12-04: "make it live"), proven from inside this runtime with
 * the site's own META_API_KEY before it was wired in.
 *
 * Endpoints (OpenAI-compatible, same base as lib/muse-client.ts):
 * - POST /v1/images/generations — text-to-image, JSON body.
 * - POST /v1/images/edits — image + prompt, multipart form (the
 *   image bytes ride as the `image` part), for the reference-image
 *   flows (Jewel creating from a supplied image + description, the
 *   Character Studio reference flow, AI image edits).
 * Model is muse-image-1.0 for both. The key is META_API_KEY, read
 * with the same trim + surrounding-quote strip lib/muse-client.ts
 * and the generate-asset route's readSecret apply.
 *
 * Results are synchronous: this resolves with the finished image as
 * a data URI — a Base64 result directly, a hosted result fetched
 * and encoded — so callers hand it to clients in the same direct
 * shape the Agnes Base64 branch of generate-asset uses (there is
 * no provider job to poll). Throws on ANY failure — not configured,
 * a connection failure, a non-200, a malformed payload — and the
 * caller falls through to the next provider in the chain.
 */

export const MUSE_IMAGE_MODEL = "muse-image-1.0";

const MUSE_API_BASE = "https://api.meta.ai/v1";
/** One Muse Image call's budget: tonight's proven generations each
 *  finished in well under a minute, and the generate-asset clients
 *  allow the POST 180s, which must also cover the fallback behind
 *  this one when it fails. */
const MUSE_IMAGE_TIMEOUT_MS = 90_000;

function museKey(): string {
  const raw = process.env.META_API_KEY || "";
  return raw.trim().replace(/^(['"])|(['"])$/g, "");
}

function providerMessage(payload: any): string {
  return String(payload?.error?.message || payload?.detail || payload?.error || payload?.message || "");
}

/** The finished image from a Muse Image payload, as a data URI. */
async function resultAsDataUri(payload: any): Promise<string> {
  const item = Array.isArray(payload?.data) ? payload.data[0] : payload?.data;
  if (item?.b64_json) return `data:image/png;base64,${item.b64_json}`;
  const url = item?.url || payload?.url;
  if (url) {
    const media = await fetch(String(url), { cache: "no-store", signal: AbortSignal.timeout(60_000) });
    if (!media.ok) throw new Error(`Muse Image returned an image URL that could not be fetched (HTTP ${media.status}).`);
    const type = media.headers.get("content-type") || "image/png";
    const bytes = Buffer.from(await media.arrayBuffer());
    return `data:${type};base64,${bytes.toString("base64")}`;
  }
  throw new Error("Muse Image returned no image data.");
}

/**
 * The reference image as bytes for the edits endpoint's multipart
 * form: the generate-asset flows carry a reference as an HTTPS URL
 * or a data URI (the same two shapes that route accepts), and the
 * edits endpoint takes the image itself, so both resolve to bytes
 * here — the image is never dropped or replaced.
 */
async function referenceBytes(referenceImage: string): Promise<{ bytes: Buffer; type: string }> {
  if (/^data:image\//i.test(referenceImage)) {
    const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(referenceImage);
    if (!match) throw new Error("The reference image data could not be read.");
    const type = match[1] || "image/png";
    const bytes = match[2]
      ? Buffer.from(match[3], "base64")
      : Buffer.from(decodeURIComponent(match[3]), "utf8");
    return { bytes, type };
  }
  const response = await fetch(referenceImage, { cache: "no-store", signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`The reference image could not be fetched (HTTP ${response.status}).`);
  const type = response.headers.get("content-type") || "image/png";
  return { bytes: Buffer.from(await response.arrayBuffer()), type };
}

function extensionFor(type: string): string {
  if (/jpeg|jpg/i.test(type)) return "jpg";
  if (/webp/i.test(type)) return "webp";
  if (/gif/i.test(type)) return "gif";
  return "png";
}

/**
 * One synchronous Muse Image generation. With a referenceImage it
 * is an image+prompt generation through the edits endpoint;
 * without one, a text-to-image generation. Resolves with the
 * result image as a data URI; throws on any failure.
 */
export async function generateMuseImage(input: {
  prompt: string;
  referenceImage?: string;
}): Promise<{ url: string }> {
  const key = museKey();
  if (!key) throw new Error("Muse Image is not configured.");
  if (input.referenceImage) {
    const { bytes, type } = await referenceBytes(input.referenceImage);
    const form = new FormData();
    form.append("model", MUSE_IMAGE_MODEL);
    form.append("prompt", input.prompt);
    form.append("image", new Blob([new Uint8Array(bytes)], { type }), `reference.${extensionFor(type)}`);
    const response = await fetch(`${MUSE_API_BASE}/images/edits`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(MUSE_IMAGE_TIMEOUT_MS),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(providerMessage(payload) || `Muse Image edit failed (HTTP ${response.status}).`);
    }
    return { url: await resultAsDataUri(payload) };
  }
  const response = await fetch(`${MUSE_API_BASE}/images/generations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MUSE_IMAGE_MODEL, prompt: input.prompt, n: 1 }),
    signal: AbortSignal.timeout(MUSE_IMAGE_TIMEOUT_MS),
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(providerMessage(payload) || `Muse Image generation failed (HTTP ${response.status}).`);
  }
  return { url: await resultAsDataUri(payload) };
}
