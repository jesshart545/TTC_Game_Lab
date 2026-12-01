import { NextResponse } from "next/server";
import { getDb } from "../../../../lib/db";
import { isCronAuthorized } from "../../../../lib/project-protection";
import { runFailureAudit } from "../../../../lib/failure-log";
import { anyPresenceWithin } from "../../../../lib/presence";

// The 4-hour Jewel failure audit, invoked by Vercel Cron (see
// vercel.json). Same authorization as the nightly backup: Vercel sends
// `Authorization: Bearer <CRON_SECRET>` when CRON_SECRET is set.
//
// The sweep writes ONE "Failure audit from Jewel" row into the admin
// Support mailbox (sender system, topic "Site issue") — and only when
// someone was active on the site in the last 4 hours (presence stamps)
// AND there are failures not yet reported. Otherwise it writes
// nothing: no activity or no failures means no mailbox noise.
export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const db = getDb();
  if (!db) return NextResponse.json({ configured: false, error: "DATABASE_URL is not configured." }, { status: 503 });
  const result = await runFailureAudit(db, { activityCheck: anyPresenceWithin });
  return NextResponse.json({ ok: true, ...result });
}
