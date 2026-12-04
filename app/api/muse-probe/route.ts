import { NextResponse } from "next/server";
import { requireCreator } from "../../../lib/auth/server";
import { isSiteOwner } from "../../../lib/site-owner";
import { getAssetUrl, putAsset } from "../../../lib/object-storage";

/**
 * TEMPORARY Muse probe #2 (site owner, 2026-12-04) — DELETE AFTER USE.
 *
 * Same reason as the first probe: the site's real Meta API key lives
 * only inside this runtime (Vercel sensitive values cannot be read
 * back out), so a Muse Image call with the site's key can only happen
 * in here. This time the prompt comes from the caller — the point of
 * the test is to run a short, plain, style-first prompt of the kind
 * the owner uses with Muse directly, instead of the site's built-in
 * engineered art prompts:
 *
 *   ?step=image&prompt=<text>  — one muse-image-1.0 generation from
 *                                exactly that prompt text, stored in
 *                                the site's object storage.
 *
 * Locked twice over, and invisible without both: the caller must be
 * the signed-in SITE OWNER (lib/site-owner — Jessica's account alone,
 * not other admins) AND carry the MUSE_PROBE_TOKEN query param. The
 * token env var is set only for the test and removed right after, so
 * the route is inert before and after — and this file is deleted as
 * soon as the test has run.
 */
export const runtime = "nodejs";
export const maxDuration = 120;

const PROBE_IMAGE_KEY = "projects/probe/muse-style-test.png";
const DEFAULT_PROMPT = "cinematic quality cartoon image of a mermaid and an underwater kingdom";

function readSecret(name: string) {
  const raw = process.env[name] || "";
  return raw.trim().replace(/^(['"])|(['"])$/g, "");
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
  return NextResponse.json({ ok: false, error: "Unknown step." }, { status: 400 });
}
