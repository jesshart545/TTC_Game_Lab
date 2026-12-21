"use client";
import {overlayToolPlacement} from "../lib/tool-style";
import { useEffect, useLayoutEffect, useRef, useState, Fragment, type CSSProperties } from 'react';
import type { GameTool, Project, ProjectAsset } from '../lib/project';
import { displayAssetUrl } from '../lib/asset-store';
import {GameInfoOverlay, DYNAMITE_BOX} from "./GameInfoTools";
import {infoTypes} from "../lib/game-tools";
import { bounded, cardDesign, cardDisplayText, cardImagePlacement, cardPhase, isQuestionCardFrameVisible, QUESTION_CARD_FRAME_FILE, yippeeBlackCardTextBox, yippeeFramePresent, yippeeWyrImageBox, type CardState } from '../lib/question-cards';
import './question-cards.css';
export function useCardClock(){const [now,setNow]=useState(Date.now());useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),100);return()=>clearInterval(t);},[]);return now;}
export function FittedCard({project,tool,text,answer=false,phase='question',shownAt=Date.now()}: {project:Project;tool:GameTool;text:string;answer?:boolean;phase?:string;shownAt?:number}){
 const cfg=cardDesign(tool,answer),root=useRef<HTMLDivElement>(null),probe=useRef<HTMLDivElement>(null);
 const [box,setBox]=useState({x:5,y:20,width:90,height:30,font:28,padding:16});
 const [scale,setScale]=useState(1);
 const asset=project.assets.find(a=>(a.storageKey||a.name)===cfg.backgroundKey);
 // The frame behind the text resolves the same stored-URL-first way
 // as every other frame layer: the stored URL stays first (a CSS
 // background has no error fallback, and the asset route needs a
 // signed-in creator), the route only fills in when the stored URL
 // was stripped on save — otherwise a storage-key-only frame leaves
 // the text card floating with no frame behind it.
 const frameUrl=asset?(asset.url||displayAssetUrl(asset)):undefined;
 // A card drawn on the Yippee frame fits its text inside the locked
 // 1084x720 black card at x=420, y=184 — never the design's
 // full-overlay frame box, which let long questions run wide across
 // the whole overlay, over the team boards, the title and the
 // dynamite (Jessica, 2026-12-18: the text must NEVER spill off the
 // sides of the card, and it is CENTERED on the black card). Any
 // other card keeps its design geometry.
 const framedBox=yippeeBlackCardTextBox(project,cfg);
 useLayoutEffect(()=>{
  const host=root.current?.parentElement,p=probe.current;if(!host||!p)return;
  const fit=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
   const k=h/1080;setScale(k);
   let left=bounded(cfg.marginLeft,5,0,40)*w/100,right=bounded(cfg.marginRight,5,0,40)*w/100,top=bounded(cfg.marginTop,6,0,40)*h/100,bottom=bounded(cfg.marginBottom,6,0,40)*h/100;
   // On the frame the text box IS the black card: fixed at the locked
   // box, so the fit below can only shrink the font, never widen the
   // box past the card's edges.
   if(framedBox){left=framedBox.x*w/100;right=w-(framedBox.x+framedBox.width)*w/100;top=framedBox.y*h/100;bottom=h-(framedBox.y+framedBox.height)*h/100;}
   const maxW=Math.max(1,w-left-right),maxH=Math.max(1,h-top-bottom),pad=Math.min(bounded(cfg.padding,28,0,100)*k,maxW/6,maxH/6);
   let width=framedBox?maxW:Math.min(maxW,bounded(cfg.width,65,1,100)*w/100),height=framedBox?maxH:Math.min(maxH,bounded(cfg.height,25,1,100)*h/100),font=bounded(cfg.fontSize,48,12,160)*k;
   p.style.fontFamily=String(cfg.fontFamily||'Arial, sans-serif');
   const measure=(size:number,wide:number)=>{p.style.fontSize=size+'px';p.style.width=Math.max(1,wide-pad*2)+'px';return {height:p.scrollHeight+pad*2,width:p.scrollWidth+pad*2};};
   let needed=measure(font,width);
   // Grow only as much as this text requires; preserve whole words.
   if(needed.width>width+1){width=Math.min(maxW,needed.width);needed=measure(font,width);}
   while(needed.height>maxH&&width<maxW){width=Math.min(maxW,width+Math.max(1,w*.02));needed=measure(font,width);}
   height=Math.min(maxH,Math.max(height,needed.height));
   if(needed.height>maxH||needed.width>maxW+1){let lo=.05,hi=font;for(let n=0;n<24;n++){const mid=(lo+hi)/2,m=measure(mid,width);if(m.height<=height+1&&m.width<=width+1)lo=mid;else hi=mid;}font=lo;}
   const x=framedBox?left:Math.max(left,Math.min(w-right-width,bounded(cfg.x,17.5,0,100)*w/100)),y=framedBox?top:Math.max(top,Math.min(h-bottom-height,bounded(cfg.y,30,0,100)*h/100));
   // Round to hundredths of a pixel: the locked box is percent math
   // (420/1920, 184/1080), which round-trips to 184.00000000000003px
   // unrounded — the box is 420/184/1084/720, not a hair off it.
   const px=(n:number)=>Math.round(n*100)/100;
   setBox({x:px(x),y:px(y),width:px(width),height:px(height),font:px(font),padding:px(pad)});
  };fit();const resize=new ResizeObserver(fit);resize.observe(host);let cancelled=false;void document.fonts.load(`${bounded(cfg.fontSize,48,12,160)}px ${String(cfg.fontFamily||'Arial, sans-serif')}`,text).then(()=>{if(!cancelled)fit();}).catch(()=>{if(!cancelled)fit();});return()=>{cancelled=true;resize.disconnect();};
 },[text,JSON.stringify(cfg),frameUrl]);
 const duration=bounded(phase==='exit'?cfg.exitSeconds:cfg.entranceSeconds,.5,0,5),effect=String(phase==='exit'?cfg.exit:cfg.entrance||'fade');
 const delay=phase==='exit'?0:Math.max(0,bounded(cfg.delaySeconds,0,0,10)-(Date.now()-shownAt)/1000);
 const names:Record<string,string>={none:'',fade:'card-fade',left:'card-left',right:'card-right',top:'card-top',bottom:'card-bottom',zoom:'card-zoom',pop:'card-pop'};
 const animation=names[effect]?`${names[effect]} ${duration}s ${delay}s both ${phase==='exit'?'reverse':'normal'}`:undefined;
 const style:CSSProperties={position:'absolute',left:box.x,top:box.y,width:box.width,height:box.height,padding:box.padding,boxSizing:'border-box',display:'flex',alignItems:framedBox?'center':cfg.vertical==='top'?'flex-start':cfg.vertical==='bottom'?'flex-end':'center',justifyContent:'center',color:String(cfg.textColor||'#ffffff'),backgroundColor:cfg.transparentBackground===true?'transparent':String(cfg.backgroundColor||'#101827'),backgroundImage:cfg.transparentBackground!==true&&frameUrl?`url(${JSON.stringify(frameUrl)})`:undefined,backgroundSize:'100% 100%',border:cfg.showBorder===false?'none':`${2*scale}px solid ${String(cfg.accentColor||'#20e8ff')}`,borderRadius:cfg.shape==='rectangle'?0:cfg.shape==='circle'||cfg.shape==='oval'?'50%':bounded(cfg.borderRadius,18,0,200)*scale,zIndex:50,fontFamily:String(cfg.fontFamily||'Arial, sans-serif'),fontSize:box.font,lineHeight:1.2,textAlign:framedBox?'center':(cfg.alignment||'center') as 'center',textShadow:Number(cfg.glow)?`0 0 ${Number(cfg.glow)*scale}px ${String(cfg.textColor||'#ffffff')}`:undefined,WebkitTextStroke:Number(cfg.outline)?`${Number(cfg.outline)*scale}px ${String(cfg.outlineColor||'#000000')}`:undefined,animation};
 if(framedBox){
  // The frame fills the whole overlay behind the text; the text sits
  // in the black card only, on the frame's own black center — no card
  // background, border, or panel of its own painted over the frame
  // art. The frame layer keeps the entrance animation; the text box
  // is the fitted box above.
  const frameStyle:CSSProperties={position:'absolute',inset:0,backgroundColor:String(cfg.backgroundColor||'#101827'),backgroundImage:frameUrl?`url(${JSON.stringify(frameUrl)})`:undefined,backgroundSize:'100% 100%',zIndex:50,animation};
  const textStyle:CSSProperties={...style,backgroundColor:undefined,backgroundImage:undefined,border:'none',borderRadius:0,animation:undefined};
  return <><div ref={probe} aria-hidden="true" className="card-measure">{text}</div><div ref={root} role="region" aria-label={answer?'Answer card':tool.type==='random-picker'?'Picked card':tool.type==='blank-card'?'Blank card':'Question card'} className="fitted-card" style={frameStyle}><div className="fitted-card-text" style={textStyle}><div style={{width:'100%',whiteSpace:'pre-wrap',wordBreak:'normal',overflowWrap:'normal',hyphens:'none'}}>{text}</div></div></div></>;
 }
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
/** A drawn image (a Would You Rather pick) on the overlay. The
 *  image loads through the same-origin asset route for
 *  server-stored assets (lib/asset-store displayAssetUrl): the
 *  stored presigned URL is minted with a 7-day expiry, and a
 *  direct cross-origin fetch of it can fail silently — so an
 *  <img> fed the stored URL lands in the DOM and never decodes:
 *  the draw registers, the pick shows on the dashboard, and
 *  nothing appears on the overlay (Yippee staging test,
 *  2026-12-18: a drawn "#13.png" sat in the overlay DOM and
 *  never rendered). The asset route streams the bytes fresh, so
 *  it never expires. It needs a signed-in creator, so an
 *  anonymous viewer (the published overlay) falls back to the
 *  stored URL once on error — the hydrated presigned URL the
 *  overlay already uses. */
