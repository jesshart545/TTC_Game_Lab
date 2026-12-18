import { getAuthDb, getDb } from "./db";
import { assetExists, deleteAsset, getAssetBytes, listAssetKeys, putAsset } from "./object-storage";
import { BACKUP_ASSET_PREFIX, backupAssetKey, getBackupMediaStorage, type BackupMediaStorage } from "./backup-storage";
import { noteOperationSuccess, recordFailure } from "./failure-log";

// Project deletion protection: soft-delete (trash), a deletion audit log,
// nightly full-project backups, and restore-from-backup.
//
// Why this exists: on 2026-10-16 a project ("Yipee Ki Yay") vanished with no
// delete request in the logs — the row disappeared at the database level and
// there was no backup to restore from. These layers make a project
// recoverable: deletes land in trash first, every destructive action is
// audited, and every night a full snapshot of all project data is stored in
// the `project_backups` table so any single project can be recreated.
//
// Schema changes follow this repo's convention: lazy, idempotent DDL executed
// from code (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS), the same
// way `owner_id` and `live_cards` were introduced. There is no migration
// runner; the first request that touches these routes applies the schema.

export type Db = NonNullable<ReturnType<typeof getDb>>;
export type ProtectionActor = { id: string; email?: string };
export type AuditAction = "trash" | "restore" | "delete-forever" | "restore-backup";

export const BACKUP_RETENTION = 14;

