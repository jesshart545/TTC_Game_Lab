"use client";
import {useState} from 'react';
import type {GameTool,Project} from '../lib/project';
import {gameEntries,strikeScoreboard} from '../lib/game-tools';
import type {CardAction,CardState} from '../lib/question-cards';
import {toolStyle,overlayToolPlacement,toolShowsTitle,toolTitle} from '../lib/tool-style';

export function GameEntriesEditor({tool,project,onChange}:{tool:GameTool;project?:Project;onChange:(entries:unknown[])=>void}){
 const entries=gameEntries(tool),gift=tool.type==='game-tool-list',strikes=strikeScoreboard(tool);
 return <section className="simple-tool-section"><h4>{gift?'Gifts and game actions':tool.type==='scoreboard'?'Players or teams':'Prizes'}</h4><p>{gift?'Add the gift viewers can send and explain what it does. The host carries out the action.':tool.type==='scoreboard'?(strikes?'Add team names and starting strikes. Each Add strike press increases that team’s tally during the game.':'Add names and starting scores. Change scores from the host dashboard during play.'):'Add prizes here. Mark each one awarded from the host dashboard.'}</p>
 {entries.map((entry,index)=><fieldset key={entry.id}><legend>{gift?'Gift':tool.type==='scoreboard'?'Player or team':'Prize'} {index+1}</legend><label>Name<input value={entry.name} onChange={e=>onChange(entries.map(x=>x.id===entry.id?{...x,name:e.target.value}:x))}/></label>{gift&&<label>What does this gift do?<input placeholder="For example: Skip the current question" value={entry.meaning||''} onChange={e=>onChange(entries.map(x=>x.id===entry.id?{...x,meaning:e.target.value}:x))}/></label>}{tool.type==='scoreboard'?<><label>{strikes?'Starting strikes':'Starting score'}<input type="number" min={strikes?0:undefined} value={entry.score||0} onChange={e=>onChange(entries.map(x=>x.id===entry.id?{...x,score:strikes?Math.max(0,Math.trunc(Number(e.target.value)||0)):Math.trunc(Number(e.target.value)||0)}:x))}/></label>{strikes&&<label>Starting immunities<input type="number" min={0} value={entry.immunities||0} onChange={e=>onChange(entries.map(x=>x.id===entry.id?{...x,immunities:Math.max(0,Math.trunc(Number(e.target.value)||0))}:x))}/></label>}</>:<label>Picture (optional)<select value={entry.imageKey||''} onChange={e=>onChange(entries.map(x=>x.id===entry.id?{...x,imageKey:e.target.value}:x))}><option value="">No picture</option>{project?.assets.filter(a=>a.url&&a.type.toLowerCase().includes('image')).map(a=><option key={a.storageKey||a.name} value={a.storageKey||a.name}>{a.name}</option>)}</select></label>}<button type="button" onClick={()=>onChange(entries.filter(x=>x.id!==entry.id))}>Remove this entry</button></fieldset>)}
 <button type="button" onClick={()=>onChange([...entries,{id:crypto.randomUUID(),name:gift?'New gift':tool.type==='scoreboard'?'New player':'New prize',score:0}])}>{gift?'Add gift and action':tool.type==='scoreboard'?'Add player or team':'Add prize'}</button></section>;
}

export function StrikeTally({count}:{count:number}){
 const total=Math.max(0,Math.trunc(count));
 return <span aria-label={`${total} ${total===1?'strike':'strikes'}`} style={{display:'inline-flex',alignItems:'center',gap:12}}><span aria-hidden="true" style={{color:'var(--strike-color, #ff5577)',fontWeight:900,letterSpacing:4}}>{total===0?'—':total<=12?'✕'.repeat(total):'✕ × '+total}</span><span>{total} {total===1?'strike':'strikes'}</span></span>;
}

