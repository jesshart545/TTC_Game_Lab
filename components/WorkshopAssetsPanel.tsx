"use client";

import { Dispatch, SetStateAction, useState } from "react";
import GameToolEditor from "./GameToolEditor";
import { isImage } from "../lib/workshop-libraries";
import { assetCategory } from "../lib/asset-folders";
import { assetPlaced } from "../lib/asset-filing";
import { assetDownloadHref, assetFileName, downloadAssetToDevice } from "../lib/download-asset";
import { savedListEntries } from "../lib/card-lists";
import type { Project, ProjectAsset, AssetPool, GameTool } from "../lib/project";
import { titleFromToolSave } from "../lib/project";
import Link from "next/link";
import CollapsibleFolder from "./CollapsibleFolder";
import { UPLOAD_CAPTION } from "../lib/upload-caption";
import AssetFolders from "./AssetFolders";
import AssetPoolManager from "./AssetPoolManager";
import AssetPoolAssignment from "./AssetPoolAssignment";
import AssetDetailsDialog from "./AssetDetailsDialog";
import AssetThumbnail from "./AssetThumbnail";
import { isAudio, isVideo } from "../lib/workshop-libraries";
import { TALK_TOOL_TYPES } from "../lib/talkshow-path";
import { characterRoster, removeCharacter } from "../lib/characters";
import { realProjectTools, toolHasRealContent } from "../lib/tool-content";

/**
 * The questions saved inside a trivia-list tool, shown in the item itself:
 * numbered question,
 * "✓ Verified" or "* Needs verification", the answer, and the category ·
 * source link when present — in a scrollable block.
 */
export function SavedTriviaQuestions({ questions }: { questions: any[] }) {
  if (!questions.length) return <p className="empty-note">No questions saved in this list yet.</p>;
  return <div style={{maxHeight:320,overflow:"auto"}}>{questions.map((q:any,i:number)=><div key={`${q.question}-${i}`} style={{padding:"8px 0",borderBottom:"1px solid rgba(255,255,255,.12)"}}><strong>{i+1}. {q.question}{q.verificationStatus==="needs-review" ? " * Needs verification" : " ✓ Verified"}</strong><div>Answer: {q.answer}</div>{(q.category||q.source||q.sourceUrl)&&<small>{q.category}{q.sourceUrl ? <>{q.category ? " · " : ""}<a href={q.sourceUrl} target="_blank" rel="noreferrer">{q.source || q.sourceUrl}</a></> : q.source ? `${q.category ? " · " : ""}${q.source}` : ""}</small>}</div>)}</div>;
}

export type WorkshopAssetsPanelProps = {
  workflowStep: number;
  workshopStep: number;
  project: Project;
  persist: (p: Project) => void;
  assetSearch: string;
  assetKindFilter: "all" | "image" | "video" | "audio" | "other";
  visibleAssets: ProjectAsset[];
  selectedAssetKey: string | null;
  setSelectedAssetKey: Dispatch<SetStateAction<string | null>>;
  selectedAsset: ProjectAsset | null;
  showBoardGuide: boolean;
  triviaTopics: string[];
  guideBoardId: string;
  activeTrivia: string | null;
  primaryWorkshopIntent: string;
  saveStatus: string;
  dashboardLinkStatus: string | null;
  privateDashboardUrl: string;
  projectUrl: string;
  chooseWorkflowStep: (step: number, substep?: number) => void;
  openNewList: () => void;
  copyDashboardLink: () => void;
  closeTriviaQuestion: () => void;
  placeSceneImage: (index: number, role: "background" | "layer") => void;
  saveAssetPools: (assetPools: any[]) => void;
  beginBlank: () => void;
  spinWheel: () => void;
  setBackgroundIntent: Dispatch<SetStateAction<boolean>>;
  setEditingComposition: (v: any) => void;
  setPositionAssetKey: Dispatch<SetStateAction<string | null>>;
  setSideBySideTesting: Dispatch<SetStateAction<boolean>>;
  setListEditorId: Dispatch<SetStateAction<string>>;
  setNewCardEditorId: Dispatch<SetStateAction<string>>;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  openWorkshopTool: (tool: "boards" | "tools") => void;
  onMakeVariation: (asset: ProjectAsset) => void;
  onRenameAsset: (index: number, name: string) => void;
  ccssEntitled: boolean;
  openCityCrimeScene: () => void;
  setShowBoardGuide: Dispatch<SetStateAction<boolean>>;
  setShowAssetComposer: Dispatch<SetStateAction<boolean>>;
  setAssetKindFilter: Dispatch<SetStateAction<"all" | "image" | "video" | "audio" | "other">>;
  setAssetSearch: Dispatch<SetStateAction<string>>;
  setAssetStatus: Dispatch<SetStateAction<string>>;
  setBoardDesignerId: Dispatch<SetStateAction<string>>;
  setEditingAssetIndex: Dispatch<SetStateAction<number | null>>;
  setGuideBoardId: Dispatch<SetStateAction<string>>;
  setTriviaTopics: Dispatch<SetStateAction<string[]>>;
  onDownloadTriviaPdf: (questions: any[]) => void;
  addGameTool: (type: any) => void;
  deleteComposition: (id: string) => void;
  handleDeleteAsset: (asset: ProjectAsset) => void;
  onDeleteTool: (tool: GameTool) => void;
  pushWorkspaceCreation: (tool: any) => void;
  revealTriviaAnswer: (ci: number, qi: number) => void;
  toggleAssetInProject: (index: number) => void;
  toggleComposition: (id: string) => void;
  triggerTriviaQuestion: (ci: number, qi: number) => void;
  updateWheelField: (field: "title" | "segments", value: string) => void;
  useImageAsBlankBoardBackground: (index: number) => void;
  addCompositionControl: (comp: any) => void;
  TRIVIA_CONFIG: any;
  triviaConfig: any;
  selectedAssetIndex: number;
  BackgroundDestination: any;
};

