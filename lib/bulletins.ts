/**
 * Landing bulletins (Jessica, 2026-11-30): short notices the site
 * owner posts from her own account, shown to every signed-in user on
 * the Home page. Posting and deleting are gated to the owner account
 * alone (lib/site-owner) at the API; this module is storage + the
 * shared shape.
 *
 * The optional picture is an uploaded image stored through the site's
 * existing asset upload (POST /api/assets, projectId "bulletins");
 * the bulletin keeps the asset's storage key and the picture is
 * streamed back through /api/bulletins/image, which mints a fresh
 * signed URL per view — so a bulletin never goes stale the way a
 * copied 7-day signed URL would.
 */
export type Bulletin = {
  id: number;
  headline: string;
  body: string;
  imageKey: string;
  createdBy: string;
  createdAt: string | null;
};

export async function ensureBulletinSchema(db: any): Promise<void> {
  await db`CREATE TABLE IF NOT EXISTS landing_bulletins(id BIGSERIAL PRIMARY KEY, headline TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', image_key TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
}

export function cleanBulletinInput(data: any): { headline: string; body: string; imageKey: string } | null {
  const headline = typeof data?.headline === "string" ? data.headline.trim() : "";
  const body = typeof data?.body === "string" ? data.body.trim() : "";
  const imageKey = typeof data?.imageKey === "string" ? data.imageKey.trim() : "";
  if (!headline || headline.length > 140 || body.length > 600) return null;
  // Only bulletin uploads (or no picture at all) — never an arbitrary key.
  if (imageKey && !/^projects\/bulletins\/[^/]+$/.test(imageKey)) return null;
  return { headline, body, imageKey };
}

function toBulletin(row: any): Bulletin {
  return {
    id: Number(row.id),
    headline: String(row.headline || ""),
    body: String(row.body || ""),
    imageKey: String(row.image_key || ""),
    createdBy: String(row.created_by || ""),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  };
}

export async function listBulletins(db: any): Promise<Bulletin[]> {
  await ensureBulletinSchema(db);
  const rows = await db`SELECT id,headline,body,image_key,created_by,created_at FROM landing_bulletins ORDER BY id DESC LIMIT 50`;
  return (rows || []).map(toBulletin);
}

export async function createBulletin(db: any, input: { headline: string; body: string; imageKey: string }, createdBy: string): Promise<Bulletin> {
  await ensureBulletinSchema(db);
  const rows = await db`INSERT INTO landing_bulletins(headline,body,image_key,created_by) VALUES(${input.headline},${input.body},${input.imageKey},${createdBy}) RETURNING id,headline,body,image_key,created_by,created_at`;
  return toBulletin(rows[0]);
}

export async function deleteBulletin(db: any, id: number): Promise<boolean> {
  await ensureBulletinSchema(db);
  const rows = await db`DELETE FROM landing_bulletins WHERE id=${id} RETURNING id`;
  return (rows || []).length > 0;
}

/** True when the key belongs to a live bulletin (the image gate). */
export async function bulletinImageInUse(db: any, key: string): Promise<boolean> {
  await ensureBulletinSchema(db);
  const rows = await db`SELECT id FROM landing_bulletins WHERE image_key=${key} LIMIT 1`;
  return (rows || []).length > 0;
}
