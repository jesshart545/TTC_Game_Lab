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

/**
 * How many times something happened, in words — "happened once",
 * "happened twice", "happened 17 times". Never a "×17" symbol: the
 * owner reads these lines, and words are what land.
 */
export function happenedPhrase(count: number): string {
  if (count === 1) return "happened once";
  if (count === 2) return "happened twice";
  return `happened ${count} times`;
}

/** What was being done when it failed, as a plain activity phrase. */
function subjectFor(kind: string): string {
  switch (kind) {
    case "generation-image": return "making a picture";
    case "generation-video": return "making a video";
    case "generation-voice": return "making a voice clip";
    case "generation-music": return "making music";
    case "generation-sfx": return "making a sound effect";
    case "generation-text": return "writing words for a project";
    case "save": return "saving a project";
    default: return kind.startsWith("generation") ? "making something" : "Jewel answering a request";
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const SAVE_REFUSED_PATTERNS = /not found|owner|permission|unauthor|forbidden|refused/i;

/**
 * The backup wordings (site backups, lib/project-protection.ts): each
 * backup kind gets its own line so the rundown shows them separately
 * and a later clean run of that kind clears its own earlier failures.
 * Plain words only — the backup's second home is "the separate backup
 * copy", never storage jargon — and every line says whether anything
 * was lost and whether the owner needs to do anything.
 */
function backupWording(kind: string): FailureClassification {
  switch (kind) {
    case "backup-export":
      return {
        cls: "provider-error",
        plain: "A backup's separate copy could not be saved.",
        resolve: "The backup itself is still saved inside the site — only the separate copy is missing. The next backup run will try again on its own. You don't need to do anything.",
      };
    case "backup-media":
      return {
        cls: "provider-error",
        plain: "Some files could not be copied into the backup.",
        resolve: "Those files are not backed up yet. The next backup run will try copying them again on its own — you don't need to do anything. If this same message keeps coming back night after night, the backup needs a closer look.",
      };
    case "backup-data":
      return {
        cls: "unknown",
        plain: "Part of the site's information could not be read into the backup.",
        resolve: "That part is missing from this backup. The next backup run will try reading it again on its own. You don't need to do anything.",
      };
    case "backup-accounts":
      return {
        cls: "unknown",
        plain: "People's sign-in accounts were not fully included in the backup.",
        resolve: "The backup could not read the account list, so accounts are missing from this backup. This one will not fix itself — it needs a closer look.",
      };
    default:
      return {
        cls: "save",
        plain: "The site backup could not be finished.",
        resolve: "No new backup was made this time. The next backup run will try again on its own. You don't need to do anything.",
      };
  }
}

/**
 * Wording for the site surfaces wired in on 2026-12-02 so ANY material
 * failure reaches the rundown, not just Jewel's: uploads and file
 * deletes, project trash/restore actions, Game Night room saves,
 * feedback saves, the help assistant, YouTube and web-search lookups,
 * live-show actions, and the trivia history. Returns null for kinds
 * that are not fixed-wording kinds.
 */
function fixedKindWording(kind: string, detail: string): FailureClassification | null {
  switch (kind) {
    case "save": {
      const refused = SAVE_REFUSED_PATTERNS.test(detail);
      return {
        cls: "save",
        plain: "A project could not be saved.",
        resolve: refused
          ? "The save was turned away because the project belongs to a different account, or the project is no longer there. Nothing was changed or written over. You don't need to do anything, unless the person expected it to save."
          : "It isn't clear what stopped the save. If it keeps happening, it needs a closer look.",
      };
    }
    case "asset-upload":
      return { cls: "provider-error", plain: "A file upload could not be finished.", resolve: "The file did not get saved on the site. It can be tried again. If it keeps happening, it needs a closer look." };
    case "asset-delete":
      return { cls: "provider-error", plain: "A file could not be deleted.", resolve: "The file is still on the site. Deleting it can be tried again — you don't need to do anything." };
    case "trash":
      return { cls: "save", plain: "A project could not be deleted.", resolve: "The project was not deleted or moved, and nothing else about it changed. You don't need to do anything." };
    case "restore":
      return { cls: "save", plain: "A project could not be brought back.", resolve: "Nothing was changed or written over. It can be tried again — you don't need to do anything." };
    case "game-room":
      return { cls: "save", plain: "Something in a Game Night game could not be saved, so the game may not have moved on.", resolve: "Players can rejoin and try again. If it keeps happening, it needs a closer look." };
    case "feedback":
      return { cls: "save", plain: "A support message could not be saved.", resolve: "The message, reply, or change was not saved. It can be sent again. If it keeps happening, it needs a closer look." };
    case "support":
      return { cls: "provider-outage", plain: "The site's help assistant could not answer.", resolve: "You don't need to do anything — it can simply be asked again. If it keeps failing, it needs a closer look." };
    case "youtube":
      return { cls: "provider-outage", plain: "A YouTube video could not be loaded.", resolve: "You don't need to do anything — nothing on the site is broken. It can simply be tried again." };
    case "search":
      return { cls: "provider-outage", plain: "A web search could not be finished.", resolve: "You don't need to do anything — nothing on the site is broken. It can simply be tried again." };
    case "live":
      return { cls: "provider-error", plain: "Something on a live show could not be started.", resolve: "It can be tried again from the show's controls. If it keeps failing, it needs a closer look." };
    case "trivia":
      return { cls: "save", plain: "Jewel could not check the past trivia questions, so making new questions stopped.", resolve: "Jewel checks that list so questions don't repeat. If it keeps happening, it needs a closer look." };
    default:
      return null;
  }
}

/**
 * Wording for the provider/Jewel failure classes, keyed by class alone
 * so a stored row (which carries its class) can be re-worded at read
 * time with exactly the text a fresh recording would get.
 */
function classWording(kind: string, cls: FailureClass): FailureClassification {
  const subject = capitalize(subjectFor(kind));
  switch (cls) {
    case "billing":
      return {
        cls,
        plain: `${subject} stopped — the service behind it is out of credits.`,
        resolve: "This one needs a top-up: add credit to the service account, and it will start working again on its own.",
      };
    case "timeout":
      return {
        cls,
        plain: `${subject} didn't finish — the service took too long to answer.`,
        resolve: "You don't need to do anything. This usually fixes itself, and it can simply be tried again.",
      };
    case "rate-limit":
      return {
        cls,
        plain: `${subject} was turned away — the service asked the site to slow down.`,
        resolve: "You don't need to do anything. It fixes itself after a short wait.",
      };
    case "provider-outage":
      return {
        cls,
        plain: `${subject} didn't finish — the service had a problem on its side.`,
        resolve: "You don't need to do anything. Problems like this usually fix themselves.",
      };
    case "validation":
      return {
        cls,
        plain: "Jewel couldn't finish a request — what she made didn't pass the site's checks, so nothing was changed.",
        resolve: "You don't need to do anything. If the same kind of request keeps failing, it needs a closer look.",
      };
    case "provider-error":
      return {
        cls,
        plain: `${subject} was turned away by the service.`,
        resolve: "It isn't clear what would fix this one. If it keeps happening, it needs a closer look.",
      };
    default:
      return {
        cls: "unknown",
        plain: kind.startsWith("generation")
          ? `Something went wrong while ${subjectFor(kind)}.`
          : "Something went wrong while Jewel was answering a request.",
        resolve: "It isn't clear what would fix this one. If it keeps happening, it needs a closer look.",
      };
  }
}

/**
 * The wording a stored row should be READ with. Rows recorded before
 * the plain-language rewrite (2026-12-04) carry the old technical
 * wording in their summary/resolve columns; the rundown re-derives the
 * text from the row's kind + class (+ the save-refusal hint in its
 * detail) so the page reads plainly for those rows too, using only
 * facts the row itself carries.
 */
export function plainWordingForRow(row: { kind: string; cls: string; detail?: string }): FailureClassification {
  const kind = String(row.kind || "unknown");
  if (kind === "backup" || kind.startsWith("backup-")) return backupWording(kind);
  const fixed = fixedKindWording(kind, String(row.detail || ""));
  if (fixed) return fixed;
  return classWording(kind, (row.cls || "unknown") as FailureClass);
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

  if (kind === "save") return fixedKindWording("save", message)!;
  // Site backups (lib/project-protection.ts, wired 2026-12-02): each backup
  // kind gets its own wording so the rundown shows them as separate lines
  // and a later clean run of that kind clears its own earlier failures. The
  // specifics (counts, project names) ride in the detail — never file paths
  // or storage keys, which mean nothing to the owner reading the rundown.
  if (kind === "backup" || kind.startsWith("backup-")) return backupWording(kind);
  // Site surfaces wired in on 2026-12-02 so ANY material failure reaches
  // the rundown, not just Jewel's: uploads and file deletes, project
  // trash/restore actions, Game Night room saves, feedback saves, the
  // help assistant, YouTube and web-search lookups, live-show actions,
  // and the trivia history. Each kind's wording is fixed; the specifics
  // ride in the detail.
  const fixed = fixedKindWording(kind, message);
  if (fixed) return fixed;
  if (status === 402 || CREDIT_PATTERNS.test(message)) return classWording(kind, "billing");
  if (status === 504 || TIMEOUT_PATTERNS.test(message)) return classWording(kind, "timeout");
  if (status === 429) return classWording(kind, "rate-limit");
  if (status !== undefined && status >= 500) return classWording(kind, "provider-outage");
  if (kind === "task" || kind === "validation") return classWording(kind, "validation");
  if (status !== undefined) return classWording(kind, "provider-error");
  return classWording(kind, "unknown");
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

/**
 * Technical terms that must never reach the owner's rundown (Jessica,
 * 2026-12-04): the messages are written for a non-technical reader, so
 * storage/service jargon stays out of every line she sees.
 */
const OWNER_JARGON = /off-?site|snapshot|storage bucket|\bmirror\b|\baspect\b/i;

/**
 * Make a stored detail safe to SHOW the owner: storage keys and file
 * paths are cut out (they name nothing she would recognize), bare
 * project id numbers are cut out, and a detail that still carries
 * technical jargon after that is dropped whole — the group's plain
 * summary already says what happened. Facts are never added here:
 * what survives is only what the recorded detail itself said.
 */
export function scrubDetailForDisplay(detail: unknown): string {
  let s = String(detail ?? "");
  s = s.replace(/\S*(?:projects|backups)\/[^\s,;]*/g, "");
  s = s.replace(/\bproject-\d[\w-]*\b/gi, "");
  s = s.replace(/\s{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").replace(/^[\s,;:—-]+/, "").replace(/[\s,;:—-]+$/, "").trim();
  if (!s || OWNER_JARGON.test(s)) return "";
  return s;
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
    // The wording is re-derived from the row's kind + class, never read
    // from the stored summary/resolve: rows recorded before the
    // plain-language rewrite carry the old technical text, and the
    // rundown must read plainly for them too. The detail is scrubbed
    // for display the same way (paths, keys and ids cut out).
    const wording = plainWordingForRow(row);
    const detail = scrubDetailForDisplay(row.detail);
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      // The freshest wording in the group leads (rows arrive oldest first).
      existing.plain = wording.plain;
      existing.resolve = wording.resolve;
      if (detail) existing.detail = detail;
      if (row.project_name) existing.projectName = row.project_name;
    } else {
      groups.set(key, {
        kind: row.kind,
        cls: row.cls,
        projectId: String(row.project_id || ""),
        projectName: String(row.project_name || ""),
        email: String(row.account_email || ""),
        plain: wording.plain,
        resolve: wording.resolve,
        detail,
        count: 1,
        resolved,
      });
    }
  }
  return [...groups.values()];
}

export function formatFailureGroup(group: FailureGroup): string {
  const project = group.projectName || "";
  const account = group.email ? ` · ${group.email}` : "";
  const head = project ? `${project}${account} — ` : account ? `${group.email} — ` : "";
  const tag = group.detail ? ` (${group.detail.slice(0, 120)})` : "";
  const outcome = group.resolved
    ? "Fixed itself — a later try worked. You don't need to do anything."
    : `Not fixed yet. ${group.resolve}`;
  return `• ${head}${group.plain}${tag} — ${happenedPhrase(group.count)} — ${outcome}`;
}

const KIND_LABELS: Record<string, string> = {
  jewel: "Jewel requests",
  save: "project saves",
  task: "Jewel requests",
  validation: "Jewel requests",
  backup: "site backups",
  "backup-export": "backup copies",
  "backup-media": "backup file copies",
  "backup-data": "backup information reads",
  "backup-accounts": "backup accounts",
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
    .map(([kind, count]) => `${kindLabel(kind)} — ${count}`)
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

/* ---- plain-language enrichment for the owner's rundown ----
 *
 * groupFailures already re-derives each group's wording from its kind
 * and class and scrubs its detail of paths and ids. Two facts the
 * owner still needs can only come from the database at read time:
 *
 * - A project NAME for a group that recorded only the project's id
 *   (projects are always named by name in the rundown, never by id).
 * - For backup file-copy failures recorded before the plain rewrite,
 *   WHY the copy failed: the old detail named the files by their
 *   storage keys. From those keys the rundown can still recover the
 *   count, which project the files belonged to (and whether that
 *   project sits in the Trash), and — from the backup rows' own
 *   records of files that were already gone before copying — whether
 *   there was ever anything to copy. Only facts those records carry
 *   are stated; a file that simply failed to copy is never described
 *   as already gone.
 */

type ProjectFact = { name: string; trashed: boolean };

function keysFromDetail(detail: string): string[] {
  return [...String(detail || "").matchAll(/\bprojects\/[^\s,;]+/g)].map(m => m[0]);
}

function projectIdFromKey(key: string): string {
  const match = /^projects\/([^/]+)\//.exec(key);
  return match ? match[1] : "";
}

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif)$/i;
const VIDEO_EXT = /\.(mp4|webm|mov|m4v)$/i;
const AUDIO_EXT = /\.(mp3|wav|ogg|m4a|aac)$/i;

function fileKindPhrase(keys: string[], count: number): string {
  const exts = keys.map(k => k.toLowerCase());
  const known = exts.filter(k => IMAGE_EXT.test(k) || VIDEO_EXT.test(k) || AUDIO_EXT.test(k));
  let base = "files";
  if (known.length && known.every(k => IMAGE_EXT.test(k))) base = "picture files";
  else if (known.length && known.every(k => VIDEO_EXT.test(k))) base = "video files";
  else if (known.length && known.every(k => AUDIO_EXT.test(k))) base = "sound files";
  if (count === 1) base = base.replace(/files$/, "file");
  return base;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] || "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

async function enrichGroupsForOwner(db: any, groups: FailureGroup[], rowsByGroup: Map<string, FailureRow[]>): Promise<void> {
  if (!groups.length) return;
  // Project ids worth looking up: the groups' own ids, plus the ids
  // inside the file keys old backup details carry.
  const wantedIds = new Set<string>();
  for (const group of groups) {
    if (group.projectId) wantedIds.add(group.projectId);
    if (group.kind === "backup-media") {
      for (const row of rowsByGroup.get(groupKeyOf(group)) || []) {
        for (const key of keysFromDetail(row.detail || "")) {
          const id = projectIdFromKey(key);
          if (id) wantedIds.add(id);
        }
      }
    }
  }
  const projects = new Map<string, ProjectFact>();
  if (wantedIds.size) {
    try {
      const found: any[] = await db`SELECT id, name, deleted_at FROM projects WHERE id = ANY(${[...wantedIds]}::text[])`;
      for (const row of found || []) {
        const id = String(row?.id || "");
        if (!wantedIds.has(id)) continue;
        projects.set(id, { name: String(row?.name || ""), trashed: !!row?.deleted_at });
      }
    } catch { /* names are an enrichment — the rundown stands without them */ }
  }
  // Files the backups themselves recorded as already gone before any
  // copying (the backup rows' own missing lists). Only a key on that
  // list may be described as already gone.
  const missingKeys = new Set<string>();
  const mediaGroups = groups.filter(g => g.kind === "backup-media");
  if (mediaGroups.length) {
    try {
      const snaps: any[] = await db`SELECT asset_backup FROM project_backups ORDER BY created_at DESC, id DESC LIMIT 14`;
      for (const snap of snaps || []) {
        let summary = snap?.asset_backup;
        if (typeof summary === "string") { try { summary = JSON.parse(summary); } catch { summary = null; } }
        for (const key of summary?.missing || []) missingKeys.add(String(key));
      }
    } catch { /* without the record, nothing is called already gone */ }
  }
  for (const group of groups) {
    if (!group.projectName && group.projectId) {
      const fact = projects.get(group.projectId);
      if (fact?.name) group.projectName = fact.name;
    }
    if (group.kind !== "backup-media") continue;
    const rows = rowsByGroup.get(groupKeyOf(group)) || [];
    const freshest = rows[rows.length - 1];
    const keys = keysFromDetail(freshest?.detail || "");
    if (!keys.length) continue; // a new-style detail already reads plainly
    const countMatch = /(\d+)\s+files?\s+could not be copied/i.exec(freshest?.detail || "");
    const count = countMatch ? Number(countMatch[1]) : keys.length;
    const fileKind = fileKindPhrase(keys, count);
    const owners = [...new Set(keys.map(projectIdFromKey).filter(Boolean))]
      .map(id => projects.get(id))
      .filter((f): f is ProjectFact => !!f?.name);
    const ownerNames = [...new Set(owners.map(f => f.name))];
    const allTrashed = owners.length > 0 && owners.every(f => f.trashed);
    if (keys.every(k => missingKeys.has(k))) {
      // Nothing was ever there to copy — say exactly that, and never
      // leave the generic "not backed up yet" line standing under it.
      group.plain = allTrashed
        ? `${count} ${fileKind} in a deleted project couldn't be copied.`
        : `${count} ${fileKind} couldn't be copied.`;
      group.detail = ownerNames.length
        ? `They belonged to ${joinNames(ownerNames)}${allTrashed ? ", which is in your Trash" : ""}, and the files were already gone, so there was nothing to copy. Everything that exists is backed up.`
        : "The files were already gone, so there was nothing to copy. Everything that exists is backed up.";
      group.resolve = "Nothing is missing from the backup — those files were already gone, so there was nothing to copy. You don't need to do anything.";
    } else {
      group.detail = ownerNames.length
        ? `${count} ${fileKind} couldn't be copied. They belong to ${joinNames(ownerNames)}.`
        : `${count} ${fileKind} couldn't be copied.`;
    }
  }
}

function groupKeyOf(group: FailureGroup): string {
  return `${failureSignature({ kind: group.kind, projectId: group.projectId, email: group.email })}|${group.cls}|${group.resolved ? "resolved" : "open"}`;
}

/**
 * The live rundown behind the owner's admin Health page (2026-12-02):
 * the failure log read DIRECTLY and grouped exactly the way the audit
 * formats them — the still-open groups first-class, plus the groups that
 * cleared on their own within the last 7 days. Nothing is written and
 * nothing is stamped: the page is a live view of the log, not a sweep.
 */
export async function listFailureGroups(db: any, opts: { now?: number; resolvedWindowMs?: number } = {}): Promise<FailureGroupListing> {
  const now = opts.now ?? Date.now();
  const windowMs = opts.resolvedWindowMs ?? 7 * 24 * 60 * 60 * 1000;
  await ensureFailureLogSchema(db);
  const openRows: FailureRow[] = await db`SELECT id,kind,source,account_email,project_id,project_name,cls,summary,resolve,detail,signature,self_resolved_at,created_at FROM jewel_failure_log WHERE self_resolved_at IS NULL ORDER BY created_at ASC, id ASC`;
  const cutoff = new Date(now - windowMs).toISOString();
  const resolvedRows: FailureRow[] = await db`SELECT id,kind,source,account_email,project_id,project_name,cls,summary,resolve,detail,signature,self_resolved_at,created_at FROM jewel_failure_log WHERE self_resolved_at IS NOT NULL AND self_resolved_at >= ${cutoff} ORDER BY created_at ASC, id ASC`;
  const listing = { open: groupFailures(openRows), resolved: groupFailures(resolvedRows) };
  // The raw rows ride along into the enrichment: old backup details
  // name files by key, and the facts in them (count, owning project)
  // are recovered from the rows themselves, keyed exactly the way
  // groupFailures keyed their groups.
  const rowsByGroup = new Map<string, FailureRow[]>();
  for (const row of [...openRows, ...resolvedRows]) {
    const key = `${row.signature || failureSignature({ kind: row.kind, projectId: row.project_id, email: row.account_email })}|${row.cls}|${row.self_resolved_at ? "resolved" : "open"}`;
    const list = rowsByGroup.get(key);
    if (list) list.push(row); else rowsByGroup.set(key, [row]);
  }
  await enrichGroupsForOwner(db, [...listing.open, ...listing.resolved], rowsByGroup);
  return listing;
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
