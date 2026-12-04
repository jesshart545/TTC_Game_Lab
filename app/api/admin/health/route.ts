import { NextResponse } from "next/server";
import { requireCreator } from "../../../../lib/auth/server";
import { getDb } from "../../../../lib/db";
import { isSiteOwner } from "../../../../lib/site-owner";
import { listFailureGroups } from "../../../../lib/failure-log";

// The site-health rundown (Jessica, 2026-12-02): every failure recorded
// across the site, grouped the way the old 4-hour audit formatted them,
// read LIVE from the failure log. This replaces the audit rows that used
// to land in the support mailbox — the rundown lives in the admin
// dashboard now, and the Home page shows the owner a notification when
// open groups are waiting.
//
// OWNER ONLY — the same gate as presence and bulletins (lib/site-owner):
// not other admins, not regular accounts. Everyone else gets a 403 and
// learns nothing about the site's failures.
export async function GET() {
  const user = await requireCreator();
  if (!user || !isSiteOwner(user)) {
    return NextResponse.json({ error: "Site owner access required." }, { status: 403 });
  }
  const db = getDb();
  if (!db) return NextResponse.json({ error: "The site health list is unavailable right now." }, { status: 503 });
  const listing = await listFailureGroups(db);
  return NextResponse.json(
    { owner: true, open: listing.open, resolved: listing.resolved },
    { headers: { "Cache-Control": "no-store" } },
  );
}