// The scoreboard IS the picture Jessica sent (2026-12-17). The
// DEFINITIVE frame image — image_a6f1137a.jpg, "see how good those
// look," the standard this build must match perfectly or it fails —
// already has the four team boards baked into it: TEAM 1–4, each a
// compact industrial board with a red TEAM header, a STRIKES label,
// exactly three small red-lit strike squares, and a tall dark
// IMMUNITY plate. The standalone tactical-status board is the same
// board for the animated backdrop. The code never rebuilds those
// boards. The only live elements are the MARKS, placed INSIDE the
// squares and plates the picture already shows: a red strike mark
// inside the next empty square when a team earns a strike, and white
// chalk tally marks inside the IMMUNITY plate when a team has
// immunities. Nothing else is rendered for the scoreboard — no
// boxes, no names, no extra labels, no SCORE. The positions are
// measured from the reference images (percent of the overlay; the
// definitive frame and the tactical board are both 16:9 and fill
// the overlay, so their fractions are overlay fractions too).
// THE FRAME MUST BE THE DEFINITIVE IMAGE
// (public/game-art/yippee-ki-yay-frame-with-scoreboards.jpg): the
// marks below are measured from it, so the project's question-card
// background has to be that image for the marks to land inside its
// squares and plates. The file in the repo is the frame Jessica
// provided on 2026-12-18 (1344x756, blank timer display). The older
// frame image has larger squares in different places and does NOT
// match these positions.
// Strike-square centers on the definitive frame (1344x756).
// Square size ~2.7% wide x 4.6% tall; the mark is sized so the X
// spans ~75% of the square, landing clearly inside it.
export const FRAME_STRIKE_CENTERS=[
 [[3.8,43.7],[6.8,43.7],[9.9,43.7]], // TEAM 1 — top-left
 [[80.3,43.7],[83.3,43.7],[86.4,43.7]], // TEAM 2 — top-right
 [[3.8,67.6],[6.8,67.6],[9.9,67.6]], // TEAM 3 — bottom-left
 [[80.3,67.6],[83.3,67.6],[86.4,67.6]], // TEAM 4 — bottom-right
];
export const FRAME_STRIKE_MARK_SIZE=2.5; // % of overlay width (the X spans ~78% of a square)
// IMMUNITY tally centers on the definitive frame — the measured
// centers of the chalk tally groups inside the plates (a touch
// below the plate centers because the IMMUNITY label sits at the
// top of the plate). Plate size ~7.4% x 14.8%.
export const FRAME_IMMUNITY_CENTERS=[[17.5,39.8],[94.0,40.0],[17.5,65.0],[94.0,65.0]];
export const FRAME_IMMUNITY_SIZE={width:6.8,height:9.0};
// Strike-square centers on the authoritative tactical-status board
// (image_ca8cd846.jpg, 1344x756) — exactly three squares per team.
// Square size ~4.6% wide x 7.9% tall.
export const TACTICAL_STRIKE_CENTERS=[
 [[9.7,55.2],[14.7,55.2],[19.7,55.2]],
 [[55.2,55.2],[60.3,55.2],[65.4,55.2]],
 [[9.7,86.6],[14.7,86.6],[19.8,86.6]],
 [[55.2,86.6],[60.3,86.6],[65.3,86.6]],
];
export const TACTICAL_STRIKE_MARK_SIZE=4.3;
export const TACTICAL_IMMUNITY_CENTERS=[[40.4,50.0],[85.7,50.0],[40.4,81.4],[85.7,81.4]];
export const TACTICAL_IMMUNITY_SIZE={width:11.6,height:14.0};
// The tactical-status board image, the scoreboard's visual base on
// the animated backdrop (it fills the 16:9 overlay). On the frame
// the boxes come from the frame image itself, so no board image is
// rendered there — only the marks.
export const TACTICAL_BOARD_SRC='/game-art/yippee-ki-yay-tactical-scoreboard.jpg';
// The picture only has four team boxes. A fifth team has no square
// in the picture, so it gets no mark — the image is the board.
export const SCOREBOARD_MAX_TEAMS=4;
// A team can only get three strikes, max 3 (Jessica, 2026-12-17).
export const SCOREBOARD_MAX_STRIKES=3;
// The dynamite display box on the question-card frame, percent of
// the overlay — where the countdown timer's MM:SS numbers sit, and
// only there (Jessica, 2026-12-17/18). Measured from the 1920x1080
// frame art itself: the live timer element is exactly the size of
// the "30:00" digits baked into the art — 173x56 at (874, 937) —
// x 45.52%, y 86.76%, width 9.01%, height 5.19%. The 250x120 metal
// display box (x 835, y 905) is the frame art around the digits,
// NOT the timer element. The timer is glued to this spot: the live
// overlay renders it here whenever the frame is up, and staging
// offers no drag frame and no placement fields for it — only the
// time value ever changes.
export const DYNAMITE_BOX={x:45.52,y:86.76,width:9.01,height:5.19};

