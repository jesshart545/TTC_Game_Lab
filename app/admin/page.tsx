"use client";
import {useEffect,useState} from 'react';
import Link from 'next/link';

export default function AdminDashboard(){
 const [admin,setAdmin]=useState<boolean|null>(null);
 const [owner,setOwner]=useState(false);
 const [teamAdmin,setTeamAdmin]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{let cancelled=false;void (async()=>{
  try{
   const r=await fetch('/api/help',{cache:'no-store'});
   const data=await r.json();
   if(!r.ok)throw new Error(data.error||'Could not check admin status.');
   if(!cancelled){setAdmin(!!data.admin);setOwner(!!data.owner);setTeamAdmin(!!data.teamAdmin);}
  }catch(e){if(!cancelled)setError(e instanceof Error?e.message:'Could not check admin status.');}
 })();return()=>{cancelled=true;};},[]);
 return <main className="help-page"><Link href="/">← TTCGameLab</Link><h1>Admin dashboard</h1>
 {error&&<p role="alert">{error}</p>}
 {admin===null&&!error&&<p>Loading…</p>}
 {admin===false&&<p role="alert">Admin access required. Sign in with an admin account to use this dashboard.</p>}
 {admin===true&&<>
  <p role="status">Signed in as admin.</p>
  <section><h2>Manage</h2><ul>
   <li><Link href="/admin/users">Registered users</Link> — every signup email, name, and signup date.</li>
   <li><Link href="/admin/mailbox">Support mailbox</Link> — messages sent to the admin, with review status.</li>
   {owner&&<li><Link href="/admin/bulletins">Landing bulletins</Link> — announcements shown on the signed-in Home page. Owner only.</li>}
   {(owner||teamAdmin)&&<li><Link href="/admin/health">Site health</Link> — the rundown of failures from across the site and how each one resolved. Owner and team admins.</li>}
   <li><Link href="/admin/protection">Project protection</Link> — nightly project backups, restore a project from a backup, and the deletion audit log.</li>
  </ul></section>
 </>}
 </main>;
}
