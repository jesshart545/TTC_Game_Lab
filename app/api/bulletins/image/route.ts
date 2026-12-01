import { NextResponse } from "next/server";
import { requireCreator } from "../../../../lib/auth/server";
import { getDb } from "../../../../lib/db";
import { bulletinImageInUse } from "../../../../lib/bulletins";
import { getAssetUrl } from "../../../../lib/object-storage";

export const runtime = "nodejs";

// A bulletin's picture. The bulletin stores the uploaded asset's
// storage key (projects/bulletins/…); this route serves it only while
// a live bulletin actually uses that key, minting a fresh signed URL
// per view so the picture never expires under a standing bulletin.
// Signed-in accounts only — bulletins live on the signed-in Home page.
export async function GET(request: Request) {
  const user = await requireCreator();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const key = new URL(request.url).searchParams.get("key") || "";
  if (!/^projects\/bulletins\/[^/]+$/.test(key)) return NextResponse.json({ error: "Invalid image." }, { status: 400 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Storage unavailable." }, { status: 503 });
  try {
    if (!(await bulletinImageInUse(db, key))) return NextResponse.json({ error: "Image not found." }, { status: 404 });
    const source = await fetch(await getAssetUrl(key), { cache: "no-store" });
    if (!source.ok) return NextResponse.json({ error: "Media could not be loaded." }, { status: 502 });
    const headers: Record<string, string> = {
      "Content-Type": source.headers.get("content-type") || "application/octet-stream",
      "Cache-Control": "private, no-store",
    };
    const length = source.headers.get("content-length");
    if (length) headers["Content-Length"] = length;
    return new Response(source.body, { headers });
  } catch {
    return NextResponse.json({ error: "Media could not be loaded." }, { status: 502 });
  }
}
