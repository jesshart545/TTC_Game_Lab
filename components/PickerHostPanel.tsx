"use client";
import {useState} from 'react';
import type {GameTool,Project} from '../lib/project';
import {pickerCards} from '../lib/card-lists';
import {freshCardState,type CardState,type CardAction} from '../lib/question-cards';
import {YIPPEE_KI_YAY_PROJECT_ID} from '../lib/project';
import WyrChoosePopup from './WyrChoosePopup';
export default function PickerHostPanel({project,tool,state,onCommand}:{project:Project;tool:GameTool;state?:CardState;onCommand:(id:string,action:CardAction,text?:string)=>void|Promise<void>|Promise<CardState>}){
 // A dashboard-only picker (the Yippee Ki Yay clip lists, Jessica,
 // 2026-12-17/18) draws titles the host searches for on YouTube: the
 // drawn title shows ONLY here, on the dashboard — never on the
 // overlay. Its draw keeps the card cleared (cardTransition
 // 'draw-private'), so the private pick below is shown whenever a
 // title has been drawn, not only while something is showing, and
 // its button always draws a fresh title — there is nothing on the
 // overlay to remove first. Every other picker is unchanged.
 const dashboardOnly=(tool.config||{}).dashboardOnly===true;
 const noun=dashboardOnly?'title':tool.config.source==='images'?'image':'card';
 const connected=project.controls.some(c=>c.action===`cards.toggle.${tool.id}`);
 // The Would You Rather chooser (Jessica, 2026-12-20): on the Yippee
 // dashboard the image picker gets a button that opens a pop-up with
 // the WYR picture library, so the host can pick a specific picture
 // instead of the random draw. It replaces the text-only manual list
 // for this picker — the host picks from pictures, and the pick is
 // staged (not shown) until the Would You Rather button shows it.
 // Every other picker keeps the manual list exactly as before.
 // The Would You Rather panel (Jessica, 2026-12-20) has no "Start new
 // game" button: the WYR Draw area is Draw/Remove plus the chooser —
 // resetting the whole game lives on the dashboard's Reset game
 // control, not in a draw panel. Every other picker keeps its own
 // per-picker reset exactly as before.
 const isWyrChooser=project.id===YIPPEE_KI_YAY_PROJECT_ID&&(tool.config||{}).source==='images';
 const cards=pickerCards(project,tool);
 const current=state||freshCardState(),remaining=cards.filter(c=>!current.used.includes(c.id)).length;
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[reset,setReset]=useState(false);
 // The Pick Five Challenge Draw panel (Jessica, 2026-12-22): the
 // host never picks a Pick Five challenge by hand — the wheel draws
 // it, and the host presses that category's button — so this picker
 // has no dashboard panel at all. Only Would You Rather keeps a
 // manual picker, because that is the one the host may want to pick
 // from by hand. The wheel-driven Pick Five flow is untouched: it
 // runs through the category button's cards.toggle control, never
 // through this panel.
 if(project.id===YIPPEE_KI_YAY_PROJECT_ID&&tool.name==='Pick Five Challenge Draw')return null;
 async function run(action:CardAction,text?:string){setBusy(true);setError('');try{await onCommand(tool.id,action,text);setReset(false);}catch(e){setError(e instanceof Error?e.message:'Could not draw a card.');}finally{setBusy(false);}}
 return <section className="card-host" aria-label={`${tool.name} random draw controls`}><h3>{tool.name}</h3><p>{remaining} unused {noun}s remain. Used items stay unavailable for the rest of this game.</p>{current.question&&(dashboardOnly||!current.cleared)&&<details><summary>Private current pick (dashboard only)</summary><p>{current.question.question}</p></details>}{!connected&&(dashboardOnly?<button type="button" disabled={busy||!remaining} onClick={()=>void run('draw-private')}>Draw random title</button>:<button type="button" disabled={busy||(current.cleared&&!remaining)} onClick={()=>void run('toggle')}>{current.cleared?`Draw random ${noun}`:`Remove ${noun}`}</button>)}{!isWyrChooser&&<button type="button" disabled={busy} onClick={()=>setReset(true)}>Start new game</button>}{reset&&<div role="alert"><p>Start a new game? All items in this picker will become available again.</p><button type="button" disabled={busy} onClick={()=>void run('new-game')}>Yes, start new game</button><button type="button" onClick={()=>setReset(false)}>Keep current game</button></div>}{isWyrChooser?<WyrChoosePopup project={project} tool={tool} state={state} onCommand={onCommand}/>:cards.length>0&&<details><summary>Pick one yourself (manual — never marks it used)</summary><p>Manual picks don&apos;t count against the no-repeat rule: the item stays available for random draws.</p><ul>{cards.map(card=><li key={card.id}><button type="button" disabled={busy||!current.cleared} onClick={()=>void run('manual',card.id)}>{card.text}{current.used.includes(card.id)?' (already drawn)':''}</button></li>)}</ul>{!current.cleared&&<p>Remove the current {noun} first to pick another.</p>}</details>}{error&&<p role="alert">{error}</p>}</section>;
}