let schema: Promise<unknown> | null = null;
export function ensureProtectionSchema(db: Db) {
  if (!schema) {
    schema = (async () => {
      await db`ALTER TABLE projects ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`;
      await db`ALTER TABLE projects ADD COLUMN IF NOT EXISTS deleted_by TEXT`;
      await db`CREATE TABLE IF NOT EXISTS project_deletion_audit (id BIGSERIAL PRIMARY KEY, project_id TEXT NOT NULL, project_title TEXT NOT NULL DEFAULT '', owner_id TEXT, actor_id TEXT, actor_email TEXT, action TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
      await db`CREATE INDEX IF NOT EXISTS project_deletion_audit_project_idx ON project_deletion_audit (project_id, created_at DESC)`;
      await db`CREATE TABLE IF NOT EXISTS project_backups (id BIGSERIAL PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), project_count INTEGER NOT NULL DEFAULT 0, payload JSONB NOT NULL)`;
      await db`ALTER TABLE project_backups ADD COLUMN IF NOT EXISTS export_key TEXT`;
      await db`ALTER TABLE project_backups ADD COLUMN IF NOT EXISTS exported_at TIMESTAMPTZ`;
      await db`ALTER TABLE project_backups ADD COLUMN IF NOT EXISTS export_error TEXT`;
      await db`ALTER TABLE project_backups ADD COLUMN IF NOT EXISTS asset_backup JSONB`;
      await db`ALTER TABLE project_backups ADD COLUMN IF NOT EXISTS full_backup JSONB`;
    })().catch(error => { schema = null; throw error; });
  }
  return schema;
}

export async function recordDeletionAudit(db: Db, entry: {
  projectId: string;
  projectTitle?: string;
  ownerId?: string | null;
  actor?: ProtectionActor | null;
  action: AuditAction;
}) {
  await ensureProtectionSchema(db);
  await db`INSERT INTO project_deletion_audit (project_id, project_title, owner_id, actor_id, actor_email, action) VALUES (${entry.projectId}, ${entry.projectTitle ?? ""}, ${entry.ownerId ?? null}, ${entry.actor?.id ?? null}, ${entry.actor?.email ?? null}, ${entry.action})`;
}

export async function listDeletionAudit(db: Db, limit = 100) {
  await ensureProtectionSchema(db);
  return db`SELECT id, project_id, project_title, owner_id, actor_id, actor_email, action, created_at FROM project_deletion_audit ORDER BY created_at DESC, id DESC LIMIT ${limit}`;
}

// ---- Trash (soft delete) ----

type ProjectRef = { id: string; name: string; owner_id?: string | null };

export async function trashProject(db: Db, project: ProjectRef, actor: ProtectionActor) {
  await ensureProtectionSchema(db);
  const rows = await db`UPDATE projects SET deleted_at = NOW(), deleted_by = ${actor.email || actor.id} WHERE id = ${project.id} AND deleted_at IS NULL RETURNING id`;
  if (!rows.length) return false;
  await recordDeletionAudit(db, { projectId: project.id, projectTitle: project.name, ownerId: project.owner_id ?? null, actor, action: "trash" });
  return true;
}

export async function restoreTrashedProject(db: Db, project: ProjectRef, actor: ProtectionActor) {
  await ensureProtectionSchema(db);
  const rows = await db`UPDATE projects SET deleted_at = NULL, deleted_by = NULL WHERE id = ${project.id} AND deleted_at IS NOT NULL RETURNING id`;
  if (!rows.length) return false;
  await recordDeletionAudit(db, { projectId: project.id, projectTitle: project.name, ownerId: project.owner_id ?? null, actor, action: "restore" });
  return true;
}

// Database half of the permanent delete. The route deletes the project's
// stored assets first (and aborts on failure, exactly like the old hard
// delete); this removes the database rows the old delete removed.
export async function deleteProjectForever(db: Db, project: ProjectRef, actor: ProtectionActor) {
  await ensureProtectionSchema(db);
  await db`CREATE TABLE IF NOT EXISTS live_hosts (project_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL)`;
  await db`CREATE TABLE IF NOT EXISTS live_events (id BIGSERIAL PRIMARY KEY, project_id TEXT NOT NULL, control_id TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await db`DELETE FROM live_hosts WHERE project_id = ${project.id}`;
  await db`DELETE FROM live_events WHERE project_id = ${project.id}`;
  await db`DELETE FROM projects WHERE id = ${project.id}`;
  await recordDeletionAudit(db, { projectId: project.id, projectTitle: project.name, ownerId: project.owner_id ?? null, actor, action: "delete-forever" });
  return true;
}

export async function listTrashedProjects(db: Db, user: { id: string; admin: boolean }) {
  await ensureProtectionSchema(db);
  return user.admin
    ? db`SELECT id, slug, name, description, status, theme, updated_at, data, owner_id, deleted_at, deleted_by FROM projects WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC`
    : db`SELECT id, slug, name, description, status, theme, updated_at, data, owner_id, deleted_at, deleted_by FROM projects WHERE deleted_at IS NOT NULL AND owner_id = ${user.id} ORDER BY deleted_at DESC`;
}

// ---- Nightly backups ----

// A backup captures everything needed to recreate a project as an openable,
// publishable draft: the full project row (its `data` JSONB holds all assets
// metadata, tools, controls and the published snapshot) plus the rows in
// other tables that belong to the project: live_hosts (the host key hash, so
// a restored published project keeps working for its host) and live_cards
// (published card-system state). Asset binaries are NOT included — they live
// in object storage under `projects/<id>/` and the rows reference them by
// storage key.
//
// Since payload version 2 (full-site backup, 2026-12-02) a snapshot ALSO
// carries every table in the database (the `tables` section below) and the
// off-site copy mirrors every file in the live bucket, so the whole site —
// not just its projects — can be rebuilt if Neon is lost entirely. See
// docs/restore-from-backup.md for the rebuild procedure.
export type BackupPayload = {
  version: 1 | 2;
  createdAt: string;
  projects: Array<Record<string, unknown>>;
  liveHosts: Array<Record<string, unknown>>;
  liveCards: Array<Record<string, unknown>>;
  // Version 2 only (full-site backup, 2026-12-02): every table the app owns,
  // exported wholesale — see exportAllTables. Version 1 payloads simply have
  // no `tables`; the restore path reads only the sections above, so v1 and
  // v2 snapshots restore identically.
  tables?: BackupTableExport[];
  // Set when the table list itself could not be read; `tables` is then
  // empty and the gap is visible here and in the snapshot summary instead
  // of failing the whole backup.
  tablesError?: string;
  // The Neon Auth coverage outcome (see exportAllTables). Carried on the
  // payload because the unreadable-schema case leaves no table entries
  // behind to derive it from.
  auth?: AuthBackupSummary;
};

// One table's full contents in a v2 payload. `error` is set when that one
// table could not be read (rows is then empty); one bad table never fails
// the backup — the gap is recorded, the same policy as the media copies.
export type BackupTableExport = {
  schema: string;
  name: string;
  rowCount: number;
  rows: Array<Record<string, unknown>>;
  error?: string;
};

// The accounts story, recorded on every v2 snapshot: whether the Neon Auth
// schema was found, and whether its tables could actually be read by the
// site's database role. `readable: false` with an `error` is a known gap,
// never a backup failure.
export type AuthBackupSummary = { schema: string | null; tables: number; rows: number; readable: boolean; error: string | null };
export const EMPTY_AUTH_SUMMARY: AuthBackupSummary = { schema: null, tables: 0, rows: 0, readable: false, error: null };

// Full-site facts recorded on the snapshot row (project_backups.full_backup)
// and shown on the admin backups page: how much data the v2 export holds.
export type FullBackupSummary = {
  tableCount: number;
  totalRows: number;
  tables: Record<string, number>;
  failedTables: string[];
  enumerationError: string | null;
  auth: AuthBackupSummary;
};

// A stored jsonb value can come back from the database in two shapes:
// the object itself (the normal case), or — for rows written while the
// postgres.js driver re-serialized string parameters bound to a jsonb
// target (the stringify-then-cast write pattern, removed 2026-12-04)
// — a STRING holding the JSON text. Every read of a stored backup value
// goes through this helper so both shapes arrive as the object they
// are. Returns null for null/unset values and for strings that do not
// parse to an object.
export function asJsonObject<T>(value: unknown): T | null {
  let current: unknown = value;
  for (let depth = 0; depth < 4 && typeof current === "string"; depth++) {
    try { current = JSON.parse(current); } catch { return null; }
  }
  if (current === null || current === undefined || typeof current !== "object") return null;
  return current as T;
}

const PLAIN_IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

function errorMessage(error: unknown): string {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" ? message : String(error);
}

// Export EVERY table the app owns, so a total database loss can be rebuilt
// from the off-site copy alone — not just the projects. Tables are found by
// asking the database (information_schema), never hardcoded, so a table
// added tomorrow is covered the night it appears. Two schemas are read:
// `public` (the app's own tables) and `neon_auth` when it exists (Neon Auth
// keeps its users/accounts/sessions tables in that schema, inside this same
// database — the export carries those rows, password hashes included, never
// plaintext passwords). Lazily-created tables that do not exist yet simply
// are not listed, which is correct: there is nothing in them to lose.
//
// Two deliberate exceptions:
// - project_backups is exported as METADATA ONLY (id, times, counts, export
//   outcome). Its payload column holds every previous snapshot, so copying
//   it whole would embed all of backup history inside each new backup,
//   growing without bound. The snapshots' contents live in their own export
//   files; the metadata is enough to know what existed.
// - A table whose name is not a plain identifier is skipped with the reason
//   recorded. Table names come from the database itself, and only plain
//   identifiers are ever interpolated into the SELECT (via db.unsafe) —
//   anything else is not worth the injection risk.
async function exportAllTables(db: Db): Promise<{ tables: BackupTableExport[]; auth: AuthBackupSummary; enumerationError: string | null }> {
  const tables: BackupTableExport[] = [];
  const auth: AuthBackupSummary = { ...EMPTY_AUTH_SUMMARY };
  let enumerationError: string | null = null;
  const schemas = ["public"];
  // Two doors during the Neon phase-out (stage 2): the app's own tables
  // are read through the main connection, the neon_auth account tables
  // through the auth connection, so accounts stay inside every backup
  // even after the two live in different databases. Until the auth door
  // is configured separately, it IS the main connection and this export
  // reads exactly as it always has.
  const authDb = getAuthDb() ?? db;
  try {
    const found = await authDb`SELECT schema_name FROM information_schema.schemata WHERE schema_name = 'neon_auth'`;
    if (found.length) { schemas.push("neon_auth"); auth.schema = "neon_auth"; }
  } catch { /* the probe failing just means auth coverage is unknown; the public export below still stands */ }
  for (const schemaName of schemas) {
    const conn = schemaName === "neon_auth" ? authDb : db;
    let names: string[] = [];
    try {
      const listed = await conn`SELECT table_name FROM information_schema.tables WHERE table_schema = ${schemaName} AND table_type = 'BASE TABLE' ORDER BY table_name`;
      names = listed.map(row => String((row as { table_name?: unknown }).table_name ?? ""));
    } catch (error) {
      const message = errorMessage(error);
      if (schemaName === "neon_auth") { auth.error = message; }
      else if (!enumerationError) enumerationError = message;
      continue;
    }
    if (schemaName === "neon_auth" && names.length === 0) {
      // The schema exists but information_schema shows none of its tables:
      // that listing only includes tables the current role may read, so the
      // site's database role has no access to the auth data. Recorded as a
      // known gap (here and in the runbook), never a backup failure.
      auth.error = "the neon_auth schema exists but none of its tables are visible to the site's database role, so the account data could not be read";
    }
    let authFailed = false;
    for (const name of names) {
      if (!PLAIN_IDENTIFIER.test(schemaName) || !PLAIN_IDENTIFIER.test(name)) {
        tables.push({ schema: schemaName, name, rowCount: 0, rows: [], error: "skipped: not a plain identifier, never interpolated into SQL" });
        if (schemaName === "neon_auth") authFailed = true;
        continue;
      }
      try {
        const rows = schemaName === "public" && name === "project_backups"
          ? await conn`SELECT id, created_at, project_count, export_key, exported_at, export_error FROM project_backups ORDER BY id`
          : await conn`SELECT * FROM ${conn.unsafe(`"${schemaName}"."${name}"`)}`;
        const list = rows as Array<Record<string, unknown>>;
        tables.push({ schema: schemaName, name, rowCount: list.length, rows: list });
        if (schemaName === "neon_auth") { auth.tables++; auth.rows += list.length; }
      } catch (error) {
        const message = errorMessage(error);
        tables.push({ schema: schemaName, name, rowCount: 0, rows: [], error: message });
        if (schemaName === "neon_auth") { authFailed = true; if (!auth.error) auth.error = message; }
      }
    }
    if (schemaName === "neon_auth") auth.readable = auth.tables > 0 && !authFailed;
  }
  return { tables, auth, enumerationError };
}

export function summarizeFullBackup(payload: BackupPayload): FullBackupSummary {
  const tables: Record<string, number> = {};
  const failedTables: string[] = [];
  let totalRows = 0;
  for (const entry of payload.tables ?? []) {
    const key = `${entry.schema}.${entry.name}`;
    tables[key] = entry.rowCount;
    totalRows += entry.rowCount;
    if (entry.error) failedTables.push(key);
  }
  const authEntry = (payload.tables ?? []).filter(entry => entry.schema === "neon_auth");
  const auth: AuthBackupSummary = payload.auth ?? {
    schema: authEntry.length ? "neon_auth" : null,
    tables: authEntry.filter(entry => !entry.error).length,
    rows: authEntry.reduce((sum, entry) => sum + entry.rowCount, 0),
    readable: authEntry.length > 0 && authEntry.every(entry => !entry.error),
    error: authEntry.find(entry => entry.error)?.error ?? null,
  };
  return {
    tableCount: (payload.tables ?? []).length,
    totalRows,
    tables,
    failedTables,
    enumerationError: payload.tablesError ?? null,
    auth,
  };
}

export async function buildBackupPayload(db: Db): Promise<BackupPayload> {
  await ensureProtectionSchema(db);
  const projects = await db`SELECT id, slug, name, description, status, theme, prompt, data, owner_id, updated_at, deleted_at, deleted_by FROM projects ORDER BY id`;
  await db`CREATE TABLE IF NOT EXISTS live_hosts (project_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL)`;
  const liveHosts = await db`SELECT project_id, token_hash FROM live_hosts`;
  await db`CREATE TABLE IF NOT EXISTS live_cards (project_id TEXT NOT NULL, tool_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, data JSONB NOT NULL, PRIMARY KEY(project_id,tool_id))`;
  const liveCards = await db`SELECT project_id, tool_id, version, data FROM live_cards`;
  // Full-site section (v2): every table, exported by exportAllTables. A
  // failure to even list the tables degrades to an empty section with the
  // error recorded — the project sections above are still a valid backup.
  let tables: BackupTableExport[] = [];
  let tablesError: string | undefined;
  let auth: AuthBackupSummary | undefined;
  try {
    const exported = await exportAllTables(db);
    tables = exported.tables;
    auth = exported.auth;
    if (exported.enumerationError) tablesError = exported.enumerationError;
    if (exported.auth.schema && !exported.auth.readable && exported.auth.error && !tables.some(entry => entry.schema === "neon_auth")) {
      // Auth gap with no per-table entries to carry it (the schema's tables
      // could not even be listed): keep the reason inside the payload too.
      tablesError = tablesError ? `${tablesError}; neon_auth: ${exported.auth.error}` : `neon_auth: ${exported.auth.error}`;
    }
  } catch (error) {
    tablesError = errorMessage(error);
  }
  return {
    version: 2,
    createdAt: new Date().toISOString(),
    projects: projects as Array<Record<string, unknown>>,
    liveHosts: liveHosts as Array<Record<string, unknown>>,
    liveCards: liveCards as Array<Record<string, unknown>>,
    tables,
    ...(tablesError ? { tablesError } : {}),
    ...(auth ? { auth } : {}),
  };
}

// ---- External backup export ----

// Snapshots live in the same Neon database they protect, so a whole-database
// loss would take the backups with it. Every snapshot is therefore ALSO
// written to object storage (which lives outside the database) as a JSON
// file under `backups/`. The export outcome is recorded on the snapshot row
// (export_key / exported_at / export_error) so the admin page can show it,
// and pruned snapshots take their external copies with them.
export type BackupExportStorage = {
  put: (key: string, body: string | Uint8Array, contentType: string) => Promise<unknown>;
  remove: (key: string) => Promise<unknown>;
};

const defaultBackupExportStorage: BackupExportStorage = {
  put: (key, body, contentType) => putAsset(key, body, contentType),
  remove: key => deleteAsset(key),
};

export function backupExportKey(snapshotId: number, createdAt: string | Date) {
  const iso = new Date(createdAt).toISOString().replace(/:/g, "-");
  return `backups/snapshot-${snapshotId}-${iso}.json`;
}


// ---- Off-site media backup ----
//
// A snapshot's JSON names every media file but does not hold the files
// themselves, so a restore used to bring back projects pointing at missing
// pictures, videos, and sounds. When a separate backup storage is configured
// (lib/backup-storage.ts — Oracle Object Storage), every snapshot ALSO
// copies each referenced media file there, once per file (storage keys are
// unique and never overwritten, so a file already copied is skipped), plus
// the snapshot JSON itself and a manifest. Restores copy any missing files
// back. Pruning never deletes these copies: a kept snapshot may still point
// at them, and they are the last resort in a disaster.

export type AssetBackupStatus = "not-configured" | "in-progress" | "complete" | "failed";
export type AssetBackupSummary = { configured: boolean; snapshotExported: boolean; total: number; copied: number; alreadyPresent: number; totalBytes: number; failed: string[]; missing: string[]; mirrorTotal: number; mirrorCopied: number; mirrorAlreadyPresent: number; status: AssetBackupStatus; error: string | null; updatedAt: string | null };
export const EMPTY_ASSET_BACKUP: AssetBackupSummary = { configured: false, snapshotExported: false, total: 0, copied: 0, alreadyPresent: 0, totalBytes: 0, failed: [], missing: [], mirrorTotal: 0, mirrorCopied: 0, mirrorAlreadyPresent: 0, status: "not-configured", error: null, updatedAt: null };

export type AssetSource = {
  read: (key: string) => Promise<{ bytes: Uint8Array; contentType: string }>;
  exists: (key: string) => Promise<boolean>;
  write: (key: string, bytes: Uint8Array, contentType: string) => Promise<void>;
  list: (prefix: string) => Promise<string[]>;
};
const defaultAssetSource: AssetSource = {
  read: key => getAssetBytes(key),
  exists: key => assetExists(key),
  write: (key, bytes, contentType) => putAsset(key, bytes, contentType),
  list: prefix => listAssetKeys(prefix),
};

export function collectAssetKeys(projects: Array<Record<string, unknown>>): string[] {
  const keys = new Set<string>();
  for (const project of projects) {
    const data = project.data as { assets?: Array<{ storageKey?: unknown }> } | undefined;
    for (const asset of data?.assets ?? []) {
      if (typeof asset?.storageKey === "string" && asset.storageKey.startsWith("projects/")) keys.add(asset.storageKey);
    }
  }
  return [...keys].sort();
}

// ---- Resumable, batched off-site mirror (2026-12-03) ----
//
// Why this replaced the single unbounded pass: the mirror used to run to
// completion inside the backup request — every referenced file plus the
// whole live bucket, one at a time, with the summary written only at the
// very end. On 2026-12-02 the request was killed by the platform timeout
// mid-copy (after a full key rotation had eliminated credentials as the
// cause): no summary was ever written, no failure was logged, the bucket
// stayed empty, and the admin page showed nothing at all. Now the mirror
// is a persisted state machine on the snapshot row's asset_backup summary:
//
// - The summary is written BEFORE any copying starts and re-written after
//   every pass, so even a hard kill leaves the last recorded progress —
//   never a blank.
// - Each pass is bounded by file count AND a soft time budget (with a
//   per-file timeout, so one hung storage call cannot eat the pass), and
//   a pass NEVER throws: a phase-level failure lands in the summary's
//   `error` and the caller still persists it (finally semantics).
// - A pass that cannot finish marks the mirror "in-progress"; the
//   continuation cron (app/api/cron/backup-mirror) advances the newest
//   unfinished mirror until it completes or fails with its reason kept.
export type MirrorPassOptions = { maxFiles?: number; budgetMs?: number; fileTimeoutMs?: number };
export const MIRROR_MAX_FILES_PER_PASS = 15;
export const MIRROR_BUDGET_MS = 20_000;
export const MIRROR_FILE_TIMEOUT_MS = 15_000;

function withFileTimeout<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} did not finish within ${Math.round(ms / 1000)} seconds`)), ms); });
  return Promise.race([work, timeout]).finally(() => { if (timer) clearTimeout(timer); });
}

// One bounded pass over the mirror work queue. Mutates nothing: takes the
// persisted summary in, returns the next one. NEVER throws — any failure
// is captured into the returned summary (status "failed", `error` set),
// so the caller can always persist the outcome.
async function runMirrorPass(summary: AssetBackupSummary, payload: BackupPayload, media: BackupMediaStorage, source: AssetSource, opts: MirrorPassOptions = {}): Promise<AssetBackupSummary> {
  const maxFiles = opts.maxFiles ?? MIRROR_MAX_FILES_PER_PASS;
  const budgetMs = opts.budgetMs ?? MIRROR_BUDGET_MS;
  const fileTimeoutMs = opts.fileTimeoutMs ?? MIRROR_FILE_TIMEOUT_MS;
  const startedAt = Date.now();
  const next: AssetBackupSummary = { ...summary, configured: true, status: "in-progress", error: null, failed: [], missing: summary.missing ?? [] };
  try {
    const held = new Set((await withFileTimeout(media.listKeys(BACKUP_ASSET_PREFIX), fileTimeoutMs, "listing the off-site backup storage")).map(k => k.slice(BACKUP_ASSET_PREFIX.length)));
    const referenced = collectAssetKeys(payload.projects);
    next.total = referenced.length;
    // Full media mirror: the referenced copies only cover files a project
    // currently points at. A file can sit in the live bucket referenced by
    // nothing — an upload not yet placed, an asset whose project was
    // deleted — and still be irreplaceable. So the work queue ALSO holds
    // every live-bucket file the off-site store is missing. The live
    // bucket's own `backups/` area is skipped: those are the backup
    // exports themselves, already written to the off-site store directly.
    // A listing failure is RECORDED (it used to be swallowed, leaving the
    // mirror silently undone): the referenced copies still proceed, but
    // the mirror cannot be called complete while its listing is unread.
    let liveKeys: string[] | null = null;
    let listingError: string | null = null;
    try { liveKeys = await withFileTimeout(source.list(""), fileTimeoutMs, "listing the live media bucket"); }
    catch (error) { listingError = errorMessage(error); }
    const mirrorKeys = (liveKeys ?? []).filter(k => !k.startsWith("backups/"));
    if (liveKeys) next.mirrorTotal = mirrorKeys.length;
    const referencedSet = new Set(referenced);
    // Referenced files the live bucket no longer holds are missing at
    // source: there is nothing to copy, so they leave the work queue and
    // are recorded as missing instead of failing their read on every
    // pass and blocking completion forever (Backup #47, 2026-12-03: a
    // trashed project's data pointed at two files deleted long ago, and
    // the mirror reported a false failure nightly while the full mirror
    // stood at 153 of 153). Only a SUCCESSFUL listing can conclude
    // absence — when the listing failed, the keys stay in the queue and
    // fail honestly, exactly as before. A key already held off-site is
    // not missing: it was copied while it still existed.
    if (liveKeys) {
      const liveSet = new Set(liveKeys);
      next.missing = referenced.filter(k => !liveSet.has(k) && !held.has(k));
    }
    const missingSet = new Set(next.missing);
    const pending: string[] = [];
    for (const key of referenced) if (!held.has(key) && !missingSet.has(key)) pending.push(key);
    for (const key of mirrorKeys) if (!held.has(key) && !referencedSet.has(key)) pending.push(key);
    const failedNow: string[] = [];
    let attempted = 0;
    for (const key of pending) {
      if (attempted >= maxFiles) break;
      if (attempted > 0 && Date.now() - startedAt >= budgetMs) break;
      attempted++;
      try {
        const { bytes, contentType } = await withFileTimeout(source.read(key), fileTimeoutMs, `reading ${key} from live storage`);
        await withFileTimeout(media.put(backupAssetKey(key), bytes, contentType), fileTimeoutMs, `copying ${key} to the off-site backup`);
        held.add(key);
        if (referencedSet.has(key)) next.copied++; else next.mirrorCopied++;
        next.totalBytes += bytes.length;
      } catch { failedNow.push(key); }
    }
    next.failed = failedNow;
    // Held counts are derived from what the off-site store actually holds
    // now, minus what this snapshot's passes copied — so the numbers stay
    // truthful across passes and across snapshots.
    next.alreadyPresent = referenced.filter(k => held.has(k)).length - next.copied;
    if (liveKeys) next.mirrorAlreadyPresent = mirrorKeys.filter(k => held.has(k)).length - next.mirrorCopied;
    const remaining = pending.length - attempted;
    if (remaining === 0 && failedNow.length === 0 && !listingError) {
      // The manifest lists everything the off-site store holds for the
      // referenced + live sets, so a restore knows the full set. It is
      // bookkeeping — a failed manifest write never fails the mirror.
      const present = [...new Set([...referenced, ...mirrorKeys].filter(k => held.has(k)))].sort();
      try { await withFileTimeout(media.put("backups/manifest.json", JSON.stringify({ updatedAt: new Date().toISOString(), assets: present }), "application/json"), fileTimeoutMs, "writing the off-site manifest"); } catch { /* bookkeeping only */ }
      next.status = "complete";
    } else if (remaining === 0 && listingError) {
      next.status = "failed";
      next.error = `the live media bucket could not be listed, so the full mirror could not be checked: ${listingError}`;
    } else if (remaining === 0 && failedNow.length) {
      next.status = "failed";
    } else {
      next.status = "in-progress";
      if (listingError) next.error = `the live media bucket could not be listed, so the full mirror could not be checked: ${listingError}`;
    }
  } catch (error) {
    next.status = "failed";
    next.error = errorMessage(error);
  }
  next.updatedAt = new Date().toISOString();
  return next;
}

async function saveAssetBackupSummary(db: Db, snapshotId: unknown, summary: AssetBackupSummary) {
  try { await db`UPDATE project_backups SET asset_backup = ${summary} WHERE id = ${snapshotId}`; } catch { /* bookkeeping only — the caller still returns the summary */ }
}

// Copy the snapshot JSON itself off-site (once) and run ONE bounded mirror
// pass, persisting the outcome no matter what — this is the unit both the
// backup flow and the continuation cron advance. Never throws for a
// mirror-level problem: the returned summary carries it.
async function runSnapshotMirrorPass(db: Db, snapshotId: number, createdAt: string | Date, payload: BackupPayload, summary: AssetBackupSummary, media: BackupMediaStorage, source: AssetSource, opts: MirrorPassOptions = {}): Promise<AssetBackupSummary> {
  let current = summary;
  if (!current.snapshotExported) {
    try {
      await withFileTimeout(media.put(backupExportKey(snapshotId, createdAt), JSON.stringify(payload), "application/json"), opts.fileTimeoutMs ?? MIRROR_FILE_TIMEOUT_MS, "copying the snapshot data to the off-site backup");
      current = { ...current, snapshotExported: true };
    } catch { /* snapshotExported stays false; the outcome report flags the missing off-site snapshot copy */ }
  }
  let result: AssetBackupSummary;
  try {
    result = await runMirrorPass(current, payload, media, source, opts);
  } catch (error) {
    // runMirrorPass is built never to throw; this guard is the finally
    // semantics made explicit — even the impossible lands on the row.
    result = { ...current, status: "failed", error: errorMessage(error), updatedAt: new Date().toISOString() };
  }
  await saveAssetBackupSummary(db, snapshotId, result);
  return result;
}

// Advance the newest unfinished off-site mirror by one bounded pass. Used
// by the continuation cron (app/api/cron/backup-mirror): the mirror a
// backup started no longer has to finish inside the backup request — this
// picks it up until it completes or fails with its reason recorded. The
// pass outcome is also reported to the failure log, like a backup run's.
export async function advanceOffsiteMirror(db: Db, media: BackupMediaStorage | null = getBackupMediaStorage(), source: AssetSource = defaultAssetSource, opts: MirrorPassOptions = {}): Promise<{ snapshotId: number; summary: AssetBackupSummary } | null> {
  await ensureProtectionSchema(db);
  if (!media) return null;
  const snapshots = await listBackupSnapshots(db);
  const target = snapshots.find(row => {
    const s = row.asset_backup as AssetBackupSummary | null | undefined;
    return !!s?.configured && s.status !== "complete";
  });
  if (!target) return null;
  const snapshotId = Number(target.id);
  const full = await getBackupSnapshot(db, snapshotId);
  if (!full) return null;
  const summary = await runSnapshotMirrorPass(db, snapshotId, full.created_at as string | Date, full.payload as BackupPayload, target.asset_backup as AssetBackupSummary, media, source, opts);
  await reportMirrorOutcome(db, summary);
  return { snapshotId, summary };
}

// Kept for compatibility: run passes back to back until the mirror
// settles. The backup flow itself no longer uses this — it runs ONE pass
// and lets the continuation cron finish the rest (see above).
export async function backupSnapshotAssets(payload: BackupPayload, media: BackupMediaStorage | null, source: AssetSource = defaultAssetSource): Promise<AssetBackupSummary> {
  if (!media) return { ...EMPTY_ASSET_BACKUP };
  let summary: AssetBackupSummary = { ...EMPTY_ASSET_BACKUP, configured: true, status: "in-progress", updatedAt: new Date().toISOString() };
  for (let pass = 0; pass < 1000 && summary.status === "in-progress"; pass++) {
    summary = await runMirrorPass(summary, payload, media, source);
  }
  return summary;
}

// Prune to the newest `keep` snapshots. The DELETE only ever removes rows
// outside the newest `keep`, so it can never remove the last remaining
// snapshot. Exports belonging to pruned snapshots are deleted too (best
// effort: the database row is already gone, and a failed object delete must
// not fail the backup that triggered the prune).
export async function pruneBackups(db: Db, keep = BACKUP_RETENTION, storage: BackupExportStorage = defaultBackupExportStorage) {
  await ensureProtectionSchema(db);
  const removed = await db`DELETE FROM project_backups WHERE id NOT IN (SELECT id FROM project_backups ORDER BY created_at DESC, id DESC LIMIT ${keep}) RETURNING id, export_key`;
  for (const row of removed) {
    if (!row.export_key) continue;
    try { await storage.remove(String(row.export_key)); } catch { /* best effort, see above */ }
  }
  return removed.length;
}

// ---- Backup outcomes in the failure log (Jessica, 2026-12-02) ----
//
// Jessica's standing direction is a regular rundown of ANY AND ALL failures
// with their resolutions. Backup problems used to be recorded only on the
// snapshot row (project_backups columns), where the rundown never saw them.
// They are now ALSO recorded in the failure log (lib/failure-log.ts), one
// grouped entry per aspect per run, so they surface in the rundown like
// every other failure. Each aspect is its own failure kind, and an aspect
// that runs clean marks its earlier failures self-resolved — a fully clean
// run clears them all. Recording NEVER changes backup behavior: every call
// is wrapped so even a failure-log outage cannot fail or alter a backup,
// and the snapshot-row columns keep recording exactly what they always did.
const BACKUP_FAILURE_KINDS = ["backup", "backup-export", "backup-media", "backup-data", "backup-accounts"] as const;

async function recordBackupProblem(db: Db, kind: string, source: string, message: string) {
  try { await recordFailure({ kind, source, message }, db); } catch { /* the failure log must never change backup behavior */ }
}

async function noteBackupAspectClean(db: Db, kind: string) {
  try { await noteOperationSuccess({ kind }, db); } catch { /* self-resolution bookkeeping must never change backup behavior */ }
}

function joinPlainNames(names: string[]): string {
  if (names.length <= 1) return names[0] || "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

// The names of the projects a set of failed file keys belongs to,
// looked up from the projects table. The failure rundown names
// projects by name, never by id or file path (Jessica, 2026-12-04) —
// and a lookup failure simply leaves the names out; it must never
// change backup behavior.
async function projectNamesForKeys(db: Db, keys: string[]): Promise<string[]> {
  try {
    const ids = [...new Set(keys.map(key => {
      const match = /^projects\/([^/]+)\//.exec(key);
      return match ? match[1] : "";
    }).filter(Boolean))];
    if (!ids.length) return [];
    const rows = await db`SELECT id, name FROM projects WHERE id = ANY(${ids}::text[])`;
    const byId = new Map<string, string>();
    for (const row of rows as Array<Record<string, unknown>>) {
      const id = String(row?.id || "");
      if (ids.includes(id) && row?.name) byId.set(id, String(row.name));
    }
    return [...new Set(ids.map(id => byId.get(id)).filter((name): name is string => !!name))].slice(0, 3);
  } catch { return []; }
}

// The media aspect's outcome, shared by the backup flow and the mirror
// continuation cron. Returns "failed" (recorded in the failure log),
// "pending" (mirror still in progress — neither a failure nor a clean
// run, so earlier entries are left exactly as they stand), or "clean"
// (mirror complete — earlier media failures mark themselves resolved).
async function reportMirrorOutcome(db: Db, assetBackup: AssetBackupSummary): Promise<"failed" | "pending" | "clean"> {
  if (!assetBackup.configured) {
    // Not configured used to be invisible: no summary on the row, nothing
    // on the admin page, and the log marked the aspect clean. It is a
    // real gap — the backup has NO separate copy — so it is recorded.
    await recordBackupProblem(db, "backup-media", "backup/media",
      "no separate backup copy is set up, so this backup was not copied to a second place");
    return "failed";
  }
  // Media files that could not be copied — ONE grouped entry per run,
  // naming the count and the projects the files belong to (by name,
  // never by file path: the rundown is written for the owner, and a
  // storage key tells her nothing).
  if (assetBackup.failed.length) {
    const failedFiles = assetBackup.failed;
    const names = await projectNamesForKeys(db, failedFiles);
    await recordBackupProblem(db, "backup-media", "backup/media",
      `${failedFiles.length} file${failedFiles.length === 1 ? "" : "s"} could not be copied${names.length ? `. They belong to ${joinPlainNames(names)}` : ""}.`);
    return "failed";
  }
  if (assetBackup.error) {
    // A phase-level failure (the backup copy could not be listed or a
    // copy step threw). The rundown gets the plain version — the raw
    // error stays on the snapshot row's summary, where it always lived.
    await recordBackupProblem(db, "backup-media", "backup/media",
      /could not be listed|listing/i.test(assetBackup.error)
        ? "the site could not check which files still needed copying, so the backup copy could not be finished"
        : "the backup copy step hit a problem and could not finish");
    return "failed";
  }
  if (assetBackup.status === "complete") {
    await noteBackupAspectClean(db, "backup-media");
    return "clean";
  }
  return "pending";
}

async function reportBackupOutcome(db: Db, result: { exportError: string | null; assetBackup: AssetBackupSummary; fullBackup: FullBackupSummary }) {
  const failedKinds = new Set<string>();
  const pendingKinds = new Set<string>();
  // (b) The off-site export of the snapshot JSON failed — either the direct
  // export write, or the off-site store's own copy of the snapshot JSON.
  const offsiteSnapshotMissing = result.assetBackup.configured && !result.assetBackup.snapshotExported;
  if (result.exportError || offsiteSnapshotMissing) {
    failedKinds.add("backup-export");
    await recordBackupProblem(db, "backup-export", "backup/export",
      "the backup's separate copy could not be saved");
  }
  // (c) The off-site media mirror — reported by the shared reporter, so
  // a backup run and a continuation-cron pass speak identically. A mirror
  // still in progress is neither failed nor clean: its earlier failures
  // stay open until a pass actually finishes it.
  const mirrorOutcome = await reportMirrorOutcome(db, result.assetBackup);
  if (mirrorOutcome === "failed") failedKinds.add("backup-media");
  else if (mirrorOutcome === "pending") pendingKinds.add("backup-media");
  // (e) The Neon Auth accounts coverage gap: the schema is there but the
  // site's database role cannot read its tables, so account data was NOT
  // fully included. (The Protection page shows this too — unchanged.)
  const auth = result.fullBackup.auth;
  const authGap = !!auth?.schema && !auth.readable;
  if (authGap) {
    failedKinds.add("backup-accounts");
    await recordBackupProblem(db, "backup-accounts", "backup/accounts",
      "the account list could not be read, so accounts are missing from this backup");
  }
  // (d) Parts of the full-data export that could not be read, counted
  // and grouped. The neon_auth tables are left out here when the
  // accounts entry above covers them, so one root cause is never
  // reported twice. (Table names stay out of the rundown wording —
  // the owner reads names and counts, not table lists.)
  const failedTables = result.fullBackup.failedTables.filter(name => !(authGap && name.startsWith("neon_auth.")));
  if (failedTables.length || result.fullBackup.enumerationError) {
    failedKinds.add("backup-data");
    const parts: string[] = [];
    if (failedTables.length) parts.push(`${failedTables.length} part${failedTables.length === 1 ? "" : "s"} of the site's information could not be read`);
    if (result.fullBackup.enumerationError) parts.push("the list of the site's information could not be read");
    await recordBackupProblem(db, "backup-data", "backup/tables", parts.join("; "));
  }
  // Every aspect that ran clean this run clears its own earlier failures.
  // Pending aspects (the mirror, mid-copy) are left untouched either way.
  for (const kind of BACKUP_FAILURE_KINDS) {
    if (!failedKinds.has(kind) && !pendingKinds.has(kind)) await noteBackupAspectClean(db, kind);
  }
}

