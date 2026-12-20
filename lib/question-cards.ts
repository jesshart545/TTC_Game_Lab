import {gameEntries,infoTypes} from './game-tools';
import {pickerCards,randomFraction} from './card-lists';
import {displayAssetUrl} from './asset-store';
import type { GameTool, Project, ProjectAsset, ProjectEvent } from './project';
export type CardAction = 'toggle'|'score'|'award'|'draw'|'draw-private'|'draw-stage'|'show'|'reveal'|'clear'|'new-game'|'blank'|'manual'|'stage'|'immunity'|'use-immunity';
export type CardQuestion = {id:string;question:string;answer:string;category?:string;options?:string[];correctIndex?:number};
export type CardState = {version:number;gameId:string;used:string[];question:CardQuestion|null;shownAt:number;revealAt:number|null;cleared:boolean;blankText?:string;selectedAssetKey?:string;scores?:Record<string,number>;immunities?:Record<string,number>;frameDrawn?:boolean;awarded?:Record<string,string>;selectedDesign?:Record<string,unknown>;stagedChoice?:boolean};
export const freshCardState = ():CardState => ({version:0,gameId:'game-'+Date.now(),used:[],question:null,shownAt:0,revealAt:null,cleared:true});
const record=(value:unknown):Record<string,unknown> => value && typeof value==='object' ? value as Record<string,unknown> : {};
const choiceText=(value:unknown):string=>typeof value==='string'?value.trim().replace(/\s+/g,' ').slice(0,160):'';
/**
 * Validate a multiple-choice quiz entry's choice set (lib/quiz.ts builds
 * the full quiz shape on this): 2–6 distinct non-empty options and a
 * correctIndex inside them. Lives here because the card pool is the
 * strictest consumer — a question only reaches a card with a valid set.
 */
export function cleanQuizChoice(raw:Record<string,unknown>):{options:string[];correctIndex:number}|null{
 if(!Array.isArray(raw.options))return null;
 const options=raw.options.map(choiceText).filter(Boolean);
 if(options.length<2||options.length>6)return null;
 if(new Set(options.map(option=>option.toLowerCase())).size!==options.length)return null;
 const correctIndex=typeof raw.correctIndex==='number'&&Number.isInteger(raw.correctIndex)?raw.correctIndex:-1;
 if(correctIndex<0||correctIndex>=options.length)return null;
 return {options,correctIndex};
}
export function bounded(value:unknown,fallback:number,min:number,max:number){const n=Number(value);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback;}
export function cardDesign(tool:GameTool,answer=false){return record(tool.config[answer?'answerCard':'questionCard']);}
/** Card tools (question-card, blank-card) render through FittedCard,
 *  which positions the card from its DESIGN geometry —
 *  config.questionCard / config.answerCard {x, y, width, height} —
 *  never from config.placement or a control's overlayResult. These
 *  defaults are FittedCard's own (bounded fallbacks there and in the
 *  card editor), so a card with no saved design sits exactly here.
 *  The one exception is a card drawn on the Yippee frame: its TEXT
 *  is fitted inside the locked black-card box
 *  (yippeeBlackCardTextBox), not the design's full-overlay frame
 *  box — the frame still fills the overlay behind it. */
export const CARD_DESIGN_DEFAULT_PLACEMENT={x:17.5,y:30,width:65,height:25};
export function cardDesignPlacement(tool:GameTool){const cfg=cardDesign(tool);return {
 x:bounded(cfg.x,CARD_DESIGN_DEFAULT_PLACEMENT.x,0,100),
 y:bounded(cfg.y,CARD_DESIGN_DEFAULT_PLACEMENT.y,0,100),
 width:bounded(cfg.width,CARD_DESIGN_DEFAULT_PLACEMENT.width,1,100),
 height:bounded(cfg.height,CARD_DESIGN_DEFAULT_PLACEMENT.height,1,100)};}
/** Move a card tool by writing the placement into BOTH card designs —
 *  the geometry FittedCard actually reads — the same write the card
 *  editor's own drag performs (design x/y/width/height, edge margins
 *  zeroed so the placement lands exactly). Every other design field
 *  (colors, font, shape, text fitting) is preserved untouched. */
export function withCardDesignPlacement(tool:GameTool,placement:{x:number;y:number;width:number;height:number}):GameTool{
 const place=(design:Record<string,unknown>)=>({...design,...placement,marginTop:0,marginBottom:0,marginLeft:0,marginRight:0});
 return {...tool,config:{...tool.config,questionCard:place(cardDesign(tool)),answerCard:place(cardDesign(tool,true))}};}
/** The full-overlay box a question card takes when an image is set as
 *  its background (the question-card frame, Jessica 2026-12-17): the
 *  frame fills the whole 1920x1080 overlay, the question text sits in
 *  its black center, and the timer sits in the dynamite box below. */
