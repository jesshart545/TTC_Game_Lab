"use client";
import {useState} from 'react';
import type {GameTool,Project} from '../lib/project';
import {pickerCards} from '../lib/card-lists';
import {displayAssetUrl} from '../lib/asset-store';
import {freshCardState,type CardState,type CardAction} from '../lib/question-cards';
// Choose a Would You Rather picture (Jessica, 2026-12-20): a dashboard
// button opens a pop-up with the WYR picture library; the host picks a
// specific one to use instead of the random draw. Picking one STAGES it
// (the 'stage' card action) — it replaces the random draw and waits
// backstage until the Would You Rather button shows it. Nothing reaches
// the overlay from this pop-up: cards are only visible on the overlay
// when called (Jessica, 2026-12-20 00:55 CST). The random draw stays the
// default — unless the host presses this button before the Would You
// Rather button, the wheel's random draw stands. A staged choice does
// not count against the no-repeat rule, so it stays available for later
// random draws — the same as a manual pick.
export default function WyrChoosePopup({project,tool,state,onCommand}:{project:Project;tool:GameTool;state?:CardState;onCommand:(id:string,action:CardAction,text?:string)=>void|Promise<void>|Promise<CardState>}){
 const cards=pickerCards(project,tool);
 const current=state||freshCardState();
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const staged=current.stagedChoice&&current.question?cards.find(c=>c.id===current.question?.id):undefined;
 async function choose(cardId:string){if(busy)return;setBusy(true);try{await onCommand(tool.id,'stage',cardId);setOpen(false);}finally{setBusy(false);}}
 if(!cards.length)return null;
 return <><button type="button" onClick={()=>setOpen(true)}>Choose Would You Rather</button>{open&&<><div className="wyr-choose-backdrop" onClick={()=>setOpen(false)}/><div className="wyr-choose-popup" role="dialog" aria-label="Choose a Would You Rather picture">
  <strong>Choose a Would You Rather picture</strong>
  <p>Pick one to use instead of the random draw. It stays backstage until you press the Would You Rather button.</p>
  {staged&&<p>Staged now: {staged.text} — the Would You Rather button will show this one.</p>}
  {!current.cleared&&<p>Remove the current image first to pick another.</p>}
  <div className="wyr-choose-grid">{cards.map(card=>{const asset=project.assets.find(a=>(a.storageKey||a.name)===card.assetKey);const src=asset?displayAssetUrl(asset)||asset.url:undefined;return <button key={card.id} type="button" className="wyr-choose-pick" disabled={busy||!current.cleared} onClick={()=>void choose(card.id)}>{src?<img src={src} alt={card.text}/>:<span>{card.text}</span>}<span>{card.text}{current.used.includes(card.id)?' (already drawn)':''}{staged?.id===card.id?' — staged':''}</span></button>;})}</div>
  <button type="button" className="wyr-choose-close" onClick={()=>setOpen(false)}>Close</button>
 </div></>}</>;
}