export async function createBackupSnapshot(db: Db, storage: BackupExportStorage = defaultBackupExportStorage, media: BackupMediaStorage | null = getBackupMediaStorage(), source: AssetSource = defaultAssetSource) {
  let result: Awaited<ReturnType<typeof runBackupSnapshot>>;
  try {
    result = await runBackupSnapshot(db, storage, media, source);
  } catch (error) {
    // (a) The snapshot itself failed. Record it, then rethrow — the backup
    // fails exactly as it did before this wiring existed.
    await recordBackupProblem(db, "backup", "backup/snapshot", errorMessage(error));
    throw error;
  }
  await reportBackupOutcome(db, result);
  return result;
}

async function runBackupSnapshot(db: Db, storage: BackupExportStorage = defaultBackupExportStorage, media: BackupMediaStorage | null = getBackupMediaStorage(), source: AssetSource = defaultAssetSource) {
  await ensureProtectionSchema(db);
  const payload = await buildBackupPayload(db);
  const rows = await db`INSERT INTO project_backups (project_count, payload) VALUES (${payload.projects.length}, ${payload}) RETURNING id, created_at`;
  const id = rows[0].id;
  // Export AFTER the snapshot exists. An export failure never fails the
  // snapshot or the backup request — it is recorded on the row instead, so
  // the database copy still stands and the admin page shows what happened.
  let exportKey: string | null = null;
  let exportedAt: Date | null = null;
  let exportError: string | null = null;
  try {
    exportKey = backupExportKey(Number(id), rows[0].created_at as string | Date);
    await storage.put(exportKey, JSON.stringify(payload), "application/json");
    exportedAt = new Date();
  } catch (error) {
    exportKey = null;
    const message = (error as { message?: unknown } | null)?.message;
    exportError = typeof message === "string" ? message : String(error);
  }
  try {
    await db`UPDATE project_backups SET export_key = ${exportKey}, exported_at = ${exportedAt}, export_error = ${exportError} WHERE id = ${id}`;
  } catch { /* bookkeeping only — the snapshot itself already succeeded */ }
  // Off-site full backup: the snapshot JSON and every media file are
  // copied to the separate backup storage, when configured. The mirror
  // no longer has to finish inside this request: the summary is recorded
  // on the row FIRST (so the outcome is visible even if this request is
  // killed), then ONE bounded pass runs, and the continuation cron
  // (app/api/cron/backup-mirror) finishes whatever is left. A media
  // failure never fails the snapshot — it is recorded, as before.
  let assetBackup: AssetBackupSummary = media
    ? { ...EMPTY_ASSET_BACKUP, configured: true, status: "in-progress", updatedAt: new Date().toISOString() }
    : { ...EMPTY_ASSET_BACKUP, updatedAt: new Date().toISOString() };
  await saveAssetBackupSummary(db, id, assetBackup);
  if (media) {
    assetBackup = await runSnapshotMirrorPass(db, Number(id), rows[0].created_at as string | Date, payload, assetBackup, media, source);
  }
  // Full-site facts (v2): table/row counts, any table that could not be
  // read, and the Neon Auth coverage outcome — recorded on the row so the
  // admin backups page shows what the backup actually holds.
  const fullBackup = summarizeFullBackup(payload);
  try { await db`UPDATE project_backups SET full_backup = ${fullBackup} WHERE id = ${id}`; } catch { /* bookkeeping only */ }
  const pruned = await pruneBackups(db, BACKUP_RETENTION, storage);
  return { id, createdAt: rows[0].created_at, projectCount: payload.projects.length, pruned, exportKey, exportedAt, exportError, assetBackup, fullBackup };
}

