/**
 * Landing bulletins (Jessica, 2026-11-30): short notices the site
 * owner posts from her own account, shown to every signed-in user on
 * the Home page. Posting, adjusting, and deleting are gated to the
 * owner account alone (lib/site-owner) at the API; this module is
 * storage + the shared shape.
 *
 * Appearance (Jessica, 2026-12-12): a bulletin is adjusted by how it
 * should appear on the page, not just what it says — layout,
 * placement on Home, size, picture position/fit, text alignment,
 * accent color, and whether the headline/message show at all (so a
 * picture flyer can stand alone). Every field defaults to the
 * original card look, so bulletins posted before appearance controls
 * existed keep showing exactly as they always have.
 *
 * The optional picture is an uploaded image stored through the site's
 * existing asset upload (POST /api/assets, projectId "bulletins");
 * the bulletin keeps the asset's storage key and the picture is
 * streamed back through /api/bulletins/image, which mints a fresh
 * signed URL per view — so a bulletin never goes stale the way a
 * copied 7-day signed URL would.
 */
export const BULLETIN_LAYOUTS = ["card", "banner", "feature", "compact"] as const;
export const BULLETIN_PLACEMENTS = ["top", "announcements", "lower"] as const;
export const BULLETIN_SIZES = ["compact", "standard", "large"] as const;
export const BULLETIN_PICTURE_POSITIONS = ["top", "left", "right", "behind"] as const;
export const BULLETIN_PICTURE_FITS = ["fill", "whole"] as const;
export const BULLETIN_TEXT_ALIGNS = ["left", "center"] as const;
export const BULLETIN_ACCENTS = ["purple", "cyan", "gold", "pink"] as const;

export type BulletinLayout = (typeof BULLETIN_LAYOUTS)[number];
export type BulletinPlacement = (typeof BULLETIN_PLACEMENTS)[number];
export type BulletinSize = (typeof BULLETIN_SIZES)[number];
export type BulletinPicturePosition = (typeof BULLETIN_PICTURE_POSITIONS)[number];
export type BulletinPictureFit = (typeof BULLETIN_PICTURE_FITS)[number];
export type BulletinTextAlign = (typeof BULLETIN_TEXT_ALIGNS)[number];
export type BulletinAccent = (typeof BULLETIN_ACCENTS)[number];

export type BulletinAppearance = {
  layout: BulletinLayout;
  placement: BulletinPlacement;
  size: BulletinSize;
  picturePosition: BulletinPicturePosition;
  pictureFit: BulletinPictureFit;
  textAlign: BulletinTextAlign;
  accent: BulletinAccent;
  showHeadline: boolean;
  showBody: boolean;
};

/** The original look: every pre-appearance bulletin renders this way. */
export const DEFAULT_BULLETIN_APPEARANCE: BulletinAppearance = {
  layout: "card",
  placement: "announcements",
  size: "standard",
  picturePosition: "top",
  pictureFit: "fill",
  textAlign: "left",
  accent: "purple",
  showHeadline: true,
  showBody: true,
};

export type Bulletin = {
  id: number;
  headline: string;
  body: string;
  imageKey: string;
  createdBy: string;
  createdAt: string | null;
} & BulletinAppearance;

export type BulletinInput = {
  headline: string;
  body: string;
  imageKey: string;
} & BulletinAppearance;

