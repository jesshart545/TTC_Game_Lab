import { NextResponse } from "next/server";
import { getDb } from "../../../../../lib/db";
import { requireCreator, isAdmin } from "../../../../../lib/auth/server";
import { mintHostKey, hostKeyHash } from "../../../../../lib/live-host-key";

/** Issue a fresh private-dashboard host key for a published project.
 *
 *  The server stores only the sha256 hash of the host key, so a key
 *  a browser has lost can never be recovered — it can only be
 *  reissued. Publishing never rotates the key (see
 *  app/api/projects/route.ts), so this explicit, owner-only reissue
 *  is the one path that mints a new one: the builder calls it when it
 *  holds no key for a published project, so the dashboard link it
 *  opens or copies actually works. Minting here invalidates any
 *  previously issued dashboard link for the project — the caller
 *  hands out the fresh link it gets back. */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireCreator();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ configured: false, error: "DATABASE_URL is not configured." }, { status: 503 });
  const { id } = await context.params;
  const rows = isAdmin(user)
    ? await db`SELECT data FROM projects WHERE (id = ${id} OR slug = ${id}) AND deleted_at IS NULL LIMIT 1`
    : await db`SELECT data FROM projects WHERE (id = ${id} OR slug = ${id}) AND owner_id = ${user.id} AND deleted_at IS NULL LIMIT 1`;
  if (!rows.length) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  const project = rows[0]?.data as { publishedSnapshot?: unknown } | undefined;
  if (!project?.publishedSnapshot) return NextResponse.json({ error: "Publish the project first to create its private dashboard link." }, { status: 400 });
  const hostKey = mintHostKey();
  await db`CREATE TABLE IF NOT EXISTS live_hosts (project_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL)`;
  const projectId = String((rows[0]?.data as { id?: unknown } | undefined)?.id || id);
  await db`INSERT INTO live_hosts (project_id, token_hash) VALUES (${projectId}, ${hostKeyHash(hostKey)}) ON CONFLICT (project_id) DO UPDATE SET token_hash = EXCLUDED.token_hash`;
  return NextResponse.json({ ok: true, hostKey });
}
