// Paid memberships (Jessica, 2026-12-28): the subscription fee goes
// into effect at 12:01 AM on January 1, 2027, America/Chicago.
// Accounts created before that moment keep free Legacy status forever
// (lifetime); accounts created on or after it start a 3-day free trial
// and then pay 8.99 a month or 69 a year through Stripe. A user whose
// trial ended without paying can still sign in and open/play what they
// already built, but cannot create new projects, create new generations
// within their project, or publish/go live until they subscribe.
// This module holds the pure rules only — no imports, no database, no
// Stripe — so the rules are unit-testable in isolation (tests use
// tests/load.cjs against this file). The server side lives in
// lib/membership-server.ts.
export const SWITCH_ON_ISO = "2027-01-01T06:01:00Z";
export const SWITCH_ON_MS = Date.parse(SWITCH_ON_ISO);
export const TRIAL_DAYS = 3;
export const TRIAL_MS = TRIAL_DAYS * 24 * 60 * 60 * 1000;
export const MONTHLY_AMOUNT = 8.99;
export const YEARLY_AMOUNT = 69;
export const SUBSCRIBE_PATH = "/subscribe";

// Announcement copy, locked (Jessica, 2026-12-12): accounts from
// Jan 1, 2027 pay; earlier accounts keep free Legacy forever. No
// "optional upgrade", no invented plan name, no waitlist. Amounts
// are plain numbers — the site renders no $ character.
export const ANNOUNCEMENT_COPY =
  "Accounts from January 1, 2027 pay 8.99 a month. Earlier accounts keep free Legacy status forever.";
export const YEARLY_COPY = "Or pay 69 a year.";

export type MembershipStatus = "lifetime" | "trial" | "subscribed" | "trial_ended";

export type MembershipRow = {
  status: string;
  trial_ends_at?: string | Date | null;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
} | null;

export type ResolvedMembership = {
  status: MembershipStatus | null;
  trialEndsAtMs: number | null;
};

export function trialEndsAtFor(createdAtMs: number): number {
  return createdAtMs + TRIAL_MS;
}

function toMs(value: string | Date | null | undefined): number | null {
  if (value == null) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Resolve the membership status for one account from its Neon Auth
 * sign-up timestamp and its memberships row (if any). The trial clock
 * is enforced by time, not by Stripe alone: a trial whose end date
 * has passed resolves to trial_ended even if no webhook has fired.
 * A null status means the account record could not be found, and
 * callers fail open (the account keeps working) — a lookup failure
 * must never lock a lifetime or paying member out of their own work.
 */
export function resolveMembership(input: {
  createdAtMs: number | null;
  row: MembershipRow;
  nowMs: number;
}): ResolvedMembership {
  const { createdAtMs, row, nowMs } = input;
  if (row) {
    const stored = String(row.status || "");
    if (stored === "lifetime") return { status: "lifetime", trialEndsAtMs: null };
    if (stored === "subscribed") return { status: "subscribed", trialEndsAtMs: null };
    if (stored === "trial_ended") return { status: "trial_ended", trialEndsAtMs: toMs(row.trial_ends_at) };
    if (stored === "trial") {
      const endsAt = toMs(row.trial_ends_at) ?? (createdAtMs != null ? trialEndsAtFor(createdAtMs) : null);
      if (endsAt == null) return { status: "trial", trialEndsAtMs: null };
      return endsAt > nowMs
        ? { status: "trial", trialEndsAtMs: endsAt }
        : { status: "trial_ended", trialEndsAtMs: endsAt };
    }
    // An unknown stored value is not a verdict: fall through to the
    // account-date rule below rather than inventing a status.
  }
  if (createdAtMs == null) return { status: null, trialEndsAtMs: null };
  if (createdAtMs < SWITCH_ON_MS) return { status: "lifetime", trialEndsAtMs: null };
  const endsAt = trialEndsAtFor(createdAtMs);
  return endsAt > nowMs
    ? { status: "trial", trialEndsAtMs: endsAt }
    : { status: "trial_ended", trialEndsAtMs: endsAt };
}

/** The one paid-feature rule: only a trial ended unpaid is blocked.
 * Lifetime, an active trial, and subscribed all pass; an unknown
 * (null) status fails open so a lookup failure never locks anyone out. */
export function canUsePaidFeatures(status: MembershipStatus | null): boolean {
  return status !== "trial_ended";
}

export function canCreateProject(status: MembershipStatus | null): boolean {
  return canUsePaidFeatures(status);
}

export function canGenerate(status: MembershipStatus | null): boolean {
  return canUsePaidFeatures(status);
}

export function canPublish(status: MembershipStatus | null): boolean {
  return canUsePaidFeatures(status);
}

export type GatedAction = "create" | "generate" | "publish";

const ACTION_WORDS: Record<GatedAction, string> = {
  create: "create new projects",
  generate: "create new generations",
  publish: "publish and go live",
};

/** The subscribe prompt a gated user sees — a plain prompt, never an
 * error dump and never billing detail (billing is admin-only). */
export function subscriptionRequiredMessage(action: GatedAction): string {
  return `Your free trial has ended. Subscribe at ${SUBSCRIBE_PATH} to ${ACTION_WORDS[action]}.`;
}

/** Whole days left in a trial, for the trial countdown shown to trial
 * users only. A trial ending today shows 0. */
export function daysLeftInTrial(trialEndsAtMs: number | null, nowMs: number): number {
  if (trialEndsAtMs == null) return 0;
  return Math.max(0, Math.ceil((trialEndsAtMs - nowMs) / (24 * 60 * 60 * 1000)));
}

export function membershipLabel(status: MembershipStatus | null): string {
  if (status === "lifetime") return "Legacy — free forever";
  if (status === "trial") return "Free trial";
  if (status === "subscribed") return "Subscribed";
  if (status === "trial_ended") return "Trial ended";
  return "Unknown";
}