// Chalk tally marks for an immunity count (Jessica, 2026-12-17):
// white chalk strokes on the dark IMMUNITY plate — groups of five
// are four verticals crossed by one diagonal, the rest are plain
// verticals. A count of 5 is four verticals with one diagonal; 3 is
// three verticals; 4 is four verticals; 2 is two verticals. The
// diagonal runs from the bottom-left to the top-right, as in her
// picture. The strokes sit close together in a compact group,
// centered in the plate — exactly as the picture draws them —
// never spread out to fill the width. Laid out in a fixed 100x70
// viewBox so the stroke width stays the same whatever the count.
export function chalkTallySegments(count:number){
 const total=Math.max(0,Math.trunc(count));
 const groups=Math.floor(total/5),rem=total%5;
 const verticals=groups*4+rem;
 if(!verticals) return [];
 // The strokes sit close together in a compact group, centered in
 // the plate. Spacing is 18 units, shrinking only when a large
 // count needs the room so the whole group still fits the viewBox.
 const spacing=Math.min(18,84/Math.max(verticals-1+groups,1));
 const xs:number[]=[];
 const diagonals:{start:number}[]=[];
 let x=0;
 for(let g=0;g<groups;g++){
  diagonals.push({start:x});
  for(let k=0;k<4;k++){ xs.push(x); x+=spacing; }
  x+=spacing; // gap between groups
 }
 for(let k=0;k<rem;k++){ xs.push(x); x+=spacing; }
 // Center the compact group in the 100-wide viewBox.
 const span=xs[xs.length-1]-xs[0];
 const offset=(100-span)/2-xs[0];
 const lines:{x1:number;y1:number;x2:number;y2:number}[]=[];
 xs.forEach(v=>lines.push({x1:v+offset,y1:10,x2:v+offset,y2:60}));
 diagonals.forEach(d=>{
  const first=d.start+offset,last=d.start+3*spacing+offset;
  lines.push({x1:first-4,y1:62,x2:last+4,y2:8});
 });
 return lines;
}

// A red strike mark, drawn INSIDE one baked-in strike square — a
// bold red X that fills most of the square, as in her picture.
function StrikeMark({x,y,size}:{x:number;y:number;size:number}){
 return <span className="score-mark score-mark-strike" aria-hidden="true" style={{left:x+'%',top:y+'%',width:size+'%'}}>
  <svg viewBox="0 0 100 100" aria-hidden="true" stroke="#ff2d2d" strokeWidth="15" strokeLinecap="round"><line x1="8" y1="8" x2="92" y2="92"/><line x1="92" y1="8" x2="8" y2="92"/></svg>
 </span>;
}

// White chalk tally marks for an immunity count, drawn INSIDE the
// baked-in IMMUNITY plate. Nothing renders when there is no count —
// the plate stays empty, exactly as in the picture. The count is
// never shown as a plain number.
function ChalkTally({count,x,y,width,height}:{count:number;x:number;y:number;width:number;height:number}){
 const lines=chalkTallySegments(count);
 if(!lines.length) return null;
 return <span className="score-mark score-mark-immunity" aria-hidden="true" style={{left:x+'%',top:y+'%',width:width+'%',height:height+'%'}}>
  <svg viewBox="0 0 100 70" preserveAspectRatio="xMidYMid meet" aria-hidden="true" stroke="#f5f2e8" strokeWidth="4.5" strokeLinecap="round">
   {lines.map((l,i)=><line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2}/>)}
  </svg>
 </span>;
}

