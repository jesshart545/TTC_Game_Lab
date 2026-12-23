import { NextResponse } from "next/server";
import { getDb } from "../../../../lib/db";
import { getAssetUrl } from "../../../../lib/object-storage";
import { assetIsPublished } from "../../../../lib/published-assets";
import type { Project } from "../../../../lib/project";
import { convertPrizeWheelTools } from "../../../../lib/game-tools";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const db = getDb();
  if (!db) return NextResponse.json({ error: "Published project unavailable." }, { status: 503 });
  await db`ALTER TABLE projects ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`;
  // A trashed project is unpublished while it sits in Trash; restoring it
  // from Trash brings the published page back.
  const rows = await db`SELECT data FROM projects WHERE slug = ${slug} AND deleted_at IS NULL LIMIT 1`;
  const storedSnapshot = (rows[0]?.data as Project | undefined)?.publishedSnapshot;
  if (!storedSnapshot) return NextResponse.json({ error: "Project not published." }, { status: 404 });
  // A snapshot saved before the second wheel's removal can still
  // hold one: it serves as the selector wheel it converts to
  // (lib/game-tools convertPrizeWheelTools), never as a dead tool.
  const snapshot = convertPrizeWheelTools(storedSnapshot as Project);
  const gameTools = (snapshot.gameTools || []).filter(tool => tool.enabled && (tool.inToolbox || tool.inOverlayBuild));
  const compositions = (snapshot.compositions || []).filter(comp => comp.inProject);
  const referenced = JSON.stringify({ gameTools, compositions, controls: snapshot.controls });
  // An asset reaches the published page when it is filed/placed or
  // when something the snapshot serves references it — by storage
  // key, by display name, or by the original file name its storage
  // key was minted from. Checking only `storageKey || name` dropped
  // sound-board clips whose pads held a bare file name (Yippee Ki
  // Yay, 2026-12-17: every pad read "Missing sound" and the overlay
  // played nothing), so the reference check tests every identity.
  const assets = await Promise.all((snapshot.assets || []).filter(asset => assetIsPublished(referenced, asset)).map(async asset => ({
    ...asset, url: asset.storageKey?.startsWith("projects/") ? await getAssetUrl(asset.storageKey) : asset.url,
  })));
  const project = {
    id: snapshot.id, name: snapshot.name, slug: snapshot.slug, description: snapshot.description,
    status: "Published", theme: snapshot.theme, updatedAt: snapshot.updatedAt,
    prompt: "", messages: [], controls: snapshot.controls, overlay: snapshot.overlay,
    wheel: snapshot.wheel, gameTools, compositions, assets,
    // Asset pools (Jessica, 2026-12-22): the Would You Rather image
    // picker resolves its pictures through its pool
    // (lib/card-lists pickerCards reads project.assetPools), and the
    // DJ deck resolves pool tracks the same way — without the pools
    // the published dashboard showed "0 unused images remain" and
    // no "Choose Would You Rather" button, while staging (which
    // reads the draft, pools included) showed 24. The pools carry
    // only ids, names and asset keys for assets already served, so
    // nothing host-only leaks by including them.
    assetPools: snapshot.assetPools,
  };
  return NextResponse.json({ project }, { headers: { "Cache-Control": "no-store" } });
}
