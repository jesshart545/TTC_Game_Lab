import { NextResponse } from "next/server";
import { requireCreator } from "../../../../lib/auth/server";
import { getDb } from "../../../../lib/db";
import { isSiteOwner } from "../../../../lib/site-owner";
import { cleanBulletinInput, createBulletin, deleteBulletin, listBulletins, updateBulletin } from "../../../../lib/bulletins";

// Landing bulletins (Jessica, 2026-11-30). Reading the list is for any
// signed-in account (the Home page shows them to everyone signed in).
// Creating, adjusting (appearance included), and deleting are the
// SITE OWNER's alone — not any admin's —
// enforced here server-side on every write.
export async function GET() {
  const user = await requireCreator();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Bulletins are unavailable right now." }, { status: 503 });
  try {
    const bulletins = await listBulletins(db);
    return NextResponse.json({ owner: isSiteOwner(user), bulletins }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Bulletins could not be loaded." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const user = await requireCreator();
  if (!user || !isSiteOwner(user)) return NextResponse.json({ error: "Only the site owner can post bulletins." }, { status: 403 });
  const data = await request.json().catch(() => ({}));
  const input = cleanBulletinInput(data);
  if (!input) return NextResponse.json({ error: "Give the bulletin a headline (up to 140 characters) and a message of up to 600 characters, pick appearance choices from the ones offered, and make sure something will show — the headline, the message, or a picture." }, { status: 400 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Bulletins are unavailable right now." }, { status: 503 });
  try {
    const bulletin = await createBulletin(db, input, user.email);
    return NextResponse.json({ bulletin });
  } catch {
    return NextResponse.json({ error: "The bulletin could not be saved." }, { status: 503 });
  }
}


// Adjust a live bulletin: its words and how it appears on the page.
export async function PATCH(request: Request) {
  const user = await requireCreator();
  if (!user || !isSiteOwner(user)) return NextResponse.json({ error: "Only the site owner can adjust bulletins." }, { status: 403 });
  const data = await request.json().catch(() => ({}));
  const id = (typeof data?.id === "number" || typeof data?.id === "string") ? Number(data.id) : NaN;
  if (!(Number.isSafeInteger(id) && id > 0)) return NextResponse.json({ error: "Choose a valid bulletin." }, { status: 400 });
  const input = cleanBulletinInput(data);
  if (!input) return NextResponse.json({ error: "Give the bulletin a headline (up to 140 characters) and a message of up to 600 characters, pick appearance choices from the ones offered, and make sure something will show — the headline, the message, or a picture." }, { status: 400 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Bulletins are unavailable right now." }, { status: 503 });
  try {
    const bulletin = await updateBulletin(db, id, input);
    if (!bulletin) return NextResponse.json({ error: "That bulletin could not be found." }, { status: 404 });
    return NextResponse.json({ bulletin });
  } catch {
    return NextResponse.json({ error: "The bulletin could not be saved." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  const user = await requireCreator();
  if (!user || !isSiteOwner(user)) return NextResponse.json({ error: "Only the site owner can remove bulletins." }, { status: 403 });
  const data = await request.json().catch(() => ({}));
  const id = (typeof data?.id === "number" || typeof data?.id === "string") ? Number(data.id) : NaN;
  if (!(Number.isSafeInteger(id) && id > 0)) return NextResponse.json({ error: "Choose a valid bulletin." }, { status: 400 });
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Bulletins are unavailable right now." }, { status: 503 });
  try {
    const removed = await deleteBulletin(db, id);
    if (!removed) return NextResponse.json({ error: "That bulletin could not be found." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "The bulletin could not be removed." }, { status: 503 });
  }
}
