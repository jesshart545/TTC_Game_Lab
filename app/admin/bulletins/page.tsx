"use client";
import {useEffect,useState} from 'react';
import Link from 'next/link';

type Bulletin={id:number;headline:string;body:string;imageKey:string;createdBy:string;createdAt:string|null};

export default function AdminBulletins(){
 const [owner,setOwner]=useState<boolean|null>(null);
 const [bulletins,setBulletins]=useState<Bulletin[]>([]);
 const [headline,setHeadline]=useState(''),[body,setBody]=useState(''),[imageKey,setImageKey]=useState(''),[preview,setPreview]=useState('');
 const [error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 async function refresh(){
  const r=await fetch('/api/admin/bulletins',{cache:'no-store'});
  const data=await r.json();
  if(!r.ok)throw new Error(data.error||'Bulletins could not be loaded.');
  setOwner(!!data.owner);setBulletins(data.bulletins||[]);
 }
 useEffect(()=>{let cancelled=false;void (async()=>{try{await refresh();}catch(e){if(!cancelled)setError(e instanceof Error?e.message:'Bulletins could not be loaded.');}})();return()=>{cancelled=true;};},[]);
 async function uploadImage(file:File){
  setError('');setStatus('Uploading the picture…');
  try{
   const form=new FormData();form.set('file',file);form.set('projectId','bulletins');
   const r=await fetch('/api/assets',{method:'POST',body:form});
   const data=await r.json();
   if(!r.ok||!data.storageKey)throw new Error(data.error||'The picture could not be uploaded.');
   setImageKey(String(data.storageKey));setStatus('Picture attached — it will show with the bulletin.');
  }catch(e){setStatus('');setError(e instanceof Error?e.message:'The picture could not be uploaded.');}
 }
 async function post(){
  setBusy(true);setError('');setStatus('');try{
   const r=await fetch('/api/admin/bulletins',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({headline,body,imageKey})});
   const data=await r.json();if(!r.ok)throw new Error(data.error||'The bulletin could not be posted.');
   setHeadline('');setBody('');setImageKey('');setPreview('');
   await refresh();setStatus('Bulletin posted — it is on the signed-in Home page now.');
  }catch(e){setError(e instanceof Error?e.message:'The bulletin could not be posted.');}finally{setBusy(false);}
 }
 async function remove(id:number){
  setError('');setStatus('');try{
   const r=await fetch('/api/admin/bulletins',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});
   const data=await r.json();if(!r.ok)throw new Error(data.error||'The bulletin could not be removed.');
   await refresh();setStatus('Bulletin removed.');
  }catch(e){setError(e instanceof Error?e.message:'The bulletin could not be removed.');}
 }
 return <main className="help-page"><Link href="/admin">← Admin dashboard</Link><h1>Landing bulletins</h1>
 <p>Announcements for everyone signed in, shown near the top of the Home page. Only your account can post them.</p>
 {error&&<p role="alert">{error}</p>}
 {owner===false&&<p role="alert">Bulletins are posted from the site owner&apos;s account only.</p>}
 {owner===true&&<>
  <section><h2>Post a bulletin</h2>
   <label>Headline<input value={headline} onChange={e=>setHeadline(e.target.value)} maxLength={140} placeholder="e.g. Game Night is live for everyone"/></label>
   <label>Message<textarea value={body} onChange={e=>setBody(e.target.value)} maxLength={600} placeholder="A few short lines, in plain words."/></label>
   <label>Picture (optional)<input type="file" accept="image/*" onChange={e=>{const f=e.target.files?.[0];if(f){setPreview(URL.createObjectURL(f));void uploadImage(f);}}}/></label>
   {imageKey&&<p>{preview&&<img src={preview} alt="" style={{maxWidth:240,borderRadius:8}}/>} <button type="button" className="outline-btn" onClick={()=>{setImageKey('');setPreview('');}}>Remove picture</button></p>}
   <button className="build-btn" disabled={busy||!headline.trim()} onClick={()=>void post()}>{busy?'Posting…':'Post bulletin'}</button>
   {status&&<p role="status">{status}</p>}
  </section>
  <section><h2>Live now ({bulletins.length})</h2>
   {!bulletins.length?<p>No bulletins posted. The Home page shows no announcements section until one is.</p>:bulletins.map(b=><article key={b.id}>
    {b.imageKey&&<img src={`/api/bulletins/image?key=${encodeURIComponent(b.imageKey)}`} alt="" style={{maxWidth:240,borderRadius:8}}/>}
    <p><strong>{b.headline}</strong></p>
    {b.body&&<p style={{whiteSpace:'pre-wrap'}}>{b.body}</p>}
    <p><small>{b.createdAt?new Date(b.createdAt).toLocaleString():''}</small></p>
    <button type="button" className="outline-btn" onClick={()=>void remove(b.id)}>Delete bulletin</button>
   </article>)}
  </section>
 </>}
 </main>;
}
