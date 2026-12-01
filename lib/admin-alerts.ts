/**
 * Credit and quota failures are an admin concern. End users must never see
 * balances, pricing, top-up paths, or "add credits" instructions: they get a
 * generic "temporarily unavailable" message while the admin is notified.
 *
 * Since the 2026-11-30 admin update, "notified" no longer means one
 * mailbox row per failure — that is exactly what flooded the Support
 * mailbox to ~100 rows of identical 402 alerts. Credit failures are
 * recorded in Jewel's failure log (lib/failure-log) like every other
 * Jewel failure, and reach the mailbox batched in the 4-hour
 * "Failure audit from Jewel" (sender system, topic "Site issue").
 */

import { recordFailure } from "./failure-log";

const CREDIT_PATTERNS = /insufficient credit|not enough credit|credit balance|out of credit|exceeded.*quota|quota.*exceeded|billing|payment required/i;

export function isCreditError(status: number | undefined, message: string): boolean {
  if (status === 402) return true;
  return CREDIT_PATTERNS.test(String(message || ""));
}

export type AdminAlertContext = { email?: string; projectId?: string; projectName?: string; status?: number };

/** The failure-log kind for an alert source ("jewel/muse" → "jewel"). */
function kindForSource(source: string): string {
  if (source.startsWith("generate-asset/")) return `generation-${source.slice("generate-asset/".length)}`;
  return "jewel";
}

/**
 * File a credit/quota failure for the admin — into the failure log,
 * where the 4-hour audit picks it up. Falls back to the server log
 * when the database is unavailable (recordFailure never throws).
 */
export async function notifyAdminOfCreditIssue(source: string, detail: string, context?: AdminAlertContext): Promise<void> {
  await recordFailure({
    kind: kindForSource(String(source || "")),
    source: String(source || ""),
    status: context?.status ?? 402,
    message: detail,
    email: context?.email,
    projectId: context?.projectId,
    projectName: context?.projectName,
  });
}
