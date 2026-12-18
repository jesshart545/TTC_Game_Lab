// Which snapshot assets reach the published dashboard and overlay.
//
// The published route (app/api/published/[slug]) serves the stored
// publishedSnapshot, not the draft: it keeps an asset when the asset
// is filed/placed in the project, or when something the snapshot
// serves references it. The reference check used to test only
// `asset.storageKey || asset.name` — one string, storageKey first —
// so a clip whose pad holds its bare file name (or whose storage
// key carries a uuid prefix) was dropped even though the snapshot
// names it, and the dashboard showed "Missing sound" while the
// overlay engine found no audio element to play. The Yippee Ki Yay
// failure (2026-12-17): the published snapshot's sound-board pads
// held bare file names (`segment-01.mp3`) while the clips' storage
// keys were uuid-prefixed paths, so the route served no mp3 at all.
//
// An asset is referenced when any of its identities appears in the
// snapshot's served JSON: its full storage key, its display name,
// or the original file name its storage key was minted from
// (uploads keep the original name after a uuid prefix).

import type { ProjectAsset } from './project';

/** The original file name a storage key was minted from: the
 *  basename with a leading uuid prefix stripped, or the basename
 *  itself when there is no uuid prefix. Returns "" without a key. */
export function originalFileName(storageKey?: string): string {
  if (!storageKey) return '';
  const base = storageKey.slice(storageKey.lastIndexOf('/') + 1);
  return base.replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/, '');
}

/** True when the served snapshot JSON names this asset by any of
 *  its identities. Substring matching, the same looseness the route
 *  already used — a false positive only serves one more of the
 *  project's own assets, never anything from another project. */
export function assetIsReferenced(referenced: string, asset: ProjectAsset): boolean {
  if (asset.storageKey && referenced.includes(asset.storageKey)) return true;
  if (asset.name && referenced.includes(asset.name)) return true;
  const original = originalFileName(asset.storageKey);
  if (original && referenced.includes(original)) return true;
  return false;
}

/** True when this asset is served with a published snapshot: filed
 *  or placed in the project, or referenced by something the snapshot
 *  serves (a sound-board pad, a deck track, a composition clip, a
 *  control). */
export function assetIsPublished(referenced: string, asset: ProjectAsset): boolean {
  return Boolean(asset.inProject || asset.inOverlayBuild) || assetIsReferenced(referenced, asset);
}
