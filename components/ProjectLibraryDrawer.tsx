"use client";

import { useMemo, useState } from "react";
import type { Project, ProjectAsset } from "../lib/project";
import { assetCategory, categoryMatchesFilter, mediaFolders } from "../lib/asset-folders";
import { assetOccurrence, resolveAssetIndex } from "../lib/asset-deletion";
import { isImage, isVideo } from "../lib/workshop-libraries";
import { realProjectTools, toolHasRealContent } from "../lib/tool-content";
import { questionCardFrameTargets } from "../lib/question-cards";
import AssetFolders from "./AssetFolders";
import AssetThumbnail from "./AssetThumbnail";
import AssetDetailsDialog from "./AssetDetailsDialog";
import AssetDetailsContent from "./AssetDetailsContent";
import { BoardSurface } from "./BoardDesigner";
import BuildOverlayPreview from "./BuildOverlayPreview";

/**
 * The project's full Library as a drawer over any area — Imagine and
 * Create, Set the Stage, Showtime!, and StageReview — opened from the
 * Library button in the project toolbar (library unification,
 * 2026-12-12). One organized place for everything in the project:
 * media by kind with counts, asset pools, recently added, tools/cards,
 * and scenes. It never moves the creator out of where they were: the
 * drawer closes back onto the same area.
 *
 * Finding only — the drawer stages nothing by itself. In Set the
 * Stage an image or video can be placed from here (background or
 * layer); anything else is staged through Jewel, as before. It
 * carries NO upload door: uploads live in Imagine and Create, and
 * Set the Stage carries no upload at all (owner ruling, 2026-11-12).
 *
 * Opening an asset (Jessica, 2026-12-17): clicking an asset — its
 * picture or its name — or its View button opens the asset details
 * box right here in the drawer, in any area. The box used to live
 * only in the workshop panel, which does not render on the step the
 * old View button navigated to, so View closed the drawer and opened
 * nothing. The drawer now shows the details itself and never
 * navigates away to open one.
 */
