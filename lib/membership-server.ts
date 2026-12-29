// Server side of paid memberships (see lib/membership.ts for the pure
// rules). The memberships table is app-owned in the public schema —
// never a column on neon_auth.user, which is vendor-managed. Tables
// are created lazily, CREATE TABLE IF NOT EXISTS + ADD COLUMN IF
// NOT EXISTS, the same convention the projects routes use.
// Lookup failures fail OPEN (getMembership returns null and callers
// let the account keep working): a database hiccup must never lock a
// lifetime or paying member out of their own work.
import { getAuthDb, getDb } from "./db";
import { requireCreator } from "./auth/server";
import {
  SWITCH_ON_MS,
  canGenerate,
  resolveMembership,
  type MembershipStatus,
  type ResolvedMembership,
} from "./membership";

export type Membership = ResolvedMembership & {
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
};

export async function ensureMembershipSchema(sql: any): Promise<void> {
  await sql`CREATE TABLE IF NOT EXISTS memberships (user_id TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'trial', stripe_customer_id TEXT, stripe_subscription_id TEXT, trial_ends_at TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await sql`ALTER TABLE memberships ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'trial'`;
  await sql`ALTER TABLE memberships ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT`;
  await sql`ALTER TABLE memberships ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT`;
  await sql`ALTER TABLE memberships ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ`;
  await sql`ALTER TABLE memberships ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`;
}

type RawRow = {
  status?: unknown;
  trial_ends_at?: unknown;
  stripe_customer_id?: unknown;
  stripe_subscription_id?: unknown;
};

function rowToMembership(row: RawRow | undefined, resolved: ResolvedMembership): Membership {
  return {
    status: resolved.status,
    trialEndsAtMs: resolved.trialEndsAtMs,
    stripeCustomerId: row?.stripe_customer_id ? String(row.stripe_customer_id) : null,
    stripeSubscriptionId: row?.stripe_subscription_id ? String(row.stripe_subscription_id) : null,
  };
}

/**
 * Resolve one account's membership, stamping its row the first time
 * it is seen: pre-cutoff accounts become lifetime, post-cutoff
 * accounts start their 3-day trial from their sign-up timestamp. A
 * trial whose end date has passed is stored as trial_ended so the
 * stored state converges with the time-enforced rule. Returns null
 * when the database is unavailable (callers fail open).
 */
export async function getMembership(userId: string): Promise<Membership | null> {
  const db = getDb();
  if (!db) return null;
  const nowMs = Date.now();
  try {
    await ensureMembershipSchema(db);
    const rows = (await db`SELECT status, trial_ends_at, stripe_customer_id, stripe_subscription_id FROM memberships WHERE user_id = ${userId} LIMIT 1`) as RawRow[];
    const row = rows[0];
    let createdAtMs: number | null = null;
    try {
      const authDb = getAuthDb() ?? db;
      const users = (await authDb`SELECT "createdAt" FROM neon_auth.user WHERE id = ${userId} LIMIT 1`) as Array<{ createdAt?: unknown }>;
      const raw = users[0]?.createdAt;
      createdAtMs = raw == null ? null : Date.parse(String(raw instanceof Date ? raw.toISOString() : raw));
      if (!Number.isFinite(createdAtMs)) createdAtMs = null;
    } catch {
      createdAtMs = null;
    }
    const resolved = resolveMembership({
      createdAtMs,
      row: row
        ? {
            status: String(row.status ?? ""),
            trial_ends_at: (typeof row.trial_ends_at === "string" || row.trial_ends_at instanceof Date ? row.trial_ends_at : null) as string | Date | null,
            stripe_customer_id: row.stripe_customer_id ? String(row.stripe_customer_id) : null,
            stripe_subscription_id: row.stripe_subscription_id ? String(row.stripe_subscription_id) : null,
          }
        : null,
      nowMs,
    });
    try {
      if (!row && resolved.status !== null) {
        // First sight: stamp the row so the decision is recorded,
        // not recomputed from the auth timestamp on every request.
        await db`INSERT INTO memberships (user_id, status, trial_ends_at, updated_at) VALUES (${userId}, ${resolved.status}, ${resolved.trialEndsAtMs ? new Date(resolved.trialEndsAtMs) : null}, NOW()) ON CONFLICT (user_id) DO NOTHING`;
      } else if (row && String(row.status || "") === "trial" && resolved.status === "trial_ended") {
        await db`UPDATE memberships SET status = 'trial_ended', updated_at = NOW() WHERE user_id = ${userId}`;
      }
    } catch {
      // A stamp/write failure never blocks the read verdict.
    }
    return rowToMembership(row, resolved);
  } catch {
    return null;
  }
}

/** Session-based generation gate for routes that take no account
 * context today (generate-asset, edit-image, edit-video): when a
 * signed-in session is present, a trial ended unpaid may not
 * generate; with no session the route keeps its existing behavior
 * (a generation result still cannot reach a project without the
 * authed save that follows it). True means proceed. */
export async function signedInUserMayGenerate(): Promise<boolean> {
  let user: { id: string } | null = null;
  try {
    user = await requireCreator();
  } catch {
    user = null;
  }
  if (!user) return true;
  const membership = await getMembership(user.id);
  return canGenerate(membership?.status ?? null);
}

/**
 * One-time lifetime-stamp pass (spec step 1): every account signed
 * up before the switch-on is stamped lifetime. Rows that already
 * exist keep their Stripe link: only trial/trial_ended rows are
 * corrected to lifetime; subscribed rows are left alone. Returns
 * counts so the run can be verified (spot-check: ladylovelace0627
 * shows lifetime). This builds the route — it is NOT run against
 * live data by this build; it runs as a separate verified step
 * before trial signups open.
 */
export async function stampLifetimeAccounts(): Promise<{
  totalPreCutoff: number;
  stamped: number;
  alreadyLifetime: number;
  corrected: number;
  checkedAt: string;
}> {
  const db = getDb();
  if (!db) throw new Error("DATABASE_URL is not configured.");
  await ensureMembershipSchema(db);
  const authDb = getAuthDb() ?? db;
  // The cutoff as a Date serializes to timestamptz natively; a bare
  // string parameter would leave the comparison's type to inference.
  const users = (await authDb`SELECT id FROM neon_auth.user WHERE "createdAt" < ${new Date(SWITCH_ON_MS)} ORDER BY "createdAt" ASC`) as Array<{ id?: unknown }>;
  const ids = users.map(user => String(user.id)).filter(Boolean);
  const existing = (await db`SELECT user_id, status FROM memberships WHERE user_id = ANY(${ids})`) as Array<{ user_id?: unknown; status?: unknown }>;
  const byId = new Map(existing.map(row => [String(row.user_id), String(row.status || "")]));
  let stamped = 0;
  let alreadyLifetime = 0;
  let corrected = 0;
  for (const id of ids) {
    const status = byId.get(id);
    if (status === "lifetime" || status === "subscribed") {
      alreadyLifetime += 1;
      continue;
    }
    if (status === "trial" || status === "trial_ended") {
      await db`UPDATE memberships SET status = 'lifetime', updated_at = NOW() WHERE user_id = ${id}`;
      corrected += 1;
      stamped += 1;
      continue;
    }
    await db`INSERT INTO memberships (user_id, status, updated_at) VALUES (${id}, 'lifetime', NOW()) ON CONFLICT (user_id) DO NOTHING`;
    stamped += 1;
  }
  return { totalPreCutoff: ids.length, stamped, alreadyLifetime, corrected, checkedAt: new Date().toISOString() };
}

/** Webhook support: find the account behind a Stripe customer or
 * subscription id when the event carries no user metadata. */
export async function findMembershipUserId(input: {
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
}): Promise<string | null> {
  const db = getDb();
  if (!db) return null;
  try {
    await ensureMembershipSchema(db);
    const rows = input.stripeSubscriptionId
      ? ((await db`SELECT user_id FROM memberships WHERE stripe_subscription_id = ${input.stripeSubscriptionId} LIMIT 1`) as Array<{ user_id?: unknown }>)
      : input.stripeCustomerId
        ? ((await db`SELECT user_id FROM memberships WHERE stripe_customer_id = ${input.stripeCustomerId} LIMIT 1`) as Array<{ user_id?: unknown }>)
        : [];
    return rows[0]?.user_id ? String(rows[0].user_id) : null;
  } catch {
    return null;
  }
}

/** Upsert a membership row's Stripe linkage and status (webhook
 * writes). Creates the row when the account has never been stamped. */
export async function setMembershipStatus(
  userId: string,
  patch: {
    status: MembershipStatus;
    stripeCustomerId?: string | null;
    stripeSubscriptionId?: string | null;
    trialEndsAtMs?: number | null;
  },
): Promise<void> {
  const db = getDb();
  if (!db) throw new Error("DATABASE_URL is not configured.");
  await ensureMembershipSchema(db);
  // trial_ends_at is never wiped by a webhook write: a null patch
  // keeps the stored end date (COALESCE), so a subscribe/cancel
  // event cannot erase when the trial ran.
  const trialEndsAt = patch.trialEndsAtMs == null ? null : new Date(patch.trialEndsAtMs);
  await db`INSERT INTO memberships (user_id, status, stripe_customer_id, stripe_subscription_id, trial_ends_at, updated_at) VALUES (${userId}, ${patch.status}, ${patch.stripeCustomerId ?? null}, ${patch.stripeSubscriptionId ?? null}, ${trialEndsAt}, NOW()) ON CONFLICT (user_id) DO UPDATE SET status = EXCLUDED.status, stripe_customer_id = COALESCE(EXCLUDED.stripe_customer_id, memberships.stripe_customer_id), stripe_subscription_id = COALESCE(EXCLUDED.stripe_subscription_id, memberships.stripe_subscription_id), trial_ends_at = COALESCE(EXCLUDED.trial_ends_at, memberships.trial_ends_at), updated_at = NOW()`;
}
