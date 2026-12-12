"use client";
import {useEffect,useState,type CSSProperties} from 'react';
import Link from 'next/link';
import BulletinCard from '../../../components/BulletinCard';
import {DEFAULT_BULLETIN_APPEARANCE,type Bulletin,type BulletinAppearance} from '../../../lib/bulletins';

type Draft={headline:string;body:string;imageKey:string}&BulletinAppearance;

const emptyDraft=():Draft=>({headline:'',body:'',imageKey:'',...DEFAULT_BULLETIN_APPEARANCE});
const draftOf=(b:Bulletin):Draft=>({headline:b.headline,body:b.body,imageKey:b.imageKey,layout:b.layout||'card',placement:b.placement||'announcements',size:b.size||'standard',picturePosition:b.picturePosition||'top',pictureFit:b.pictureFit||'fill',textAlign:b.textAlign||'left',accent:b.accent||'purple',showHeadline:b.showHeadline!==false,showBody:b.showBody!==false});

const LAYOUTS:[string,string][]=[['card','Card'],['banner','Wide banner'],['feature','Picture feature'],['compact','Compact notice']];
const PLACEMENTS:[string,string][]=[['top','Top of Home'],['announcements','Announcements area'],['lower','Lower on Home']];
const SIZES:[string,string][]=[['compact','Compact'],['standard','Standard'],['large','Large']];
const PICTURE_POSITIONS:[string,string][]=[['top','On top'],['left','On the left'],['right','On the right'],['behind','Behind the words']];
const PICTURE_FITS:[string,string][]=[['fill','Fill the frame (may crop)'],['whole','Show the whole picture']];
const TEXT_ALIGNS:[string,string][]=[['left','Left'],['center','Centered']];
const ACCENTS:[string,string,string][]=[['purple','Purple','#8b5cf6'],['cyan','Cyan','#20e8ff'],['gold','Gold','#e9c979'],['pink','Pink','#ff4fd8']];

const headlineStyle:CSSProperties={display:'block',width:'100%',boxSizing:'border-box',margin:'8px 0',padding:12,background:'#0c1623',color:'#fff',border:'1px solid #526783',borderRadius:8,font:'inherit'};
const optionStyle=(selected:boolean):CSSProperties=>({padding:'10px 14px',fontSize:14,fontWeight:700,borderRadius:10,cursor:'pointer',...(selected?{}:{color:'#e8f1ff',background:'#14283a',border:'1px solid #526783'})});

function OptionGroup({label,options,value,onPick}:{label:string;options:[string,string][];value:string;onPick:(v:string)=>void}){
 return <div style={{margin:'14px 0'}}>
  <div style={{fontWeight:700,marginBottom:6}}>{label}</div>
  <div role="group" aria-label={label} style={{display:'flex',gap:6,flexWrap:'wrap'}}>
   {options.map(([v,text])=><button key={v} type="button" aria-pressed={value===v} className={value===v?'build-btn':'outline-btn'} style={optionStyle(value===v)} onClick={()=>onPick(v)}>{text}</button>)}
  </div>
 </div>;
}

function AppearanceControls({draft,set}:{draft:Draft;set:(patch:Partial<Draft>)=>void}){
 return <div>
  <OptionGroup label="How it looks" options={LAYOUTS} value={draft.layout} onPick={v=>set({layout:v as Draft['layout']})}/>
  <OptionGroup label="Where it sits on Home" options={PLACEMENTS} value={draft.placement} onPick={v=>set({placement:v as Draft['placement']})}/>
  <OptionGroup label="Size" options={SIZES} value={draft.size} onPick={v=>set({size:v as Draft['size']})}/>
  <OptionGroup label="Picture position" options={PICTURE_POSITIONS} value={draft.picturePosition} onPick={v=>set({picturePosition:v as Draft['picturePosition']})}/>
  <OptionGroup label="Picture fit" options={PICTURE_FITS} value={draft.pictureFit} onPick={v=>set({pictureFit:v as Draft['pictureFit']})}/>
  <OptionGroup label="Words lined up" options={TEXT_ALIGNS} value={draft.textAlign} onPick={v=>set({textAlign:v as Draft['textAlign']})}/>
  <div style={{margin:'14px 0'}}>
   <div style={{fontWeight:700,marginBottom:6}}>Accent color</div>
   <div role="group" aria-label="Accent color" style={{display:'flex',gap:6,flexWrap:'wrap'}}>
    {ACCENTS.map(([v,text,color])=><button key={v} type="button" aria-pressed={draft.accent===v} className={draft.accent===v?'build-btn':'outline-btn'} style={optionStyle(draft.accent===v)} onClick={()=>set({accent:v as Draft['accent']})}><span aria-hidden="true" style={{display:'inline-block',width:10,height:10,borderRadius:'50%',background:color,marginRight:6,verticalAlign:'middle'}}/>{text}</button>)}
   </div>
  </div>
  <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={draft.showHeadline} onChange={e=>set({showHeadline:e.target.checked})}/> Show the headline on the page</label>
  <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={draft.showBody} onChange={e=>set({showBody:e.target.checked})}/> Show the message on the page</label>
  <p><small>Turn both off and the picture stands on its own, like a flyer. The headline still names it here in Admin.</small></p>
 </div>;
}