export function GameInfoOverlay({tool,project,state,frameVisible=true}:{tool:GameTool;project:Project;state:CardState;frameVisible?:boolean}){
 const entries=gameEntries(tool);
 // A strikes scoreboard is only the MARKS on the picture (Jessica,
 // 2026-12-17): the boxes themselves come from her image, never from
 // code. The marks ALWAYS land in the frame's baked-in squares and
 // IMMUNITY plates — the four corner boards — in every state (idle,
 // card drawn, after Reset). The staging test (2026-12-17) rejected
 // the tactical-status board's full-screen 2x2 grid of large boards
 // as not her layout, and her idle state is the animated background
 // with the scoreboard in four corners — so the tactical board never
 // renders and the marks never move to its grid. The frame image
 // itself is rendered by QuestionCards whenever the frame card is
 // drawn; the marks show ONLY while the question card is up
 // (Jessica, 2026-12-20) — never floating on the animated
 // background, and never on the clip card. A strike added while no
 // card is up waits in the scoreboard's state and appears in its
 // square the moment a question card is pushed, on any category's
 // card. The timer never shows here — it lives only on the
 // frame's dynamite box. Only the first four teams have squares in
 // the picture, so only they get marks. The immunity tally reads the
 // live immunity count (added on the dashboard, stored in the card
 // state) and stays empty until a count exists. The marks read the
 // scoreboard's live state, so a strike added or removed on the
 // dashboard fills or empties a square at once. The section is the
 // whole overlay, transparent and click-through, above the question
 // card (so the marks stay visible on the rails when a card fills
 // the overlay) and below the timer.
 if(tool.type==='scoreboard'&&strikeScoreboard(tool)&&entries.length>0){
  // The marks ride the question card only (Jessica, 2026-12-20):
  // without the frame up they would float on the backdrop with no
  // box under them, so they do not render at all until a question
  // card is showing.
  if(!frameVisible)return null;
  const shown=entries.slice(0,SCOREBOARD_MAX_TEAMS);
  const strikeCenters=FRAME_STRIKE_CENTERS;
  const strikeSize=FRAME_STRIKE_MARK_SIZE;
  const immunityCenters=FRAME_IMMUNITY_CENTERS;
  const immunitySize=FRAME_IMMUNITY_SIZE;
  return <section aria-label={tool.name} className="score-marks">
   {shown.map((entry,index)=>{
    const strikes=Math.max(0,Math.trunc(state.scores?.[entry.id]??entry.score??0));
    const filled=Math.min(strikes,SCOREBOARD_MAX_STRIKES);
    // The immunity count is live state first (added on the dashboard),
    // falling back to the entry's starting immunities — so a host-added
    // immunity appears as chalk tally marks in the IMMUNITY plate at once.
    const immunities=state.immunities?.[entry.id]??entry.immunities;
    const immunityCount=typeof immunities==='number'&&Number.isFinite(immunities)?Math.max(0,Math.trunc(immunities)):null;
    const centers=strikeCenters[index];
    const immunity=immunityCenters[index];
    return <div key={entry.id} className="score-marks-team" role="group" aria-label={`${entry.name}, ${strikes} ${strikes===1?'strike':'strikes'}${immunityCount===null||immunityCount===0?'':`, ${immunityCount} ${immunityCount===1?'immunity':'immunities'}`}`}>
     <span className="score-marks-strikes" aria-label={`${strikes} ${strikes===1?'strike':'strikes'}`}>
      {[0,1,2].map(i=>i<filled?<StrikeMark key={i} x={centers[i][0]} y={centers[i][1]} size={strikeSize}/>:null)}
     </span>
     {immunityCount!==null&&immunityCount>0&&<ChalkTally count={immunityCount} x={immunity[0]} y={immunity[1]} width={immunitySize.width} height={immunitySize.height}/>}
    </div>;
   })}
  </section>;
 }
 return <section aria-label={tool.name} style={{position:'absolute',left:'15%',top:'15%',width:'70%',height:'60%',zIndex:40,overflow:'auto',...toolStyle(tool),...overlayToolPlacement(tool)}}>{toolShowsTitle(tool)&&<h3>{toolTitle(tool)}</h3>}{entries.map(entry=>{
  const image=project.assets.find(a=>(a.storageKey||a.name)===entry.imageKey);
  return <div key={entry.id} className="game-info-row">{image?.url&&<img src={image.url} alt="" style={{width:64,height:64,objectFit:'contain'}}/>}<strong>{entry.name}</strong>{tool.type==='scoreboard'?(strikeScoreboard(tool)?<StrikeTally count={state.scores?.[entry.id]??entry.score??0}/>:<span>{state.scores?.[entry.id]??entry.score??0}</span>):<span>{entry.meaning}</span>}</div>;
 })}</section>;
}