export const QUESTION_CARD_FRAME_BOX={x:0,y:0,width:100,height:100};
/** The frame's black center, where a framed image draw sits: measured
 *  from the CLEAN definitive frame now used as the question-card
 *  background (public/game-art/yippee-ki-yay-frame-with-scoreboards.jpg,
 *  1344x756 — pure-black scan: the panel runs about x 22–78%, but the
 *  VISIBLE black center is smaller: the "YIPPEE KI YAY" title covers
 *  the top down to ~24% (median title bottom 23.8%) and the dynamite
 *  bundle starts at ~79% (median dynamite top 79.2%). The old box
 *  (x 22, y 21, w 56, h 58) started at y 21%, above the title's
 *  bottom edge, so a drawn image overlapped the title — "slightly
 *  too big in the frame" (Jessica, 2026-12-17). This box sits inside
 *  the visible black center (x 23–77%, y 25–78%), clear of the title,
 *  the dynamite, and the side rails. A framed image draw uses this
 *  box, never the tool's staged placement — that placement is the
 *  standing slot the picker occupies before a draw. The box is very
 *  nearly 16:9, so a 16:9 card image fills it with almost no crop
 *  (objectFit cover in QuestionCards).
 *  CORRECTION (Jessica, 2026-12-18): a finer scan of the same frame
 *  art finds the dynamite's FUSE rising above the bundle — first fuse
 *  pixels at y 831 (77.0%), solid bundle from y 854 (79.1%) — so
 *  this box's bottom edge (y 842) covers the fuse tips, and the box
 *  is 12px below the black card's center. It is kept ONLY as the
 *  fallback placement for image draws that never named the Yippee
 *  frame (and the staging drag default); a draw ON the Yippee frame
 *  never uses it — see YIPPEE_WYR_IMAGE_BOX below, the locked fit.
 *  PR #298's 1084x720 box at (420, 184) for a framed draw is NOT
 *  this constant: it lives as YIPPEE_BLACK_CARD_BOX below (the
 *  text box, PR #302) and YIPPEE_WYR_IMAGE_BOX (the image fit,
 *  PR #303) — a draw ON the frame takes those locked boxes, and
 *  this constant stays the unframed fallback. */
export const QUESTION_CARD_FRAME_CENTER={x:23,y:25,width:54,height:53};
/** The LOCKED Would You Rather image fit (Jessica, 2026-12-18): the
 *  one size and position every Would You Rather image takes on the
 *  Yippee Ki Yay frame, permanently — not a per-image setting, not
 *  adjustable by drag, the same every time for every image, because
 *  WYR images always land on the frame and never land without it.
 *  A Would You Rather image is an IMAGE, not a card: it renders
 *  directly on the frame at this box, with NO black card behind it
 *  — the black card is only for text (Trivia questions and answers,
 *  Pick Five topics). The box below is measured against the frame
 *  art's own black middle, which is part of the frame image itself,
 *  not a card element.
 *  Measured from the frame art (pure-black scan of BOTH the repo
 *  frame and Jessica's provided clean frame — same geometry):
 *  title lettering ends at y 265; the dynamite fuse tip starts at
 *  y 831 and the solid bundle at y 854; the black card's clear
 *  interior runs x 428–1492 (its dark border edges sit at 420–427
 *  and 1493–1504). The box is 1064x559 at x=428, y=270 — inside the
 *  1084x720 black card at x=420, y=184, centered on it to within
 *  2px across and 5.5px down (the art itself is asymmetric: the title
 *  dips 81px into the card, the dynamite rises 73px, so the visible
 *  center sits 5.5px below the card's geometric center — centering on
 *  the card center instead would push the top edge up onto the title).
 *  Clearances: 5px below the title, 2px above the fuse tip, on the clear interior
 *  edges — so no image ever covers the title or the dynamite, and
 *  nothing spills off any side. The timer (173x56 at 874,937) sits
 *  far below the box and is untouched. As overlay percent:
 *  x 22.292, y 25.0, w 55.417, h 51.759. */
export const YIPPEE_WYR_IMAGE_BOX={x:428/1920*100,y:270/1080*100,width:1064/1920*100,height:559/1080*100};
/** The locked image box for a draw on the Yippee frame: the
 *  YIPPEE_WYR_IMAGE_BOX above. Null when the design does not sit on
 *  the Yippee frame — a design naming any other background, or no
 *  background at all, keeps its own saved placement. A design naming
 *  the frame whose asset is missing also returns null: the hard-line
 *  gate (yippeeFramePresent) keeps such a draw off the overlay
 *  entirely, so it never reaches a box. */
export function yippeeWyrImageBox(project:Project,design:Record<string,unknown>):{x:number;y:number;width:number;height:number}|null{
 const key=design.backgroundKey;
 if(typeof key!=='string'||!key.includes(QUESTION_CARD_FRAME_FILE))return null;
 const asset=cardBackgroundAsset(project,design);
 // Presence is a renderable address — a stored URL, or a
 // server-stored asset that resolves through the same-origin asset
 // route. A bare key with no URL and no route (a browser-stored
 // asset whose bytes are gone) is no frame: the locked box must not
 // apply to a frame that cannot render.
 if(!asset || !displayAssetUrl(asset))return null;
 return {...YIPPEE_WYR_IMAGE_BOX};
}
/** The drawn-image placement for a card tool (question-card or
 *  random-picker) when NO frame is set: the box a picked image
 *  sits in. The host resizes it by drag-and-pull in the staging
 *  area (Jessica, 2026-12-17: sizing is a basic function,
 *  available via drag and drop and click and pull), and the size
 *  persists in the tool's config. When a frame IS set, a framed
 *  draw ignores this placement and pins to the frame's black
 *  center above (QUESTION_CARD_FRAME_CENTER) — the card element
 *  stays 1084x720 at (420, 184), no manual resizing mid-game.
 *  No saved placement means the frame's black center above; the
 *  placement is never the tool's staged slot. */
export function cardImagePlacement(tool:GameTool):{x:number;y:number;width:number;height:number}{
 const raw=record((tool.config as Record<string,unknown>).cardImagePlacement);
 return {
  x:bounded(raw.x,QUESTION_CARD_FRAME_CENTER.x,0,100),
  y:bounded(raw.y,QUESTION_CARD_FRAME_CENTER.y,0,100),
  width:bounded(raw.width,QUESTION_CARD_FRAME_CENTER.width,1,100),
  height:bounded(raw.height,QUESTION_CARD_FRAME_CENTER.height,1,100)};
}
/** Write a drawn-image placement into a card tool's config,
 *  preserving every other design field. */
