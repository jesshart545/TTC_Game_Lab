import { getDb } from './db';
import type { Project } from './project';
import { cardTransition, drawProducedContent, freshCardState, publicCardState, scrubCardState, cardPhase, isAnyCardShowing, type CardAction, type CardState } from './question-cards';
let schema:Promise<unknown>|null=null;
export async function ensureCards(db:NonNullable<ReturnType<typeof getDb>>){if(!schema)schema=db`CREATE TABLE IF NOT EXISTS live_cards (project_id TEXT NOT NULL, tool_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0, data JSONB NOT NULL, PRIMARY KEY(project_id,tool_id))`.catch(e=>{schema=null;throw e;});await schema;}
export async function readCards(db:NonNullable<ReturnType<typeof getDb>>,project:Project,privateView=false){
 await ensureCards(db);const rows=await db`SELECT tool_id,data FROM live_cards WHERE project_id=${project.id}`;
 return Object.fromEntries(rows.flatMap(row=>{const tool=project.gameTools.find(t=>t.id===row.tool_id&&t.enabled);return tool?[[row.tool_id,privateView?scrubCardState(project,tool,row.data as CardState):publicCardState(project,tool,scrubCardState(project,tool,row.data as CardState))]]:[];}));
}
export async function changeCard(db:NonNullable<ReturnType<typeof getDb>>,project:Project,toolId:string,action:CardAction,expectedVersion?:number,text=''){
 const tool=project.gameTools.find(t=>t.id===toolId&&t.enabled&&t.inOverlayBuild&&(t.type==='question-card'||t.type==='blank-card'||t.type==='random-picker'||t.type==='scoreboard'||t.type==='game-tool-list'));
 if(!tool)throw new Error('This card system is not connected in the published project.');
 await ensureCards(db);const empty=freshCardState();
 await db`INSERT INTO live_cards(project_id,tool_id,data) VALUES(${project.id},${toolId},${empty}) ON CONFLICT DO NOTHING`;
 const rows=await db`SELECT version,data FROM live_cards WHERE project_id=${project.id} AND tool_id=${toolId}`;
 const previous=rows[0].data as CardState;
 if(expectedVersion!==undefined&&expectedVersion!==Number(rows[0].version))throw new Error('The active question changed. Refresh the card controls and try again.');
 const next=cardTransition(project,tool,previous,action,Date.now(),undefined,text);
 // Draw-first (Jessica, 2026-12-17 19:33 CST): on a press the draw
 // takes place FIRST and the card shows only after the draw has
 // produced a question. A draw action that leaves the card hidden
 // — an empty pool, no unused question, no picked card — produced
 // nothing, so it commits nothing: the press is a no-op visually
 // and the overlay stays on / reverts to the animated background,
 // never a blank card. cardTransition already throws for an empty
 // pool; this guard closes the same hole for any draw that
 // "succeeds" without content. A hide/clear/new-game is not a draw
 // and is never guarded — clearing is meant to leave nothing showing.
 const isDraw=action==='draw'||action==='show'||action==='manual'||(action==='toggle'&&(previous.cleared||!previous.question));
 if(isDraw&&!drawProducedContent(project,tool,next))throw new Error('No question could be drawn. Add questions to this card system first.');
 // A stored state with no visible content never carries the sticky
 // frameDrawn flag (the blank-card scrub): after a clear or a Reset
 // the saved state holds no frame to show, so a fresh audience load
 // can never open on a blank card.
 const stored=scrubCardState(project,tool,next);
 const updated=await db`UPDATE live_cards SET data=${stored},version=${stored.version} WHERE project_id=${project.id} AND tool_id=${toolId} AND version=${previous.version} RETURNING data`;
 if(!updated.length)throw new Error('Another question action just finished. Try again from the current question.');
 // A hide ends the round (Jessica, 2026-12-21): when the last
 // card leaves the overlay, the question timer stops with it and
 // goes back to its chosen value — otherwise the next Start press
 // only pauses a stale countdown instead of starting fresh. A
 // clip card timing in its own spot is untouched, and a scoreboard
 // or list action never stops the timer. The timer table may not
 // exist yet (no timer press ever); a missing table is nothing to
 // stop, so this is best-effort.
 if((tool.type==='question-card'||tool.type==='blank-card'||tool.type==='random-picker')&&cardPhase(project,tool,stored)==='hidden'){
  try{
   const all=await db`SELECT tool_id,data FROM live_cards WHERE project_id=${project.id}`;
   const states=Object.fromEntries(all.flatMap(r=>{const t=project.gameTools.find(x=>x.id===r.tool_id&&x.enabled);return t?[[r.tool_id,r.data as CardState]]:[];}));
   if(!isAnyCardShowing(project,states)){
    const timerRows=await db`SELECT tool_id,target FROM live_timer_states WHERE project_id=${project.id}`;
    const now=Date.now();
    for(const r of timerRows){if(r.target==='clip')continue;await db`UPDATE live_timer_states SET visible=FALSE, running=FALSE, remaining=COALESCE(duration, remaining), at=${now} WHERE project_id=${project.id} AND tool_id=${r.tool_id}`;}
   }
  }catch{/* no timer rows to stop */}
 }
 return stored;
}

