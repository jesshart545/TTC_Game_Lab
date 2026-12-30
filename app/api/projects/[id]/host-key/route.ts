import { NextResponse } from "next/server";
import { getDb } from "../../../../../lib/db";
import { requireCreator, isAdmin } from "../../../../../lib/auth/server";
import { mintHostKey, hostKeyHash, encryptHostKey, decryptHostKey } from "../../../../../lib/live-host-key";

/** The private-dashboard host key for a published project.
 *
 *  GET returns the CURRENT key to the signed-in owner (or an admin)
 *  so the builder can always show the current working private
 *  dashboard link — the key is stored encrypted at rest precisely so
 *  it can be recovered this way. GET never creates or changes a key:
 *  a browser that lost its local copy recovers the existing link
 *  instead of silently minting a new one and killing every dashboard
 *  link already handed out. When no recoverable copy exists (the key
 *  predates encrypted storage and no publish has refreshed it since),
 *  GET says so with `hostKey: null` and the owner can use the reset.
 *
 *  POST is the ONLY path that changes the key, and only as an
 *  explicit owner reset: the request body must carry
 *  `{ reset: true }`, which the builder sends solely from its
 *  clearly labeled "Reset dashboard link" action after the owner
 *  confirms that old links will stop working. Publishing never
 *  rotates the key (see app/api/projects/route.ts), and nothing else
 *  calls this route. */
type Db = NonNullable<ReturnType<typeof getDb>>;
type Creator = NonNullable<Awaited<ReturnType<typeof requireCreator>>>;

async function loadOwnedPublishedProject(db: Db, user: Creator, id: string) {
  const rows = isAdmin(user)
    ? await db`SELECT data FROM projects WHERE (id = ${id} OR slug = ${id}) AND deleted_at IS NULL LIMIT 1`
    : await db`SELECT data FROM projects WHERE (id = ${id} OR slug = ${id}) AND owner_id = ${user.id} AND deleted_at IS NULL LIMIT 1`;
  if (!rows.length) return { error: NextResponse.json({ error: "Project not found." }, { status: 404 }) };
  const data = rows[0]?.data as { id?: unknown; publishedSnapshot?: unknown } | undefined;
  if (!data?.publishedSnapshot) return { error: NextResponse.json({ error: "Publish the project first to create its private dashboard link." }, { status: 400 }) };
  return { projectId: String(data.id || id) };
}

async function prepare(): Promise<{ user: Creator; db: Db } | { error: NextResponse }> {
  const user = await requireCreator();
  if (!user) return { error: NextResponse.json({ error: "Unauthorized." }, { status: 401 }) };
  const db = getDb();
  if (!db) return { error: NextResponse.json({ configured: false, error: "DATABASE_URL is not configured." }, { status: 503 }) };
  return { user, db };
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const ready = await prepare();
  if ("error" in ready) return ready.error;
  const { id } = await context.params;
  const owned = await loadOwnedPublishedProject(ready.db, ready.user, id);
  if ("error" in owned) return owned.error;
  await ready.db`CREATE TABLE IF NOT EXISTS live_hosts (project_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, token_encrypted TEXT)`;
  await ready.db`ALTER TABLE live_hosts ADD COLUMN IF NOT EXISTS token_encrypted TEXT`;
  const hosts = await ready.db`SELECT token_hash, token_encrypted FROM live_hosts WHERE project_id = ${owned.projectId}`;
  const hostKey = decryptHostKey(hosts[0]?.token_encrypted);
  // Only hand back a key that still matches the stored hash — a
  // mismatched or undecryptable copy is "not recoverable", never a
  // reason to mint a replacement here.
  if (hostKey && hosts[0]?.token_hash && hostKeyHash(hostKey) === String(hosts[0].token_hash)) {
    return NextResponse.json({ ok: true, hostKey });
  }
  return NextResponse.json({ ok: true, hostKey: null, recoverable: false });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const ready = await prepare();
  if ("error" in ready) return ready.error;
  const body = await request.json().catch(() => null) as { reset?: unknown } | null;
  if (body?.reset !== true) {
    return NextResponse.json({ error: "The dashboard link only changes through an explicit reset. Confirm the reset to make a new link." }, { status: 400 });
  }
  const { id } = await context.params;
  const owned = await loadOwnedPublishedProject(ready.db, ready.user, id);
  if ("error" in owned) return owned.error;
  const hostKey = mintHostKey();
  await ready.db`CREATE TABLE IF NOT EXISTS live_hosts (project_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, token_encrypted TEXT)`;
  await ready.db`ALTER TABLE live_hosts ADD COLUMN IF NOT EXISTS token_encrypted TEXT`;
  await ready.db`INSERT INTO live_hosts (project_id, token_hash, token_encrypted) VALUES (${owned.projectId}, ${hostKeyHash(hostKey)}, ${encryptHostKey(hostKey)}) ON CONFLICT (project_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, token_encrypted = EXCLUDED.token_encrypted`;
  return NextResponse.json({ ok: true, hostKey });
}
