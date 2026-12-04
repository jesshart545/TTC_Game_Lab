import {NextResponse} from 'next/server';
import {requireCreator,isAdmin} from '../../../../lib/auth/server';
import {getDb,getAuthDb} from '../../../../lib/db';
import {isSiteOwner} from '../../../../lib/site-owner';
import {presenceByUserId,presenceView} from '../../../../lib/presence';

export async function GET(){
 const user=await requireCreator();
 if(!user||!isAdmin(user))return NextResponse.json({error:'Admin access required.'},{status:403});
 const db=getDb();
 if(!db)return NextResponse.json({error:'User list is unavailable right now. Please try again later.'},{status:503});
 const authDb=getAuthDb()??db;
 try{
  const rows=await authDb`SELECT id,email,name,"createdAt" FROM neon_auth.user ORDER BY "createdAt" DESC LIMIT 500`;
  const users=rows.map((r:any)=>({id:String(r.id),email:String(r.email||''),name:r.name?String(r.name):null,createdAt:r.createdAt?new Date(r.createdAt).toISOString():null}));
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
  return NextResponse.json({users},{headers:{'Cache-Control':'no-store'}});
 }catch(e){
  const detail = e instanceof Error ? e.message : String(e);
  console.error('[admin/users] query failed:', detail);
  return NextResponse.json({error:'User list could not be loaded.', detail},{status:503});
 }
}
