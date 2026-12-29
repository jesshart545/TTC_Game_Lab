"use client";
import {useEffect,useState} from 'react';
import Link from 'next/link';

type Presence={status:'green'|'yellow'|'red';lastSeenAt:string|null;words:string;loggedOut:boolean};
type Membership={status:string|null;label:string;trialEndsAt:string|null};
type SiteUser={id:string;email:string;name:string|null;createdAt:string|null;presence?:Presence;membership?:Membership};

const DOT_COLORS:Record<Presence['status'],string>={green:'#35d07f',yellow:'#e8c33a',red:'#e05252'};
const DOT_LABELS:Record<Presence['status'],string>={green:'Active in the last 30 minutes',yellow:'Signed in but idle for 30 minutes to 2 hours',red:'Logged out or idle for 2 hours or more'};

export default function AdminUsersPage(){
 const [users,setUsers]=useState<SiteUser[]|null>(null);
 const [error,setError]=useState(''),[detail,setDetail]=useState('');
 useEffect(()=>{let cancelled=false;void (async()=>{
  try{
   const r=await fetch('/api/admin/users',{cache:'no-store'});
   const data=await r.json();
   if(!r.ok){if(data.detail)setDetail(String(data.detail));throw new Error(data.error||'User list could not be loaded.');}
   if(!cancelled)setUsers(data.users||[]);
  }catch(e){if(!cancelled)setError(e instanceof Error?e.message:'User list could not be loaded.');}
 })();return()=>{cancelled=true;};},[]);
 // Presence arrives only in the site owner's payload — for every
 // other admin the field is absent and this column never renders.
 const showPresence=!!users?.some(u=>u.presence);
 return <main className="help-page"><Link href="/">← TTCGameLab</Link><h1>Registered users</h1><p>Admin only. Everyone who has signed up for the site.</p>
 {error&&<p role="alert">{error}</p>}{detail&&<p><small>Database said: {detail}</small></p>}
 {users===null&&!error&&<p>Loading…</p>}
 {users!==null&&<>
  <p><strong>{users.length}</strong> {users.length===1?'account':'accounts'}</p>
  {!users.length?<p>No accounts yet.</p>:<table><thead><tr><th>Email</th><th>Name</th><th>Signed up</th><th>Membership</th>{showPresence&&<th>Activity</th>}</tr></thead><tbody>
   {users.map(u=><tr key={u.id}><td>{u.email||'—'}</td><td>{u.name||'—'}</td><td>{u.createdAt?new Date(u.createdAt).toLocaleDateString():'—'}</td><td>{u.membership?u.membership.label:'—'}{u.membership?.status==='trial'&&u.membership.trialEndsAt?` · ends ${new Date(u.membership.trialEndsAt).toLocaleDateString()}`:''}</td>{showPresence&&<td>{u.presence?<span><span aria-hidden="true" title={DOT_LABELS[u.presence.status]} style={{display:'inline-block',width:10,height:10,borderRadius:'50%',background:DOT_COLORS[u.presence.status],marginRight:7}}/><span className="sr-only">{DOT_LABELS[u.presence.status]}: </span>{u.presence.loggedOut?(u.presence.lastSeenAt?`logged out · last active ${u.presence.words}`:'logged out'):u.presence.words}</span>:'—'}</td>}</tr>)}
  </tbody></table>}
 </>}
 </main>;
}
