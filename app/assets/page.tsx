"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { deleteStoredAsset, hydrateProjectAssets, storeUploadedAsset } from "../../lib/asset-store";
import MediaEditor from "../../components/MediaEditor";
import { Project, ProjectAsset, loadProjectFromServer, saveProjectToServer } from "../../lib/project";
import AssetFolders from "../../components/AssetFolders";
import CollapsibleFolder, { rememberFolderState, type FolderBulkAction } from "../../components/CollapsibleFolder";
import { assetKey, deleteLibraryAsset } from "../../lib/asset-deletion";
import { assetCategory, categoryMatchesFilter, mediaFolders } from "../../lib/asset-folders";
import { fileEditedCopy, nextEditName } from "../../lib/asset-filing";
import { assetDownloadHref, assetFileName, downloadAssetToDevice } from "../../lib/download-asset";

type LibraryAsset = ProjectAsset & { projectName: string; projectId: string; assetIndex: number };
type Filter = "all" | "image" | "video" | "audio" | "other";

export default function AssetLibraryPage() {
  const [assets,setAssets]=useState<LibraryAsset[]>([]);
  const [loading,setLoading]=useState(true);
  const [projects,setProjects]=useState<Project[]>([]);
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState<Filter>("all");
  const [status,setStatus]=useState("");
  const [editing,setEditing]=useState<LibraryAsset|null>(null);
  const [folderAction,setFolderAction]=useState<FolderBulkAction>({open:false,sequence:0});
  // Library unification (2026-12-12): the first load must SHOW assets,
  // not collapsed folders. The most recently updated project folder —
  // or the one named by /assets?project=<id> — opens with its media
  // folders. A folder the creator collapsed before keeps its saved
  // state (CollapsibleFolder's stored choice wins over the default).
  const [focusedProjectId,setFocusedProjectId]=useState<string|null>(null);
  useEffect(()=>{const match=window.location.search.match(/[?&]project=([^&]*)/);const id=match?decodeURIComponent(match[1]):null;if(id)setFocusedProjectId(id);},[]);
  const mostRecentProjectId=useMemo(()=>{
    let best:string|null=null;let bestTime=-1;
    for(const project of projects){
      const raw=(project.updatedAt||"").trim().toLowerCase();
      const time=raw==="just now"?Date.now():Date.parse(project.updatedAt||"");
      const value=Number.isFinite(time)?time:0;
      if(value>bestTime){bestTime=value;best=project.id;}
    }
    return best;
  },[projects]);
  const openProjectId=focusedProjectId||mostRecentProjectId;

  async function refreshAssets() {
    const response=await fetch("/api/projects",{cache:"no-store"});
    if(!response.ok) throw new Error("Could not load project assets.");
    const data=await response.json();
    const raw:Project[]=Array.isArray(data.projects)?data.projects.map((row:any)=>row.data as Project).filter(Boolean):[];
    const hydrated=await Promise.all(raw.map(project=>hydrateProjectAssets(project).catch(()=>project)));
    setProjects(hydrated);
    setAssets(hydrated.flatMap(project=>(project.assets||[]).map((asset,assetIndex)=>({...asset,projectName:project.name,projectId:project.id,assetIndex}))));
  }
  // Until the first load lands, the page must not claim the library
  // is empty: "0 assets / No saved assets yet" on a fresh visit, while
  // the projects and their media are still on their way, reads as a
  // lost library. The empty state is only for a library that has
  // actually loaded empty.
  useEffect(()=>{void refreshAssets().catch(error=>setStatus(error instanceof Error?error.message:"Could not load assets.")).finally(()=>setLoading(false))},[]);

  // Every save on this page re-reads the project from the server
  // immediately before writing and applies its single change onto that
  // fresh copy. Saving the page-load snapshot instead silently erases
  // anything another surface saved in the meantime — the project page
  // above all: a stale library save once overwrote a project right
  // after a generated backdrop landed in it, deleting the asset from
  // the document while the rest of the project carried on without it.
  function freshAssetIndex(fresh:Project,asset:LibraryAsset) {
    return fresh.assets.findIndex(item=>asset.storageKey?item.storageKey===asset.storageKey:item.name===asset.name&&item.type===asset.type);
  }

  async function saveFreshProject(projectId:string,change:(fresh:Project)=>Project|null):Promise<Project|null> {
    const fresh=await loadProjectFromServer(projectId);
    if(!fresh)return null;
    const next=change(fresh);
    if(!next){await refreshAssets();return null;}
    await saveProjectToServer(next);
    const hydratedNext=await hydrateProjectAssets(next).catch(()=>next);
    setProjects(v=>v.map(p=>p.id===next.id?hydratedNext:p));
    await refreshAssets();
    return next;
  }

  async function handleDelete(asset:LibraryAsset) {
    if(!window.confirm(`Delete "${asset.name}" from ${asset.projectName}?`)) return;
    // The row names its exact copy by index: two copies of one file
    // share a storage key, so matching by key alone would delete the
    // first copy when the creator picked the second. The index is
    // trusted only while the fresh copy at that index still matches
    // the row's key; otherwise fall back to the first copy of the key.
    let releasedKey:string|null=null;
    const saved=await saveFreshProject(asset.projectId,fresh=>{
      const atIndex=fresh.assets[asset.assetIndex];
      const index=atIndex&&assetKey(atIndex)===assetKey(asset)?asset.assetIndex:freshAssetIndex(fresh,asset);
      if(index<0)return null;
      const result=deleteLibraryAsset(fresh,index);
      releasedKey=result.deleteStorageKey;
      return result.project;
    });
    if(!saved){setStatus("That asset is no longer in the project.");return;}
    // The shared file is released only when no copy of it remains in
    // the project — deleting it under a surviving copy would break
    // that copy (its question-card frame, its pools, its playback).
    if(releasedKey) try{await deleteStoredAsset(releasedKey)}catch{}
    setStatus("Asset deleted.");
  }

  async function rename(asset:LibraryAsset) {
    const value=window.prompt("Rename asset",asset.name)?.trim(); if(!value||value===asset.name)return;
    const saved=await saveFreshProject(asset.projectId,fresh=>{
      const index=freshAssetIndex(fresh,asset); if(index<0)return null;
      return {...fresh,assets:fresh.assets.map((a,i)=>i===index?{...a,name:value}:a),updatedAt:"just now"};
    });
    if(saved) setStatus("Asset renamed.");
  }

  async function toggleInProject(asset:LibraryAsset) {
    let adding=false;
    const saved=await saveFreshProject(asset.projectId,fresh=>{
      const index=freshAssetIndex(fresh,asset); if(index<0)return null;
      const current=fresh.assets[index]; adding=!current.inProject;
      let role=current.role;
      if(adding&&!role){const k=assetCategory(current);role=k==="image"?(fresh.assets.some(a=>a.inProject&&a.role==="background")?"layer":"background"):k==="video"?"video":"audio"}
      return {...fresh,assets:fresh.assets.map((a,i)=>i===index?{...a,inProject:adding,role}:a),updatedAt:"just now"};
    });
    if(saved) setStatus(adding?"Added to project preview.":"Removed from project preview.");
  }

  async function saveEdits(asset:LibraryAsset,nextAsset:ProjectAsset) {
    const saved=await saveFreshProject(asset.projectId,fresh=>{
      const index=freshAssetIndex(fresh,asset); if(index<0)return null;
      return {...fresh,assets:fresh.assets.map((a,i)=>i===index?nextAsset:a),updatedAt:"just now"};
    });
    if(saved) setStatus("Asset edit settings saved.");
  }

  async function saveAsNew(asset:LibraryAsset,nextAsset:ProjectAsset) {
    if(!nextAsset.url)return;
    setStatus("Saving edited image…");
    const response=await fetch(nextAsset.url);
    if(!response.ok)throw new Error("Could not load edited image.");
    const blob=await response.blob();
    // The copy takes the next name in its source's edit line — "Name
    // (edit 1)", "Name (edit 2)" — from lib/asset-filing, never a
    // stacked "-edited", and it files ITSELF into the source's
    // project with the source's role (fileEditedCopy) — a copy made
    // here belongs to the project even when its source was never
    // filed, and the copy is not placed on the overlay. Its text
    // layer (textOverlay) rides along when it has one, so an edited
    // backdrop keeps its lettering. The name line is computed from a
    // fresh re-read of the project, and the append itself goes through
    // saveFreshProject's re-read — never the page-load snapshot.
    const fresh=await loadProjectFromServer(asset.projectId);
    if(!fresh){setStatus("That project could not be reloaded, so nothing was saved.");return;}
    const copyName=nextEditName(fresh.assets.map(a=>a.name),nextAsset.name);
    const extension=/\.[a-z0-9]+$/i.exec(nextAsset.name||"")?.[0]||".png";
    const file=new File([blob],copyName+extension,{type:blob.type||"image/png"});
    const stored=await storeUploadedAsset(asset.projectId,file);
    const copy:ProjectAsset=fileEditedCopy({...stored,name:copyName,...(nextAsset.textOverlay ? { textOverlay: nextAsset.textOverlay } : {})},nextAsset);
    const saved=await saveFreshProject(asset.projectId,current=>({...current,assets:[...current.assets,copy],updatedAt:"just now"}));
    if(saved) setStatus("Edited image saved as a new permanent asset.");
  }

  async function copyToProject(asset:LibraryAsset,targetId:string) {
    if(!targetId||targetId===asset.projectId)return;
    const target=projects.find(p=>p.id===targetId); if(!target)return;
    const copy:ProjectAsset={name:asset.name,type:asset.type,url:asset.url,storageKey:asset.storageKey,edits:asset.edits,inProject:false,role:asset.role};
    const saved=await saveFreshProject(targetId,fresh=>({...fresh,assets:[...fresh.assets,copy],updatedAt:"just now"}));
    if(saved) setStatus(`${asset.name} added to ${target.name} library.`);
  }

  const filtered=useMemo(()=>assets.filter(a=>{
    const q=query.trim().toLowerCase(); const matches=!q||(a.name+" "+a.type+" "+a.projectName).toLowerCase().includes(q);
    return matches&&categoryMatchesFilter(assetCategory(a),filter);
  }),[assets,query,filter]);

  const projectFolders=useMemo(()=>projects.map(project=>({
    project,
    assets:filtered.filter(asset=>asset.projectId===project.id),
  })).filter(folder=>folder.assets.length>0),[projects,filtered]);
  const folderSearchKey=query.trim()||filter!=="all"?`${query.trim()}|${filter}`:"";

  function setAllFolders(open: boolean) {
    for (const {project} of projectFolders) {
      rememberFolderState(`library:${project.id}`, open);
      for (const folder of mediaFolders) rememberFolderState(`library:${project.id}:media:${folder.kind}`, open);
    }
    setFolderAction(action=>({open,sequence:action.sequence+1}));
  }

  function renderLibraryAsset(asset:LibraryAsset) {
    const category=assetCategory(asset);
    return <article className="library-card" key={`${asset.projectId}:${asset.assetIndex}:${asset.storageKey||asset.name}`}>
      <div className="library-preview">
        {asset.url&&category==="image"&&<img src={asset.url} alt={asset.name}/>}
        {asset.url&&category==="video"&&<video src={asset.url} controls preload="metadata"/>}
        {asset.url&&category==="audio"&&<audio src={asset.url} controls/>}
        {(!asset.url||category==="other")&&<div className="library-no-preview">No preview available for this file</div>}
      </div>
      <div className="library-body"><strong>{asset.name}</strong><span>{category.toUpperCase()} · {asset.projectName}</span>
        <div className="library-action-grid"><button className="outline-btn" onClick={()=>void toggleInProject(asset)}>{asset.inProject?"✓ In Project":"+ Add to Project"}</button><button className="outline-btn" onClick={()=>void rename(asset)}>Rename</button>{category==="image"&&<button className="outline-btn library-edit-btn" onClick={()=>setEditing(asset)}>✦ Edit / AI Edit</button>}</div>
        <select className="library-project-select" defaultValue="" onChange={e=>{void copyToProject(asset,e.target.value);e.currentTarget.value=""}}><option value="">Copy to another project…</option>{projects.filter(p=>p.id!==asset.projectId).map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select>
        {assetDownloadHref(asset) ? <a className="outline-btn" href={assetDownloadHref(asset) ?? undefined} download={assetFileName(asset)}>Download</a> : (asset.storageKey||asset.url)&&<button type="button" className="outline-btn" onClick={()=>void downloadAssetToDevice(asset)}>Download</button>}<Link href={"/project/"+asset.projectId} className="outline-btn library-open-btn">{category==="image"?"Open project to edit":"Open project"}</Link>
        <button type="button" className="danger-btn" onClick={()=>void handleDelete(asset)}>Delete asset</button>
      </div>
    </article>;
  }

  return <main className="shell"><aside className="sidebar"><div className="brand"><div className="brand-mark"><span>TT</span></div><div><strong>TTCGameLab</strong><small>LIVE CREATIVE STUDIO</small></div></div><Link href="/project/new" className="new-project"><span>＋</span> New Project</Link><nav><div className="nav-label">WORKSPACE</div><Link href="/" className="nav-item"><span>⌂</span> Home</Link><Link href="/projects" className="nav-item"><span>▣</span> My Projects</Link><Link href="/assets" className="nav-item active"><span>✦</span> Asset Library</Link></nav></aside>
  <section className="main"><header className="topbar"><div className="crumb"><span>Workspace</span><em>/</em><strong>Asset Library</strong></div></header><div className="content">
    <div className="section-head"><div><h2>Asset Library</h2><p>Manage generated and uploaded media across your projects.</p></div><input type="search" aria-label="Search assets or projects" className="asset-library-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search assets or projects..." /></div>
    <div className="asset-library-toolbar"><div className="asset-filter-tabs">{(["all","image","video","audio","other"] as Filter[]).map(x=><button key={x} className={filter===x?"active":""} onClick={()=>setFilter(x)}>{x==="all"?"All":x==="other"?"Other files":x[0].toUpperCase()+x.slice(1)}</button>)}</div><span>{loading?"Loading…":`${filtered.length} asset${filtered.length===1?"":"s"}`}</span></div>
    {status&&<div className="asset-library-status">{status}</div>}
    {loading?<div className="asset-library-empty"><strong>Loading your assets…</strong><span>Everything you have generated or uploaded, across your projects, is on its way here.</span></div>:assets.length===0?<div className="asset-library-empty"><strong>No saved assets yet.</strong><span>Generate or upload media in a project and it will appear here.</span><Link href="/project/new" className="build-btn">Create a project →</Link></div>:filtered.length===0?<div className="asset-library-empty"><strong>No matching assets.</strong><span>Try another search or media filter, or generate or upload new media in a project.</span></div>:<>
      <div className="folder-toolbar" role="group" aria-label="Asset library folder controls"><button type="button" onClick={()=>setAllFolders(true)}>Expand all folders</button><button type="button" onClick={()=>setAllFolders(false)}>Collapse all folders</button></div>
      <div className="asset-library-folders">{projectFolders.map(({project,assets:projectAssets})=><CollapsibleFolder key={project.id} title={project.name} count={projectAssets.length} description="Project assets" storageKey={`library:${project.id}`} defaultOpen={project.id===openProjectId} expandKey={folderSearchKey?`search:${folderSearchKey}`:""} bulkAction={folderAction}><AssetFolders assets={projectAssets} scope={`library:${project.id}`} defaultOpenFolders={project.id===openProjectId} renderAsset={renderLibraryAsset} gridClassName="asset-library-grid" searchKey={folderSearchKey} bulkAction={folderAction} showControls={false}/></CollapsibleFolder>)}</div>
    </>}
  </div></section>{editing&&<MediaEditor asset={editing} onClose={()=>setEditing(null)} onSave={next=>void saveEdits(editing,next)} onSaveAsNew={next=>saveAsNew(editing,next)}/>}</main>;
}
