/**
 * Jewel failure log + the 4-hour failure audit (Jessica, 2026-11-30).
 *
 * Failures across Jewel's world — media generation, Jewel/AI task
 * requests, project saves — are RECORDED as they happen, with the
 * account and project when known, a plain-language summary a
 * non-technical owner can read, and a plain line saying what would
 * resolve it (or honestly saying it needs a closer look). Nothing is
 * written to the admin mailbox per failure: that is what flooded it.
 *
 * A scheduled sweep (app/api/cron/failure-audit, every 4 hours) writes
 * ONE mailbox row — "Failure audit from Jewel", sender system, topic
 * "Site issue" — and only when someone was actually active on the site
 * in the last 4 hours AND there are unreported failures. The audit
 * groups identical failures (same kind + project + account + class)
 * into one line with a count.
 *
 * Self-resolution: when a later attempt of the same operation (same
 * signature: kind + project + account) SUCCEEDS, noteOperationSuccess
 * marks the earlier unreported failures of that signature
 * self-resolved, and the audit says so plainly instead of demanding a
 * fix.
 *
 * No secrets ever land here: details are sanitized (tokens, keys and
 * long opaque strings redacted) and capped before storage, and full
 * request payloads are never recorded — only a short error summary.
 */

export type FailureClass =
  | "billing"
  | "timeout"
  | "rate-limit"
  | "provider-outage"
  | "provider-error"
  | "save"
  | "validation"
  | "unknown";

export type FailureInput = {
  /** Operation family: "jewel", "generation-image", "generation-video",
   * "generation-voice", "generation-music", "generation-sfx", "save", … */
  kind: string;
  /** Where it happened, e.g. "jewel/muse", "generate-asset/image". */
  source?: string;
  status?: number;
  message?: string;
  email?: string;
  projectId?: string;
  projectName?: string;
};

export type FailureClassification = { cls: FailureClass; plain: string; resolve: string };

const CREDIT_PATTERNS = /insufficient credit|not enough credit|credit balance|out of credit|exceeded.*quota|quota.*exceeded|billing|payment required|top_?up|user is locked/i;
const TIMEOUT_PATTERNS = /timeout|timed out|abort|did not respond|connection (failed|error|reset)|fetch failed|econnrefused|enotfound|socket/i;

function subjectFor(kind: string): string {
  switch (kind) {
    case "generation-image": return "An image creation";
    case "generation-video": return "A video creation";
    case "generation-voice": return "A voice clip creation";
    case "generation-music": return "A music creation";
    case "generation-sfx": return "A sound effect creation";
    case "save": return "A project save";
    default: return kind.startsWith("generation") ? "A creation" : "A Jewel request";
  }
}

/**
 * Derive the failure class, a plain-language summary, and the plain
 * resolve line from what the system can actually know. When it cannot
 * know, the resolve line says it needs a closer look — a fix is never
 * invented.
 */
export function classifyFailure(input: FailureInput): FailureClassification {
  const kind = String(input.kind || "unknown");
  const message = String(input.message || "");
  const status = typeof input.status === "number" ? input.status : undefined;
  const subject = subjectFor(kind);

  if (kind === "save") {
    const refused = /not found|owner|permission|unauthor|forbidden/i.test(message);
    return {
      cls: "save",
      plain: "A project could not be saved.",
      resolve: refused
        ? "The save was refused — the project belongs to another account or no longer exists, so nothing was overwritten. No fix is needed unless the owner expected it to save."
        : "Needs a closer look — the system could not pin down what blocked the save.",
    };
  }
  if (status === 402 || CREDIT_PATTERNS.test(message)) {
    return {
      cls: "billing",
      plain: `${subject} was refused because the provider account is out of credits (a billing problem).`,
      resolve: "Top up the provider balance — it clears on its own once the balance is restored.",
    };
  }
  if (status === 504 || TIMEOUT_PATTERNS.test(message)) {
    return {
      cls: "timeout",
      plain: `${subject} could not finish — the provider did not answer in time.`,
      resolve: "Nothing to fix on our side — it usually clears on its own, and Jewel can simply be asked again.",
    };
  }
  if (status === 429) {
    return {
      cls: "rate-limit",
      plain: `${subject} was turned away — the provider asked the site to slow down (rate limit).`,
      resolve: "Nothing to fix — it clears on its own after a short wait.",
    };
  }
  if (status !== undefined && status >= 500) {
    return {
      cls: "provider-outage",
      plain: `${subject} could not finish — the provider had a problem on its side.`,
      resolve: "Nothing to fix on our side — provider problems like this usually clear on their own.",
    };
  }
  if (kind === "task" || kind === "validation") {
    return {
      cls: "validation",
      plain: "Jewel could not complete a request — what she produced did not pass the site's checks, so nothing was changed.",
      resolve: "Needs a closer look if the same kind of request keeps failing.",
    };
  }
  if (status !== undefined) {
    return {
      cls: "provider-error",
      plain: `${subject} was refused by the provider.`,
      resolve: "Needs a closer look — the system cannot tell what would resolve this one.",
    };
  }
  return {
    cls: "unknown",
    plain: `Something failed behind the scenes during ${subject.charAt(0).toLowerCase() + subject.slice(1)}.`,
    resolve: "Needs a closer look — the system cannot tell what would resolve this one.",
  };
}

