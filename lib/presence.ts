/**
 * Account presence — visible ONLY to the site owner (lib/site-owner).
 *
 * Every signed-in client pings /api/presence about once a minute while
 * the site is open; the ping stamps user_presence.last_seen_at. Signing
 * out stamps signed_out_at so a logged-out account reads red at once
 * instead of waiting out the clock.
 *
 * Jessica's dot rules (2026-11-30), boundaries pinned:
 *   GREEN  — last activity under 30 minutes ago.
 *   YELLOW — last activity 30 minutes to under 2 hours ago, still
 *            signed in.
 *   RED    — logged out, or last activity 2 hours ago or more, or the
 *            account has never been seen.
 */
export type PresenceStatus = "green" | "yellow" | "red";

export const PRESENCE_GREEN_MS = 30 * 60 * 1000;
export const PRESENCE_YELLOW_MS = 2 * 60 * 60 * 1000;

export type PresenceFacts = {
  lastSeenAt: string | number | Date | null;
  signedOutAt?: string | number | Date | null;
};

function toMs(value: string | number | Date | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const ms = value instanceof Date ? value.getTime() : typeof value === "number" ? value : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/** True when the account's latest known act was signing out. */
export function presenceLoggedOut(facts: PresenceFacts): boolean {
  const seen = toMs(facts.lastSeenAt);
  const out = toMs(facts.signedOutAt);
  if (out === null) return false;
  if (seen === null) return true;
  return out >= seen;
}

export function presenceStatus(facts: PresenceFacts, now: number = Date.now()): PresenceStatus {
  const seen = toMs(facts.lastSeenAt);
  if (seen === null) return "red";
  if (presenceLoggedOut(facts)) return "red";
  const age = now - seen;
  if (age < PRESENCE_GREEN_MS) return "green";
  if (age < PRESENCE_YELLOW_MS) return "yellow";
  return "red";
}

/** "active now", "12 min ago", "3 hrs ago", "Nov 12", "never". */
export function lastActiveWords(facts: PresenceFacts, now: number = Date.now()): string {
  const seen = toMs(facts.lastSeenAt);
  if (seen === null) return "never";
  const age = now - seen;
  if (age < 60 * 1000) return "active now";
  if (age < 60 * 60 * 1000) {
    const mins = Math.max(1, Math.floor(age / (60 * 1000)));
    return `${mins} min ago`;
  }
  if (age < 24 * 60 * 60 * 1000) {
    const hrs = Math.floor(age / (60 * 60 * 1000));
    return hrs === 1 ? "1 hr ago" : `${hrs} hrs ago`;
  }
  return new Date(seen).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export type PresenceView = {
  status: PresenceStatus;
  lastSeenAt: string | null;
  words: string;
  loggedOut: boolean;
};

/** The owner-only payload for one account. Built server-side only. */
export function presenceView(facts: PresenceFacts, now: number = Date.now()): PresenceView {
  const seen = toMs(facts.lastSeenAt);
  return {
    status: presenceStatus(facts, now),
    lastSeenAt: seen === null ? null : new Date(seen).toISOString(),
    words: lastActiveWords(facts, now),
    loggedOut: presenceLoggedOut(facts),
  };
}

/* ---- storage (Neon, same lazy CREATE TABLE IF NOT EXISTS shape the
 * codebase uses for support_messages and projects) ---- */

export async function ensurePresenceSchema(db: any): Promise<void> {
  await db`CREATE TABLE IF NOT EXISTS user_presence(user_id TEXT PRIMARY KEY, email TEXT NOT NULL DEFAULT '', last_seen_at TIMESTAMPTZ, signed_out_at TIMESTAMPTZ)`;
}

/** A heartbeat ping: the account is here now, and (back) signed in. */
export async function touchPresence(db: any, user: { id: string; email?: string }): Promise<void> {
  await ensurePresenceSchema(db);
  await db`INSERT INTO user_presence(user_id,email,last_seen_at,signed_out_at) VALUES(${user.id},${user.email || ""},NOW(),NULL)
    ON CONFLICT (user_id) DO UPDATE SET email=EXCLUDED.email, last_seen_at=NOW(), signed_out_at=NULL`;
}

/** Sign-out: red immediately, without touching last_seen_at. */
export async function markPresenceSignedOut(db: any, user: { id: string; email?: string }): Promise<void> {
  await ensurePresenceSchema(db);
  await db`INSERT INTO user_presence(user_id,email,last_seen_at,signed_out_at) VALUES(${user.id},${user.email || ""},NULL,NOW())
    ON CONFLICT (user_id) DO UPDATE SET signed_out_at=NOW()`;
}

/** Map of user_id → presence facts for every account ever seen. */
export async function presenceByUserId(db: any): Promise<Map<string, PresenceFacts>> {
  await ensurePresenceSchema(db);
  const rows = await db`SELECT user_id, last_seen_at, signed_out_at FROM user_presence`;
  const map = new Map<string, PresenceFacts>();
  for (const row of rows || []) {
    map.set(String(row.user_id), {
      lastSeenAt: row.last_seen_at ? new Date(row.last_seen_at).toISOString() : null,
      signedOutAt: row.signed_out_at ? new Date(row.signed_out_at).toISOString() : null,
    });
  }
  return map;
}

/** True when anyone at all was active within the given window. */
export async function anyPresenceWithin(db: any, windowMs: number, now: number = Date.now()): Promise<boolean> {
  await ensurePresenceSchema(db);
  const since = new Date(now - windowMs).toISOString();
  const rows = await db`SELECT COUNT(*)::int AS total FROM user_presence WHERE last_seen_at > ${since}::timestamptz`;
  return Number(rows?.[0]?.total || 0) > 0;
}