export async function listBackupSnapshots(db: Db) {
  await ensureProtectionSchema(db);
  const rows = await db`SELECT id, created_at, project_count, export_key, exported_at, export_error, asset_backup, full_backup FROM project_backups ORDER BY created_at DESC, id DESC`;
  // Normalize on the way out (see asJsonObject): rows written while the
  // driver double-encoded jsonb strings carry their summaries as JSON
  // text, and every caller of this list — the admin backups API, the
  // Protection page behind it, the off-site mirror — expects objects.
  for (const row of rows) {
    row.asset_backup = asJsonObject(row.asset_backup);
    row.full_backup = asJsonObject(row.full_backup);
  }
  return rows;
}

export async function getBackupSnapshot(db: Db, id: number) {
  await ensureProtectionSchema(db);
  const rows = await db`SELECT id, created_at, project_count, payload FROM project_backups WHERE id = ${id} LIMIT 1`;
  const row = rows[0];
  if (!row) return null;
  // Same normalization as listBackupSnapshots: a double-encoded payload
  // comes back as the object it holds, so the restore path and the
  // snapshot detail API read both old and new rows identically.
  row.payload = asJsonObject<BackupPayload>(row.payload);
  return row;
}

// Restore ONE project from a snapshot. Conflict policy (the safe option):
// the project is recreated with its original id and slug ONLY when no row
// with that id or slug currently exists. If one does — live or trashed —
// nothing is overwritten and a conflict is reported; the admin can restore
// the trashed copy from Trash, or delete it forever, and then retry.
export async function restoreProjectFromBackup(db: Db, snapshotId: number, projectId: string, actor: ProtectionActor, media: BackupMediaStorage | null = getBackupMediaStorage(), source: AssetSource = defaultAssetSource) {
  await ensureProtectionSchema(db);
  const snapshot = await getBackupSnapshot(db, snapshotId);
  if (!snapshot) return { ok: false as const, reason: "snapshot-not-found" as const };
  const payload = snapshot.payload as BackupPayload;
  const entry = (payload.projects || []).find(project => project.id === projectId);
  if (!entry) return { ok: false as const, reason: "project-not-in-backup" as const };
  const existing = await db`SELECT id FROM projects WHERE id = ${projectId} OR slug = ${String(entry.slug)} LIMIT 1`;
  if (existing.length) return { ok: false as const, reason: "conflict" as const };
  await db`INSERT INTO projects (id, slug, name, description, status, theme, prompt, data, owner_id, updated_at, deleted_at, deleted_by) VALUES (${String(entry.id)}, ${String(entry.slug)}, ${String(entry.name)}, ${String(entry.description ?? "")}, ${String(entry.status ?? "Draft")}, ${String(entry.theme ?? "cyan")}, ${String(entry.prompt ?? "")}, ${asJsonObject(entry.data) ?? {}}, ${(entry.owner_id as string | null) ?? null}, NOW(), NULL, NULL)`;
  const host = (payload.liveHosts || []).find(row => row.project_id === projectId);
  if (host) {
    await db`CREATE TABLE IF NOT EXISTS live_hosts (project_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL)`;
    await db`INSERT INTO live_hosts (project_id, token_hash) VALUES (${projectId}, ${String(host.token_hash)}) ON CONFLICT (project_id) DO NOTHING`;
  }
  const cards = (payload.liveCards || []).filter(row => row.project_id === projectId);
  if (cards.length) {
    await db`CREATE TABLE IF NOT EXISTS live_cards (project_id TEXT NOT NULL, tool_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, data JSONB NOT NULL, PRIMARY KEY(project_id,tool_id))`;
    for (const card of cards) {
      await db`INSERT INTO live_cards (project_id, tool_id, version, data) VALUES (${projectId}, ${String(card.tool_id)}, ${Number(card.version ?? 0)}, ${asJsonObject(card.data) ?? {}}) ON CONFLICT (project_id, tool_id) DO NOTHING`;
    }
  }
  await recordDeletionAudit(db, { projectId, projectTitle: String(entry.name ?? ""), ownerId: (entry.owner_id as string | null) ?? null, actor, action: "restore-backup" });
  // Bring back any of the project's media files that are missing from live
  // storage, using the off-site backup copies, when backup storage is set
  // up. A file that cannot be brought back is reported, never fatal: the
  // project row itself is already restored.
  let assetsRestored = 0;
  const assetsMissing: string[] = [];
  if (media) {
    for (const key of collectAssetKeys([entry])) {
      try {
        if (await source.exists(key)) continue;
        const backed = await media.get(backupAssetKey(key));
        if (!backed) { assetsMissing.push(key); continue; }
        await source.write(key, backed.bytes, backed.contentType);
        assetsRestored++;
      } catch { assetsMissing.push(key); }
    }
  }
  return { ok: true as const, id: projectId, assetsRestored, assetsMissing };
}

// Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` when the CRON_SECRET
// environment variable is set. Fail closed when no secret is configured.
export function isCronAuthorized(authorization: string | null | undefined, secret: string | undefined = process.env.CRON_SECRET) {
  if (!secret) return false;
  return authorization === `Bearer ${secret}`;
}