function LivePreview({draft,imageSrc}:{draft:Draft;imageSrc?:string}){
 const shown={...draft,headline:draft.headline.trim()||'Your headline',body:draft.body};
 return <div style={{margin:'16px 0'}}>
  <div style={{fontWeight:700,marginBottom:6}}>Preview — exactly how it will look on Home</div>
  <div style={{background:'#0b0a10',borderRadius:14,padding:14}}>
   <BulletinCard bulletin={shown} imageSrc={imageSrc||undefined}/>
  </div>
 </div>;
}

export default function AdminBulletins(){
 const [owner,setOwner]=useState<boolean|null>(null);
 const [bulletins,setBulletins]=useState<Bulletin[]>([]);
 const [draft,setDraft]=useState<Draft>(emptyDraft()),[preview,setPreview]=useState('');
 const [editingId,setEditingId]=useState<number|null>(null),[editDraft,setEditDraft]=useState<Draft>(emptyDraft()),[editPreview,setEditPreview]=useState('');
 const [error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState<'post'|'save'|''>('');
 async function refresh(){
  const r=await fetch('/api/admin/bulletins',{cache:'no-store'});
  const data=await r.json();
  if(!r.ok)throw new Error(data.error||'Bulletins could not be loaded.');
  setOwner(!!data.owner);setBulletins(data.bulletins||[]);
 }
 useEffect(()=>{let cancelled=false;void (async()=>{try{await refresh();}catch(e){if(!cancelled)setError(e instanceof Error?e.message:'Bulletins could not be loaded.');}})();return()=>{cancelled=true;};},[]);
 async function uploadImage(file:File,apply:(imageKey:string,previewUrl:string)=>void){
  setError('');setStatus('Uploading the picture…');
  try{
   const form=new FormData();form.set('file',file);form.set('projectId','bulletins');
   const r=await fetch('/api/assets',{method:'POST',body:form});
   const data=await r.json();
   if(!r.ok||!data.storageKey)throw new Error(data.error||'The picture could not be uploaded.');
   apply(String(data.storageKey),URL.createObjectURL(file));
   setStatus('Picture attached — it will show with the bulletin.');
  }catch(e){setStatus('');setError(e instanceof Error?e.message:'The picture could not be uploaded.');}
 }
 async function post(){
  setBusy('post');setError('');setStatus('');try{
   const r=await fetch('/api/admin/bulletins',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(draft)});
   const data=await r.json();if(!r.ok)throw new Error(data.error||'The bulletin could not be posted.');
   setDraft(emptyDraft());setPreview('');
   await refresh();setStatus('Bulletin posted — it is on the signed-in Home page now.');
  }catch(e){setError(e instanceof Error?e.message:'The bulletin could not be posted.');}finally{setBusy('');}
 }
 async function saveAdjust(id:number){
  setBusy('save');setError('');setStatus('');try{
   const r=await fetch('/api/admin/bulletins',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,...editDraft})});
   const data=await r.json();if(!r.ok)throw new Error(data.error||'The bulletin could not be saved.');
   setEditingId(null);setEditPreview('');
   await refresh();setStatus('Bulletin adjusted — Home shows the new look now.');
  }catch(e){setError(e instanceof Error?e.message:'The bulletin could not be saved.');}finally{setBusy('');}
 }
 async function remove(id:number){
  setError('');setStatus('');try{
   const r=await fetch('/api/admin/bulletins',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});
   const data=await r.json();if(!r.ok)throw new Error(data.error||'The bulletin could not be removed.');
   if(editingId===id)setEditingId(null);
   await refresh();setStatus('Bulletin removed.');
  }catch(e){setError(e instanceof Error?e.message:'The bulletin could not be removed.');}
 }
 const patchDraft=(patch:Partial<Draft>)=>setDraft(d=>({...d,...patch}));
 const patchEdit=(patch:Partial<Draft>)=>setEditDraft(d=>({...d,...patch}));
 return <main className="help-page"><Link href="/admin">← Admin dashboard</Link><h1>Landing bulletins</h1>
 <p>Announcements for everyone signed in, shown on the Home page. Only your account can post them. You choose what each one says and how it appears — its look, where it sits, its size, and how its picture is shown.</p>
 {error&&<p role="alert">{error}</p>}
 {owner===false&&<p role="alert">Bulletins are posted from the site owner&apos;s account only.</p>}
 {owner===true&&<>
  <section><h2>Post a bulletin</h2>
   <label>Headline<input style={headlineStyle} value={draft.headline} onChange={e=>patchDraft({headline:e.target.value})} maxLength={140} placeholder="e.g. Game Night is live for everyone"/></label>
   <label>Message<textarea value={draft.body} onChange={e=>patchDraft({body:e.target.value})} maxLength={600} placeholder="A few short lines, in plain words."/></label>
   <label>Picture (optional)<input type="file" accept="image/*" onChange={e=>{const f=e.target.files?.[0];if(f)void uploadImage(f,(imageKey,url)=>{patchDraft({imageKey});setPreview(url);});}}/></label>
   {draft.imageKey&&<p><button type="button" className="outline-btn" onClick={()=>{patchDraft({imageKey:''});setPreview('');}}>Remove picture</button></p>}
   <AppearanceControls draft={draft} set={patchDraft}/>
   <LivePreview draft={draft} imageSrc={preview}/>
   <button className="build-btn" disabled={!!busy||!draft.headline.trim()} onClick={()=>void post()}>{busy==='post'?'Posting…':'Post bulletin'}</button>
   {status&&<p role="status">{status}</p>}
  </section>
  <section><h2>Live now ({bulletins.length})</h2>
   {!bulletins.length?<p>No bulletins posted. The Home page shows no announcements until one is.</p>:bulletins.map(b=><article key={b.id}>
    <BulletinCard bulletin={b}/>
    <p><strong>{b.headline}</strong></p>
    <p><small>{b.createdAt?new Date(b.createdAt).toLocaleString():''}</small></p>
    {editingId===b.id?<div>
     <h3>Adjust this bulletin</h3>
     <label>Headline<input style={headlineStyle} value={editDraft.headline} onChange={e=>patchEdit({headline:e.target.value})} maxLength={140}/></label>
     <label>Message<textarea value={editDraft.body} onChange={e=>patchEdit({body:e.target.value})} maxLength={600}/></label>
     <label>Picture (optional)<input type="file" accept="image/*" onChange={e=>{const f=e.target.files?.[0];if(f)void uploadImage(f,(imageKey,url)=>{patchEdit({imageKey});setEditPreview(url);});}}/></label>
     {editDraft.imageKey&&<p><button type="button" className="outline-btn" onClick={()=>{patchEdit({imageKey:''});setEditPreview('');}}>Remove picture</button></p>}
     <AppearanceControls draft={editDraft} set={patchEdit}/>
     <LivePreview draft={editDraft} imageSrc={editPreview}/>
     <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
      <button type="button" className="build-btn" disabled={!!busy||!editDraft.headline.trim()} onClick={()=>void saveAdjust(b.id)}>{busy==='save'?'Saving…':'Save changes'}</button>
      <button type="button" className="outline-btn" disabled={!!busy} onClick={()=>{setEditingId(null);setEditPreview('');}}>Cancel</button>
     </div>
    </div>:<div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
     <button type="button" className="build-btn" onClick={()=>{setEditingId(b.id);setEditDraft(draftOf(b));setEditPreview('');}}>Adjust appearance</button>
     <button type="button" className="outline-btn" onClick={()=>void remove(b.id)}>Delete bulletin</button>
    </div>}
   </article>)}
  </section>
 </>}
 </main>;
}