export function withCardImagePlacement(tool:GameTool,placement:{x:number;y:number;width:number;height:number}):GameTool{
 return {...tool,config:{...tool.config,cardImagePlacement:{...placement}}};
}
/** Tools whose draws render as question cards: the one Question Cards
 *  tool (owner ruling, one per project) and every random picker — a
 *  picker draw renders through FittedCard (text cards) or as the
 *  picked image itself, and the tool-level card design is the frame
 *  those draws sit on. Blank cards are not included: each is designed
 *  on its own. */
export function questionCardFrameTargets(project:Project):GameTool[]{
 return (project.gameTools||[]).filter(t=>t.enabled&&(t.type==='question-card'||t.type==='random-picker'));
}
/** The question-card frame is ONE persistent card (Jessica,
 *  2026-12-17): once drawn it stays — a new question lands on it,
 *  it is not redrawn. But the frame is only ever VISIBLE while a
 *  drawn card sits on it (Jessica, 2026-12-17 19:30 CST: a blank
 *  card must NEVER be visible on the overlay; the card is only
 *  visible when it actually has a question on it). A frameDrawn
 *  flag left over from an earlier draw is sticky through a clear
 *  and through a Reset, so it must never drive visibility on its
 *  own — a cleared card with a sticky frameDrawn rendered the
 *  full frame image with an empty black center, a blank card
 *  sitting on the overlay and covering the looping background.
 *  Visibility is the current phase only: a card showing on a
 *  framed design. The countdown timer lives on the frame's
 *  dynamite box, so it exists only while the frame is visible:
 *  no frame, no timer. */
export function isQuestionCardFrameVisible(project:Project,states:Record<string,CardState>,now=Date.now()):boolean{
 return questionCardFrameTargets(project).some(tool=>{
  if(!tool.inOverlayBuild)return false;
  const state=states[tool.id];
  if(!state)return false;
  const phase=cardPhase(project,tool,state,now);
  if(phase==='hidden')return false;
  const design=cardDesign(tool,phase==='answer');
  const key=design.backgroundKey;
  if(typeof key!=='string'||!key)return false;
  const asset=project.assets.find(a=>(a.storageKey||a.name)===key);
  // Presence is a renderable address — a stored URL, or a
  // server-stored asset that resolves through the same-origin asset
  // route. A bare key with no URL and no route is no frame, so the
  // timer and scoreboard stay hidden with it.
  if(!asset || !displayAssetUrl(asset))return false;
  return true;
 });
}
/** A card state that can never reach the live game as a blank
 *  card: when the state carries no visible content (cleared, or
 *  no question and no blank text) the sticky frameDrawn flag is
 *  stripped, so a stored state can never again render the frame
 *  image with an empty black center. A showing state passes
 *  through untouched — its question, scores, immunities and
 *  frameDrawn are the live game. Returns the same reference when
 *  nothing changes. */
export function scrubCardState(project:Project,tool:GameTool,state:CardState):CardState{
 if(!state||state.frameDrawn!==true)return state;
 if(cardPhase(project,tool,state)!=='hidden')return state;
 const next={...state};
 delete next.frameDrawn;
 return next;
}
/** Whether a draw-producing action actually produced a card: a
 *  press must draw a real question and put it on the card, and
 *  the draw is the FIRST thing that happens — the card shows only
 *  after the draw has produced a question (Jessica, 2026-12-17
 *  19:33 CST). A draw that leaves the card hidden (empty pool,
 *  no unused question, no picked card) produced nothing, so the
 *  press must commit nothing and show nothing — the overlay stays
 *  on / reverts to the animated background, never a blank card. */
export function drawProducedContent(project:Project,tool:GameTool,state:CardState,now=Date.now()):boolean{
 return cardPhase(project,tool,state,now)!=='hidden';
}
/** Whether any question card (or random picker — a Pick Five draw
 *  is a card) is currently showing a question or an answer. Unlike
 *  isQuestionCardFrameVisible, this does NOT count a frame that was
 *  drawn and then cleared: the frame is one persistent card and
 *  stays once drawn (Jessica, 2026-12-17), but the TIMER exists
 *  only while a question is on it — pressing Show/Hide Timer with
 *  no question drawn must produce nothing, and clearing the card
 *  takes the timer away with it even though the frame stays. */
export function isAnyCardShowing(project:Project,states:Record<string,CardState>,now=Date.now()):boolean{
 return questionCardFrameTargets(project).some(tool=>{
  if(!tool.inOverlayBuild)return false;
  const state=states[tool.id];
  if(!state)return false;
  return cardPhase(project,tool,state,now)!=='hidden';
 });
}
/** Whether any card that REPLACES the main background is currently
 *  showing on the overlay (Defect 1, Jessica 2026-12-17 21:20 CST):
 *  when a pull is triggered the main background is hidden and
 *  replaced by the question card — the card must not sit as a panel
 *  over the still-visible backdrop — and when the card is hidden
 *  (press 3) the overlay reverts to the animated background. Covers
 *  every draw that renders as a card — the one question card
 *  (Trivia), a random picker (Pick Five, Would You Rather) and a
 *  blank card — in any phase but hidden. Info tools are NOT counted:
 *  the scoreboard marks sit on the background itself, and after a
 *  Reset the scoreboard is always showing, so counting it would
 *  hide the background forever. Unlike isAnyCardShowing above,
 *  blank cards count here because they render as a card too. */
