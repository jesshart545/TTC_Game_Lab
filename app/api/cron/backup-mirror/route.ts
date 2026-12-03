import { NextResponse } from "next/server";
import { getDb } from "../../../../lib/db";
import { advanceOffsiteMirror, isCronAuthorized } from "../../../../lib/project-protection";

// Off-site mirror continuation, invoked by Vercel Cron (see vercel.json).
// A backup starts its off-site media mirror with one bounded pass; this
// route advances the newest unfinished mirror by one more bounded pass
// per invocation until it completes — the mirror no longer has to finish
// inside the backup request that started it (that is what the platform
// timeout kept killing, silently, on 2026-12-02). Same authorization as
// the nightly backup cron: Vercel sends `Authorization: Bearer
// <CRON_SECRET>`; anything else is rejected.
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const db = getDb();
  if (!db) return NextResponse.json({ configured: false, error: "DATABASE_URL is not configured." }, { status: 503 });
  const advanced = await advanceOffsiteMirror(db);
  return NextResponse.json({
    ok: true,
    advanced: advanced
      ? { snapshotId: advanced.snapshotId, status: advanced.summary.status, copied: advanced.summary.copied + advanced.summary.mirrorCopied, failed: advanced.summary.failed.length, error: advanced.summary.error }
      : null,
  });
}
