"use client";
import {useState} from 'react';
import type {GameTool,Project} from '../lib/project';
import {gameEntries,strikeScoreboard} from '../lib/game-tools';
import type {CardAction,CardState} from '../lib/question-cards';
import {toolStyle,overlayToolPlacement,toolShowsTitle,toolTitle} from '../lib/tool-style';

export function GameEntriesEditor({tool,project,onChange}:{tool:GameTool;project?:Project;onChange:(entries:unknown[])=>void}){
 const entries=gameEntries(tool),gift=tool.type==='game-tool-list',strikes=strikeScoreboard(tool);
 return <section className="simple-tool-section"><h4>{gift?'Gifts and game actions':tool.type==='scoreboard'?'Players or teams':'Prizes'}</h4><p>{gift?'Add the gift viewers can send and explain what it does. The host carries out the action.':tool.type==='scoreboard'?(strikes?'Add team names and starting strikes. Each Add strike press increases that team’s tally during the game.':'Add names and starting scores. Change scores from the host dashboard during play.'):'Add prizes here. Mark each one awarded from the host dashboard.'}</p>
 {entries.map((entry,index)=><fieldset key={entry.id}><legend>{gift?'Gift':tool.type==='scoreboard'?'Player or team':'Prize'} {index+1}</legend><label>Name<input value={entry.name} onChange={e=>onChange(entries.map(x=>x.id===entry.id?{...x,name:e.target.value}:x))}/></label>{gift&&<label>What does this gift do?<input placeholder="For example: Skip the current question" value={entry.meaning||''} onChange={e=>onChange(entries.map(x=>x.id===entry.id?{...x,meaning:e.target.value}:x))}/></label>}{tool.type==='scoreboard'?<label>{strikes?'Starting strikes':'Starting score'}<input type="number" min={strikes?0:undefined} value={entry.score||0} onChange={e=>onChange(entries.map(x=>x.id===entry.id?{...x,score:strikes?Math.max(0,Math.trunc(Number(e.target.value)||0)):Math.trunc(Number(e.target.value)||0)}:x))}/></label>:<label>Picture (optional)<select value={entry.imageKey||''} onChange={e=>onChange(entries.map(x=>x.id===entry.id?{...x,imageKey:e.target.value}:x))}><option value="">No picture</option>{project?.assets.filter(a=>a.url&&a.type.toLowerCase().includes('image')).map(a=><option key={a.storageKey||a.name} value={a.storageKey||a.name}>{a.name}</option>)}</select></label>}<button type="button" onClick={()=>onChange(entries.filter(x=>x.id!==entry.id))}>Remove this entry</button></fieldset>)}
 <button type="button" onClick={()=>onChange([...entries,{id:crypto.randomUUID(),name:gift?'New gift':tool.type==='scoreboard'?'New player':'New prize',score:0}])}>{gift?'Add gift and action':tool.type==='scoreboard'?'Add player or team':'Add prize'}</button></section>;
}

export function StrikeTally({count}:{count:number}){
 const total=Math.max(0,Math.trunc(count));
 return <span aria-label={`${total} ${total===1?'strike':'strikes'}`} style={{display:'inline-flex',alignItems:'center',gap:12}}><span aria-hidden="true" style={{color:'var(--strike-color, #ff5577)',fontWeight:900,letterSpacing:4}}>{total===0?'—':total<=12?'✕'.repeat(total):'✕ × '+total}</span><span>{total} {total===1?'strike':'strikes'}</span></span>;
}

// The four corner boxes a strikes scoreboard stands as on the
// question-card frame (Jessica, 2026-12-17): one per team, in the
// frame's steel rails — measured from the target frame image
// (1920x1080), percent of the overlay. The left boxes end before
// the black center's left edge (~24%) and the right boxes start
// after its right edge (~76%), so no box ever covers the question
// in the middle; the top boxes sit clear of the title and the
// bottom boxes clear of the dynamite bundle.
export const SCOREBOARD_CORNERS=[
 {x:1,y:30,width:21.5,height:17.6}, // TEAM 1 — top-left
 {x:76,y:30,width:23,height:17.7}, // TEAM 2 — top-right
 {x:1,y:54,width:21.5,height:18.1}, // TEAM 3 — bottom-left
 {x:76,y:54,width:23,height:18.2}, // TEAM 4 — bottom-right
];
// The dynamite display box on the question-card frame, percent of
// the overlay — where the countdown timer's MM:SS numbers sit, and
// only there (Jessica, 2026-12-17). The runtime already renders a
// timer at its saved placement; this is the spot a host puts it.
export const DYNAMITE_BOX={x:46,y:87,width:8,height:7};