export default function ProjectLibraryDrawer({ project, area, onClose, onPlaceAsset, onUseAsCardBackground, onOpenWorkshopSection, onEditAsset, onMakeVariation, onRenameAsset, onDeleteAsset, onPoolsChange, onPersist }: {
  project: Project;
  /** 0 Imagine and Create, 1 Set the Stage, 2 Showtime! */
  area: 0 | 1 | 2;
  onClose: () => void;
  /** Place an image/video on the overlay (Set the Stage only). */
  onPlaceAsset: (asset: ProjectAsset, role: "background" | "layer") => void;
  /** Set an image as the background of every question card in the
   *  project (the question-card frame, Jessica 2026-12-17). Returns
   *  how many card tools were updated. */
  onUseAsCardBackground: (asset: ProjectAsset) => number;
  /** Open the workshop at a section (1 tools, 2 scenes). */
  onOpenWorkshopSection: (section: 1 | 2) => void;
  /** Open the media editor for the asset at this index (closes the drawer so the editor is visible). */
  onEditAsset: (index: number) => void;
  /** Make a variation of this asset. */
  onMakeVariation: (asset: ProjectAsset) => void;
  /** Rename the asset at this index. */
  onRenameAsset: (index: number, name: string) => void;
  /** Delete this asset (opens the confirm). */
  onDeleteAsset: (asset: ProjectAsset, index?: number) => void;
  /** Save the changed asset pools. */
  onPoolsChange: (pools: NonNullable<Project["assetPools"]>) => void;
  /** Save the changed project (playback options in the details box). */
  onPersist: (project: Project) => void;
  /** Retained for the page's call signature; the drawer offers no
   * staging move — Library actions only (Jessica, 2026-12-12/13).
   * Staging belongs in Set the Stage, reached from the stage tabs. */
  onGoToStage: () => void;
}) {
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState("all");
  const [showAllRecent, setShowAllRecent] = useState(false);
  const [notice, setNotice] = useState("");
  // The asset whose details box is open in this drawer (Jessica,
  // 2026-12-17). Derived from the live project each render, so a
  // deleted asset closes its own box instead of showing stale data.
  const [viewAssetKey, setViewAssetKey] = useState<string | null>(null);
  // Which copy of the viewed file is open (Delete fix, 2026-12-17): two
  // copies share a key, so the key alone would always open — and delete
  // — the first copy. The occurrence names the exact copy.
  const [viewAssetOccurrence, setViewAssetOccurrence] = useState(0);
  const assets = project.assets || [];
  const viewAssetIndex = viewAssetKey ? resolveAssetIndex(assets, viewAssetKey, viewAssetOccurrence) : -1;
  const viewAsset = viewAssetIndex >= 0 ? assets[viewAssetIndex] : null;
  // Open a tile's details box in this drawer, naming the exact copy.
  const openViewAsset = (asset: ProjectAsset) => {
    const absoluteIndex = assets.indexOf(asset);
    setViewAssetKey(asset.storageKey || asset.name);
    setViewAssetOccurrence(assetOccurrence(assets, absoluteIndex));
  };
  const closeViewAsset = () => { setViewAssetKey(null); setViewAssetOccurrence(0); };
  // Library rule (Jessica, 2026-12-12, hard rule): only real things.
  // Tools: only tools designed and made for this game, with their real
  // contents — never blank templates. Pools: only pools holding files.
  // Scenes: only scenes with clips. Empty sections show one quiet line.
  const pools = (project.assetPools || []).filter(pool => (pool.assetKeys || []).length > 0);
  // Same youtube exclusion as the workshop panel: a YouTube entry is a
  // link, not a designed tool, and the two lists must agree on the count
  // (Music Showdown's "Music Video Screen" YouTube entry showed 18 here
  // vs 17 in the panel until this matched).
  const tools = realProjectTools(project).filter(tool => tool.type !== "youtube");
  const hiddenToolCount = (project.gameTools || []).filter(tool => tool.type !== "youtube" && !toolHasRealContent(project, tool)).length;
  const scenes = (project.compositions || []).filter(scene => (scene.clips || []).length > 0);
  const filtered = useMemo(() => assets.filter(asset => {
    if (!categoryMatchesFilter(assetCategory(asset), kindFilter)) return false;
    const query = search.trim().toLowerCase();
    return !query || asset.name.toLowerCase().includes(query);
  }), [assets, kindFilter, search]);
  const recent = showAllRecent ? [...assets].reverse() : [...assets].slice(-6).reverse();
  const kindLabel = (kind: string) => kind === "sfx" ? "Sound effect" : kind === "other" ? "Other" : kind[0].toUpperCase() + kind.slice(1);
  const place = (asset: ProjectAsset, role: "background" | "layer") => {
    onPlaceAsset(asset, role);
    setNotice(role === "background" ? `${asset.name} is the draft background.` : `${asset.name} is an image layer over your draft background.`);
  };
  // Card tools that can take a frame background (the question-card
  // frame, Jessica 2026-12-17): the button only appears when there is
  // a question card to put the frame on.
  const cardTools = questionCardFrameTargets(project);
  const useAsCardBackground = (asset: ProjectAsset) => {
    const count = onUseAsCardBackground(asset);
    setNotice(count > 0 ? `${asset.name} is the background for your question cards.` : `No question card in this project yet — the frame was not applied.`);
  };
  const cardBackgroundButton = (asset: ProjectAsset) => (area === 0 || area === 1) && isImage(asset) && cardTools.length > 0
    ? <button type="button" className="build-btn" onClick={() => useAsCardBackground(asset)}>Use as question card background</button>
    : null;
  // One tile for every asset, in Recently added and in Media by kind.
  // Clicking the asset itself (picture or name) opens its details box
  // right here in the drawer, in any area (Jessica, 2026-12-17) — the
  // picture used to do nothing, and only the small View button opened
  // anything. Images and videos in Set the Stage also get an explicit
  // View button, so a creator can just look at one without placing it.
  const assetTile = (asset: ProjectAsset) => {
    const key = asset.storageKey || asset.name;
    const kind = assetCategory(asset);
    // The same object references live in project.assets, so indexOf
    // names the exact copy — the duplicate is not the first copy
    // wearing the same key (Delete fix, 2026-12-17).
    const absoluteIndex = assets.indexOf(asset);
    return (
      <div key={`${key}:${absoluteIndex}`} className="library-drawer-asset">
        <button type="button" className="library-drawer-asset-open" onClick={() => openViewAsset(asset)} aria-label={`View ${asset.name}`}>
          <AssetThumbnail asset={asset} kind={kind} />
          <span className="workshop-asset-name">{asset.name}</span>
          <small>{kindLabel(kind)}</small>
        </button>
        {area === 1 && (isImage(asset) || isVideo(asset))
          ? <><button type="button" className="build-btn" onClick={() => place(asset, "background")}>Set as background</button><button type="button" className="build-btn" onClick={() => place(asset, "layer")}>Add as layer</button>{cardBackgroundButton(asset)}<button type="button" className="build-btn" onClick={() => openViewAsset(asset)}>View</button></>
          : area === 1
            ? <small>Ask Jewel to place this one on your stage.</small>
            : <><button type="button" className="build-btn" onClick={() => openViewAsset(asset)}>View</button>{cardBackgroundButton(asset)}</>}
      </div>
    );
  };
  return (
    <div className="library-drawer-backdrop" onClick={onClose}>
      <section className="library-drawer" role="dialog" aria-modal="true" aria-label={`Library — ${project.name}`} onClick={event => event.stopPropagation()}>
        <header className="library-drawer-head">
          <div>
            <h2>Library — {project.name}</h2>
            <p>{assets.length} media · {pools.length} pools · {tools.length} tools · {scenes.length} scenes</p>
          </div>
          <button type="button" className="build-btn" onClick={onClose}>Close</button>
        </header>
        <p className="library-drawer-note">Everything you have made and uploaded for this project, in one place. <a href={`/assets?project=${encodeURIComponent(project.id)}`}>Open the full Asset Library</a></p>
        {notice && <p className="library-drawer-note" role="status">{notice}</p>}
        <div className="library-drawer-search">
          <label>Search your library <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by name" aria-label="Search your library by name" /></label>
          <label>Kind <select value={kindFilter} onChange={event => setKindFilter(event.target.value)} aria-label="Filter by kind">
            <option value="all">All kinds</option>
            {mediaFolders.map(folder => <option key={folder.kind} value={folder.kind}>{folder.label}</option>)}
          </select></label>
        </div>
        {search.trim() === "" && kindFilter === "all" && assets.length > 0 && <section aria-label="Recently added">
          <h3>Recently added</h3>
          <div className="workshop-assets-grid">
            {recent.map(asset => assetTile(asset))}
          </div>
          {assets.length > 6 && <button type="button" className="build-btn" onClick={() => setShowAllRecent(value => !value)}>{showAllRecent ? "Show less" : `Show all ${assets.length} in Recently added`}</button>}
        </section>}
        <section aria-label="Media by kind">
          <h3>Media</h3>
          {filtered.length === 0
            ? <p>{assets.length === 0 ? "Nothing in your library yet — upload or ask Jewel to make something in Imagine and Create." : "Nothing in your library matches that search."}</p>
            : <AssetFolders assets={filtered} scope={`drawer:${project.id}`} defaultOpenFolders searchKey={search.trim()} selectedAssetKey={null} renderAsset={asset => assetTile(asset)} />}
        </section>
        <section aria-label="Asset pools">
          <h3>Asset pools ({pools.length})</h3>
          {pools.length === 0
            ? <p>No pools yet — a pool is a named group of files your game controls can draw from.</p>
            : <ul>{pools.map(pool => <li key={pool.id}>{pool.name} · {pool.assetKeys.length} {pool.assetKeys.length === 1 ? "file" : "files"}</li>)}</ul>}
        </section>
        <section aria-label="Tools and cards">
          <h3>Tools &amp; cards ({tools.length})</h3>
          {hiddenToolCount > 0 && <p className="library-drawer-note">{hiddenToolCount} {hiddenToolCount === 1 ? "tool" : "tools"} with nothing in {hiddenToolCount === 1 ? "it" : "them"} yet {hiddenToolCount === 1 ? "is" : "are"} not listed here.</p>}
          {tools.length === 0
            ? <p>No tools made for this game yet.</p>
            : <ul>{tools.map(tool => <li key={tool.id}>{tool.name || tool.type} · {tool.type}{tool.enabled ? "" : " · off"}
              {/* A letter board shows how it will look before staging
              (Jessica, 2026-12-13): the board is the game's background,
              so the Library shows its tiles, category, colours and
              shape here — a still picture of how it will appear — so
              the creator can see it and say yes or no to how it looks
              well before it ever goes on the screen. */}
              {tool.type === "blank-board" && <div className="library-board-preview" style={{position:"relative",width:"100%",aspectRatio:"16/9",overflow:"hidden",borderRadius:8,marginTop:8,background:"#0d1b2e"}}>
                <BuildOverlayPreview>
                  <section style={{position:"absolute",inset:0,zIndex:5}}><BoardSurface tool={tool} project={project} /></section>
                </BuildOverlayPreview>
              </div>}
            </li>)}</ul>}
          <button type="button" className="build-btn" onClick={() => onOpenWorkshopSection(1)}>Open tools in Imagine and Create</button>
        </section>
        <section aria-label="Scenes">
          <h3>Scenes ({scenes.length})</h3>
          {scenes.length === 0
            ? <p>No scenes yet.</p>
            : <ul>{scenes.map(scene => <li key={scene.id}>{scene.name} · {scene.clips.length} {scene.clips.length === 1 ? "clip" : "clips"}</li>)}</ul>}
          <button type="button" className="build-btn" onClick={() => onOpenWorkshopSection(2)}>Open scenes in Imagine and Create</button>
        </section>
        {viewAsset && <AssetDetailsDialog key={`${viewAsset.storageKey || viewAsset.name}:${viewAssetIndex}`} label={`Actions for ${viewAsset.name}`} onClose={closeViewAsset}>
          <AssetDetailsContent project={project} asset={viewAsset} assetIndex={viewAssetIndex} status={notice}
            onClose={closeViewAsset}
            onEdit={() => { closeViewAsset(); onEditAsset(viewAssetIndex); }}
            onMakeVariation={(asset) => { closeViewAsset(); onMakeVariation(asset); }}
            onRename={onRenameAsset}
            onDelete={(asset) => onDeleteAsset(asset, viewAssetIndex)}
            onPoolsChange={onPoolsChange}
            onPersist={onPersist} />
        </AssetDetailsDialog>}
      </section>
    </div>
  );
}
