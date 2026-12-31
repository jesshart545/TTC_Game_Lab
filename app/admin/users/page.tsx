"use client";
import {useEffect,useState} from 'react';
import Link from 'next/link';

type Presence={status:'green'|'yellow'|'red';lastSeenAt:string|null;words:string;loggedOut:boolean};
type Membership={status:string|null;label:string;trialEndsAt:string|null};
type SiteUser={id:string;email:string;name:string|null;createdAt:string|null;presence?:Presence;membership?:Membership};
type StampResult={totalPreCutoff:number;stamped:number;alreadyLifetime:number;corrected:number};

const DOT_COLORS:Record<Presence['status'],string>={green:'#35d07f',yellow:'#e8c33a',red:'#e05252'};
const DOT_LABELS:Record<Presence['status'],string>={green:'Active in the last 30 minutes',yellow:'Signed in but idle for 30 minutes to 2 hours',red:'Logged out or idle for 2 hours or more'};

export default function AdminUsersPage(){
 const [users,setUsers]=useState<SiteUser[]|null>(null);
 const [canStamp,setCanStamp]=useState(false);
 const [error,setError]=useState(''),[detail,setDetail]=useState('');
 const [stampStep,setStampStep]=useState<'idle'|'confirm'|'running'>('idle');
 const [stampResult,setStampResult]=useState<StampResult|null>(null);
 const [stampError,setStampError]=useState('');
 useEffect(()=>{let cancelled=false;void (async()=>{
  try{
   const r=await fetch('/api/admin/users',{cache:'no-store'});
   const data=await r.json();
   if(!r.ok){if(data.detail)setDetail(String(data.detail));throw new Error(data.error||'User list could not be loaded.');}
   if(!cancelled){setUsers(data.users||[]);setCanStamp(!!data.canStamp);}
  }catch(e){if(!cancelled)setError(e instanceof Error?e.message:'User list could not be loaded.');}
 })();return()=>{cancelled=true;};},[]);
 // After a stamp run the list is reloaded so the Membership column
 // shows the stamp's effect right away. A failed reload leaves the
 // stamp's own result on screen — the stamp already happened.
 async function reloadUsers(){
  try{
   const r=await fetch('/api/admin/users',{cache:'no-store'});
   const data=await r.json();
   if(r.ok){setUsers(data.users||[]);setCanStamp(!!data.canStamp);}
  }catch{/* the stamp result above stays as the record of the run */}
 }
 async function runStamp(){
  setStampStep('running');setStampError('');setStampResult(null);
  try{
   const r=await fetch('/api/admin/memberships/stamp-lifetime',{method:'POST'});
   const data=await r.json();
   if(!r.ok)throw new Error(data.error||'The lifetime stamp could not be run. Please try again.');
   setStampResult({totalPreCutoff:Number(data.totalPreCutoff)||0,stamped:Number(data.stamped)||0,alreadyLifetime:Number(data.alreadyLifetime)||0,corrected:Number(data.corrected)||0});
   setStampStep('idle');
   await reloadUsers();
  }catch(e){setStampError(e instanceof Error?e.message:'The lifetime stamp could not be run. Please try again.');setStampStep('idle');}
 }
 // Presence arrives only in the site owner's payload — for every
 // other admin the field is absent and this column never renders.
 const showPresence=!!users?.some(u=>u.presence);
 return <main className="help-page"><Link href="/">← TTCGameLab</Link><h1>Registered users</h1><p>Admin only. Everyone who has signed up for the site.</p>
 {error&&<p role="alert">{error}</p>}{detail&&<p><small>Database said: {detail}</small></p>}
 {users===null&&!error&&<p>Loading…</p>}
 {users!==null&&<>
  {canStamp&&<section aria-label="Lifetime stamp"><h2>Lifetime stamp</h2>
  <p>Accounts created before January 1, 2027 are free forever. This one-time stamp locks that in for every one of those accounts. It is safe to run more than once — accounts that are already stamped are left as they are.</p>
  {stampStep==='confirm'
   ?<p><button type="button" onClick={()=>{void runStamp();}}>Run it</button>{' '}<button type="button" onClick={()=>setStampStep('idle')}>Cancel</button></p>
   :<p><button type="button" disabled={stampStep==='running'} onClick={()=>{setStampError('');setStampStep('confirm');}}>{stampStep==='running'?'Running…':'Run the lifetime stamp'}</button></p>}
  {stampError&&<p role="alert">{stampError}</p>}
  {stampResult&&<p>Stamp done. Accounts from before the cutoff: <strong>{stampResult.totalPreCutoff}</strong> · newly stamped: <strong>{stampResult.stamped}</strong> · already lifetime: <strong>{stampResult.alreadyLifetime}</strong> · corrected: <strong>{stampResult.corrected}</strong></p>}
  </section>}
  <p><strong>{users.length}</strong> {users.length===1?'account':'accounts'}</p>
  {!users.length?<p>No accounts yet.</p>:<table><thead><tr><th>Email</th><th>Name</th><th>Signed up</th><th>Membership</th>{showPresence&&<th>Activity</th>}</tr></thead><tbody>
   {users.map(u=><tr key={u.id}><td>{u.email||'—'}</td><td>{u.name||'—'}</td><td>{u.createdAt?new Date(u.createdAt).toLocaleDateString():'—'}</td><td>{u.membership?u.membership.label:'—'}{u.membership?.status==='trial'&&u.membership.trialEndsAt?` · ends ${new Date(u.membership.trialEndsAt).toLocaleDateString()}`:''}</td>{showPresence&&<td>{u.presence?<span><span aria-hidden="true" title={DOT_LABELS[u.presence.status]} style={{display:'inline-block',width:10,height:10,borderRadius:'50%',background:DOT_COLORS[u.presence.status],marginRight:7}}/><span className="sr-only">{DOT_LABELS[u.presence.status]}: </span>{u.presence.loggedOut?(u.presence.lastSeenAt?`logged out · last active ${u.presence.words}`:'logged out'):u.presence.words}</span>:'—'}</td>}</tr>)}
  </tbody></table>}
 </>}
 </main>;
}
