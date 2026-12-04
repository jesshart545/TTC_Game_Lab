import { NextResponse } from "next/server";
import { getAuthDb, getDb } from "../../../../lib/db";
import { requireCreator, isAdmin } from "../../../../lib/auth/server";
import { ensureProtectionSchema, trashProject } from "../../../../lib/project-protection";
import { canUseCityCrimeScene } from "../../../../lib/city-crime-scene";
import { creatorEmailForViewer } from "../../../../lib/creator-identity";
import { recordFailure } from "../../../../lib/failure-log";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireCreator();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ configured: false, error: "DATABASE_URL is not configured." }, { status: 503 });
  const { id } = await context.params;
  await db`CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Draft', theme TEXT NOT NULL DEFAULT 'cyan', prompt TEXT NOT NULL DEFAULT '', data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await db`ALTER TABLE projects ADD COLUMN IF NOT EXISTS owner_id TEXT`;
  await ensureProtectionSchema(db);
  // A trashed project is not openable; it comes back only via Trash restore.
  const rows = isAdmin(user)
    ? await db`SELECT data FROM projects WHERE (id = ${id} OR slug = ${id}) AND deleted_at IS NULL LIMIT 1`
    : await db`SELECT data FROM projects WHERE (id = ${id} OR slug = ${id}) AND owner_id = ${user.id} AND deleted_at IS NULL LIMIT 1`;
  if (!rows.length) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  // City Crime Scene is scoped to the project owner. Resolve the owner's
  // entitlement server-side (owner_id -> neon_auth.user) and report only the
  // computed boolean — never the owner's email — so the project page can
  // require BOTH an entitled viewer and an entitled owner before offering it.
  // Any failure resolves closed (false): the feature stays hidden. (The
  // creatorEmail field below is a separate, admin-only disclosure — see
  // lib/creator-identity; the CCS verdict itself stays boolean-only.)
  let ownerCcssEntitled = false;
  let ownerEmail: string | null = null;
  try {
    const ownerRows = await db`SELECT id, name, owner_id FROM projects WHERE (id = ${id} OR slug = ${id}) AND deleted_at IS NULL LIMIT 1`;
    const ownerId = ownerRows[0]?.owner_id ? String(ownerRows[0].owner_id) : null;
    if (ownerId) {
      const ownerUsers = await (getAuthDb() ?? db)`SELECT email FROM neon_auth.user WHERE id = ${ownerId} LIMIT 1`;
      ownerEmail = ownerUsers[0]?.email ? String(ownerUsers[0].email) : null;
      ownerCcssEntitled = canUseCityCrimeScene(ownerEmail);
    }
  } catch { ownerCcssEntitled = false; }
  // Creator identification is admin-only: an admin viewer learns which
  // account created this project; every other requester — the owner
  // included — receives null.
  const admin = isAdmin(user);
  const creatorEmail = creatorEmailForViewer(admin, ownerEmail);
  return NextResponse.json({ project: rows[0].data, ownerCcssEntitled, creatorEmail, viewerIsAdmin: admin });
}


// Deleting a project is now a soft delete: the project moves to Trash
// (deleted_at/deleted_by set, event written to the deletion audit log) and
// can be restored from the project library's Trash view. Stored assets and
// live data are intentionally kept — they are removed only by the explicit
// "Delete forever" action in Trash (see app/api/projects/trash/[id]).
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireCreator();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ configured: false, error: "DATABASE_URL is not configured." }, { status: 503 });
  const { id } = await context.params;
  await db`CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Draft', theme TEXT NOT NULL DEFAULT 'cyan', prompt TEXT NOT NULL DEFAULT '', data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await db`ALTER TABLE projects ADD COLUMN IF NOT EXISTS owner_id TEXT`;
  await ensureProtectionSchema(db);
  const rows = isAdmin(user)
    ? await db`SELECT id, name, owner_id FROM projects WHERE (id = ${id} OR slug = ${id}) AND deleted_at IS NULL LIMIT 1`
    : await db`SELECT id, name, owner_id FROM projects WHERE (id = ${id} OR slug = ${id}) AND owner_id = ${user.id} AND deleted_at IS NULL LIMIT 1`;
  // Built-in demo projects may exist only in the client seed data and therefore have no Neon row.
  if (!rows.length) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  const project = { id: String(rows[0].id), name: String(rows[0].name ?? ""), owner_id: (rows[0].owner_id as string | null) ?? null };
  let trashed = false;
  try {
    trashed = await trashProject(db, project, { id: user.id, email: user.email });
  } catch (error) {
    await recordFailure({ kind: "trash", source: "projects/trash", message: error instanceof Error ? error.message : String(error), email: user.email, projectId: project.id, projectName: project.name });
    return NextResponse.json({ error: "The project could not be moved to Trash. Please try again." }, { status: 500 });
  }
  if (!trashed) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  return NextResponse.json({ ok: true, id: project.id, trashed: true });
}