/** Strip anything secret-shaped out of a short error summary. */
export function sanitizeFailureDetail(text: unknown): string {
  let s = String(text ?? "");
  s = s.replace(/bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]");
  s = s.replace(/\b(api[-_ ]?key|access[-_ ]?token|auth[-_ ]?token|refresh[-_ ]?token|token|secret|password|passwd)\b\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]");
  s = s.replace(/\b(?:sk|pk|rk|ghp|gho|xox[baprs])-[A-Za-z0-9_-]{6,}\b/g, "[redacted]");
  s = s.replace(/https?:\/\/[^\s]*[?&](?:key|token|secret|sig|signature)=[^\s&]*/gi, "[redacted link]");
  s = s.replace(/\b[A-Za-z0-9_-]{40,}\b/g, "[redacted]");
  return s.replace(/\s+/g, " ").trim().slice(0, 400);
}

/** Same operation, for self-resolution: kind + project + account. */
export function failureSignature(input: { kind: string; projectId?: string; email?: string }): string {
  return `${String(input.kind || "unknown")}|${String(input.projectId || "")}|${String(input.email || "").trim().toLowerCase()}`;
}

/* ---- storage ---- */

export async function ensureFailureLogSchema(db: any): Promise<void> {
  await db`CREATE TABLE IF NOT EXISTS jewel_failure_log(id BIGSERIAL PRIMARY KEY, kind TEXT NOT NULL, source TEXT NOT NULL DEFAULT '', account_email TEXT NOT NULL DEFAULT '', project_id TEXT NOT NULL DEFAULT '', project_name TEXT NOT NULL DEFAULT '', cls TEXT NOT NULL DEFAULT 'unknown', summary TEXT NOT NULL DEFAULT '', resolve TEXT NOT NULL DEFAULT '', detail TEXT NOT NULL DEFAULT '', signature TEXT NOT NULL DEFAULT '', self_resolved_at TIMESTAMPTZ, reported_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
}

// Loaded lazily, like lib/admin-alerts, so this module stays importable
// without the database driver; a passed-in db wins (tests, cron route).
async function loadDb(): Promise<any | null> {
  try {
    const mod = await import("./db");
    return typeof mod?.getDb === "function" ? mod.getDb() : null;
  } catch {
    return null;
  }
}

/**
 * Record one failure. Never throws — a failure to record a failure
 * falls back to the server log, exactly like the alert path it joins.
 */
export async function recordFailure(input: FailureInput, dbOverride?: any): Promise<void> {
  const { cls, plain, resolve } = classifyFailure(input);
  const detail = sanitizeFailureDetail(input.message || "");
  try {
    const db = dbOverride || (await loadDb());
    if (!db) throw new Error("database unavailable");
    await ensureFailureLogSchema(db);
    await db`INSERT INTO jewel_failure_log(kind,source,account_email,project_id,project_name,cls,summary,resolve,detail,signature)
      VALUES(${String(input.kind || "unknown")},${String(input.source || "").slice(0, 300)},${String(input.email || "").slice(0, 300)},${String(input.projectId || "").slice(0, 200)},${String(input.projectName || "").slice(0, 300)},${cls},${plain},${resolve},${detail},${failureSignature(input)})`;
  } catch (error) {
    try {
      if (typeof console !== "undefined") console.error(`[FAILURE LOG] ${input.kind} (${cls}): ${detail || (error instanceof Error ? error.message : error)}`);
    } catch { /* the fallback log must never throw either */ }
  }
}

/**
 * A later attempt of the same operation worked: every still-unreported
 * failure with this signature is now self-resolved. Never throws.
 */
export async function noteOperationSuccess(input: { kind: string; projectId?: string; email?: string }, dbOverride?: any): Promise<void> {
  try {
    const db = dbOverride || (await loadDb());
    if (!db) return;
    await ensureFailureLogSchema(db);
    await db`UPDATE jewel_failure_log SET self_resolved_at = NOW() WHERE reported_at IS NULL AND self_resolved_at IS NULL AND signature = ${failureSignature(input)}`;
  } catch {
    /* self-resolution bookkeeping must never break the operation itself */
  }
}

/* ---- the audit ---- */

export type FailureRow = {
  id?: number | string;
  kind: string;
  source?: string;
  account_email?: string;
  project_id?: string;
  project_name?: string;
  cls: string;
  summary: string;
  resolve: string;
  detail?: string;
  signature?: string;
  self_resolved_at?: string | null;
  created_at?: string;
};

export type FailureGroup = {
  kind: string;
  cls: string;
  projectId: string;
  projectName: string;
  email: string;
  plain: string;
  resolve: string;
  detail: string;
  count: number;
  resolved: boolean;
};

export function groupFailures(rows: FailureRow[]): FailureGroup[] {
  const groups = new Map<string, FailureGroup>();
  for (const row of rows) {
    const resolved = !!row.self_resolved_at;
    const key = `${row.signature || failureSignature({ kind: row.kind, projectId: row.project_id, email: row.account_email })}|${row.cls}|${resolved ? "resolved" : "open"}`;
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      // The freshest wording in the group leads (rows arrive oldest first).
      existing.plain = row.summary || existing.plain;
      existing.resolve = row.resolve || existing.resolve;
      existing.detail = row.detail || existing.detail;
      if (row.project_name) existing.projectName = row.project_name;
    } else {
      groups.set(key, {
        kind: row.kind,
        cls: row.cls,
        projectId: String(row.project_id || ""),
        projectName: String(row.project_name || ""),
        email: String(row.account_email || ""),
        plain: row.summary || "",
        resolve: row.resolve || "",
        detail: row.detail || "",
        count: 1,
        resolved,
      });
    }
  }
  return [...groups.values()];
}

export function formatFailureGroup(group: FailureGroup): string {
  const project = group.projectId || group.projectName
    ? `${group.projectName || "Unnamed project"} (${group.projectId || "no id"})`
    : "not tied to a project";
  const account = group.email ? ` · ${group.email}` : "";
  const tag = group.detail ? ` (${group.detail.slice(0, 120)})` : "";
  const outcome = group.resolved
    ? "Cleared on its own — a later try worked."
    : `Not resolved yet. Needed: ${group.resolve}`;
  return `• ${project}${account} — ${group.plain}${tag} — ×${group.count} — ${outcome}`;
}

const KIND_LABELS: Record<string, string> = {
  jewel: "Jewel requests",
  save: "project saves",
  task: "Jewel requests",
  validation: "Jewel requests",
};

function kindLabel(kind: string): string {
  if (KIND_LABELS[kind]) return KIND_LABELS[kind];
  if (kind.startsWith("generation-")) return `${kind.slice("generation-".length)} creations`;
  return kind;
}

/** The full audit message for a set of unreported failures. */
export function buildFailureAudit(rows: FailureRow[]): string {
  const groups = groupFailures(rows);
  const byKind = new Map<string, number>();
  for (const row of rows) byKind.set(row.kind, (byKind.get(row.kind) || 0) + 1);
  const kindCounts = [...byKind.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([kind, count]) => `${kindLabel(kind)} ×${count}`)
    .join(" · ");
  const lines = [
    `Failure audit from Jewel — ${rows.length} failure${rows.length === 1 ? "" : "s"} recorded since the last audit, in ${groups.length} group${groups.length === 1 ? "" : "s"}.`,
    `Counts by kind: ${kindCounts}.`,
    "",
    ...groups.slice(0, 200).map(formatFailureGroup),
  ];
  if (groups.length > 200) lines.push(`…and ${groups.length - 200} more groups not shown.`);
  return lines.join("\n");
}

export type FailureAuditResult =
  | { wrote: true; failures: number; groups: number }
  | { wrote: false; reason: "no-activity" | "no-failures" };

/**
 * The sweep itself. Writes at most ONE support_messages row (sender
 * system, topic "Site issue", so it lands in the mailbox's system
 * view), and only when someone was active in the window and there are
 * unreported failures. Reported failures are stamped so a later sweep
 * never repeats them.
 */
export async function runFailureAudit(
  db: any,
  opts: { now?: number; windowMs?: number; activityCheck: (db: any, windowMs: number, now: number) => Promise<boolean> },
): Promise<FailureAuditResult> {
  const now = opts.now ?? Date.now();
  const windowMs = opts.windowMs ?? 4 * 60 * 60 * 1000;
  await ensureFailureLogSchema(db);
  const active = await opts.activityCheck(db, windowMs, now);
  if (!active) return { wrote: false, reason: "no-activity" };
  const rows: FailureRow[] = await db`SELECT id,kind,source,account_email,project_id,project_name,cls,summary,resolve,detail,signature,self_resolved_at,created_at FROM jewel_failure_log WHERE reported_at IS NULL ORDER BY created_at ASC, id ASC`;
  if (!rows.length) return { wrote: false, reason: "no-failures" };
  const message = buildFailureAudit(rows);
  await db`CREATE TABLE IF NOT EXISTS support_messages(id BIGSERIAL PRIMARY KEY,user_id TEXT NOT NULL,email TEXT NOT NULL,topic TEXT NOT NULL,message TEXT NOT NULL,page TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'New',created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await db`INSERT INTO support_messages(user_id,email,topic,message,page) VALUES('system','system','Site issue',${message},'jewel/failure-audit')`;
  const ids = rows.map(r => Number(r.id)).filter(Number.isFinite);
  if (ids.length) await db`UPDATE jewel_failure_log SET reported_at = NOW() WHERE id = ANY(${ids}::bigint[])`;
  return { wrote: true, failures: rows.length, groups: groupFailures(rows).length };
}
