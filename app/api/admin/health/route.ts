import { NextResponse } from "next/server";
import { hasAdminAccess, requireCreator } from "../../../../lib/auth/server";
import { getDb } from "../../../../lib/db";
import { isSiteOwner } from "../../../../lib/site-owner";
import { listFailureGroups, resolveAllFailureGroups, resolveFailureGroup } from "../../../../lib/failure-log";

// The site-health rundown (Jessica, 2026-12-02): every failure recorded
// across the site, grouped the way the old 4-hour audit formatted them,
// read LIVE from the failure log. This replaces the audit rows that used
// to land in the support mailbox — the rundown lives in the admin
// dashboard now, and the Home page shows the owner a notification when
// open groups are waiting.
//
// ADMIN SURFACES ONLY — the owner, full admins, and team admins
// (Jessica, 2026-12-30: the team tier sees the admin surfaces, site
// issues included, but never other users' projects). Regular accounts
// get a 403 and learn nothing about the site's failures.
export async function GET() {
  const user = await requireCreator();
  if (!user || !(isSiteOwner(user) || hasAdminAccess(user))) {
    return NextResponse.json({ error: "Site owner access required." }, { status: 403 });
  }
  const db = getDb();
  if (!db) return NextResponse.json({ error: "The failure rundown is unavailable right now." }, { status: 503 });
  const listing = await listFailureGroups(db);
  return NextResponse.json(
    { owner: true, open: listing.open, resolved: listing.resolved },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// Manual resolution from the Site health page (Jessica, 2026-12-30):
// the owner marks a failure group resolved — one group by signature,
// or every open group at once — once she has dealt with it. Same gate
// as the GET above. The answer is the fresh rundown, so the page
// (and the Home notification count, which reads the GET) updates from
// the same listing. A group whose failure happens again after the
// resolution reopens on its own; see lib/failure-log.ts.
export async function POST(request: Request) {
  const user = await requireCreator();
  if (!user || !(isSiteOwner(user) || hasAdminAccess(user))) {
    return NextResponse.json({ error: "Site owner access required." }, { status: 403 });
  }
  const db = getDb();
  if (!db) return NextResponse.json({ error: "The failure rundown is unavailable right now." }, { status: 503 });
  const body = await request.json().catch(() => null);
  try {
    if (body && body.all === true) {
      await resolveAllFailureGroups(db);
    } else if (body && typeof body.signature === "string" && body.signature.length > 0) {
      await resolveFailureGroup(body.signature, db);
    } else {
      return NextResponse.json({ error: "Say which issue to resolve, or resolve all of them." }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "The resolution could not be saved right now." }, { status: 503 });
  }
  const listing = await listFailureGroups(db);
  return NextResponse.json(
    { owner: true, open: listing.open, resolved: listing.resolved },
    { headers: { "Cache-Control": "no-store" } },
  );
}
