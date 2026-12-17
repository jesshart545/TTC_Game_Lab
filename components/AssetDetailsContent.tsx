"use client";

import { useState } from "react";
import type { Project, ProjectAsset } from "../lib/project";
import { assetCategory } from "../lib/asset-folders";
import { assetPlaced } from "../lib/asset-filing";
import { assetDownloadHref, assetFileName, downloadAssetToDevice } from "../lib/download-asset";
import { isAudio, isImage, isVideo } from "../lib/workshop-libraries";
import AssetThumbnail from "./AssetThumbnail";
import AssetPoolAssignment from "./AssetPoolAssignment";

/**
 * The asset details box — what a creator sees when they open one
 * library asset to look at it: its picture, name, where it lives,
 * which pools it is in, and its actions (download, edit, variation,
 * rename, playback, delete).
 *
 * One shared copy, used by the workshop library AND by the Library
 * drawer (Jessica, 2026-12-17 — clicking a Library asset, or its
 * View button, must open this box right where the creator is, in any
 * area; it used to live only in the workshop panel, which does not
 * render on the step the old View button navigated to, so View closed
 * the drawer and opened nothing). The caller owns closing: onClose
 * closes this box; onEdit / onMakeVariation close it too and then do
 * their thing (the drawer also closes itself for Edit, so the media
 * editor underneath is visible).
 */
export default function AssetDetailsContent({ project, asset, assetIndex, status = "", onClose, onEdit, onMakeVariation, onRename, onDelete, onPoolsChange, onPersist }: {
  project: Project;
  asset: ProjectAsset;
  assetIndex: number;
  /** Status line shown under the pools (the page's save status in the workshop; the drawer's notice in the Library). */
  status?: string;
  /** Close the details box. */
  onClose: () => void;
  /** Open the media editor for this asset. */
  onEdit: () => void;
  /** Make a variation of this asset. */
  onMakeVariation: (asset: ProjectAsset) => void;
  /** Rename the asset at this index. */
  onRename: (index: number, name: string) => void;
  /** Delete this asset (opens the confirm). */
  onDelete: (asset: ProjectAsset) => void;
  /** Save the changed asset pools. */
  onPoolsChange: (pools: NonNullable<Project["assetPools"]>) => void;
  /** Save the changed project (playback options). */
  onPersist: (project: Project) => void;
}) {
  const [renameDraft, setRenameDraft] = useState<string | null>(null);
  const [downloadNote, setDownloadNote] = useState("");
  async function downloadSelectedAsset() {
    setDownloadNote("");
    const ok = await downloadAssetToDevice(asset);
    if (!ok) setDownloadNote("The download could not be completed. Please try again.");
  }
  return (
    <section className="asset-detail-panel">
      <header><AssetThumbnail key={asset.url || asset.name} asset={asset} kind={assetCategory(asset)} /><div><h3>{asset.name}</h3><p>{asset.type} · {assetPlaced(asset) ? "On the overlay" : asset.inProject ? "Saved in your project" : "In your library"}</p></div><button type="button" className="asset-detail-close" aria-label="Close asset details" onClick={onClose}>×</button></header>
      <AssetPoolAssignment key={asset.storageKey || asset.name} asset={asset} pools={project.assetPools || []} onChange={onPoolsChange} />
      <p role="status">{status}</p>
      <div className="asset-detail-actions">
        {assetDownloadHref(asset) ? <a className="build-btn asset-download-link" href={assetDownloadHref(asset) ?? undefined} download={assetFileName(asset)}>Download to your device</a> : (asset.url || asset.storageKey) && <button type="button" className="build-btn" onClick={() => void downloadSelectedAsset()}>Download to your device</button>}
        {(isImage(asset) || isVideo(asset) || isAudio(asset)) && <button type="button" className="outline-btn" onClick={onEdit}>Edit {isImage(asset) ? "image" : isVideo(asset) ? "video" : "audio"}</button>}
        {asset.generation?.prompt && <p className="asset-dialog-prompt"><small>Generated from: “{asset.generation.prompt}”{asset.generation.voice ? ` · Voice: ${asset.generation.voice}` : ""}</small></p>}
        {asset.generation && <button type="button" className="outline-btn" onClick={() => onMakeVariation(asset)}>Make a variation</button>}
        {renameDraft === null ? <button type="button" className="outline-btn" onClick={() => setRenameDraft(asset.name)}>Rename</button> : <span className="asset-rename-row"><input aria-label="New asset name" value={renameDraft} onChange={e => setRenameDraft(e.target.value)} /><button type="button" className="build-btn" onClick={() => { onRename(assetIndex, renameDraft); setRenameDraft(null); }}>Save name</button><button type="button" className="outline-btn" onClick={() => setRenameDraft(null)}>Cancel</button></span>}
      </div>
      {downloadNote && <p role="status">{downloadNote}</p>}
      {isAudio(asset) && asset.url && <audio controls src={asset.url} style={{ width: "100%" }} aria-label={`Play ${asset.name}`} />}
      {(isVideo(asset) || isAudio(asset)) && <details className="asset-playback-options"><summary>Playback options</summary><label>Repeat this media<input type="checkbox" checked={asset.edits?.loop ?? isVideo(asset)} onChange={event => onPersist({ ...project, assets: project.assets.map((item, index) => index === assetIndex ? { ...item, edits: { ...item.edits, loop: event.target.checked } } : item) })} /></label><label>Play sound<input type="checkbox" checked={asset.edits?.sound ?? isAudio(asset)} onChange={event => onPersist({ ...project, assets: project.assets.map((item, index) => index === assetIndex ? { ...item, edits: { ...item.edits, sound: event.target.checked } } : item) })} /></label><label>Volume <span>{asset.edits?.volume ?? 80}%</span><input type="range" min="0" max="100" value={asset.edits?.volume ?? 80} onChange={event => onPersist({ ...project, assets: project.assets.map((item, index) => index === assetIndex ? { ...item, edits: { ...item.edits, volume: +event.target.value } } : item) })} /></label></details>}
      <button type="button" className="danger-btn asset-detail-delete" onClick={() => onDelete(asset)}>Delete asset</button>
    </section>
  );
}
