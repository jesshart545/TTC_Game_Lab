import { NextResponse } from "next/server";
import { hasAdminAccess, requireCreator } from "../../../lib/auth/server";
import { getMembership } from "../../../lib/membership-server";

export async function GET() {
  const user = await requireCreator();
  // `admin` drives the signed-in header's Admin door: the link renders
  // only for accounts the site's admin check recognizes, and /admin
  // itself stays gated server-side regardless.
  // `membership` is the account's paid-membership state (lifetime /
  // trial / subscribed / trial ended unpaid). Reading it here is also
  // the trial stamp: the first signed-in request after the Jan 1,
  // 2027 switch-on records a new account's 3-day trial (or lifetime
  // for a pre-switch-on account) — sign-up itself has no server hook.
  // A null membership means the lookup was unavailable; the account
  // keeps working (fail open) and no payment prompt is shown.
  let membership: { status: string | null; trialEndsAt: string | null } | null = null;
  if (user) {
    const resolved = await getMembership(user.id);
    if (resolved) {
      membership = {
        status: resolved.status,
        trialEndsAt: resolved.trialEndsAtMs ? new Date(resolved.trialEndsAtMs).toISOString() : null,
      };
    }
  }
  return NextResponse.json({ email: user?.email || null, admin: hasAdminAccess(user), membership });
}
