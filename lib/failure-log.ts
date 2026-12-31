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
 * The rundown lives in the owner's admin dashboard (Site health,
 * /admin/health, fed by listFailureGroups below): the log read live,
 * grouped exactly the way the audit formats it — identical failures
 * (same kind + project + account + class) collapse into one line with
 * a count — with a notification on the owner's Home page when open
 * groups are waiting. Until 2026-12-02 a scheduled sweep wrote that
 * rundown into the support mailbox every 4 hours; Jessica moved it to
 * the dashboard, so the sweep route and its cron are retired and
 * nothing writes audit rows to the mailbox anymore. (runFailureAudit
 * is retained below as the grouping/stamping machinery the tests
 * exercise; no route calls it.)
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
  // Site backups (lib/project-protection.ts, wired 2026-12-02): each backup
  // aspect gets its own kind so the audit shows them as separate lines and a
  // later clean run of that aspect clears its own earlier failures. The
  // specifics (error text, failed file/table names) ride in the detail.
  if (kind === "backup" || kind.startsWith("backup-")) {
    switch (kind) {
      case "backup-export":
        return {
          cls: "provider-error",
          plain: "A backup's copy to the off-site backup storage could not be written.",
          resolve: "Needs a closer look — check the backup storage is reachable and its access keys still work. The copy inside the site's database still stands.",
        };
      case "backup-media":
        return {
          cls: "provider-error",
          plain: "Some media files could not be copied to the off-site backup.",
          resolve: "The named files are not in the off-site backup yet — the next clean backup run copies them and clears this on its own. If it keeps happening, the backup storage needs a closer look.",
        };
      case "backup-data":
        return {
          cls: "unknown",
          plain: "Part of the site's data could not be read into the backup.",
          resolve: "Needs a closer look — the named tables are missing from this backup until a run reads them cleanly.",
        };
      case "backup-accounts":
        return {
          cls: "unknown",
          plain: "Account data was NOT fully included in the backup — the sign-in account tables could not be read.",
          resolve: "Needs a closer look — the site's database access needs permission to read the account (neon_auth) tables, or accounts stay out of the backup.",
        };
      default:
        return {
          cls: "save",
          plain: "The site backup could not be completed.",
          resolve: "Needs a closer look — this backup run failed before it finished, so there is no new backup from it.",
        };
    }
  }
  // Site surfaces wired in on 2026-12-02 so ANY material failure reaches
  // the rundown, not just Jewel's: uploads and file deletes, project
  // trash/restore actions, Game Night room saves, feedback saves, the
  // help assistant, YouTube and web-search lookups, live-show actions,
  // and the trivia history. Each kind's wording is fixed here; the
  // specifics ride in the detail.
  if (kind === "asset-upload" || kind === "asset-delete") {
    return kind === "asset-upload"
      ? { cls: "provider-error", plain: "A file upload could not be completed.", resolve: "Needs a closer look — the file did not reach the site's storage. If it keeps happening, the storage service needs checking." }
      : { cls: "provider-error", plain: "A stored file could not be deleted.", resolve: "Needs a closer look — the file is still in storage; deleting it can be tried again." };
  }
  if (kind === "trash" || kind === "restore") {
    return kind === "trash"
      ? { cls: "save", plain: "A project delete action could not be completed.", resolve: "Needs a closer look — the project was not deleted or moved; nothing else about it was changed." }
      : { cls: "save", plain: "A restore could not be completed.", resolve: "Needs a closer look — nothing was overwritten; the restore can be tried again once the cause is fixed." };
  }
  if (kind === "game-room") {
    return { cls: "save", plain: "Something in a Game Night room could not be saved, so the game may not have advanced.", resolve: "Players can rejoin and retry. If it keeps happening, the room's storage needs a closer look." };
  }
  if (kind === "feedback") {
    return { cls: "save", plain: "A support message action could not be saved.", resolve: "Needs a closer look — the message, reply, or status was not stored; it can be sent again once the cause is fixed." };
  }
  if (kind === "support") {
    return { cls: "provider-outage", plain: "The site's help assistant could not respond.", resolve: "Nothing to fix on our side if the provider recovers — it can simply be asked again. If it keeps failing, the provider needs a closer look." };
  }
  if (kind === "youtube") {
    return { cls: "provider-outage", plain: "A YouTube lookup could not be completed.", resolve: "Nothing to fix on our side if YouTube recovers — it can simply be tried again." };
  }
  if (kind === "search") {
    return { cls: "provider-outage", plain: "A web search could not be completed.", resolve: "Nothing to fix on our side if the search service recovers — it can simply be tried again." };
  }
  if (kind === "live") {
    return { cls: "provider-error", plain: "Something could not be started on the live show.", resolve: "It can be tried again from the dashboard; if it keeps failing, the service behind it needs a closer look." };
  }
  if (kind === "trivia") {
    return { cls: "save", plain: "The trivia history could not be reached, so trivia generation could not finish.", resolve: "Needs a closer look — trivia generation depends on that history to keep questions from repeating." };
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

/* ---- manual resolution (the owner's Resolve buttons) ---- */

/**
 * Manual resolutions live apart from the log itself: one row per
 * signature, stamped when the owner pressed Resolve on the Site health
 * page. A manual resolution clears its group only while it is at least
 * as recent as the group's most recent failure — a failure recorded
 * after it reopens the group (see listFailureGroups), so a resolved
 * issue that comes back never stays hidden.
 */
export async function ensureFailureResolutionsSchema(db: any): Promise<void> {
  await db`CREATE TABLE IF NOT EXISTS jewel_failure_resolutions(signature TEXT PRIMARY KEY, resolved_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
}

/** signature → latest manual resolution time (ISO string). A read
 * failure yields an empty map: the rundown still renders, manual
 * resolutions simply do not apply. */
async function loadManualResolutions(db: any): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    await ensureFailureResolutionsSchema(db);
    const rows: { signature?: string; resolved_at?: string | Date | null }[] =
      await db`SELECT signature, resolved_at FROM jewel_failure_resolutions`;
    for (const row of rows || []) {
      const iso = toIsoString(row?.resolved_at);
      if (row?.signature && iso) {
        const prev = map.get(row.signature);
        if (!prev || iso > prev) map.set(row.signature, iso);
      }
    }
  } catch {
    /* manual resolutions are an overlay on the rundown, never a
       prerequisite for seeing it */
  }
  return map;
}

/** The owner resolved one failure group by hand: stamp its signature
 * now. Re-resolving a group that reopened simply moves the stamp. */
export async function resolveFailureGroup(signature: string, dbOverride?: any): Promise<void> {
  const sig = String(signature || "");
  if (!sig) return;
  const db = dbOverride || (await loadDb());
  if (!db) return;
  await ensureFailureResolutionsSchema(db);
  await db`INSERT INTO jewel_failure_resolutions(signature, resolved_at) VALUES(${sig}, NOW()) ON CONFLICT (signature) DO UPDATE SET resolved_at = NOW()`;
}

/** Resolve every currently-open group by hand; returns how many open
 * groups were resolved. */
export async function resolveAllFailureGroups(dbOverride?: any): Promise<number> {
  const db = dbOverride || (await loadDb());
  if (!db) return 0;
  const listing = await listFailureGroups(db);
  let resolved = 0;
  for (const group of listing.open) {
    await resolveFailureGroup(group.signature, db);
    resolved += 1;
  }
  return resolved;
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
  self_resolved_at?: string | Date | null;
  created_at?: string | Date;
};

export type FailureGroup = {
  /** The group's signature (kind + project + account) — the key a
   * manual resolution is recorded against. */
  signature: string;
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
  /** Earliest occurrence in the group (ISO string), or null when no
   * row carried a usable timestamp. */
  firstAt: string | null;
  /** Most recent occurrence in the group (ISO string), or null. */
  lastAt: string | null;
  /** When a resolved group cleared (its latest self_resolved_at, ISO
   * string); always null for open groups. */
  resolvedAt: string | null;
};

/** Normalize a timestamp from a log row (the driver may hand back a
 * Date or a string) to an ISO string, or null when unusable. ISO
 * strings from toISOString compare correctly as plain strings, which
 * is what makes the min/max tracking in groupFailures order-proof. */
function toIsoString(value: string | Date | null | undefined): string | null {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** A log timestamp in plain language, America/Chicago — the same
 * wording the Site health page shows, so the audit and the page agree.
 * "Dec 20, 2026". Null when there is no usable timestamp. */
export function formatFailureDate(value: string | Date | null | undefined): string | null {
  const iso = toIsoString(value);
  if (!iso) return null;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

export function groupFailures(rows: FailureRow[]): FailureGroup[] {
  const groups = new Map<string, FailureGroup>();
  for (const row of rows) {
    const resolved = !!row.self_resolved_at;
    const signature = row.signature || failureSignature({ kind: row.kind, projectId: row.project_id, email: row.account_email });
    const key = `${signature}|${row.cls}|${resolved ? "resolved" : "open"}`;
    // Rows normally arrive oldest first, but the group's dates are
    // tracked as explicit min/max so they stay correct in any order.
    const createdIso = toIsoString(row.created_at);
    const resolvedIso = resolved ? toIsoString(row.self_resolved_at) : null;
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      // The freshest wording in the group leads (rows arrive oldest first).
      existing.plain = row.summary || existing.plain;
      existing.resolve = row.resolve || existing.resolve;
      existing.detail = row.detail || existing.detail;
      if (row.project_name) existing.projectName = row.project_name;
      if (createdIso && (!existing.firstAt || createdIso < existing.firstAt)) existing.firstAt = createdIso;
      if (createdIso && (!existing.lastAt || createdIso > existing.lastAt)) existing.lastAt = createdIso;
      if (resolvedIso && (!existing.resolvedAt || resolvedIso > existing.resolvedAt)) existing.resolvedAt = resolvedIso;
    } else {
      groups.set(key, {
        signature,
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
        firstAt: createdIso,
        lastAt: createdIso,
        resolvedAt: resolvedIso,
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
  // The dates, in the same plain wording the Site health page shows.
  const first = formatFailureDate(group.firstAt);
  const last = formatFailureDate(group.lastAt);
  const happened = first
    ? last && last !== first
      ? ` First happened ${first} · Most recent ${last}.`
      : ` Happened ${first}.`
    : "";
  const clearedDate = group.resolved ? formatFailureDate(group.resolvedAt) : null;
  const cleared = clearedDate ? ` Cleared ${clearedDate}.` : "";
  return `• ${project}${account} — ${group.plain}${tag} — ×${group.count} — ${outcome}${happened}${cleared}`;
}

const KIND_LABELS: Record<string, string> = {
  jewel: "Jewel requests",
  save: "project saves",
  task: "Jewel requests",
  validation: "Jewel requests",
  backup: "site backups",
  "backup-export": "backup copies",
  "backup-media": "backup media copies",
  "backup-data": "backup data reads",
  "backup-accounts": "backup account coverage",
  "asset-upload": "file uploads",
  "asset-delete": "file deletions",
  trash: "project deletions",
  restore: "restores",
  "game-room": "Game Night rooms",
  feedback: "feedback saves",
  support: "help assistant",
  youtube: "YouTube lookups",
  search: "web searches",
  live: "live show actions",
  trivia: "trivia history",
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

export type FailureGroupListing = { open: FailureGroup[]; resolved: FailureGroup[] };

/**
 * The live rundown behind the owner's admin Health page (2026-12-02):
 * the failure log read DIRECTLY and grouped exactly the way the audit
 * formats them — the still-open groups first-class, plus the groups that
 * cleared within the last 7 days, on their own or by the owner's hand
 * (manual resolutions, above). The log itself is never written here:
 * the page is a live view of it, not a sweep.
 */
export async function listFailureGroups(db: any, opts: { now?: number; resolvedWindowMs?: number } = {}): Promise<FailureGroupListing> {
  const now = opts.now ?? Date.now();
  const windowMs = opts.resolvedWindowMs ?? 7 * 24 * 60 * 60 * 1000;
  await ensureFailureLogSchema(db);
  const openRows: FailureRow[] = await db`SELECT id,kind,source,account_email,project_id,project_name,cls,summary,resolve,detail,signature,self_resolved_at,created_at FROM jewel_failure_log WHERE self_resolved_at IS NULL ORDER BY created_at ASC, id ASC`;
  const cutoff = new Date(now - windowMs).toISOString();
  const resolvedRows: FailureRow[] = await db`SELECT id,kind,source,account_email,project_id,project_name,cls,summary,resolve,detail,signature,self_resolved_at,created_at FROM jewel_failure_log WHERE self_resolved_at IS NOT NULL AND self_resolved_at >= ${cutoff} ORDER BY created_at ASC, id ASC`;
  const open = groupFailures(openRows);
  const resolved = groupFailures(resolvedRows);
  // Manual resolutions (the owner's Resolve buttons on the Site health
  // page): a stamp at least as recent as the group's most recent
  // failure clears the group — it joins the cleared list, stamped with
  // the resolution time, under the same 7-day window. A failure
  // recorded after the stamp (lastAt past it) leaves the group open:
  // the issue came back, so the old resolution no longer applies.
  const manual = await loadManualResolutions(db);
  if (!manual.size) return { open, resolved };
  const stillOpen: FailureGroup[] = [];
  for (const group of open) {
    const manualAt = manual.get(group.signature);
    if (!manualAt || !group.lastAt || manualAt < group.lastAt) {
      stillOpen.push(group);
      continue;
    }
    if (manualAt < cutoff) continue; // cleared by hand, but outside the window: drops off
    const moved: FailureGroup = { ...group, resolved: true, resolvedAt: manualAt };
    const existing = resolved.find(g => g.signature === moved.signature && g.cls === moved.cls);
    if (existing) {
      existing.count += moved.count;
      if (moved.firstAt && (!existing.firstAt || moved.firstAt < existing.firstAt)) existing.firstAt = moved.firstAt;
      if (moved.lastAt && (!existing.lastAt || moved.lastAt > existing.lastAt)) existing.lastAt = moved.lastAt;
      if (moved.resolvedAt && (!existing.resolvedAt || moved.resolvedAt > existing.resolvedAt)) existing.resolvedAt = moved.resolvedAt;
    } else {
      resolved.push(moved);
    }
  }
  return { open: stillOpen, resolved };
}

export type FailureAuditResult =
  | { wrote: true; failures: number; groups: number }
  | { wrote: false; reason: "no-activity" | "no-failures" };

/**
 * The retired mailbox sweep (kept as tested machinery — no route calls
 * it since 2026-12-02, when the rundown moved to the admin dashboard).
 * It writes at most ONE support_messages row (sender system, topic
 * "Site issue", so it lands in the mailbox's system view), and only
 * when someone was active in the window and there are unreported
 * failures. Reported failures are stamped so a later sweep never
 * repeats them.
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