export function GameInfoOverlay({tool,project,state}:{tool:GameTool;project:Project;state:CardState}){
 const entries=gameEntries(tool);
 // A strikes scoreboard stands as four live corner boxes (Jessica,
 // 2026-12-17) — never as the old central panel, which stacked over
 // the frame and the question. Each box shows its team, three strike
 // slots that fill as strikes are added, and the immunity tally area.
 // The tally stays empty until an immunity count exists on the entry
 // — the immunity counter itself is a separate decision, not built
 // here — so nothing is invented. The boxes read the scoreboard's
 // live state, so a strike added or removed on the dashboard fills
 // or empties a slot at once. The section is the whole overlay,
 // transparent and click-through, above the question card (so the
 // boxes stay visible on the rails when a card fills the overlay)
 // and below the timer; the boxes sit in the rails, so they never
 // cover the question in the black center.
 if(tool.type==='scoreboard'&&strikeScoreboard(tool)&&entries.length>0){
  return <section aria-label={tool.name} className="score-corners">
   {entries.map((entry,index)=>{
    const corner=SCOREBOARD_CORNERS[Math.min(index,3)];
    // A fifth team or beyond stacks below the bottom-right box —
    // the corners are fixed by the frame, so extras share a corner
    // rather than wandering into the black center.
    const top=index<4?corner.y:SCOREBOARD_CORNERS[3].y+SCOREBOARD_CORNERS[3].height+(index-4)*(SCOREBOARD_CORNERS[3].height+2);
    const strikes=Math.max(0,Math.trunc(state.scores?.[entry.id]??entry.score??0));
    const filled=Math.min(strikes,3);
    const immunities=(entry as {immunities?:unknown}).immunities;
    const immunityCount=typeof immunities==='number'&&Number.isFinite(immunities)?Math.max(0,Math.trunc(immunities)):null;
    return <div key={entry.id} className="score-corner" role="group" aria-label={`${entry.name}, ${strikes} ${strikes===1?'strike':'strikes'}${immunityCount===null?'':`, ${immunityCount} ${immunityCount===1?'immunity':'immunities'}`}`} style={{left:corner.x+'%',top:top+'%',width:corner.width+'%',height:corner.height+'%'}}>
     <div className="score-corner-head">
      <strong className="score-corner-name">{entry.name}</strong>
      <span className="score-corner-immunity"><span>IMMUNITY</span><span>{immunityCount===null?'':immunityCount}</span></span>
     </div>
     <div className="score-corner-slots" aria-label={`${strikes} ${strikes===1?'strike':'strikes'}`}>
      {[0,1,2].map(i=><span key={i} className={'score-corner-slot'+(i<filled?' filled':'')} aria-hidden="true"/>)}
     </div>
    </div>;
   })}
  </section>;
 }
 return <section aria-label={tool.name} style={{position:'absolute',left:'15%',top:'15%',width:'70%',height:'60%',zIndex:40,overflow:'auto',...toolStyle(tool),...overlayToolPlacement(tool)}}>{toolShowsTitle(tool)&&<h3>{toolTitle(tool)}</h3>}{entries.map(entry=>{
  const image=project.assets.find(a=>(a.storageKey||a.name)===entry.imageKey);
  return <div key={entry.id} className="game-info-row">{image?.url&&<img src={image.url} alt="" style={{width:64,height:64,objectFit:'contain'}}/>}<strong>{entry.name}</strong>{tool.type==='scoreboard'?(strikeScoreboard(tool)?<StrikeTally count={state.scores?.[entry.id]??entry.score??0}/>:<span>{state.scores?.[entry.id]??entry.score??0}</span>):<span>{entry.meaning}</span>}</div>;
 })}</section>;
}

export function GameInfoHostPanel({tool,state,onCommand}:{tool:GameTool;state?:CardState;onCommand:(id:string,action:CardAction,text?:string)=>void|Promise<void>}){
 const [points,setPoints]=useState(1),[prize,setPrize]=useState(''),[winner,setWinner]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reset,setReset]=useState(false);
 const entries=gameEntries(tool),strikes=strikeScoreboard(tool);if(tool.type==='game-tool-list')return null;
 async function run(action:CardAction,text=''){setBusy(true);setError('');try{await onCommand(tool.id,action,text);if(action==='award'){setPrize('');setWinner('');}setReset(false);}catch(e){setError(e instanceof Error?e.message:'The update could not be saved.');}finally{setBusy(false);}}
 return <section className="card-host" aria-label={`${tool.name} controls`}><h3>{tool.name}</h3>{!entries.length?<p>Add entries in Workshop or ask Jewel to add them.</p>:tool.type==='scoreboard'?<>{!strikes&&<label>Points to add or subtract<input type="number" min={1} max={100000} value={points} onChange={e=>setPoints(Math.max(1,Math.min(100000,Math.trunc(Number(e.target.value)||1))))}/></label>}{entries.map(entry=><div key={entry.id} className="game-info-row"><strong>{entry.name}: {state?.scores?.[entry.id]??entry.score??0}{strikes?' strikes':''}</strong><button disabled={busy} onClick={()=>void run('score',JSON.stringify({id:entry.id,delta:strikes?1:points}))}>{strikes?'Add strike':`Add ${points}`}</button><button disabled={busy||(strikes&&(state?.scores?.[entry.id]??entry.score??0)<=0)} onClick={()=>void run('score',JSON.stringify({id:entry.id,delta:strikes?-1:-points}))}>{strikes?'Remove strike':`Subtract ${points}`}</button></div>)}</>:<><label>Choose a prize<select value={prize} onChange={e=>setPrize(e.target.value)}><option value="">Choose an available prize</option>{entries.filter(e=>!state?.awarded?.[e.id]).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label><label>Winner’s name<input value={winner} onChange={e=>setWinner(e.target.value)}/></label><button disabled={busy||!prize||!winner.trim()} onClick={()=>void run('award',JSON.stringify({id:prize,recipient:winner}))}>Mark awarded</button>{entries.filter(e=>state?.awarded?.[e.id]).map(e=><p key={e.id}>{e.name} → {state?.awarded?.[e.id]}</p>)}</>}
 <button disabled={busy} onClick={()=>setReset(true)}>Start new game</button>{reset&&<div role="alert"><p>Reset {tool.type==='scoreboard'?(strikes?'strikes to their starting values':'scores to their starting values'):'awarded prizes'} for a new game?</p><button disabled={busy} onClick={()=>void run('new-game')}>Yes, start new game</button><button onClick={()=>setReset(false)}>Keep current game</button></div>}{error&&<p role="alert">{error}</p>}</section>;
}
