import { NextResponse } from "next/server";
import { requireCreator } from "../../../lib/auth/server";
import { getDb } from "../../../lib/db";
import { markPresenceSignedOut, touchPresence } from "../../../lib/presence";

// Presence heartbeat (Jessica, 2026-11-30): signed-in clients ping
// about once a minute while the site is open; the stamp is what the
// owner-only presence view on the admin users page reads. This route
// only ever WRITES the caller's own presence — presence data is read
// back solely through /api/admin/users, and only for the owner.
export async function POST(request: Request) {
  const user = await requireCreator();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ configured: false }, { status: 503 });
  const data = await request.json().catch(() => ({}));
  try {
    if (data?.event === "sign-out") await markPresenceSignedOut(db, user);
    else await touchPresence(db, user);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Presence could not be saved." }, { status: 503 });
  }
}
