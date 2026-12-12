"use client";
import {useEffect,useState} from 'react';
import Link from 'next/link';

type Message={id:number;email?:string;topic:string;message:string;page?:string;status:string;admin_reply?:string|null;admin_reply_at?:string|null};
type MailboxView='user'|'system';

function ReplyForm({m,onDone}:{m:Message;onDone:()=>Promise<void>}){
 const [draft,setDraft]=useState(m.admin_reply||'');
 const [busy,setBusy]=useState(false),[note,setNote]=useState('');
 async function sendReply(){
  setBusy(true);setNote('');try{
   const r=await fetch('/api/help',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:Number(m.id),reply:draft})});
   const data=await r.json();if(!r.ok)throw new Error(data.error||'Reply could not be sent.');
   setNote(data.emailed?'Reply saved and emailed to the user.':'Reply saved. The email copy could not be sent, so the user will see it on the site.');
   await onDone();
  }catch(e){setNote(e instanceof Error?e.message:'Reply could not be sent.');}finally{setBusy(false);}
 }
 return <div>
  <label>Your reply<textarea value={draft} onChange={e=>setDraft(e.target.value)} minLength={1} maxLength={5000} placeholder="Write a reply — the user sees it on the site and also gets it by email."/></label>
  <button className="build-btn" disabled={busy||!draft.trim()} onClick={()=>void sendReply()}>{busy?'Sending…':m.admin_reply?'Update reply':'Send reply'}</button>
  {note&&<p role="status">{note}</p>}
 </div>;
}

export default function AdminMailbox(){
 const [admin,setAdmin]=useState<boolean|null>(null);
 const [messages,setMessages]=useState<Message[]>([]);
 const [view,setView]=useState<MailboxView>('user');
 const [counts,setCounts]=useState<{user:number;system:number}|null>(null);
 const [error,setError]=useState(''),[status,setStatus]=useState('');
 const [bulkBusy,setBulkBusy]=useState(false);
 async function refresh(which:MailboxView=view){
  const r=await fetch(`/api/help?view=${which}`,{cache:'no-store'});
  const data=await r.json();
  if(!r.ok)throw new Error(data.error||'Mailbox could not be loaded.');
  setAdmin(!!data.admin);setMessages(data.messages||[]);if(data.counts)setCounts(data.counts);
 }
 useEffect(()=>{let cancelled=false;void (async()=>{try{await refresh('user');}catch(e){if(!cancelled)setError(e instanceof Error?e.message:'Mailbox could not be loaded.');}})();return()=>{cancelled=true;};},[]);
 async function switchView(next:MailboxView){
  setView(next);setError('');
  try{await refresh(next);}catch(e){setError(e instanceof Error?e.message:'Mailbox could not be loaded.');}
 }
 async function setReviewStatus(id:number,newStatus:string){
  setStatus('');try{
   const r=await fetch('/api/help',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,status:newStatus})});
   const data=await r.json();if(!r.ok)throw new Error(data.error||'Status could not be saved.');
   await refresh();
  }catch(e){setStatus(e instanceof Error?e.message:'Update failed.');}
 }
 async function markAll(newStatus:'Reviewed'|'Resolved'){
  const side=view==='system'?'system alerts':'user feedback';
  const total=counts?counts[view]:messages.length;
  if(!window.confirm(`Mark all ${total} ${side} as ${newStatus}?`))return;
  setBulkBusy(true);setStatus('');try{
   const r=await fetch('/api/help',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({bulk:true,view,status:newStatus})});
   const data=await r.json();if(!r.ok)throw new Error(data.error||'Statuses could not be saved.');
   await refresh();
   setStatus(`Marked ${data.updated} ${side} as ${newStatus}.`);
  }catch(e){setStatus(e instanceof Error?e.message:'Update failed.');}finally{setBulkBusy(false);}
 }
 return <main className="help-page"><Link href="/admin">← Admin dashboard</Link><h1>Support mailbox</h1>
 {error&&<p role="alert">{error}</p>}
 {admin===false&&<p role="alert">Admin access required.</p>}
 {admin===true&&<>
  <div role="tablist" aria-label="Mailbox views" style={{display:'flex',gap:8,margin:'12px 0'}}>
   <button type="button" role="tab" aria-selected={view==='user'} className={view==='user'?'build-btn':'outline-btn'} onClick={()=>void switchView('user')}>User feedback{counts?` (${counts.user})`:''}</button>
   <button type="button" role="tab" aria-selected={view==='system'} className={view==='system'?'build-btn':'outline-btn'} onClick={()=>void switchView('system')}>System alerts{counts?` (${counts.system})`:''}</button>
  </div>
  {view==='system'&&<p>Automated alerts the site files for the admin — Jewel failure audits and system notices. They are kept apart so real feedback is never buried.</p>}
  {messages.length>0&&<div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'12px 0'}}>
   <button type="button" className="outline-btn" disabled={bulkBusy} onClick={()=>void markAll('Reviewed')}>Mark all {view==='system'?'system alerts':'user feedback'} as Reviewed</button>
   <button type="button" className="outline-btn" disabled={bulkBusy} onClick={()=>void markAll('Resolved')}>Mark all {view==='system'?'system alerts':'user feedback'} as Resolved</button>
  </div>}
  {!messages.length?<p>{view==='user'?'No user feedback yet.':'No system alerts.'}</p>:messages.map(m=><article key={m.id}><strong>{m.topic} · {m.status}</strong>{m.email&&<p>{m.email}</p>}<p style={{whiteSpace:'pre-wrap'}}>{m.message}</p>{m.page&&<small>{m.page}</small>}{m.admin_reply&&<div><p><strong>Your reply</strong>{m.admin_reply_at&&<small> · {new Date(m.admin_reply_at).toLocaleString()}</small>}</p><p style={{whiteSpace:'pre-wrap'}}>{m.admin_reply}</p></div>}<label>Review status<select value={m.status} onChange={e=>void setReviewStatus(m.id,e.target.value)}>{['New','Reviewed','Resolved'].map(s=><option key={s}>{s}</option>)}</select></label>{view==='user'&&<ReplyForm key={`reply-${m.id}-${m.admin_reply_at||''}`} m={m} onDone={()=>refresh()}/>}</article>)}
  {status&&<p role="status">{status}</p>}
 </>}
 </main>;
}