export async function ensureBulletinSchema(db: any): Promise<void> {
  await db`CREATE TABLE IF NOT EXISTS landing_bulletins(id BIGSERIAL PRIMARY KEY, headline TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', image_key TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  // Appearance columns (2026-12-12), added lazily with the original
  // look as the default — existing rows keep their exact appearance
  // and no manual migration step is ever needed.
  await db`ALTER TABLE landing_bulletins ADD COLUMN IF NOT EXISTS layout TEXT NOT NULL DEFAULT 'card'`;
  await db`ALTER TABLE landing_bulletins ADD COLUMN IF NOT EXISTS placement TEXT NOT NULL DEFAULT 'announcements'`;
  await db`ALTER TABLE landing_bulletins ADD COLUMN IF NOT EXISTS size TEXT NOT NULL DEFAULT 'standard'`;
  await db`ALTER TABLE landing_bulletins ADD COLUMN IF NOT EXISTS picture_position TEXT NOT NULL DEFAULT 'top'`;
  await db`ALTER TABLE landing_bulletins ADD COLUMN IF NOT EXISTS picture_fit TEXT NOT NULL DEFAULT 'fill'`;
  await db`ALTER TABLE landing_bulletins ADD COLUMN IF NOT EXISTS text_align TEXT NOT NULL DEFAULT 'left'`;
  await db`ALTER TABLE landing_bulletins ADD COLUMN IF NOT EXISTS accent TEXT NOT NULL DEFAULT 'purple'`;
  await db`ALTER TABLE landing_bulletins ADD COLUMN IF NOT EXISTS show_headline BOOLEAN NOT NULL DEFAULT TRUE`;
  await db`ALTER TABLE landing_bulletins ADD COLUMN IF NOT EXISTS show_body BOOLEAN NOT NULL DEFAULT TRUE`;
}

function pick<T extends readonly string[]>(value: any, allowed: T, fallback: T[number]): T[number] | null {
  if (value === undefined || value === null || value === "") return fallback;
  return (allowed as readonly string[]).includes(value) ? value : null;
}

function pickFlag(value: any, fallback: boolean): boolean | null {
  if (value === undefined || value === null) return fallback;
  return typeof value === "boolean" ? value : null;
}

export function cleanBulletinInput(data: any): BulletinInput | null {
  const headline = typeof data?.headline === "string" ? data.headline.trim() : "";
  const body = typeof data?.body === "string" ? data.body.trim() : "";
  const imageKey = typeof data?.imageKey === "string" ? data.imageKey.trim() : "";
  if (!headline || headline.length > 140 || body.length > 600) return null;
  // Only bulletin uploads (or no picture at all) — never an arbitrary key.
  if (imageKey && !/^projects\/bulletins\/[^/]+$/.test(imageKey)) return null;

  const d = DEFAULT_BULLETIN_APPEARANCE;
  const layout = pick(data?.layout, BULLETIN_LAYOUTS, d.layout);
  const placement = pick(data?.placement, BULLETIN_PLACEMENTS, d.placement);
  const size = pick(data?.size, BULLETIN_SIZES, d.size);
  const picturePosition = pick(data?.picturePosition, BULLETIN_PICTURE_POSITIONS, d.picturePosition);
  const pictureFit = pick(data?.pictureFit, BULLETIN_PICTURE_FITS, d.pictureFit);
  const textAlign = pick(data?.textAlign, BULLETIN_TEXT_ALIGNS, d.textAlign);
  const accent = pick(data?.accent, BULLETIN_ACCENTS, d.accent);
  const showHeadline = pickFlag(data?.showHeadline, d.showHeadline);
  const showBody = pickFlag(data?.showBody, d.showBody);
  if (!layout || !placement || !size || !picturePosition || !pictureFit || !textAlign || !accent || showHeadline === null || showBody === null) return null;

  // Something must actually show on the page: the headline, the
  // message, or a picture. A bulletin with all three hidden/empty
  // would be an invisible box, so it cannot be saved.
  const somethingShows = showHeadline || (showBody && body.length > 0) || imageKey.length > 0;
  if (!somethingShows) return null;

  return { headline, body, imageKey, layout, placement, size, picturePosition, pictureFit, textAlign, accent, showHeadline, showBody };
}

function toBulletin(row: any): Bulletin {
  const d = DEFAULT_BULLETIN_APPEARANCE;
  return {
    id: Number(row.id),
    headline: String(row.headline || ""),
    body: String(row.body || ""),
    imageKey: String(row.image_key || ""),
    createdBy: String(row.created_by || ""),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
    layout: pick(row.layout, BULLETIN_LAYOUTS, d.layout) || d.layout,
    placement: pick(row.placement, BULLETIN_PLACEMENTS, d.placement) || d.placement,
    size: pick(row.size, BULLETIN_SIZES, d.size) || d.size,
    picturePosition: pick(row.picture_position, BULLETIN_PICTURE_POSITIONS, d.picturePosition) || d.picturePosition,
    pictureFit: pick(row.picture_fit, BULLETIN_PICTURE_FITS, d.pictureFit) || d.pictureFit,
    textAlign: pick(row.text_align, BULLETIN_TEXT_ALIGNS, d.textAlign) || d.textAlign,
    accent: pick(row.accent, BULLETIN_ACCENTS, d.accent) || d.accent,
    showHeadline: row.show_headline === undefined || row.show_headline === null ? d.showHeadline : row.show_headline === true,
    showBody: row.show_body === undefined || row.show_body === null ? d.showBody : row.show_body === true,
  };
}

export async function listBulletins(db: any): Promise<Bulletin[]> {
  await ensureBulletinSchema(db);
  const rows = await db`SELECT id,headline,body,image_key,created_by,created_at,layout,placement,size,picture_position,picture_fit,text_align,accent,show_headline,show_body FROM landing_bulletins ORDER BY id DESC LIMIT 50`;
  return (rows || []).map(toBulletin);
}

export async function createBulletin(db: any, input: BulletinInput, createdBy: string): Promise<Bulletin> {
  await ensureBulletinSchema(db);
  const rows = await db`INSERT INTO landing_bulletins(headline,body,image_key,layout,placement,size,picture_position,picture_fit,text_align,accent,show_headline,show_body,created_by) VALUES(${input.headline},${input.body},${input.imageKey},${input.layout},${input.placement},${input.size},${input.picturePosition},${input.pictureFit},${input.textAlign},${input.accent},${input.showHeadline},${input.showBody},${createdBy}) RETURNING id,headline,body,image_key,created_by,created_at,layout,placement,size,picture_position,picture_fit,text_align,accent,show_headline,show_body`;
  return toBulletin(rows[0]);
}

/** Adjust a live bulletin — words and appearance alike. Null when no such bulletin. */
export async function updateBulletin(db: any, id: number, input: BulletinInput): Promise<Bulletin | null> {
  await ensureBulletinSchema(db);
  const rows = await db`UPDATE landing_bulletins SET headline=${input.headline},body=${input.body},image_key=${input.imageKey},layout=${input.layout},placement=${input.placement},size=${input.size},picture_position=${input.picturePosition},picture_fit=${input.pictureFit},text_align=${input.textAlign},accent=${input.accent},show_headline=${input.showHeadline},show_body=${input.showBody} WHERE id=${id} RETURNING id,headline,body,image_key,created_by,created_at,layout,placement,size,picture_position,picture_fit,text_align,accent,show_headline,show_body`;
  return rows && rows.length ? toBulletin(rows[0]) : null;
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
