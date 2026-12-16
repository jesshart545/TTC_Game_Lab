"use client";
import FontPicker from './FontPicker';
import {resolveFont} from '../lib/fonts';
import {useEditableTool} from "./useEditableTool";
import {useState} from 'react';
import type {CSSProperties} from 'react';
import type {GameTool,Project} from '../lib/project';
import {mediaKind, boardAreas, boardTiles, boardCategory} from '../lib/board-design';
import './board-designer.css';

export function BoardArtwork({tool,project,playing=false}:{tool:GameTool;project:Pick<Project,'assets'>;playing?:boolean}){
 const appearance=(tool.config.appearance||{}) as Record<string,unknown>;
 const asset=project.assets.find(a=>(a.storageKey||a.name)===(tool.config.backgroundAssetKey||appearance.imageKey));
 const motion=['pulse','float'].includes(String(tool.config.backgroundMotion))?String(tool.config.backgroundMotion):'none';
 // A background pattern (Jessica, 2026-12-13 — e.g. pink and purple
 // hearts) is painted by the surface itself, so the artwork layer must
 // stay transparent or its solid colour covers the pattern completely.
 // Live, the purple board showed no hearts at all: the surface's inline
 // background shorthand wiped the pattern image, and this solid layer
 // painted over it. With no pattern, the solid colour stays as before.
 const pattern=String(appearance.backgroundPattern||'none');
 return <div className={'board-artwork board-motion-'+motion} style={{background:appearance.transparentBackground===true||pattern!=='none'?'transparent':String(appearance.backgroundColor||'#101827')}}>{appearance.transparentBackground!==true&&asset?.url&&(mediaKind(asset)==='video'?<video aria-label={asset.name} src={asset.url} autoPlay={playing} muted loop={tool.config.backgroundLoop!==false} playsInline preload={playing?"auto":"metadata"}/>:<img src={asset.url} alt={asset.name}/>)}</div>;
}
export function BoardSurface({tool,project,playing=false}:{tool:GameTool;project:Pick<Project,'assets'>;playing?:boolean}){
 const appearance=(tool.config.appearance||{}) as Record<string,unknown>;
 const placement=(tool.config.placement||{}) as Record<string,unknown>;
 const px=typeof placement.x==='number'?placement.x:10, py=typeof placement.y==='number'?placement.y:10;
 const pw=typeof placement.width==='number'?placement.width:80, ph=typeof placement.height==='number'?placement.height:75;
 const hasWord=typeof tool.config.sampleWord==='string'||typeof tool.config.word==='string';
 // A word board renders as the real show's board (Jessica, 2026-12-13,
 // from the Wheel of Fortune board she showed): a grid of square
 // tiles for the whole phrase, green while hidden, white with the dark
 // letter once revealed, the category on a bar across the top. The
 // tiles come from the WORD, so they always render — the empty-box
 // failure came from depending on saved areas that could go missing.
 // A custom board with no word keeps the old area-tile render.
 //
 // The board's LOOK is the creator's own (Jessica, 2026-12-13): the
 // game plays and functions the same no matter how it looks. The
 // appearance carries the background, the tile shape and colours, the
 // letter font and colours, sparkle, and how a letter appears —
 // flip, flash, or puff of smoke. Defaults keep the real-show look.
 if(hasWord){
  const{rows,cols}=boardTiles(tool);
  const revealStyle=['flip','flash','puff'].includes(String(appearance.revealStyle))?String(appearance.revealStyle):'flip';
  // Jewel saves the shape as `shape` as well as `tileShape` (live,
  // 2026-12-15: she saved {shape:"circle"} and the board stayed
  // square because only tileShape was read). Accept both, and the
  // plain words for round, so what she saves is what shows.
  const shapeRaw=String(appearance.tileShape||appearance.shape||'square').toLowerCase();
  const tileShape=['circle','round','circular'].includes(shapeRaw)?'circle':'square';
  const pattern=String(appearance.backgroundPattern||'none');
  const sparkle=appearance.sparkle===true;
  // The title size is the creator's to change (Jessica, 2026-12-13:
  // Jewel must be able to provide the quality expectation for
  // everything she is asked to provide — if a creator asks for the
  // title larger or smaller, she sets it; large is the default).
  const titleSizes={small:'clamp(14px,2.2vw,28px)',medium:'clamp(17px,2.8vw,38px)',large:'clamp(20px,3.4vw,48px)'} as Record<string,string>;
  const titleSize=typeof appearance.titleSize==='number'?`${Math.max(12,Math.min(72,appearance.titleSize))}px`:(titleSizes[String(appearance.titleSize)]||titleSizes.large);
  const surfaceStyle={
    position:"absolute",left:px+'%',top:py+'%',width:pw+'%',height:ph+'%',
    color:String(appearance.textColor||'#fff'),
    fontFamily:resolveFont(appearance.fontFamily),
    // backgroundColor, not the background shorthand: the shorthand
    // resets background-image to none, which wiped the hearts pattern
    // the moment a custom colour was set (live, 2026-12-13 — the
    // purple board showed no hearts at all).
    ...(appearance.backgroundColor?{backgroundColor:String(appearance.backgroundColor)}:{}),
    ...(appearance.titleSize?{'--board-title-size':titleSize}:{}),
    ...(appearance.tileColor?{'--tile-bg':String(appearance.tileColor)}:{}),
    ...(appearance.tileBorderColor?{'--tile-border':String(appearance.tileBorderColor)}:{}),
    ...(appearance.tileRevealedColor?{'--tile-revealed-bg':String(appearance.tileRevealedColor)}:{}),
    ...(appearance.tileLetterColor?{'--tile-letter-color':String(appearance.tileLetterColor)}:{}),
    ...(appearance.letterFontFamily?{'--tile-letter-font':resolveFont(appearance.letterFontFamily)}:{}),
  } as CSSProperties;
  return <div className={`board-surface board-grid-surface reveal-${revealStyle} tile-shape-${tileShape}${pattern==='hearts'?' pattern-hearts':''}${sparkle?' has-sparkle':''}`} style={surfaceStyle}><BoardArtwork tool={tool} project={project} playing={playing}/><div className="board-lights" aria-hidden="true"/><div className="board-category">{boardCategory(tool)}</div><div className="board-grid" style={{gridTemplateColumns:`repeat(${cols}, 1fr)`}}>{rows.flatMap(row=>row.map(tile=>tile.isGap?<div key={tile.id} className="board-gap"/>:<div key={tile.id} className={"board-tile"+(tile.revealed?" is-revealed":"")} data-revealed={tile.revealed?"true":"false"}><span className="board-tile-face board-tile-front" aria-hidden="true"/><span className="board-tile-face board-tile-back" aria-hidden="true">{tile.letter}</span></div>))}</div>{tool.config.showTitle===true&&<h3 className="board-title">{String(tool.config.title||tool.name)}</h3>}</div>;
 }
 const areas=boardAreas(tool);
 return <div className="board-surface" style={{color:String(appearance.textColor||'#fff'),fontFamily:resolveFont(appearance.fontFamily)}}><BoardArtwork tool={tool} project={project} playing={playing}/>{tool.config.showTitle===true&&<h3 className="board-title">{String(tool.config.title||tool.name)}</h3>}{areas.map(area=>{const revealed=/^[A-Z]$/.test(String(area.label||"").toUpperCase());return <div key={area.id} className={"board-space"+(revealed?" is-revealed":"")} data-area-id={area.id} data-revealed={revealed?"true":"false"} style={{left:area.x+"%",top:area.y+"%",width:area.width+"%",height:area.height+"%"}}>{revealed?String(area.label).toUpperCase():""}</div>;})}</div>;
}
export default function BoardDesigner({project,tool,onSave,onClose,onCreateArtwork,deferSave=false}:{project:Project;tool:GameTool;onSave:(tool:GameTool)=>void;onClose:()=>void;onCreateArtwork:()=>void;deferSave?:boolean}){
 const {draft,commit,patchConfig,patchAppearance,patchTool}=useEditableTool(tool,onSave,deferSave);
 const [saved,setSaved]=useState(false),[preview,setPreview]=useState(false);
 const appearance=(draft.config.appearance||{}) as Record<string,unknown>;
 const patch=(values:Record<string,unknown>)=>{patchConfig(values);setSaved(true);};
 const media=project.assets.filter(a=>a.url&&['image','video'].includes(mediaKind(a)));
 return <section className="board-designer" aria-label="Imagine and Create board designer">
 <header><div><small>IMAGINE AND CREATE · BOARD DESIGNER</small><h2>Design your game board</h2><p>The board becomes your initial overlay background. Create your own artwork and layout here; connect game actions in Set the Stage.</p></div><button type="button" onClick={onClose}>Back to Imagine and Create</button></header>
 <div className="board-designer-layout"><aside>
 <label>Board name<input value={draft.name} onChange={e=>{patchTool({name:e.target.value});setSaved(true);}}/></label>
 <label><input type="checkbox" checked={appearance.transparentBackground===true} onChange={e=>patchAppearance({transparentBackground:e.target.checked})}/>Transparent board background</label>
 <label>Board heading (optional)<input value={String(draft.config.title||'')} onChange={e=>patch({title:e.target.value})}/></label>
 <label><input type="checkbox" checked={draft.config.showTitle===true} onChange={e=>patch({showTitle:e.target.checked})}/>Show heading</label>
 <label>Board artwork<select value={String(draft.config.backgroundAssetKey||appearance.imageKey||'')} onChange={e=>patch({backgroundAssetKey:e.target.value,appearance:{...appearance,imageKey:''}})}><option value="">Color only</option>{media.map(a=><option key={a.storageKey||a.name} value={a.storageKey||a.name}>{a.name} · {mediaKind(a)==='video'?'animated video':'image / GIF'}</option>)}</select></label>
 <button type="button" onClick={()=>{onSave(draft);onCreateArtwork();}}>Save board & create artwork</button>
 <label>Background animation<select value={String(draft.config.backgroundMotion||'none')} onChange={e=>patch({backgroundMotion:e.target.value})}><option value="none">Use artwork as supplied</option><option value="pulse">Gentle zoom</option><option value="float">Gentle movement</option></select></label>
 <label><input type="checkbox" checked={draft.config.backgroundLoop!==false} onChange={e=>patch({backgroundLoop:e.target.checked})}/>Loop video background</label>
 <p>Video artwork plays only when you choose Play artwork preview. Animation does not trigger game actions.</p>
 <FontPicker label="Board heading font" value={String(appearance.fontFamily||'Arial, sans-serif')} onChange={fontFamily=>patchAppearance({fontFamily})}/>{['backgroundColor','textColor','accentColor'].map((key,i)=><label key={key}>{['Board color','Text color','Accent color'][i]}<input type="color" value={String(appearance[key]||['#101827','#ffffff','#20e8ff'][i])} onChange={e=>patchAppearance({[key]:e.target.value})}/></label>)}
 </aside><div><button type="button" onClick={()=>setPreview(!preview)}>{preview?'Pause artwork preview':'Play artwork preview'}</button><div className="board-design-canvas" aria-label="Board design canvas">
 {preview?<BoardSurface tool={draft} project={project} playing/>:<div className="board-preview-paused">Artwork preview paused</div>}
 </div><p>Start with your own artwork, or create new artwork from your description. No game spaces or grid are added to your design.</p>{tool.type==='trivia-board'&&<p>Your saved trivia categories and questions are preserved. This designer edits the board artwork without changing the saved questions.</p>}</div></div>
 <footer><button type="button" onClick={()=>{commit(draft);setSaved(true);}}>Save board design</button><span role="status">{saved?'Board design saved to draft.':''}</span><p>Your design saves as you edit. Set the Stage connects dashboard controls to the finished board.</p></footer>
 </section>;
}