export default function WorkshopAssetsPanel(props: WorkshopAssetsPanelProps) {
  const {
    workflowStep, workshopStep, project, persist, assetSearch, assetKindFilter,
    visibleAssets, selectedAssetKey, setSelectedAssetKey, selectedAsset,
    showBoardGuide, triviaTopics, guideBoardId, activeTrivia,
    primaryWorkshopIntent, saveStatus, dashboardLinkStatus, privateDashboardUrl,
    projectUrl, chooseWorkflowStep, openNewList, copyDashboardLink,
    closeTriviaQuestion, placeSceneImage, saveAssetPools, beginBlank, spinWheel,
    setBackgroundIntent, setEditingComposition, setPositionAssetKey,
    setSideBySideTesting, setListEditorId, setNewCardEditorId,
    fileInputRef, openWorkshopTool, onMakeVariation, onRenameAsset, ccssEntitled, openCityCrimeScene, setShowBoardGuide, setShowAssetComposer,
    setAssetKindFilter, setAssetSearch, setAssetStatus, setBoardDesignerId,
    setEditingAssetIndex, setGuideBoardId,
    setTriviaTopics, onDownloadTriviaPdf, addGameTool,
    deleteComposition, handleDeleteAsset, onDeleteTool, pushWorkspaceCreation,
    revealTriviaAnswer, toggleAssetInProject, toggleComposition,
    triggerTriviaQuestion, updateWheelField, useImageAsBlankBoardBackground,
    addCompositionControl, TRIVIA_CONFIG, triviaConfig, selectedAssetIndex,
    BackgroundDestination,
  } = props;

  const [renameDraft, setRenameDraft] = useState<string | null>(null);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const roster = characterRoster(project);
  const selectedCharacter = roster.find(entry => entry.character.id === selectedCharacterId) || null;

  // Space purity (Jessica, 2026-11-03): a talk project's creation space
  // holds talk pieces only. Gameshow tools stay in the project's data —
  // they are simply never pictured or listed here.
  const isTalk = project.kind === "talk";
  // Library rule (Jessica, 2026-12-12, hard rule): Game tools lists
  // ONLY tools explicitly designed and made for this game, with their
  // real contents (lib/tool-content). Blank, unused tool templates are
  // never rows here — creating a new tool happens through Jewel /
  // creation, outside the library view. Tools with nothing in them
  // yet are counted, not listed, in one quiet line below.
  const visibleTools = realProjectTools(project).filter(tool => tool.type !== "youtube" && (!isTalk || TALK_TOOL_TYPES.includes(tool.type)));
  const hiddenToolCount = (project.gameTools || []).filter(tool => tool.type !== "youtube" && (!isTalk || TALK_TOOL_TYPES.includes(tool.type)) && !toolHasRealContent(project, tool)).length;

  const [toolSearch, setToolSearch] = useState("");
  // Tool groups (2026-12-12): the tools list was one long wall of
  // collapsed rows with no grouping, counts, or search. Tools now sit
  // in groups by what they do, each headed with its count, with a
  // search that filters by name or kind.
  const TOOL_GROUPS: { id: string; label: string; description: string; types: string[] }[] = [
    { id: "cards", label: "Cards & questions", description: "Question cards, blank cards, lists and trivia", types: ["question-card", "blank-card", "card-list", "trivia-list"] },
    { id: "boards", label: "Boards", description: "Trivia boards and custom boards", types: ["trivia-board", "blank-board"] },
    { id: "chance", label: "Chance & play", description: "Wheels, dice, draws and polls", types: ["wheel", "dice", "coin-toss", "random-picker", "plinko", "higher-lower", "cliffhanger", "poll"] },
    { id: "timers", label: "Timers & scoring", description: "Countdowns, banks and scoreboards", types: ["countdown", "bank", "scoreboard"] },
    { id: "music", label: "Music & sound", description: "DJ decks and sound boards", types: ["dj-deck", "sound-board"] },
    { id: "other", label: "Stories & other tools", description: "Everything else in this project", types: [] },
  ];
  const toolMatchesSearch = (tool: GameTool) => {
    const query = toolSearch.trim().toLowerCase();
    return !query || tool.name.toLowerCase().includes(query) || tool.type.replace(/-/g, " ").includes(query);
  };
  const groupedTools = TOOL_GROUPS.map(group => ({
    ...group,
    tools: visibleTools.filter(tool => toolMatchesSearch(tool) && (group.types.length ? group.types.includes(tool.type) : !TOOL_GROUPS.some(other => other.types.includes(tool.type)))),
  })).filter(group => group.tools.length > 0);
  const [showAllRecent, setShowAllRecent] = useState(false);
  const [downloadNote, setDownloadNote] = useState("");
  async function downloadSelectedAsset() {
    if (!selectedAsset) return;
    setDownloadNote("");
    const ok = await downloadAssetToDevice(selectedAsset);
    if (!ok) setDownloadNote("The download could not be completed. Please try again.");
  }

  return (
<aside className="assets-panel" hidden={workflowStep === 0 && workshopStep === 0}>
  <div className="assets-head">
    <div>
      <small>PROJECT</small>
      <h2>{workshopStep === 2 ? "Scenes & effects" : "Your assets & tools"}</h2>
    </div>
    <button type="button" className="assets-upload-btn" aria-label="Upload assets" hidden={workflowStep === 0 && workshopStep === 2} onClick={() => {setBackgroundIntent(false);fileInputRef.current?.click();}}>＋ Upload</button>
  </div>
  <p className="upload-caption" hidden={workflowStep === 0 && workshopStep === 2}>{UPLOAD_CAPTION}</p>
{workflowStep === 0 && <div className="creation-tools-folder" hidden={workshopStep !== 1}><CollapsibleFolder title="Creation tools" count={isTalk ? 4 : ccssEntitled ? 7 : 6} description="Grouped: upload, build, and more" storageKey={`${project.id}:creation-tools-compact`} defaultOpen keepMounted><div className="workshop-tools" role="group" aria-label="Creation tools">
  <div className="creation-group"><strong>UPLOAD</strong><div>
    <button type="button" onClick={() => {chooseWorkflowStep(0,1);setBackgroundIntent(false);fileInputRef.current?.click();}}>Upload</button>
    <small className="upload-caption">{UPLOAD_CAPTION}</small>
  </div></div>
  <div className="creation-group"><strong>BUILD</strong><div>
    {!isTalk && <button type="button" onClick={() => {chooseWorkflowStep(0,1);setShowBoardGuide(true);}}>Create an interactive game board</button>}
    {!isTalk && <button type="button" onClick={() => openWorkshopTool("tools")}>Create game tools</button>}
    <button type="button" onClick={openNewList}>Create list and cards</button>
    {ccssEntitled && !isTalk && <button type="button" onClick={openCityCrimeScene}>City Crime Scene</button>}
  </div></div>
  <div className="creation-group"><strong>MORE</strong><div>
    <button type="button" onClick={() => {setSideBySideTesting(false);requestAnimationFrame(()=>document.getElementById("workshop-assets")?.scrollIntoView({behavior:"smooth",block:"start"}));}}>Organize assets &amp; pools</button>
    <button type="button" onClick={() => {chooseWorkflowStep(0,2);setEditingComposition(undefined);setShowAssetComposer(true);}}>Asset Composer</button>
  </div></div>
</div></CollapsibleFolder></div>}
{workflowStep === 0 && showBoardGuide && !isTalk && <section hidden={workshopStep !== 1} className="workshop-help" aria-label="Artwork and interactive board guide">
  <button type="button" className="outline-btn" aria-expanded={showBoardGuide} onClick={() => {chooseWorkflowStep(0,1);setShowBoardGuide(!showBoardGuide);}}>Combine artwork with an interactive board</button>
  {showBoardGuide && <div className="workshop-help-grid">
    <article><h3>1. Choose how your board works</h3><p>Artwork gives your board its look. The interactive board supplies selectable areas and reveal behavior. Both are saved in this project.</p><button type="button" className="outline-btn" onClick={() => openWorkshopTool("boards")}>Choose a board template</button><button type="button" className="outline-btn" onClick={() => void addGameTool("blank-board")}>Create a custom board</button></article>
    <article><h3>2. Upload the artwork</h3><p>Upload your own image, or use an image already saved below.</p><button type="button" className="outline-btn" onClick={() => {setBackgroundIntent(true);fileInputRef.current?.click();}}>Upload board artwork</button></article>
    <article><h3>3. Connect artwork to your custom board</h3><p>Choose the custom board, then an image. This saves the image as that board’s background; your other images remain available.</p><label htmlFor="guide-board">Custom board<select id="guide-board" value={guideBoardId} onChange={event => setGuideBoardId(event.target.value)}><option value="">Choose a custom board</option>{(project.gameTools || []).filter(tool => tool.type === "blank-board").map(tool => <option key={tool.id} value={tool.id}>{tool.name}</option>)}</select></label>
    {!(project.gameTools || []).some(tool => tool.type === "blank-board") && <p>Create a custom board in step 1 to connect your artwork.</p>}
    {project.assets.filter(isImage).length === 0 && <p>Create or upload an image in step 2 to continue.</p>}
    {project.assets.filter(isImage).map((asset,index) => <button key={(asset.storageKey || asset.name)+index} type="button" className="outline-btn" disabled={!guideBoardId} onClick={() => {const assetKey=asset.storageKey || asset.name;persist({...project,gameTools:(project.gameTools || []).map(tool => tool.id === guideBoardId ? {...tool,config:{...tool.config,backgroundAssetKey:assetKey,backgroundAssetKeys:Array.from(new Set([...(Array.isArray(tool.config?.backgroundAssetKeys) ? tool.config.backgroundAssetKeys : []),assetKey]))}} : tool),updatedAt:"just now"});setAssetStatus("Board artwork connected and saved. Use Set the Stage to position the board and wire its controls.");}}>Use {asset.name} as board artwork{(project.gameTools || []).find(tool => tool.id === guideBoardId)?.config?.backgroundAssetKey === (asset.storageKey || asset.name) ? " ✓" : ""}</button>)}</article>
    <article><h3>4. Assemble and test</h3><p>In Set the Stage, add the board to the overlay, position its interactive areas, and connect host controls. Preview the artwork and behavior together before publishing.</p><button type="button" className="build-btn" onClick={() => chooseWorkflowStep(1)}>Continue to Set the Stage</button></article>
  </div>}
</section>}
  <h2 className="library-unity-heading" hidden={workflowStep === 0 && workshopStep !== 1}>Your library — everything in this project</h2>
  <div className="detail-block" id="workshop-assets" hidden={workflowStep === 0 && workshopStep !== 1}>
    <div className="media-library-head"><h3>Media library</h3><Link href="/assets" className="assets-library-link">Open the full Asset Library</Link></div>
    <p className="asset-library-help">Open a media folder to find your assets. Select an item to edit, place it on the overlay, or add it to a game pool.</p>
    {project.assets.length === 0 ? <button type="button" className="workshop-upload-box" onClick={() => {setBackgroundIntent(false);fileInputRef.current?.click();}}>
      <span aria-hidden="true">⬆</span>
      <strong>Upload from your device</strong>
      <small>Add images, video, or audio — or a .zip, and choose whether everything inside becomes one pool or individual files. A .txt file of your own trivia questions becomes a question list. After uploading, select a file to place it on the overlay or use it as the background.</small>
    </button> : <div className="workshop-upload-compact"><button type="button" className="build-btn" onClick={() => {setBackgroundIntent(false);fileInputRef.current?.click();}}>⬆ Upload</button><small>Add images, video, or audio — or a .zip, and choose whether everything inside becomes one pool or individual files. A .txt file of your own trivia questions becomes a question list.</small></div>}
    <p className="upload-caption">{UPLOAD_CAPTION}</p>
    <CollapsibleFolder title="Asset pools" count={(project.assetPools || []).length} description="Named groups used by your game controls" storageKey={`${project.id}:pools`} keepMounted><AssetPoolManager pools={project.assetPools || []} assets={project.assets} onChange={saveAssetPools} saveStatus={saveStatus} /></CollapsibleFolder>
    <CollapsibleFolder title="Characters" count={roster.length} description="Your saved cast — describe one to Jewel to create or animate them" storageKey={`${project.id}:characters`} keepMounted><div className="detail-block">
      {roster.length === 0 ? <p className="empty-note">No characters yet. Describe a character to Jewel and she will build their portrait with you.</p> : <div className="workshop-assets-grid">{roster.map(entry => { const key = entry.character.id; const portrait = entry.portrait; return <button type="button" key={key} className={`workshop-asset-tile${selectedCharacterId===key?" selected":""}`} aria-pressed={selectedCharacterId===key} aria-label={`Select character ${entry.character.name}`} onClick={()=>setSelectedCharacterId(selectedCharacterId===key?null:key)}>{portrait ? <AssetThumbnail asset={portrait} kind="image"/> : <span className="workshop-asset-name">No portrait yet</span>}<span className="workshop-asset-name">{entry.character.name}</span><small>{entry.character.archetype || "Character"}</small></button>; })}</div>}
      {selectedCharacter && <div className="character-detail">
        <h4>{selectedCharacter.character.name}</h4>
        {selectedCharacter.character.archetype && <p>{selectedCharacter.character.archetype}</p>}
        {selectedCharacter.character.details && <p>{selectedCharacter.character.details}</p>}
        <p><small>{selectedCharacter.portrait ? "Portrait saved" : "No portrait yet"} · {selectedCharacter.voice ? "Voice clip saved" : "No voice clip"} · {selectedCharacter.clips.length} animated clip{selectedCharacter.clips.length === 1 ? "" : "s"}{selectedCharacter.references.length ? ` · ${selectedCharacter.references.length} reference image${selectedCharacter.references.length === 1 ? "" : "s"}` : ""}</small></p>
        <p className="empty-note">Ask Jewel to change this character, give them a new portrait, a voice, or an animated scene.</p>
        <button type="button" className="danger-btn" onClick={()=>{persist({...project, characters: removeCharacter(project, selectedCharacter.character.id)}); setSelectedCharacterId(null);}}>Delete character</button>
      </div>}
    </div></CollapsibleFolder>
    <div className="workshop-assets-toolbar">
      <label className="workshop-assets-search">Find an asset<input type="search" value={assetSearch} onChange={event => setAssetSearch(event.target.value)} placeholder="Search by name" /></label>
      <label className="workshop-assets-filter">Show<select value={assetKindFilter} onChange={event => setAssetKindFilter(event.target.value as typeof assetKindFilter)}><option value="all">All media</option><option value="image">Images</option><option value="video">Videos</option><option value="audio">Audio</option><option value="other">Other files</option></select></label>
    </div>
    {assetSearch.trim() === "" && assetKindFilter === "all" && project.assets.length > 0 && <div className="recent-assets"><h4>Recently added</h4><div className="workshop-assets-grid">{[...project.assets].slice(showAllRecent ? undefined : -6).reverse().map(asset => { const key = asset.storageKey || asset.name; const kind = assetCategory(asset); return <button type="button" key={key} className="workshop-asset-tile" aria-label={`Select ${asset.name}`} onClick={() => setSelectedAssetKey(key)}><AssetThumbnail asset={asset} kind={kind} /><span className="workshop-asset-name">{asset.name}</span><small>{kind === "sfx" ? "Sound effect" : kind === "other" ? asset.type : kind[0].toUpperCase() + kind.slice(1)}</small></button>; })}</div>{project.assets.length > 6 && <button type="button" className="build-btn" onClick={() => setShowAllRecent(value => !value)}>{showAllRecent ? "Show less" : `Show all ${project.assets.length} in Recently added`}</button>}</div>}
    {visibleAssets.length > 0 ? <AssetFolders
      assets={visibleAssets} scope={`workshop:${project.id}`} selectedAssetKey={selectedAssetKey}
      searchKey={assetSearch.trim() || (assetKindFilter !== "all" ? `filter:${assetKindFilter}` : "")}
      renderAsset={asset => {
        const key=asset.storageKey||asset.name,kind=assetCategory(asset),selected=key===selectedAssetKey;
        return <button type="button" key={key} className={`workshop-asset-tile${selected?" selected":""}`} aria-pressed={selected} aria-label={`Select ${asset.name}, ${kind}`} onClick={()=>setSelectedAssetKey(key)}>
          <AssetThumbnail key={asset.url||key} asset={asset} kind={kind}/>
          <span className="workshop-asset-name">{asset.name}</span><small>{kind==="audio"?"Audio":kind==="sfx"?"Sound effect":kind==="other"?asset.type:kind[0].toUpperCase()+kind.slice(1)}</small>
        </button>;
      }}
    /> : <p className="empty-note">{project.assets.length===0?"Your saved assets will appear here. Create or upload something to get started.":"No assets match that search. Try a different name or media type."}</p>}
    {selectedAsset && <AssetDetailsDialog key={selectedAsset.storageKey||selectedAsset.name} label={`Actions for ${selectedAsset.name}`} onClose={()=>setSelectedAssetKey(null)}><section className="asset-detail-panel">
      <header><AssetThumbnail key={selectedAsset.url||selectedAsset.name} asset={selectedAsset} kind={assetCategory(selectedAsset)}/><div><h3>{selectedAsset.name}</h3><p>{selectedAsset.type} · {assetPlaced(selectedAsset)?"On the overlay":selectedAsset.inProject?"Saved in your project":"In your library"}</p></div><button type="button" className="asset-detail-close" aria-label="Close asset details" onClick={()=>setSelectedAssetKey(null)}>×</button></header>
      <AssetPoolAssignment key={selectedAsset.storageKey||selectedAsset.name} asset={selectedAsset} pools={project.assetPools||[]} onChange={saveAssetPools}/>
      <p role="status">{saveStatus}</p>
      <div className="asset-detail-actions">
        <button type="button" className="build-btn" onClick={()=>{setSelectedAssetKey(null);chooseWorkflowStep(1);}}>Use with dashboard buttons</button>
        {assetDownloadHref(selectedAsset) ? <a className="build-btn asset-download-link" href={assetDownloadHref(selectedAsset) ?? undefined} download={assetFileName(selectedAsset)}>Download to your device</a> : (selectedAsset.url||selectedAsset.storageKey)&&<button type="button" className="build-btn" onClick={()=>void downloadSelectedAsset()}>Download to your device</button>}
        {(isImage(selectedAsset)||isVideo(selectedAsset)||isAudio(selectedAsset))&&<button type="button" className="outline-btn" onClick={()=>{setSelectedAssetKey(null);setEditingAssetIndex(selectedAssetIndex);}}>Edit {isImage(selectedAsset)?"image":isVideo(selectedAsset)?"video":"audio"}</button>}
        {isAudio(selectedAsset)&&<button type="button" className="outline-btn" onClick={()=>toggleAssetInProject(selectedAssetIndex)}>{assetPlaced(selectedAsset)?"Remove from overlay":"Add to overlay"}</button>}
        {(isImage(selectedAsset)||isVideo(selectedAsset))&&<><button type="button" className="outline-btn" onClick={()=>{placeSceneImage(selectedAssetIndex,"background");setSelectedAssetKey(null);}}>{assetPlaced(selectedAsset)&&selectedAsset.role==="background"?"Background selected":"Use as background"}</button><button type="button" className="outline-btn" onClick={()=>{placeSceneImage(selectedAssetIndex,"layer");setSelectedAssetKey(null);}}>{assetPlaced(selectedAsset)&&selectedAsset.role==="layer"?"Added as overlay layer":"Add as overlay layer"}</button></>}
        {!isImage(selectedAsset)&&!isVideo(selectedAsset)&&!isAudio(selectedAsset)&&<button type="button" className="build-btn" onClick={()=>toggleAssetInProject(selectedAssetIndex)}>{assetPlaced(selectedAsset)?"Remove from overlay":"Add to overlay"}</button>}
        {selectedAsset.generation?.prompt&&<p className="asset-dialog-prompt"><small>Generated from: “{selectedAsset.generation.prompt}”{selectedAsset.generation.voice ? ` · Voice: ${selectedAsset.generation.voice}` : ""}</small></p>}
        {selectedAsset.generation&&<button type="button" className="outline-btn" onClick={()=>{setSelectedAssetKey(null);setRenameDraft(null);onMakeVariation(selectedAsset);}}>Make a variation</button>}
        
        {renameDraft===null ? <button type="button" className="outline-btn" onClick={()=>setRenameDraft(selectedAsset.name)}>Rename</button> : <span className="asset-rename-row"><input aria-label="New asset name" value={renameDraft} onChange={e=>setRenameDraft(e.target.value)} /><button type="button" className="build-btn" onClick={()=>{onRenameAsset(selectedAssetIndex, renameDraft);setRenameDraft(null);}}>Save name</button><button type="button" className="outline-btn" onClick={()=>setRenameDraft(null)}>Cancel</button></span>}
        {assetPlaced(selectedAsset)&&selectedAsset.role!=="background"&&<button type="button" className="outline-btn" onClick={()=>{setPositionAssetKey(selectedAsset.storageKey||selectedAsset.name);setSideBySideTesting(true);setSelectedAssetKey(null);}}>Position and size on overlay</button>}
      </div>
      {downloadNote&&<p role="status">{downloadNote}</p>}
      {isAudio(selectedAsset)&&selectedAsset.url&&<audio controls src={selectedAsset.url} style={{width:"100%"}} aria-label={`Play ${selectedAsset.name}`}/>}
      {(isVideo(selectedAsset)||isAudio(selectedAsset))&&<details className="asset-playback-options"><summary>Playback options</summary><label>Repeat this media<input type="checkbox" checked={selectedAsset.edits?.loop??isVideo(selectedAsset)} onChange={event=>persist({...project,assets:project.assets.map((asset,index)=>index===selectedAssetIndex?{...asset,edits:{...asset.edits,loop:event.target.checked}}:asset)})}/></label><label>Play sound<input type="checkbox" checked={selectedAsset.edits?.sound??isAudio(selectedAsset)} onChange={event=>persist({...project,assets:project.assets.map((asset,index)=>index===selectedAssetIndex?{...asset,edits:{...asset.edits,sound:event.target.checked}}:asset)})}/></label><label>Volume <span>{selectedAsset.edits?.volume??80}%</span><input type="range" min="0" max="100" value={selectedAsset.edits?.volume??80} onChange={event=>persist({...project,assets:project.assets.map((asset,index)=>index===selectedAssetIndex?{...asset,edits:{...asset.edits,volume:+event.target.value}}:asset)})}/></label></details>}
      {(isImage(selectedAsset)||isVideo(selectedAsset))&&<details className="asset-more-options"><summary>Other ways to use this</summary><BackgroundDestination project={project} asset={selectedAsset} onChange={persist}/>{(project.gameTools||[]).some(tool=>tool.type==="blank-board"&&tool.enabled)&&<button type="button" className="outline-btn" onClick={()=>useImageAsBlankBoardBackground(selectedAssetIndex)}>Use as board background</button>}</details>}
      <button type="button" className="danger-btn asset-detail-delete" onClick={()=>handleDeleteAsset(selectedAsset)}>Delete asset</button>
    </section></AssetDetailsDialog>}
  </div>
  <CollapsibleFolder title="Published links & sharing" storageKey={`${project.id}:sharing`} keepMounted><div className="detail-block">
    <span>PROJECT URL</span>
    <code>{projectUrl}</code>
    <Link href={privateDashboardUrl}>Open project ↗</Link>
    <button className="outline-btn" onClick={copyDashboardLink}>Copy Dashboard Link for Phone</button>
    {dashboardLinkStatus && <small role="status">{dashboardLinkStatus}</small>}
  </div></CollapsibleFolder>
  <div id="workshop-scenes" hidden={workflowStep === 0 && workshopStep !== 2}><CollapsibleFolder title="Scenes & effects" count={(project.compositions || []).length} description="Open Asset Composer or edit a saved scene" storageKey={`${project.id}:scenes`} expandKey={workshopStep === 2 ? "scenes-section" : ""} keepMounted><div className="detail-block asset-composer-launch">
    <span>ASSET COMPOSER</span>
    <p className="empty-note">Combine video, voice, music, SFX, text and effects on a synchronized multi-track timeline.</p>
    <button type="button" className="build-btn" onClick={() => {setEditingComposition(undefined);setShowAssetComposer(true);}}>Open Asset Composer</button>
    {(project.compositions || []).map(comp => <div className="saved-composition" key={comp.id}><div><b>{comp.name}</b><small>{comp.clips.length} clips · {comp.duration.toFixed(1)}s</small></div><button className="outline-btn build-only" onClick={()=>toggleComposition(comp.id)}>{comp.inProject?"✓ In Preview":"+ Add to Preview"}</button><button className="outline-btn" onClick={()=>{setEditingComposition(comp);setShowAssetComposer(true)}}>Edit</button><button className="build-btn build-only" disabled={!comp.inProject} onClick={()=>addCompositionControl(comp)}>Assign button</button><button className="danger-btn" onClick={() => deleteComposition(comp.id)}>Delete</button></div>)}
  </div></CollapsibleFolder></div>
  <div id="workshop-tools" hidden={workflowStep === 0 && workshopStep !== 1}><CollapsibleFolder title={isTalk ? "Show tools & cards" : "Game tools & cards"} count={visibleTools.length} description={isTalk ? "Cards, questions and your show’s tools" : "Cards, boards, questions and customized tools"} storageKey={`${project.id}:tools`} keepMounted><div className="detail-block">
    <span>WORKSPACE CREATIONS</span>
    <p className="empty-note">{isTalk ? "Edit your quiz, cards and show tools below, or customize them in chat with Jewel." : "Only tools made for this game are listed here. Edit appearance and settings below, or customize them in chat, then add finished boards to the overlay and finished tools to the dashboard toolbox."}</p>
    <div className="tool-config-list">
      <div className="workshop-assets-toolbar">
        <label className="workshop-assets-search">Find a tool<input type="search" value={toolSearch} onChange={event => setToolSearch(event.target.value)} placeholder="Search by name or kind" /></label>
      </div>
      {hiddenToolCount > 0 && <p className="empty-note">{hiddenToolCount} {hiddenToolCount === 1 ? "tool" : "tools"} with nothing in {hiddenToolCount === 1 ? "it" : "them"} yet {hiddenToolCount === 1 ? "is" : "are"} not listed here — ask Jewel to fill {hiddenToolCount === 1 ? "it" : "them"} in or remove {hiddenToolCount === 1 ? "it" : "them"}.</p>}
      {groupedTools.length === 0 ? <p className="empty-note">{visibleTools.length === 0 ? "No tools made for this game yet — ask Jewel to make one with you." : "No tools match that search."}</p> : groupedTools.map(group => (
        <CollapsibleFolder key={group.id} title={group.label} count={group.tools.length} description={group.description} storageKey={`${project.id}:tool-group:${group.id}`} defaultOpen expandKey={toolSearch.trim() ? `search:${toolSearch.trim()}` : ""} keepMounted><div className="tool-config-list">
          {group.tools.map(tool => (
        <CollapsibleFolder key={tool.id} title={tool.name} description={tool.type.replace(/-/g," ")} storageKey={`${project.id}:tool:${tool.id}`} sectionId={`workshop-tool-${tool.id}`} keepMounted><div className="tool-config">
          <div>
            <b>{tool.name}</b>
            <em>{tool.type}</em>{(tool.type==="blank-board"||tool.type==="trivia-board")&&<button type="button" onClick={()=>setBoardDesignerId(tool.id)}>Open board designer</button>}
            {tool.type==="trivia-list" && Array.isArray(tool.config.questions) && tool.config.questions.length>0 && <button type="button" onClick={()=>onDownloadTriviaPdf(Array.isArray(tool.config.questions)?tool.config.questions:[])}>Download PDF</button>}
            {tool.type==="trivia-list" && <SavedTriviaQuestions questions={Array.isArray(tool.config.questions)?tool.config.questions:[]}/>}
            {tool.type==="card-list"?<><p>{savedListEntries(tool).length} pool entries · {Array.isArray(tool.config.cards)?tool.config.cards.length:0} cards</p><button type="button" onClick={()=>setListEditorId(tool.id)}>Open pool and card designer</button></>: (tool.type==="question-card"||tool.type==="blank-card")?<button type="button" onClick={()=>setNewCardEditorId(tool.id)}>Customize cards</button>:<GameToolEditor key={tool.id} tool={tool} project={project} assets={project.assets} ccssEntitled={ccssEntitled} onSave={next=>persist({...project,name:titleFromToolSave(project,next),gameTools:(project.gameTools||[]).map(x=>x.id===next.id?next:x),updatedAt:"just now"})} onRegisterAsset={asset=>persist({...project,assets:[...(project.assets||[]),asset],updatedAt:"just now"})}/>}
          </div>
          <small>{(tool.type==="trivia-board" || tool.type==="blank-board") ? (tool.inOverlayBuild ? "✓ In Overlay Build" : "Board customization workspace") : (tool.inToolbox ? "✓ In Dashboard Toolbox" : "Tool customization workspace")}</small>{(tool.type === "trivia-board" || tool.type === "blank-board") ? <button className="build-btn build-only" disabled={tool.inOverlayBuild} onClick={()=>pushWorkspaceCreation(tool)}>{tool.inOverlayBuild ? "Added to Overlay Build" : "Add to Overlay Build"}</button> : <small>{tool.type === "youtube" ? "Connected to dashboard and overlay · test in the preview before publishing" : "Saved in Toolbox · connect to a button in Set the Stage when needed"}</small>}
          <button type="button" className="danger-btn" onClick={()=>onDeleteTool(tool)}>Delete tool</button>
        </div></CollapsibleFolder>
          ))}
        </div></CollapsibleFolder>
      ))}
    </div>
    {!isTalk && (project.gameTools || []).some(t => t.name === "Trivia Board") && (
      <div className="trivia-dashboard">
        <strong>TRIVIA BOARD</strong>
        <small>Choose a question to fill the live overlay. Every question is source-backed.</small>
        <div className="trivia-topic-editor">
          <small>TOPICS</small>
          {(triviaConfig || TRIVIA_CONFIG).categories.map((cat: any, i: number) => (
            <input
              key={i}
              value={triviaTopics[i] ?? cat.name}
              onChange={e => setTriviaTopics(v => v.map((x, idx) => idx === i ? e.target.value : x))}
              placeholder={`Category ${i + 1}`}
            />
          ))}
        </div>
        <div className="trivia-grid">
          {(triviaConfig || TRIVIA_CONFIG).categories.map((cat: any, ci: number) => (
            <div className="trivia-column" key={cat.name}>
              <div className="trivia-column-head">
                <b>{cat.name}</b>
              </div>
              {cat.questions.map((q: any, qi: number) => (
                <div className="trivia-cell" key={q.value}>
                  <button
                    className={q.used ? "trivia-used" : ""}
                    disabled={q.used}
                    onClick={() => triggerTriviaQuestion(ci, qi)}
                  >
                    {q.used ? "USED" : `${q.value}`}
                  </button>
                  {activeTrivia === `${ci}:${qi}` && (
                    <button className="trivia-reveal-btn" onClick={() => revealTriviaAnswer(ci, qi)}>
                      Reveal
                    </button>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
        <button className="outline-btn" onClick={closeTriviaQuestion}>Close current clue</button>
      </div>
    )}
  </div></CollapsibleFolder></div>
  {!isTalk && (project.wheel?.enabled || (project.gameTools || []).some(tool => tool.type === "wheel")) && <CollapsibleFolder title="Wheel settings" storageKey={`${project.id}:wheel`} keepMounted><div className="detail-block">
    <span>WHEEL SETTINGS</span>
    {project.wheel?.enabled ? (
      <>
        <input className="wheel-input" value={project.wheel.title} onChange={e => updateWheelField("title", e.target.value)} placeholder="Wheel title" />
        <input className="wheel-input" value={project.wheel.segments.join(", ")} onChange={e => updateWheelField("segments", e.target.value)} placeholder="Prize, Challenge, Bonus" />
        <button className="outline-btn" onClick={spinWheel}>↻ Trigger wheel</button>
      </>
    ) : (
      <p className="empty-note">Add the Game Wheel from the library when you need it.</p>
    )}
  </div></CollapsibleFolder>}
  <div className="detail-block">
    <span>NEW PROJECT</span>
    <button className="outline-btn" onClick={beginBlank}>＋ Start fresh</button>
  </div>
</aside>
  );
}