export function GameInfoHostPanel({tool,state,onCommand}:{tool:GameTool;state?:CardState;onCommand:(id:string,action:CardAction,text?:string)=>void|Promise<void>|Promise<CardState>}){
 const [points,setPoints]=useState(1),[prize,setPrize]=useState(''),[winner,setWinner]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reset,setReset]=useState(false);
 const entries=gameEntries(tool),strikes=strikeScoreboard(tool);if(tool.type==='game-tool-list')return null;
 async function run(action:CardAction,text=''){setBusy(true);setError('');try{await onCommand(tool.id,action,text);if(action==='award'){setPrize('');setWinner('');}setReset(false);}catch(e){setError(e instanceof Error?e.message:'The update could not be saved.');}finally{setBusy(false);}}
 return <section className="card-host" aria-label={`${tool.name} controls`}><h3>{tool.name}</h3>{!entries.length?<p>Add entries in Workshop or ask Jewel to add them.</p>:tool.type==='scoreboard'?<>{!strikes&&<label>Points to add or subtract<input type="number" min={1} max={100000} value={points} onChange={e=>setPoints(Math.max(1,Math.min(100000,Math.trunc(Number(e.target.value)||1))))}/></label>}{entries.map(entry=>{const immunityCount=strikes?Math.max(0,Math.trunc(state?.immunities?.[entry.id]??entry.immunities??0)):0;return <div key={entry.id} className="game-info-row"><strong>{entry.name}: {state?.scores?.[entry.id]??entry.score??0}{strikes?' strikes':''}{strikes?`, ${immunityCount} ${immunityCount===1?'immunity':'immunities'}`:''}</strong><button disabled={busy} onClick={()=>void run('score',JSON.stringify({id:entry.id,delta:strikes?1:points}))}>{strikes?'Add strike':`Add ${points}`}</button><button disabled={busy||(strikes&&(state?.scores?.[entry.id]??entry.score??0)<=0)} onClick={()=>void run('score',JSON.stringify({id:entry.id,delta:strikes?-1:-points}))}>{strikes?'Remove strike':`Subtract ${points}`}</button>{strikes&&<><button disabled={busy} onClick={()=>void run('immunity',JSON.stringify({id:entry.id,delta:1}))}>Add immunity</button><button disabled={busy||immunityCount<=0} onClick={()=>void run('immunity',JSON.stringify({id:entry.id,delta:-1}))}>Remove immunity</button><button disabled={busy||immunityCount<=0} onClick={()=>void run('use-immunity',JSON.stringify({id:entry.id}))}>Use Immunity</button></>}</div>;})}</>:<><label>Choose a prize<select value={prize} onChange={e=>setPrize(e.target.value)}><option value="">Choose an available prize</option>{entries.filter(e=>!state?.awarded?.[e.id]).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label><label>Winner’s name<input value={winner} onChange={e=>setWinner(e.target.value)}/></label><button disabled={busy||!prize||!winner.trim()} onClick={()=>void run('award',JSON.stringify({id:prize,recipient:winner}))}>Mark awarded</button>{entries.filter(e=>state?.awarded?.[e.id]).map(e=><p key={e.id}>{e.name} → {state?.awarded?.[e.id]}</p>)}</>}
 <button disabled={busy} onClick={()=>setReset(true)}>Start new game</button>{reset&&<div role="alert"><p>Reset {tool.type==='scoreboard'?(strikes?'strikes to their starting values':'scores to their starting values'):'awarded prizes'} for a new game?</p><button disabled={busy} onClick={()=>void run('new-game')}>Yes, start new game</button><button onClick={()=>setReset(false)}>Keep current game</button></div>}{error&&<p role="alert">{error}</p>}</section>;
}