function DrawnImage({asset, tool, box, framed}: {asset: ProjectAsset; tool: GameTool; box: {x:number;y:number;width:number;height:number}; framed: boolean}) {
  const primary = displayAssetUrl(asset);
  const [src, setSrc] = useState<string | undefined>(primary);
  const [fellBack, setFellBack] = useState(false);
  useEffect(() => { setSrc(primary); setFellBack(false); }, [primary]);
  if (!src) return null;
  return <img src={src} alt={asset.name} onError={() => {
    if (!fellBack && asset.url && asset.url !== src) { setFellBack(true); setSrc(asset.url); }
  }} style={{position:'absolute',left:box.x+'%',top:box.y+'%',width:box.width+'%',height:box.height+'%',...(framed?{}:overlayToolPlacement(tool)),objectFit:framed?'cover':'contain',zIndex:50}}/>;
}
// The frame's foreground art, re-measured from the 1344x756 frame
// Jessica provided (percent of overlay height): the "YIPPEE KI YAY"
// title letters dip to ~y 179, and the dynamite bundle starts at
// ~y 583. Both overlap the card's box, so the frame is layered above
// the card in these two clipped bands — the title and the dynamite
// stay visible in front of the card's edges, exactly as on the
// frame art itself (PR #298). The bands show only frame art that
// is identical to what sits underneath them (same image, same
// spot), so they change nothing except restoring the title and
// the dynamite over the card. The bands sit at z-52: above the
// card (z-50) and below the live timer (z-55) and the scoreboard
// marks (z-52, later in the DOM) — so they can never cover the
// timer. PR #298's FramedDraw wrapper (frame-first load gating)
// is NOT ported: main's render shows a drawn card the moment it
// is drawn, and the load-event gate would break that — the
// frame-first rule lives on as the yippeeFramePresent gate (no
// frame asset, no card) and the frame as the parent layer.
const FRAME_TITLE_BOTTOM_PCT=23.68;
const FRAME_DYNAMITE_TOP_PCT=77.12;
/** The frame's title and dynamite bands, layered in front of a
 *  drawn card's edges. Rendered as siblings of the card (never
 *  inside a z-60 image wrapper, whose stacking context would put
 *  them above the timer). */
