import { NextResponse } from "next/server";
import { requireCreator, isAdmin } from "../../../../../lib/auth/server";
import { stampLifetimeAccounts } from "../../../../../lib/membership-server";
import { SWITCH_ON_ISO } from "../../../../../lib/membership";

/**
 * One-time lifetime-stamp pass (spec step 1, admin only): stamp
 * every account signed up before the Jan 1, 2027 switch-on as
 * lifetime. Idempotent — running it twice stamps nothing new.
 * This route is built, NOT run, by the subscription build: it runs
 * as a separate verified step before trial signups open, with a
 * spot-check that ladylovelace0627 shows lifetime.
 */
export async function POST() {
  const user = await requireCreator();
  if (!user || !isAdmin(user)) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  try {
    const result = await stampLifetimeAccounts();
    return NextResponse.json({ ok: true, switchOn: SWITCH_ON_ISO, ...result });
  } catch (error) {
    console.error("[admin/memberships/stamp-lifetime] stamp failed:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "The lifetime stamp could not be run. Please try again." }, { status: 503 });
  }
}