export function isOverlayCardShowing(project:Project,states:Record<string,CardState>,now=Date.now()):boolean{
 return (project.gameTools||[]).some(tool=>{
  if(!tool.enabled||!tool.inOverlayBuild)return false;
  if(tool.type!=='question-card'&&tool.type!=='blank-card'&&tool.type!=='random-picker')return false;
  const state=states[tool.id];
  if(!state)return false;
  return cardPhase(project,tool,state,now)!=='hidden';
 });
}
/** Set an image as the background of every question card in the
 *  project — the Library's "Use as question card background" action.
 *  Writes the asset key as backgroundKey and the full-overlay box
 *  into BOTH card designs (question and answer, so the frame stays up
 *  through the reveal), preserving every other design field. Returns
 *  the next project and how many tools were updated; with no card
 *  tool to apply to, the project is returned unchanged. */
export function withQuestionCardFrame(project:Project,assetKey:string):{project:Project,count:number}{
 const targets=questionCardFrameTargets(project);
 if(!targets.length||!assetKey)return {project,count:0};
 const ids=new Set(targets.map(t=>t.id));
 const apply=(design:Record<string,unknown>)=>({...design,backgroundKey:assetKey,...QUESTION_CARD_FRAME_BOX,marginTop:0,marginBottom:0,marginLeft:0,marginRight:0});
 return {project:{...project,gameTools:project.gameTools.map(t=>ids.has(t.id)?{...t,config:{...t.config,questionCard:apply(cardDesign(t)),answerCard:apply(cardDesign(t,true))}}:t)},count:targets.length};
}
/** The Library's question-card frame image — the definitive Yippee
 *  frame (public/game-art/yippee-ki-yay-frame-with-scoreboards.jpg).
 *  The scoreboard marks are measured from this image, so a card
 *  background has to be this image for the marks to land inside its
 *  squares and plates. */
export const QUESTION_CARD_FRAME_FILE='yippee-ki-yay-frame-with-scoreboards.jpg';
/** The bundled URL of the definitive frame image above. The file
 *  in the repo is the frame Jessica provided on 2026-12-18 —
 *  1344x756, Team 1–4 scoreboards, blank timer display (no
 *  baked-in digits). The 1920x1080 frame PNG is a different
 *  scoreboard layout and is NOT the frame. Never the old
 *  1152x864 image_9c05f11a.jpg, which is different art with
 *  no scoreboards. */
export const QUESTION_CARD_FRAME_IMAGE_URL='/game-art/'+QUESTION_CARD_FRAME_FILE;
/** Whether a Library asset is the old 1152x864 question-card
 *  frame (image_9c05f11a.jpg): different art, no scoreboards —
 *  it must never render as the question-card frame. */
export function isLegacyQuestionCardFrame(asset:{name?:unknown;storageKey?:unknown;url?:unknown}|undefined):boolean{
 if(!asset)return false;
 return [asset.name,asset.storageKey,asset.url].some(v=>typeof v==='string'&&v.includes('image_9c05f11a'));
}
/** The URL to render a question-card frame from: a Library
 *  asset's own URL, except the legacy 1152x864 frame, which is
 *  replaced with the bundled definitive frame above. Undefined
 *  when there is no frame asset to render — the caller renders
 *  no card at all then: a draw card never shows without its
 *  frame (Jessica, 2026-12-17/18). */
export function questionCardFrameUrl(frame:{name?:unknown;storageKey?:unknown;url?:unknown}|undefined):string|undefined{
 if(!frame)return undefined;
 if(isLegacyQuestionCardFrame(frame))return QUESTION_CARD_FRAME_IMAGE_URL;
 // A frame whose stored URL was stripped on save (the site stores
 // the storage key and fetches a fresh URL on load) still resolves:
 // the stored URL stays first — a CSS background has no error
 // fallback, and the asset route needs a signed-in creator — and a
 // server-stored asset renders through the same-origin asset route
 // when the stored URL is gone, so a missing stored address never
 // blanks the frame.
 return (typeof frame.url==='string'&&frame.url)?frame.url:displayAssetUrl(frame as ProjectAsset);
}
/** The asset key of the frame image in a project, if the project
 *  holds a Library copy of it — matched by url, storage key or
 *  name, so an uploaded copy keeps its own key. Null when the
 *  project holds no copy: there is nothing to fill a missing
 *  backgroundKey from, so callers leave the designs alone rather
 *  than inventing a key. */
export function questionCardFrameKey(project:Project):string|null{
 const asset=(project.assets||[]).find(a=>[a.url,a.storageKey,a.name].some(v=>typeof v==='string'&&v.includes(QUESTION_CARD_FRAME_FILE)));
 if(!asset)return null;
 const key=asset.storageKey||asset.name;
 return key||null;
}
/** The locked black card (Jessica, 2026-12-18): every card drawn on
 *  the Yippee Ki Yay frame is 1084x720, placed at x=420, y=184 on
 *  the 1920x1080 frame — as overlay percent: x 21.875, y 17.037,
 *  w 56.458, h 66.667. A drawn card's TEXT is fitted inside this box
 *  only — never the design's full-overlay frame box, which let long
 *  questions run wide across the whole overlay, over the team boards,
 *  the title and the dynamite. */
export const YIPPEE_BLACK_CARD_BOX={x:420/1920*100,y:184/1080*100,width:1084/1920*100,height:720/1080*100};
/** The asset a card design names as its background, if the project
 *  holds it. */