function FrameBands({frameUrl}:{frameUrl:string}){
 const bandStyle=(clipPath:string):CSSProperties=>({position:'absolute',inset:0,pointerEvents:'none',backgroundImage:`url(${JSON.stringify(frameUrl)})`,backgroundSize:'100% 100%',clipPath,zIndex:52});
 return <><div aria-hidden="true" style={bandStyle(`inset(0 0 ${100-FRAME_TITLE_BOTTOM_PCT}% 0)`)}/><div aria-hidden="true" style={bandStyle(`inset(${FRAME_DYNAMITE_TOP_PCT}% 0 0 0)`)}/></>;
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
 if(state.selectedAssetKey){const asset=project.assets.find(a=>(a.storageKey||a.name)===state.selectedAssetKey);if(!asset||!displayAssetUrl(asset))return null;
  // Hard line (Jessica, 2026-12-18): an image drawn on the Yippee
  // frame shows only while the frame is present — a named frame whose
  // asset is missing shows nothing at all, never a bare image with
  // no frame behind it. A draw that never named a frame is
  // unaffected: it renders exactly as before.
  if(!yippeeFramePresent(project,cardDesign(tool)))return null;
  // A Would You Rather draw is an IMAGE, not a card (Jessica,
  // 2026-12-18): it renders directly on the frame — the frame
  // fills the overlay behind the picked image, which sits at the
  // locked box below. NO black card sits behind it: the black card
  // is only for text — Trivia questions, Trivia answers, and Pick
  // Five topics. The tool's staged placement is the standing slot
  // the picker occupies before a draw (the "W U Rather Draw" slot
  // on the right) — it must not move a drawn image off the frame,
  // so on the frame the image keeps the locked box and the
  // placement is ignored. On the frame the image fills the locked
  // box completely (cover) — a Would You Rather image is
  // full-screen on the frame, not a medium letterboxed card
  // (staging test, 2026-12-17). With no frame set, the image
  // renders exactly as before, at the tool's placement, contained.
  // LOCKED (Jessica, 2026-12-18): on the Yippee frame the image
  // takes the locked YIPPEE_WYR_IMAGE_BOX — 1064x559 at x=428,
  // y=270, measured from the frame art — permanently, for every
  // image, the same every time. A saved card-image placement (a
  // host's old drag, or the literal 1084x720 card box) never moves
  // it: the literal box would cover the title and the dynamite, and
  // the old visible-black box (1037x572 at 442,270) covered the
  // dynamite's fuse tips. The lock is the box; cardImagePlacement
  // below only ever applies to a draw that never named the frame.
  const frameKey=cardDesign(tool).backgroundKey,frame=typeof frameKey==='string'&&frameKey?project.assets.find(a=>(a.storageKey||a.name)===frameKey):undefined;
  const imageBox=yippeeWyrImageBox(project,cardDesign(tool))??cardImagePlacement(tool);
  // The frame renders from its storage key when the stored URL was
  // stripped on save. The stored URL stays first: a CSS background
  // has no error fallback, and the same-origin asset route needs a
  // signed-in creator — an anonymous audience on the published
  // overlay cannot use it, so the route is only the fallback when
  // the stored URL is gone.
  const frameUrl=frame?(frame.url||displayAssetUrl(frame)):undefined;
  const img=<DrawnImage key={tool.id} asset={asset} tool={tool} box={imageBox} framed={!!frameUrl}/>;
  if(!frameUrl)return img;
  // The drawn image is the CURRENT card on the frame: it sits
  // above a text card still showing underneath (the host may draw
  // a new card before hiding the old one — at the old zIndex 40
  // it sat below every text card at 50, so a Would You Rather
  // draw made while the trivia question was still up never
  // appeared at all, Yippee staging test 2026-12-18). The layer
  // stack on the frame, lowest to highest: text cards at 50, this
  // image frame at 51, the frame bands and the scoreboard marks at
  // 52, the live timer video at 55. The frame wrapper is inset:0,
  // so at the old zIndex 60 it covered the timer video: the timer
  // counted underneath where nobody could see it, and the frozen
  // 30:00 on screen was the frame art's own printed digits
  // (Jessica, 2026-12-21). At 51 it stays above a text card,
  // below the marks and bands, and below the timer — so the timer
  // shows in its place on top of the frame.
  // The frame's title and dynamite bands (PR #298) layer in front
  // of the card's edges — as siblings of the frame wrapper,
  // never inside it: inside that stacking context they would sit
  // above the live timer (z-55). At z-52 they stay below it.
  return <Fragment key={tool.id}><div style={{position:'absolute',inset:0,pointerEvents:'none',backgroundImage:`url(${JSON.stringify(frameUrl)})`,backgroundSize:'100% 100%',zIndex:51}}>{img}</div><FrameBands frameUrl={frameUrl}/></Fragment>;}

 // A picked card's own design never displaces the frame (PR #298):
 // the drawn item is the black card on the frame, whatever the
 // picked card's own design says — so when the tool's own design
 // names the Yippee frame, its backgroundKey survives the merge
 // with the picked design. A tool with no frame keeps the old
 // behavior: the picked card's own background wins.
 const baseDesign=cardDesign(tool);
 const mergedQuestion={...baseDesign,...(state.selectedDesign||{})};
 if(typeof baseDesign.backgroundKey==='string'&&baseDesign.backgroundKey.includes(QUESTION_CARD_FRAME_FILE))mergedQuestion.backgroundKey=baseDesign.backgroundKey;
 const effectiveTool=tool.type==='random-picker'?{...tool,config:{...tool.config,questionCard:mergedQuestion}}:tool;
 // Hard line (Jessica, 2026-12-18): a card drawn on the Yippee
 // frame shows only while the frame is present — a named frame whose
 // asset is missing shows nothing at all, never a frameless dark
 // card. A card that never named a frame is unaffected.
 if(!yippeeFramePresent(project,cardDesign(effectiveTool,answer)))return null;
 // The frame's title and dynamite bands (PR #298) layer in front
 // of the card's edges when the card sits on the Yippee frame —
 // at z-52, above the card (z-50) and below the live timer (z-55).
 const textDesign=cardDesign(effectiveTool,answer);
 const textFrameKey=typeof textDesign.backgroundKey==='string'?textDesign.backgroundKey:'';
 const textFrame=textFrameKey&&textFrameKey.includes(QUESTION_CARD_FRAME_FILE)?project.assets.find(a=>(a.storageKey||a.name)===textFrameKey):undefined;
 const textFrameUrl=textFrame?(textFrame.url||displayAssetUrl(textFrame)):undefined;
 return <div key={tool.id} style={{position:'absolute',inset:0,pointerEvents:'none'}}><FittedCard key={state.shownAt+'-'+phase} project={project} tool={effectiveTool} text={state.blankText||cardDisplayText(state.question,phase)} answer={answer} phase={phase} shownAt={state.shownAt}/>{textFrameUrl?<FrameBands frameUrl={textFrameUrl}/>:null}</div>;
 })}</>;
}
