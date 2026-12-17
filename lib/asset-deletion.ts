import type { Project, ProjectAsset } from "./project";
import { removeAssetFromPools } from "./asset-pools";

/**
 * Deleting a Library asset, by the exact copy — not by its file.
 *
 * A project asset has no id of its own: everywhere else in the site an
 * asset is named by `storageKey || name`, so two copies of the same
 * file (same key, same name) are indistinguishable by key alone. The
 * old delete path matched by key, so asking to delete the second copy
 * removed the FIRST copy instead — the one the question-card frame
 * points at — and then deleted the shared storage file underneath the
 * copy that was left standing, and stripped the key from every pool
 * even though a copy still belonged there. Nothing about the delete
 * below keys off the file: the caller names the copy by its index in
 * project.assets, and the shared file and the pool memberships survive
 * exactly as long as any copy does.
 */
export function assetKey(asset: ProjectAsset): string {
  return asset.storageKey || asset.name;
}

/**
 * Which copy of its file an asset is: how many earlier assets in the
 * list share its key (0 for the first copy, 1 for the duplicate).
 * Selection and deletion carry (key, occurrence) together so the
 * second copy can be picked, shown and deleted without ever touching
 * the first.
 */
export function assetOccurrence(assets: ProjectAsset[], index: number): number {
  if (index < 0 || index >= assets.length) return 0;
  const key = assetKey(assets[index]);
  let occurrence = 0;
  for (let i = 0; i < index; i++) {
    if (assetKey(assets[i]) === key) occurrence++;
  }
  return occurrence;
}

/**
 * The index of the nth copy (0-based) of a key in the list, or -1 when
 * there is no such copy. Falls back to the first copy when the key
 * exists but the requested copy does not (a stale occurrence after
 * another flow removed a copy) — selection never lands on nothing
 * while a copy of the file is still there.
 */
export function resolveAssetIndex(assets: ProjectAsset[], key: string | null, occurrence = 0): number {
  if (!key) return -1;
  let seen = -1;
  for (let i = 0; i < assets.length; i++) {
    if (assetKey(assets[i]) === key) {
      seen++;
      if (seen === occurrence) return i;
    }
  }
  return seen >= 0 ? assets.findIndex(asset => assetKey(asset) === key) : -1;
}

export type AssetDeletion = {
  /** The project with exactly that one copy removed. */
  project: Project;
  /**
   * The storage file to delete after the save lands — set only when
   * no copy of the file remains in the project. Null when another
   * copy still references the file: deleting the file then would
   * break the copy that is still standing.
   */
  deleteStorageKey: string | null;
  /** The key of the copy that was removed. */
  deletedKey: string;
};

/**
 * Remove one copy of an asset from a project. The copy is named by
 * its index, so deleting the second copy of a file leaves the first
 * copy — and everything that points at it — exactly where it was:
 * its pool memberships stay, and the question-card frame (or any
 * other tool reference keyed on the file) keeps resolving to the
 * copy that is left. The key leaves the pools, and the storage file
 * is released, only when the last copy goes.
 */
export function deleteLibraryAsset(project: Project, index: number): AssetDeletion {
  const assets = project.assets || [];
  if (index < 0 || index >= assets.length) throw new Error("That asset is no longer in the project.");
  const deleted = assets[index];
  const key = assetKey(deleted);
  const remaining = assets.filter((_, i) => i !== index);
  const keySurvives = remaining.some(asset => assetKey(asset) === key);
  return {
    project: {
      ...project,
      assets: remaining,
      assetPools: keySurvives ? (project.assetPools || []) : removeAssetFromPools(project.assetPools || [], key),
      updatedAt: "just now",
    },
    deleteStorageKey: !keySurvives && deleted.storageKey ? deleted.storageKey : null,
    deletedKey: key,
  };
}