export function cardBackgroundAsset(project:Project,design:Record<string,unknown>){
 const key=design.backgroundKey;
 if(typeof key!=='string'||!key)return undefined;
 return (project.assets||[]).find(a=>(a.storageKey||a.name)===key);
}
/** The text box for a card drawn on the Yippee frame: the locked
 *  black-card box above. Null when the design does not sit on the
 *  Yippee frame — a design naming any other background, or no
 *  background at all, keeps its own design geometry. A design naming
 *  the frame whose asset is missing also returns null: the hard-line
 *  gate below keeps such a card off the overlay entirely, so it never
 *  reaches a text box. */
export function yippeeBlackCardTextBox(project:Project,design:Record<string,unknown>):{x:number;y:number;width:number;height:number}|null{
 const key=design.backgroundKey;
 if(typeof key!=='string'||!key.includes(QUESTION_CARD_FRAME_FILE))return null;
 const asset=cardBackgroundAsset(project,design);
 // Presence is a renderable address — a stored URL, or a
 // server-stored asset that resolves through the same-origin asset
 // route. A bare key with no URL and no route is no frame: the
 // locked text box must not apply to a frame that cannot render.
 if(!asset || !displayAssetUrl(asset))return null;
 return {...YIPPEE_BLACK_CARD_BOX};
}
/** Whether a pool card whose design names the Yippee frame may show
 *  on the overlay (the hard line, Jessica 2026-12-18): the frame
 *  asset must resolve — a named frame with no asset in the project
 *  is a missing frame, and no trivia question, answer, Pick Five
 *  topic, or Would You Rather image shows without the frame present
 *  at 1920x1080 first. A design that names no frame, or a different
 *  background, is unaffected: it was never a framed card. */
export function yippeeFramePresent(project:Project,design:Record<string,unknown>):boolean{
 const key=design.backgroundKey;
 if(typeof key!=='string'||!key)return true;
 if(!key.includes(QUESTION_CARD_FRAME_FILE))return true;
 // Presence is a renderable address — a stored URL, or a
 // server-stored asset that resolves through the same-origin asset
 // route (the same fix as the Drop-button seed, PR #320). A bare
 // key with no URL and no route is a missing frame.
 const asset=cardBackgroundAsset(project,design);
 return !!asset && !!displayAssetUrl(asset);
}
/** Like withQuestionCardFrame, but only fills a design whose
 *  backgroundKey is missing or empty — a creator-chosen frame is
 *  never overwritten. A seeded card minted with backgroundKey ''
 *  takes the frame; a reused card keeps its own styling and only
 *  its empty side is filled. The filled side gets the frame key
 *  plus the full-overlay box, exactly as the Library action sets
 *  them. Returns the next project and how many tools were updated;
 *  with nothing to fill, the project is returned unchanged. */
