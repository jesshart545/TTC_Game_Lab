"use client";
import {overlayToolPlacement} from "../lib/tool-style";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { GameTool, Project } from '../lib/project';
import {GameInfoOverlay, DYNAMITE_BOX} from "./GameInfoTools";
import {infoTypes} from "../lib/game-tools";
import { bounded, cardDesign, cardDisplayText, cardPhase, isQuestionCardFrameVisible, QUESTION_CARD_FRAME_CENTER, questionCardFrameUrl, type CardState } from '../lib/question-cards';
import './question-cards.css';
export function useCardClock(){const [now,setNow]=useState(Date.now());useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),100);return()=>clearInterval(t);},[]);return now;}
export function FittedCard({project,tool,text,answer=false,phase='question',shownAt=Date.now()}: {project:Project;tool:GameTool;text:string;answer?:boolean;phase?:string;shownAt?:number}){
 const cfg=cardDesign(tool,answer),root=useRef<HTMLDivElement>(null),probe=useRef<HTMLDivElement>(null);
 const [box,setBox]=useState({x:5,y:20,width:90,height:30,font:28,padding:16});
 const [scale,setScale]=useState(1);
 useLayoutEffect(()=>{
  const host=root.current?.parentElement,p=probe.current;if(!host||!p)return;
  const fit=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
   const k=h/1080;setScale(k);
   const left=bounded(cfg.marginLeft,5,0,40)*w/100,right=bounded(cfg.marginRight,5,0,40)*w/100,top=bounded(cfg.marginTop,6,0,40)*h/100,bottom=bounded(cfg.marginBottom,6,0,40)*h/100;
   const maxW=Math.max(1,w-left-right),maxH=Math.max(1,h-top-bottom),pad=Math.min(bounded(cfg.padding,28,0,100)*k,maxW/6,maxH/6);
   let width=Math.min(maxW,bounded(cfg.width,65,1,100)*w/100),height=Math.min(maxH,bounded(cfg.height,25,1,100)*h/100),font=bounded(cfg.fontSize,48,12,160)*k;
   p.style.fontFamily=String(cfg.fontFamily||'Arial, sans-serif');
   const measure=(size:number,wide:number)=>{p.style.fontSize=size+'px';p.style.width=Math.max(1,wide-pad*2)+'px';return {height:p.scrollHeight+pad*2,width:p.scrollWidth+pad*2};};
   let needed=measure(font,width);
   // Grow only as much as this text requires; preserve whole words.
   if(needed.width>width+1){width=Math.min(maxW,needed.width);needed=measure(font,width);}
   while(needed.height>maxH&&width<maxW){width=Math.min(maxW,width+Math.max(1,w*.02));needed=measure(font,width);}
   height=Math.min(maxH,Math.max(height,needed.height));
   if(needed.height>maxH||needed.width>maxW+1){let lo=.05,hi=font;for(let n=0;n<24;n++){const mid=(lo+hi)/2,m=measure(mid,width);if(m.height<=height+1&&m.width<=width+1)lo=mid;else hi=mid;}font=lo;}
   const x=Math.max(left,Math.min(w-right-width,bounded(cfg.x,17.5,0,100)*w/100)),y=Math.max(top,Math.min(h-bottom-height,bounded(cfg.y,30,0,100)*h/100));
   setBox({x,y,width,height,font,padding:pad});
  };fit();const resize=new ResizeObserver(fit);resize.observe(host);let cancelled=false;void document.fonts.load(`${bounded(cfg.fontSize,48,12,160)}px ${String(cfg.fontFamily||'Arial, sans-serif')}`,text).then(()=>{if(!cancelled)fit();}).catch(()=>{if(!cancelled)fit();});return()=>{cancelled=true;resize.disconnect();};
 },[text,JSON.stringify(cfg)]);
 const asset=project.assets.find(a=>(a.storageKey||a.name)===cfg.backgroundKey);
 const duration=bounded(phase==='exit'?cfg.exitSeconds:cfg.entranceSeconds,.5,0,5),effect=String(phase==='exit'?cfg.exit:cfg.entrance||'fade');
 const delay=phase==='exit'?0:Math.max(0,bounded(cfg.delaySeconds,0,0,10)-(Date.now()-shownAt)/1000);
 const names:Record<string,string>={none:'',fade:'card-fade',left:'card-left',right:'card-right',top:'card-top',bottom:'card-bottom',zoom:'card-zoom',pop:'card-pop'};
 const style:CSSProperties={position:'absolute',left:box.x,top:box.y,width:box.width,height:box.height,padding:box.padding,boxSizing:'border-box',display:'flex',alignItems:cfg.vertical==='top'?'flex-start':cfg.vertical==='bottom'?'flex-end':'center',justifyContent:'center',color:String(cfg.textColor||'#ffffff'),backgroundColor:cfg.transparentBackground===true?'transparent':String(cfg.backgroundColor||'#101827'),backgroundImage:cfg.transparentBackground!==true&&asset?.url?`url(${JSON.stringify(asset.url)})`:undefined,backgroundSize:'100% 100%',border:cfg.showBorder===false?'none':`${2*scale}px solid ${String(cfg.accentColor||'#20e8ff')}`,borderRadius:cfg.shape==='rectangle'?0:cfg.shape==='circle'||cfg.shape==='oval'?'50%':bounded(cfg.borderRadius,18,0,200)*scale,zIndex:50,fontFamily:String(cfg.fontFamily||'Arial, sans-serif'),fontSize:box.font,lineHeight:1.2,textAlign:(cfg.alignment||'center') as 'center',textShadow:Number(cfg.glow)?`0 0 ${Number(cfg.glow)*scale}px ${String(cfg.textColor||'#ffffff')}`:undefined,WebkitTextStroke:Number(cfg.outline)?`${Number(cfg.outline)*scale}px ${String(cfg.outlineColor||'#000000')}`:undefined,animation:names[effect]?`${names[effect]} ${duration}s ${delay}s both ${phase==='exit'?'reverse':'normal'}`:undefined};
 return <><div ref={probe} aria-hidden="true" className="card-measure">{text}</div><div ref={root} role="region" aria-label={answer?'Answer card':tool.type==='random-picker'?'Picked card':tool.type==='blank-card'?'Blank card':'Question card'} className="fitted-card" style={style}><div style={{width:'100%',whiteSpace:'pre-wrap',wordBreak:'normal',overflowWrap:'normal',hyphens:'none'}}>{text}</div></div></>;
}
export function StyledTimer({tool,remaining,total}:{tool:GameTool;remaining:number;total:number}){
 const a=(tool.config.appearance||{}) as Record<string,unknown>,p=(tool.config.placement||{x:DYNAMITE_BOX.x,y:DYNAMITE_BOX.y,width:DYNAMITE_BOX.width,height:DYNAMITE_BOX.height}) as Record<string,number>,mode=String(tool.config.display||'numbers');
 const fraction=Math.max(0,Math.min(1,remaining/total));
 // Detonation ticker (Yippee Ki Yay fix pass, 2026-12-17): a bomb
 // timer reads as large tabular LED numerals on near-black, the
 // accent as its glow — the creator's saved appearance still wins
 // wherever it is set. The number reads as a digital clock, MM:SS
 // (Jessica, 2026-12-17): 20 seconds shows 00:20, the way a
 // detonation timer does — and all three display modes (numbers /
 // bar / circle) still render. No tool title ever renders here
 // (Jessica, 2026-12-17): the timer shows only the time, so it fits
 // the small display box on the dynamite bundle.
 const clockSeconds=Math.max(0,Math.ceil(remaining));
 const clock=`${String(Math.floor(clockSeconds/60)).padStart(2,'0')}:${String(clockSeconds%60).padStart(2,'0')}`;
 const text=String(a.textColor||'#ff453a'),accent=String(a.accentColor||'#ff453a');
 const urgent=remaining<=5&&remaining>0;
 const glow=urgent?`0 0 8px ${text}, 0 0 28px ${text}, 0 0 52px ${accent}`:`0 0 10px ${text}, 0 0 26px ${accent}`;
 return <section aria-label={String(tool.config.label||tool.name)} className="styled-timer" style={{left:bounded(p.x,DYNAMITE_BOX.x,0,95)+'%',top:bounded(p.y,DYNAMITE_BOX.y,0,95)+'%',width:bounded(p.width,DYNAMITE_BOX.width,1,100-bounded(p.x,DYNAMITE_BOX.x,0,95))+'%',height:bounded(p.height,DYNAMITE_BOX.height,1,100-bounded(p.y,DYNAMITE_BOX.y,0,95))+'%',color:text,background:a.transparentBackground===true?'transparent':String(a.backgroundColor||'#0a0a0a'),border:a.showBorder===false?'none':undefined,borderColor:accent,borderWidth:3,borderRadius:a.shape==='rectangle'?0:a.shape==='circle'||a.shape==='oval'?'50%':bounded(a.borderRadius,12,0,200),fontFamily:String(a.fontFamily||'Arial, sans-serif'),boxShadow:`inset 0 0 22px ${accent}, 0 0 14px ${accent}`}}>
 {mode.includes('numbers')&&<span role="timer" style={{fontSize:Math.max(4,Number(a.fontSize)||28)/28*32+"cqh",fontFamily:'"Share Tech Mono", ui-monospace, "Cascadia Mono", Menlo, Consolas, "Courier New", monospace',fontVariantNumeric:'tabular-nums',fontWeight:700,letterSpacing:'0.08em',textShadow:glow}}>{clock}</span>}
 {mode.includes('bar')&&<div className="countdown-bar"><div style={{width:fraction*100+'%',background:accent}}/></div>}
 {mode.includes('circle')&&<svg viewBox="0 0 100 100" aria-label={`${clock} remaining`}><circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" opacity=".2" strokeWidth="8"/><circle cx="50" cy="50" r="40" fill="none" stroke={accent} strokeWidth="8" strokeDasharray="251.33" strokeDashoffset={251.33*(1-fraction)} transform="rotate(-90 50 50)"/></svg>}
 </section>;
}
// The frame's foreground art, measured from the 1344x756 frame
// Jessica provided (percent of overlay height): the "YIPPEE KI YAY"
// title letters dip to ~y 179, and the dynamite bundle starts at
// ~y 583. Both overlap the card's box, so the frame is layered
// above the card in these two clipped bands — the title and the
// dynamite stay visible in front of the card's edges, exactly as on
// the frame art itself. The bands show only frame art that is
// identical to what sits underneath them (same image, same spot),
// so they change nothing except restoring the title and the
// dynamite over the card.
const FRAME_TITLE_BOTTOM_PCT=23.68;
const FRAME_DYNAMITE_TOP_PCT=77.12;
/** The frame-first draw wrapper (Jessica, 2026-12-17/18): the
 *  1920x1080 frame is the parent layer and the drawn card is its
 *  child, so a card can never appear without the frame — and the
 *  card only mounts once the frame image has actually loaded
 *  (frame first, then the card on top of it, never the card on
 *  the bare background or the looping backdrop, even for a
 *  moment). If the frame fails to load, nothing renders at all.
 *  The bands sit inside this z-40 wrapper, so they can never
 *  cover the live timer (z-55) or the scoreboard marks (z-52) —
 *  those paint above the whole wrapper. */
function FramedDraw({frameUrl,children}:{frameUrl:string;children:ReactNode}){
 const [frameReady,setFrameReady]=useState(false);
 const [frameFailed,setFrameFailed]=useState(false);
 if(frameFailed)return null;
 const bandStyle=(clipPath:string):CSSProperties=>({position:'absolute',inset:0,pointerEvents:'none',backgroundImage:`url(${JSON.stringify(frameUrl)})`,backgroundSize:'100% 100%',clipPath,zIndex:52});
 return <div style={{position:'absolute',inset:0,pointerEvents:'none',zIndex:40}}>
  <img src={frameUrl} alt="" aria-hidden="true" onLoad={()=>setFrameReady(true)} onError={()=>setFrameFailed(true)} style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'fill'}}/>
  {frameReady&&<>{children}<div aria-hidden="true" style={bandStyle(`inset(0 0 ${100-FRAME_TITLE_BOTTOM_PCT}% 0)`)}/><div aria-hidden="true" style={bandStyle(`inset(${FRAME_DYNAMITE_TOP_PCT}% 0 0 0)`)}/></>}
 </div>;
}
export default function QuestionCards({project,states}:{project:Project;states:Record<string,CardState>}){
 const now=useCardClock();
 // The scoreboard marks always land on the frame's baked-in squares
 // in the four corner boards, in every state (Jessica, 2026-12-17).
 const frameVisible=isQuestionCardFrameVisible(project,states,now);
 // The frame is ONE persistent card (Jessica, 2026-12-17): once drawn
 // it stays, and a new question lands on it. But the frame image
 // itself is only ever VISIBLE while a card is actually showing on
 // it (Jessica, 2026-12-17 19:30 CST: a blank card must NEVER be
 // visible on the overlay; the card is only visible when it
 // actually has a question on it). When a card IS showing, that
 // card's own render carries the frame (its background), so no
 // separate background is needed — and when no card is showing,
 // NOTHING renders here: no idle frame image with an empty black
 // center, so the overlay reverts to the looping animated
 // background behind it (with the scoreboard marks in the four
 // corners). The idle-frame background div that used to render
 // here whenever frameDrawn was sticky through a clear was the
 // blank card: it covered the background with an empty frame after
 // every clear and every Reset, and on every fresh audience load
 // whose snapshot carried a sticky frameDrawn. It is gone.
 return <>{project.gameTools.filter(t=>t.enabled&&t.inOverlayBuild&&(t.type==='question-card'||t.type==='blank-card'||t.type==='random-picker'||infoTypes.includes(t.type))).map(tool=>{const state=states[tool.id];if(!state)return null;const phase=cardPhase(project,tool,state,now);if(phase==='hidden')return null;const answer=phase==='answer';if(infoTypes.includes(tool.type))return <GameInfoOverlay key={tool.id} tool={tool} project={project} state={state} frameVisible={frameVisible}/>;
 if(state.selectedAssetKey){const asset=project.assets.find(a=>(a.storageKey||a.name)===state.selectedAssetKey);if(!asset?.url)return null;
  // An image draw sits on the tool's card frame when one is set (the
  // question-card frame, Jessica 2026-12-17/18): the frame fills the
  // overlay, and the picked image sits in the frame's black center —
  // exactly 1084x720 at (420, 184), fitted contain, never stretched
  // or cropped, never a saved drag size and never the tool's staged
  // placement (the "W U Rather Draw" slot on the right is where the
  // picker stands before a draw, not where a drawn image goes).
  // A framed draw with no frame to sit on shows nothing: a card
  // never appears without its frame. With no frame set at all, the
  // image renders exactly as before, at the tool's placement,
  // contained.
  const frameKey=cardDesign(tool).backgroundKey,frame=typeof frameKey==='string'&&frameKey?project.assets.find(a=>(a.storageKey||a.name)===frameKey):undefined;
  const frameUrl=questionCardFrameUrl(frame);
  if(!frameUrl){
   if(typeof frameKey==='string'&&frameKey)return null;
   return <img key={tool.id} src={asset.url} alt={asset.name} style={{position:'absolute',...overlayToolPlacement(tool),objectFit:'contain',zIndex:50}}/>;
  }
  return <FramedDraw key={tool.id} frameUrl={frameUrl}>
   <img key={tool.id} src={asset.url} alt={asset.name} style={{position:'absolute',left:QUESTION_CARD_FRAME_CENTER.x+'%',top:QUESTION_CARD_FRAME_CENTER.y+'%',width:QUESTION_CARD_FRAME_CENTER.width+'%',height:QUESTION_CARD_FRAME_CENTER.height+'%',objectFit:'contain',zIndex:50}}/>
  </FramedDraw>;}

 // A text draw on a framed card renders as a black card (Jessica,
 // 2026-12-17/18): the question — or the answer, replacing it on
 // the same card — typed in white or yellow lettering, centered on
 // a black 1084x720 card at the frame's black center. The card is
 // one persistent object: the answer replaces the question on it,
 // the card itself does not move, resize, or redraw elsewhere.
 // A framed draw with no frame to sit on shows nothing. Blank
 // cards are designed on their own and keep their own rendering.
 // Without a frame the card renders exactly as before.
 if(tool.type!=='blank-card'){
  const design=cardDesign(tool,answer);
  const textFrameKey=typeof design.backgroundKey==='string'?design.backgroundKey:'';
  const textFrame=textFrameKey?project.assets.find(a=>(a.storageKey||a.name)===textFrameKey):undefined;
  const textFrameUrl=questionCardFrameUrl(textFrame);
  if(textFrameKey&&!textFrameUrl)return null;
  if(textFrameUrl){
   const blackCardDesign=(side:Record<string,unknown>):Record<string,unknown>=>({...side,backgroundKey:'',backgroundColor:'#000000',transparentBackground:false,showBorder:false,x:0,y:0,width:100,height:100,marginTop:0,marginBottom:0,marginLeft:0,marginRight:0});
   const framedTool={...tool,config:{...tool.config,
    questionCard:blackCardDesign(tool.type==='random-picker'?{...cardDesign(tool),...(state.selectedDesign||{})}:cardDesign(tool)),
    answerCard:blackCardDesign(tool.type==='random-picker'?{...cardDesign(tool),...(state.selectedDesign||{})}:cardDesign(tool,true))}};
   return <FramedDraw key={tool.id} frameUrl={textFrameUrl}>
    <div style={{position:'absolute',left:QUESTION_CARD_FRAME_CENTER.x+'%',top:QUESTION_CARD_FRAME_CENTER.y+'%',width:QUESTION_CARD_FRAME_CENTER.width+'%',height:QUESTION_CARD_FRAME_CENTER.height+'%',backgroundColor:'#000000',zIndex:50}}>
     <FittedCard key={state.shownAt+'-'+phase} project={project} tool={framedTool} text={state.blankText||cardDisplayText(state.question,phase)} answer={answer} phase={phase} shownAt={state.shownAt}/>
    </div>
   </FramedDraw>;
  }
 }
 return <div key={tool.id} style={{position:'absolute',inset:0,pointerEvents:'none'}}><FittedCard key={state.shownAt+'-'+phase} project={project} tool={tool.type==='random-picker'?{...tool,config:{...tool.config,questionCard:{...cardDesign(tool),...(state.selectedDesign||{})}}}:tool} text={state.blankText||cardDisplayText(state.question,phase)} answer={answer} phase={phase} shownAt={state.shownAt}/></div>;
 })}</>;
}
