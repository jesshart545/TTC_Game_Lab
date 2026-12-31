import {NextResponse} from 'next/server';
import {requireCreator,hasAdminAccess,isAdmin} from '../../../../lib/auth/server';
import {getDb,getAuthDb} from '../../../../lib/db';
import {isSiteOwner} from '../../../../lib/site-owner';
import {presenceByUserId,presenceView} from '../../../../lib/presence';
import {ensureMembershipSchema} from '../../../../lib/membership-server';
import {resolveMembership, membershipLabel} from '../../../../lib/membership';

export async function GET(){
 const user=await requireCreator();
 if(!user||!hasAdminAccess(user))return NextResponse.json({error:'Admin access required.'},{status:403});
 const db=getDb();
 if(!db)return NextResponse.json({error:'User list is unavailable right now. Please try again later.'},{status:503});
 const authDb=getAuthDb()??db;
 try{
  const rows=await authDb`SELECT id,email,name,"createdAt" FROM neon_auth.user ORDER BY "createdAt" DESC LIMIT 500`;
  const users=rows.map((r:any)=>({id:String(r.id),email:String(r.email||''),name:r.name?String(r.name):null,createdAt:r.createdAt?new Date(r.createdAt).toISOString():null}));
  // Membership is admin-only (billing detail never reaches end
  // users): each row's status resolves from the memberships table
  // and the sign-up date against the Jan 1, 2027 switch-on, the
  // same rule the site enforces — read-only here, nothing is
  // stamped by listing the users.
  try{
   await ensureMembershipSchema(db);
   const ids=users.map(u=>u.id);
   const mrows=ids.length?await db`SELECT user_id,status,trial_ends_at FROM memberships WHERE user_id = ANY(${ids})`:[];
   const byId=new Map((mrows as any[]).map((m:any)=>[String(m.user_id),m]));
   for(const u of users){
    const createdAtMs=u.createdAt?Date.parse(u.createdAt):null;
    const resolved=resolveMembership({createdAtMs,row:byId.get(u.id)??null,nowMs:Date.now()});
    (u as any).membership=resolved.status?{status:resolved.status,label:membershipLabel(resolved.status),trialEndsAt:resolved.trialEndsAtMs?new Date(resolved.trialEndsAtMs).toISOString():null}:{status:null,label:'Unknown',trialEndsAt:null};
   }
  }catch{/* membership lookup failing never blocks the user list */}
  // Presence is the SITE OWNER's alone (Jessica, 2026-11-30): the
  // presence field is attached only when the viewer is her account.
  // Every other admin — and every other caller — gets the user list
  // exactly as before, with no presence data anywhere in the payload.
  if(isSiteOwner(user)){
   const presence=await presenceByUserId(db);
   const now=Date.now();
   for(const u of users){
    const facts=presence.get(u.id)||{lastSeenAt:null,signedOutAt:null};
    (u as any).presence=presenceView(facts,now);
   }
  }
  // The lifetime stamp is FULL-admin only (its endpoint gates on
  // isAdmin), while this list also serves team admins. canStamp is
  // computed here, server-side, so the users page can show the stamp
  // control to exactly the accounts allowed to run it — a team admin
  // gets false and never sees the control.
  return NextResponse.json({users,canStamp:isAdmin(user)},{headers:{'Cache-Control':'no-store'}});
 }catch(e){
  const detail = e instanceof Error ? e.message : String(e);
  console.error('[admin/users] query failed:', detail);
  return NextResponse.json({error:'User list could not be loaded.', detail},{status:503});
 }
}