export function withQuestionCardFrameIfMissing(project:Project,assetKey:string):{project:Project,count:number}{
 if(!assetKey)return {project,count:0};
 const targets=questionCardFrameTargets(project);
 if(!targets.length)return {project,count:0};
 const ids=new Set(targets.map(t=>t.id));
 const apply=(design:Record<string,unknown>)=>{
  const key=design.backgroundKey;
  if(typeof key==='string'&&key)return design;
  return {...design,backgroundKey:assetKey,...QUESTION_CARD_FRAME_BOX,marginTop:0,marginBottom:0,marginLeft:0,marginRight:0};
 };
 let count=0;
 const nextTools=project.gameTools.map(t=>{
  if(!ids.has(t.id))return t;
  const question=cardDesign(t),answer=cardDesign(t,true);
  const nextQuestion=apply(question),nextAnswer=apply(answer);
  if(nextQuestion===question&&nextAnswer===answer)return t;
  count+=1;
  return {...t,config:{...t.config,questionCard:nextQuestion,answerCard:nextAnswer}};
 });
 if(!count)return {project,count:0};
 return {project:{...project,gameTools:nextTools},count};
}
export function isCardTool(tool:GameTool|undefined):boolean{return tool?.type==='question-card'||tool?.type==='blank-card';}
export function questionPool(project:Project,tool:GameTool):CardQuestion[]{
 const pool=project.gameTools.find(t=>t.id===(tool.config||{}).poolId&&t.enabled&&t.type==='trivia-list');
 const raw=Array.isArray(pool?.config.questions)?pool.config.questions:[];
 const seen=new Set<string>();
 return raw.flatMap((item:unknown)=>{const q=record(item),question=String(q.question||q.prompt||'').trim(),answer=String(q.answer||'').trim();const id=question.toLocaleLowerCase().replace(/\s+/g,' ');if(!question||!answer||seen.has(id))return [];seen.add(id);const choice=cleanQuizChoice(q);return [{id,question,answer,category:String(q.category||''),...(choice?{options:choice.options,correctIndex:choice.correctIndex}:{})}];});
}
export function cardPhase(project:Project,tool:GameTool,state:CardState,now=Date.now()):'hidden'|'question'|'exit'|'answer'{
 void project; void tool;
 if(state.cleared||(!state.question&&!state.blankText))return 'hidden';
 if(state.revealAt!==null&&now>=state.revealAt)return 'answer';
 return 'question';
}
export function cardTransition(project:Project,tool:GameTool,previous:CardState,action:CardAction,now=Date.now(),random=randomFraction,text=''):CardState{
 const state={...previous,used:[...previous.used],version:previous.version+1};
 if(action==='new-game'){
  const fresh={...freshCardState(),version:state.version,gameId:'game-'+now};
  if(infoTypes.includes(tool.type)){
   // A Reset restarts the scoreboard SHOWN (Jessica, 2026-12-17):
   // the scoreboard stays on the backdrop all the time, so after a
   // Reset it is visible with scores back to their starting values —
   // it never vanishes and a strike added after a Reset shows at once.
   return {...fresh,cleared:false,blankText:tool.name};
  }
  // The frame card persists through a Reset (Jessica, 2026-12-17):
  // the frame is one card, a new question lands on it — Reset zeroes
  // the scores, it does not undraw the frame.
  return {...fresh,frameDrawn:state.frameDrawn};
 }
 if(infoTypes.includes(tool.type)){
  if(action==='clear')return {...state,cleared:true};
  if(action==='toggle')return {...state,cleared:!state.cleared,blankText:tool.name};
  const data=JSON.parse(text||'{}'),entry=gameEntries(tool).find(e=>e.id===data.id);
  if(!entry)throw new Error('Choose an entry from this tool first.');
  if(action==='score'&&tool.type==='scoreboard'){
   if(!Number.isSafeInteger(data.delta)||Math.abs(data.delta)>100000)throw new Error('Enter a whole number of points.');
   const sum=(state.scores?.[entry.id]??Number(entry.score||0))+data.delta;
   const value=tool.config.scoreMode==='strikes'?Math.max(0,sum):sum;
   if(!Number.isSafeInteger(value))throw new Error('That score is too large.');
   // A scoring press unhides the board (Jessica, 2026-12-20): the
   // marks gate on the board's phase, and only Reset or a toggle
   // could unhide it before — so a strike added on the dashboard
   // never showed on the overlay. Like a Reset, the press sets the
   // board shown with its name as its text; the marks then render
   // in their assigned area whenever the question card is up.
   return {...state,cleared:false,blankText:tool.name,scores:{...state.scores,[entry.id]:value}};
  }
  if(action==='immunity'&&tool.type==='scoreboard'){
   if(!Number.isSafeInteger(data.delta)||Math.abs(data.delta)>100000)throw new Error('Enter a whole number of immunities.');
   const current=state.immunities?.[entry.id]??Number(entry.immunities||0);
   const value=Math.max(0,current+data.delta);
   if(!Number.isSafeInteger(value))throw new Error('That immunity count is too large.');
   return {...state,cleared:false,blankText:tool.name,immunities:{...state.immunities,[entry.id]:value}};
  }
  if(action==='use-immunity'&&tool.type==='scoreboard'){
   const current=state.immunities?.[entry.id]??Number(entry.immunities||0);
   // Use Immunity removes one immunity AND one strike, only if an
   // immunity is banked — if none is banked it does nothing (Jessica,
   // 2026-12-17). A no-op returns the previous state untouched.
   if(current<1)return previous;
   const strikes=state.scores?.[entry.id]??Number(entry.score||0);
   return {...state,cleared:false,blankText:tool.name,immunities:{...state.immunities,[entry.id]:current-1},scores:{...state.scores,[entry.id]:Math.max(0,strikes-1)}};
  }
  throw new Error('That action is unavailable for this tool.');
 }
 if(action==='toggle'){
  if(tool.type==='question-card'){
   // The one question-card button cycles by state — draw a random unused
   // question, reveal its answer, clear the card, then draw the next —
   // by reusing the show/reveal/clear paths below.
   if(state.cleared||!state.question)action='show';
   else if(cardPhase(project,tool,state,now)==='answer')action='clear';
   else action='reveal';
  }else{
   if(tool.type!=='random-picker')throw new Error('Choose an image or card picker.');
   if(!state.cleared)return {...state,cleared:true};
   // A choice staged from the chooser pop-up (Would You Rather,
   // Jessica 2026-12-20) shows on the next press instead of a fresh
   // random draw: the host picked this one to use instead of the
   // random draw, so the button calls the staged one to the overlay.
   // The choice is consumed — after it is hidden, the next press
   // draws a fresh random one again.
   if(state.stagedChoice&&state.question)return {...state,cleared:false,stagedChoice:false,frameDrawn:true,shownAt:now};
   action='draw';
  }
 }
 if(action==='clear')return {...state,cleared:true};
 if(action==='blank'){if(tool.type!=='blank-card')throw new Error('Choose a blank card.');if(!text.trim()||text.length>20000)throw new Error('Enter card text (up to 20,000 characters).');return {...state,blankText:text.trim(),question:null,shownAt:now,cleared:false,revealAt:null};}
 if(action==='draw'){
  if(tool.type!=='random-picker')throw new Error('Choose a card picker.');
  const cards=pickerCards(project,tool);if(!cards.length)throw new Error(tool.config.source==='images'?'Choose an image pool containing saved images.':'Connect a saved card list in Build Space first.');
  if(!state.cleared)throw new Error('Remove the current item before drawing another.');
  const available=cards.filter(c=>!state.used.includes(c.id));if(!available.length)throw new Error('No unused '+(tool.config.source==='images'?'images':'cards')+' remain in this pool. Start a new game to use them again.');
  const chosen=available[Math.min(available.length-1,Math.floor(Math.max(0,random())*available.length))];
  return {...state,used:[...state.used,chosen.id],question:{id:chosen.id,question:chosen.text,answer:''},selectedDesign:{...chosen.design},selectedAssetKey:chosen.assetKey,blankText:undefined,shownAt:now,cleared:false,revealAt:null,frameDrawn:true,stagedChoice:false};
 }
 if(action==='draw-private'){
  // A dashboard-only draw (Yippee Ki Yay clip lists, Jessica,
  // 2026-12-17/18): the wheel landing on Movie Clip, TV Theme Songs
  // or Name That Artist allows the draw from that category's list,
  // and the drawn title shows ONLY on the dashboard for the host —
  // never on the overlay — so the host knows which clip to search
  // for on YouTube. Unlike 'draw' above, this keeps the card
  // cleared and never sets frameDrawn: the phase stays 'hidden',
  // so the overlay render gate (QuestionCards returns null for a
  // hidden phase) and isOverlayCardShowing never see it, and the
  // title can never reach the audience. The no-repeat rule still
  // applies: the drawn title is appended to used[] and stays
  // unavailable for the rest of this game, exactly like a normal
  // draw. A fresh draw is always allowed — nothing is showing to
  // remove first — so the host draws again for the next round.
  if(tool.type!=='random-picker')throw new Error('Choose a card picker.');
  const cards=pickerCards(project,tool);if(!cards.length)throw new Error(tool.config.source==='images'?'Choose an image pool containing saved images.':'Connect a saved card list in Build Space first.');
  const available=cards.filter(c=>!state.used.includes(c.id));if(!available.length)throw new Error('No unused '+(tool.config.source==='images'?'images':'cards')+' remain in this pool. Start a new game to use them again.');
  const chosen=available[Math.min(available.length-1,Math.floor(Math.max(0,random())*available.length))];
  return {...state,used:[...state.used,chosen.id],question:{id:chosen.id,question:chosen.text,answer:''},selectedDesign:{...chosen.design},selectedAssetKey:chosen.assetKey,blankText:undefined,shownAt:now,cleared:true,revealAt:null,stagedChoice:true};
 }
 if(action==='draw-stage'){
  // A wheel draw staged behind the scenes (Yippee Ki Yay, Jessica,
  // 2026-12-20): the wheel landing on Trivia draws a random unused
  // question from the pool and stages it on the card — cleared, no
  // frame drawn, so nothing reaches the overlay until the Trivia
  // button calls it. 'show' below prefers the staged question, so
  // the button calls the already-staged card instead of drawing a
  // new one (the locked pool model: the wheel draws, the button
  // calls). The no-repeat rule applies now, not when shown: the
  // staged question is appended to used[] here. Only the wheel
  // draw uses this action; a picker stages its wheel draw with
  // 'draw-private', which also marks the pick staged now.
  if(tool.type!=='question-card')throw new Error('Choose a question card system.');
  const available=questionPool(project,tool).filter(q=>!state.used.includes(q.id));
  if(!available.length)throw new Error('No unused questions remain. Start a new game explicitly to reset the question history.');
  const question=available[Math.min(available.length-1,Math.floor(Math.max(0,random())*available.length))];
  return {...state,used:[...state.used,question.id],question,blankText:undefined,shownAt:0,revealAt:null,cleared:true,stagedChoice:true};
 }
 if(action==='manual'){
  // A host-picked entry (Would You Rather, Jessica 2026-12-17): show
  // exactly the entry the host chose, WITHOUT appending it to used[] —
  // used[] is only ever appended by draw/show above, so a manual pick
  // is exempt from the no-repeat rule by construction and stays
  // available for later random draws. Text carries the entry id.
  // A dashboard-only picker (the Yippee clip lists) picks privately
  // instead: the title stays on the dashboard only, so the pick
  // keeps the card cleared and never sets frameDrawn — the same
  // privacy as 'draw-private' above, or the title would land on
  // the overlay as a card.
  if(tool.type!=='random-picker')throw new Error('Choose a card picker.');
  if(!state.cleared)throw new Error('Remove the current item before showing another.');
  const chosen=pickerCards(project,tool).find(c=>c.id===text.trim());
  if(!chosen)throw new Error('Choose an entry from this picker first.');
  if((tool.config||{}).dashboardOnly===true)return {...state,question:{id:chosen.id,question:chosen.text,answer:''},selectedDesign:{...chosen.design},selectedAssetKey:chosen.assetKey,blankText:undefined,shownAt:now,cleared:true,revealAt:null,stagedChoice:false};
  return {...state,question:{id:chosen.id,question:chosen.text,answer:''},selectedDesign:{...chosen.design},selectedAssetKey:chosen.assetKey,blankText:undefined,shownAt:now,cleared:false,revealAt:null,frameDrawn:true,stagedChoice:false};
 }
 if(action==='stage'){
  // A host-chosen entry, staged WITHOUT showing it (Would You Rather
  // chooser, Jessica 2026-12-20): the host picks a specific picture
  // from the library in the pop-up; it replaces the random draw and
  // waits backstage until the Would You Rather button shows it. Unlike
  // 'manual' above it keeps the card cleared, so nothing reaches the
  // overlay until the button is pressed — cards are only visible on
  // the overlay when called (Jessica, 2026-12-20 00:55 CST). Like
  // 'manual' it does NOT append to used[] — the choice stays
  // available for later random draws. The toggle above shows the
  // staged choice on the next press and consumes it, so the round
  // after draws a fresh random one again.
  if(tool.type!=='random-picker')throw new Error('Choose a card picker.');
  if(!state.cleared)throw new Error('Remove the current item before showing another.');
  const chosen=pickerCards(project,tool).find(c=>c.id===text.trim());
  if(!chosen)throw new Error('Choose an entry from this picker first.');
  return {...state,question:{id:chosen.id,question:chosen.text,answer:''},selectedDesign:{...chosen.design},selectedAssetKey:chosen.assetKey,blankText:undefined,shownAt:now,cleared:true,revealAt:null,stagedChoice:true};
 }
 if(tool.type==='random-picker')throw new Error('Use Draw random card, Remove card, or Start new game.');
 if(action==='show'){
  if(!state.cleared&&state.question&&cardPhase(project,tool,state,now)!=='answer')throw new Error('Finish or clear the current question before drawing another.');
  if(tool.type!=='question-card')throw new Error('Choose a question card system.');
  // A question staged by the wheel draw (draw-stage above) is
  // called to the overlay as-is — the button does not draw a new
  // one. The staged question is consumed here, so the next show
  // after this one is cleared draws a fresh unused question again.
  if(state.stagedChoice&&state.question)return {...state,blankText:undefined,shownAt:now,revealAt:null,cleared:false,frameDrawn:true,stagedChoice:false};
  const available=questionPool(project,tool).filter(q=>!state.used.includes(q.id));
  if(!available.length)throw new Error('No unused questions remain. Start a new game explicitly to reset the question history.');
  const question=available[Math.min(available.length-1,Math.floor(Math.max(0,random())*available.length))];
  return {...state,used:[...state.used,question.id],question,blankText:undefined,shownAt:now,revealAt:null,cleared:false,frameDrawn:true};
 }
 if(!state.question||state.cleared)throw new Error('Show a question first.');
 if(action==='reveal')return {...state,revealAt:now};
 if(cardPhase(project,tool,state,now)!=='question')throw new Error('This question has finished. Show the next unused question.');
 throw new Error('Invalid card action.');
}
export function publicCardState(project:Project,tool:GameTool,state:CardState,now=Date.now()):CardState{
 const revealed=cardPhase(project,tool,state,now)==='answer';
 const question=state.question?{...state.question}:null;
 if(question&&!revealed){question.answer='';delete question.correctIndex;}
 return {...state,used:[],question};
}
/** The text a card shows: the answer at reveal; before that the question — with its choices lettered beneath when it is a multiple-choice quiz question. The choices are public; which one is correct never appears here. */
export function cardDisplayText(question:CardQuestion|null|undefined,phase:'hidden'|'question'|'exit'|'answer'):string{
 if(!question)return '';
 if(phase==='answer')return question.answer;
 if(question.options?.length)return `${question.question}\n\n${question.options.map((option,index)=>`${String.fromCharCode(65+index)}. ${option}`).join('\n')}`;
 return question.question;
}
export function cardControl(action:string):{toolId:string;action:CardAction}|null{
 const m=action.match(/^cards\.(toggle|score|award|draw|show|reveal|clear|new-game|blank|manual|immunity|use-immunity)\.(.+)$/);return m?{action:m[1] as CardAction,toolId:m[2]}:null;
}
export function createCardSystem(project:Project,backgroundKey?:string,kind:'question'|'answer'|'blank'='question',options?:{fileOnly?:boolean}):Project{
 // One Question Cards tool per project (owner ruling, 2026-11-12). Every
 // creation path funnels through here — the Workshop's Create cards button,
 // Jewel's build changes, the new-project starter, and the background
 // destination flow — so this is the choke point that stops duplicate
 // question-card tools (each minting its own dashboard button) from piling
 // up. Both non-blank kinds create a question-card tool ('answer' is the
 // same tool with the picture on its answer side), so both are guarded;
 // blank cards are not — a project may legitimately hold several of those.
 // Callers that need the tool read the existing one from project.gameTools.
 if(kind!=='blank'&&project.gameTools.some(t=>t.type==='question-card'))return project;
 const id='card-'+crypto.randomUUID();
 const design={backgroundKey:backgroundKey||'',fontFamily:'Arial, sans-serif',fontSize:48,textColor:'#ffffff',backgroundColor:'#101827',accentColor:'#20e8ff',borderRadius:18,alignment:'center',vertical:'center',padding:28,width:65,height:25,x:17.5,y:30,marginTop:6,marginBottom:6,marginLeft:5,marginRight:5,entrance:'fade',exit:'fade',entranceSeconds:.5,exitSeconds:.5,delaySeconds:0,outline:0,glow:0};
 // Filed-only creation (Jewel in Imagine & Create, Jessica 2026-11-26):
 // the system is saved in the project UNPLACED and its cycle button is
 // NOT minted — creating never stages or wires. The button and the
 // placement arrive when the creator connects the tool in Set the
 // Stage: connectQuestionCard mints the missing cards.toggle control
 // and sets inOverlayBuild, which is also what the live card cycle
 // gates on (lib/card-server), so a staged system runs exactly as one
 // born connected. Every other caller keeps the born-connected default.
 const fileOnly=options?.fileOnly===true;
 const tool:GameTool={id,type:kind==='blank'?'blank-card':'question-card',name:kind==='blank'?'Blank Card':'Question Cards',enabled:true,inToolbox:true,inOverlayBuild:!fileOnly,config:{questionCard:{...design,...(kind==='answer'?{backgroundKey:''}:{})},answerCard:{...design,backgroundKey:kind==='answer'?backgroundKey||'':backgroundKey||''}}};
 const controls:ProjectEvent[]=kind==='blank'||fileOnly?[]:[{id:id+'-toggle',label:'Question Cards',action:'cards.toggle.'+id,detail:'Press to draw a random unused question, press again to reveal the answer, and press once more to clear the card.',toolIds:[id]}];
 if(kind!=='blank')tool.config={...tool.config,poolId:project.gameTools.find(t=>t.type==='trivia-list'&&t.enabled)?.id||''};
 return {...project,gameTools:[...project.gameTools,tool],controls:[...project.controls,...controls]};
}
