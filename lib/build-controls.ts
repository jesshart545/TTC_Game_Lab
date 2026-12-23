import type { Project, ProjectEvent, OverlayResult, GameTool, GameToolType } from './project';
import { mediaKind } from './board-design';
import { connectQuestionCard } from './control-connections';
/** The three chance games are show tools (Jessica, corrected
 *  2026-11-14): they are features of the whole gameshow live — the
 *  host brings one up on the overlay by firing it from the
 *  dashboard, and it is not on the overlay the whole time unless the
 *  creator wants it to be. So wiring one's play button here must
 *  leave the tool fire-only by default: no forced standing (no
 *  alwaysVisible is added) and no forced triggerOnly either (that
 *  flag also governs how long a fired run stays up, which wiring
 *  must not change). Standing is the creator's per-tool opt-in —
 *  config.alwaysVisible, set in the tool's editor or by Jewel when
 *  the creator asks for it — and an opt-in already in the tool's own
 *  config is preserved exactly as saved. */
const chanceToolTypes: GameToolType[] = ['plinko','higher-lower','cliffhanger'];
export const initialResult:OverlayResult={x:15,y:20,width:70,height:60,entrance:'none',exit:'none',entranceSeconds:0,exitSeconds:0,layer:20};
/** True when a control's overlay result is the bare "never positioned"
 *  default above. Every tool connected without a named position got
 *  this same stamp, so it carries no information about where that
 *  tool belongs — treating it as a real position stacks every such
 *  tool on the same spot (15%, 20% = 288,216 on the 1920x1080
 *  canvas, the live failure). A deliberate position never equals it
 *  exactly unless the creator dragged the tool there on purpose. */
export function isDefaultOverlayResult(result: OverlayResult | undefined | null): boolean {
 if (!result) return false;
 // The stamp is the WHOLE result, not just its position: a control
 // with the default position but a deliberate effect (an entrance
 // duration a creator set) is a real choice, not the bare stamp —
 // only the exact stamp carries no information and defers to the
 // tool's own placement. An unset effect field counts as the stamp's
 // value (older controls never wrote one).
 const same = (value: unknown, expected: unknown) => value === undefined || value === expected;
 return result.x === initialResult.x && result.y === initialResult.y && result.width === initialResult.width && result.height === initialResult.height
   && same(result.entrance, initialResult.entrance) && same(result.exit, initialResult.exit)
   && same(result.entranceSeconds, initialResult.entranceSeconds) && same(result.exitSeconds, initialResult.exitSeconds)
   && same(result.layer, initialResult.layer);
}
/** The overlay result a newly connected tool starts with. A tool that
 *  already carries its own saved placement (a template's designed
 *  spot, a drag in Build Space) keeps it — stamping the one default
 *  over it is what stacked every placed tool on the same spot. A tool
 *  with no saved placement gets the default shifted down-right past
 *  the controls already placed, so two unplaced tools never share
 *  one spot. */
export function placementForNewControl(project: Project, tool?: GameTool): OverlayResult {
 const placed = tool?.config.placement as Partial<OverlayResult> | undefined;
 if (tool && Number.isFinite(Number(placed?.x)) && Number.isFinite(Number(placed?.y))) {
   return { ...initialResult, x: Number(placed!.x), y: Number(placed!.y), width: Number(placed!.width) || initialResult.width, height: Number(placed!.height) || initialResult.height };
 }
 const n = (project.controls || []).filter(c => c.overlayResult).length;
 const shift = (n % 6) * 8;
 return { ...initialResult, x: Math.min(75, initialResult.x + shift), y: Math.min(70, initialResult.y + shift) };
}
/** Clear Board (Jessica, 2026-12-17 as "Background only", renamed
 *  2026-12-22): a dashboard button that
 *  hides everything on the overlay except the looping background
 *  video. Press 1 hides every overlay element (scoreboard, timer,
 *  question card/frame, YouTube frame, wheel, dice, and the rest);
 *  press 2 brings back exactly what was showing. It is a hide-only
 *  view — nothing is removed, cleared or deleted, and the background
 *  video keeps looping. Built as a per-press sequence over two hidden
 *  single-action controls (the same multi-press model as the Trivia /
 *  Pick Five / Wheel cycle buttons): step 1 hides, step 2 restores,
 *  then it repeats from the beginning. The hide/restore themselves
 *  only flip a render flag (components/RuntimeActionLayers), so no
 *  visibility state is cleared and restore is exact. Idempotent:
 *  calling it again returns the existing button instead of adding
 *  another one. */
export function addBackgroundOnlyControl(project: Project): { project: Project; controlId: string } {
  const hideAction = 'overlay.background-only';
  const restoreAction = 'overlay.background-only.restore';
  const controls = [...project.controls];
  let hide = controls.find(c => c.action === hideAction);
  if (!hide) {
    hide = { id: crypto.randomUUID(), label: 'Hide everything but the background', action: hideAction, detail: 'Hide every overlay element and leave only the looping background video.', sequenceOnly: true };
    controls.push(hide);
  }
  let restore = controls.find(c => c.action === restoreAction);
  if (!restore) {
    restore = { id: crypto.randomUUID(), label: 'Bring everything back', action: restoreAction, detail: 'Bring back what was showing on the overlay.', sequenceOnly: true };
    controls.push(restore);
  }
  const hideControl = hide, restoreControl = restore;
  let button = controls.find(c => c.action === 'sequence' && c.sequenceMode === 'per-press' && (c.chain || []).length === 2 && c.chain![0].refId === hideControl.id && c.chain![1].refId === restoreControl.id);
  if (!button) {
    button = {
      id: crypto.randomUUID(),
      label: 'Clear Board',
      action: 'sequence',
      detail: 'Press once to show only the looping background video. Press again to bring back what was showing.',
      sequenceMode: 'per-press',
      buttonMode: 'chain',
      chain: [
        { id: crypto.randomUUID(), kind: 'control', refId: hideControl.id, label: hideControl.label, timing: { mode: 'immediate' } },
        { id: crypto.randomUUID(), kind: 'control', refId: restoreControl.id, label: restoreControl.label, timing: { mode: 'immediate' } },
      ],
    };
    controls.push(button);
  }
  return { project: { ...project, controls }, controlId: button.id };
}
/** Mute background (Jessica, 2026-12-20 18:58 CST): a dashboard
 *  button that mutes the sound of the looping background video.
 *  Press 1 mutes the background video loop sound; press 2 turns
 *  the sound back on. The video keeps looping visually either way
 *  — only its sound is muted — and nothing else is muted (the
 *  Yippee clip, opener clip, timer videos, soundboard and YouTube
 *  clip card render through their own players, never the background
 *  video). Built as a per-press sequence over two hidden
 *  single-action controls (the same multi-press model as the
 *  Clear Board button): step 1 mutes, step 2 unmutes, then it
 *  repeats from the beginning. The mute/unmute themselves only flip
 *  a render flag (components/RuntimeActionLayers), so the video is
 *  never paused or stopped. Idempotent: calling it again returns
 *  the existing button instead of adding another one. */
export function addBackgroundMuteControl(project: Project): { project: Project; controlId: string } {
  const muteAction = 'overlay.background-mute';
  const unmuteAction = 'overlay.background-unmute';
  const controls = [...project.controls];
  let mute = controls.find(c => c.action === muteAction);
  if (!mute) {
    mute = { id: crypto.randomUUID(), label: 'Mute the background video sound', action: muteAction, detail: 'Mute the sound of the looping background video. The video keeps playing, only its sound is off.', sequenceOnly: true };
    controls.push(mute);
  }
  let unmute = controls.find(c => c.action === unmuteAction);
  if (!unmute) {
    unmute = { id: crypto.randomUUID(), label: 'Turn the background video sound back on', action: unmuteAction, detail: 'Turn the sound of the looping background video back on.', sequenceOnly: true };
    controls.push(unmute);
  }
  const muteControl = mute, unmuteControl = unmute;
  let button = controls.find(c => c.action === 'sequence' && c.sequenceMode === 'per-press' && (c.chain || []).length === 2 && c.chain![0].refId === muteControl.id && c.chain![1].refId === unmuteControl.id);
  if (!button) {
    button = {
      id: crypto.randomUUID(),
      label: 'Mute background',
      action: 'sequence',
      detail: 'Press once to mute the background video sound. Press again to turn the sound back on.',
      sequenceMode: 'per-press',
      buttonMode: 'chain',
      chain: [
        { id: crypto.randomUUID(), kind: 'control', refId: muteControl.id, label: muteControl.label, timing: { mode: 'immediate' } },
        { id: crypto.randomUUID(), kind: 'control', refId: unmuteControl.id, label: unmuteControl.label, timing: { mode: 'immediate' } },
      ],
    };
    controls.push(button);
  }
  return { project: { ...project, controls }, controlId: button.id };
}
export function clarifyYoutubeSearch(project:Project):Project {
 const youtubeIds=new Set(project.gameTools.filter(t=>t.type==='youtube').map(t=>t.id));
 return {...project,gameTools:project.gameTools.map(t=>t.type==='youtube'&&['YouTube','YouTube Clip','YouTube clip'].includes(t.name)?{...t,name:'YouTube search'}:t),controls:project.controls.map(c=>youtubeIds.has(c.action.replace(/^tool\./,''))?{...c,label:['Open YouTube','Open YouTube Clip','Open YouTube clip','Open YouTube search'].includes(c.label)?'Open YouTube search':c.label,detail:'Open YouTube search in the host dashboard. Choose a video, then send it to the overlay when ready.'}:c)};
}
export function addCreationControl(project:Project,kind:'asset'|'tool'|'composition',id:string):{project:Project;controlId:string}{
 const hidden=project.controls.filter(c=>c.sequenceOnly);
 const result=addVisibleCreationControl({...project,controls:project.controls.filter(c=>!c.sequenceOnly)},kind,id);
 return {...result,project:{...result.project,controls:[...result.project.controls,...hidden]}};
}
function addVisibleCreationControl(project:Project,kind:'asset'|'tool'|'composition',id:string):{project:Project;controlId:string}{
 project=clarifyYoutubeSearch(project);
 let next=project;
 const asset=kind==='asset'?project.assets.find(a=>(a.storageKey||a.name)===id):undefined;
 const tool=kind==='tool'?project.gameTools.find(t=>t.id===id&&t.enabled):undefined;
 const composition=kind==='composition'?project.compositions?.find(c=>c.id===id):undefined;
 if(!asset&&!tool&&!composition)throw new Error('This creation is unavailable.');
 if(tool?.type==='youtube'){
  // YouTube search has no dashboard button (Jessica, 2026-12-19
  // 19:07–19:09 CST): "we dont need a button to pull up the
  // youtube search if we can just scroll down to the youtube
  // search." The search panel is already on the dashboard further
  // down (the "Private YouTube tool" section, rendered from the
  // enabled youtube tool, not from a button), so wiring the tool
  // only places it in the toolbox — triggerOnly, never on the
  // overlay build — and mints no control. A stale `tool.<id>`
  // control for it comes out with the wiring, so re-wiring never
  // brings the button back. controlId is the tool id: there is no
  // button to select, and callers that map controls by id simply
  // find no match.
  return {project:{...project,controls:project.controls.filter(c=>c.action!==`tool.${id}`),gameTools:project.gameTools.map(t=>t.id===id?{...t,inToolbox:true,inOverlayBuild:false,config:{...t.config,triggerOnly:true}}:t)},controlId:id};
 }
 if(tool?.type==='countdown'){
  const controls=[...project.controls];
  for(const [operation,label,detail] of [
   ['show','Show','Show the timer without starting or resetting it.'],
   ['toggle','Start / pause','Start the countdown; press again to pause it.'],
   ['reset','Reset','Restore the saved duration and stop counting.'],
   ['hide','Hide','Remove the timer from the overlay and stop counting.'],
  ]){const action=`timer.${operation}.${id}`;if(!controls.some(c=>c.action===action))controls.push({id:crypto.randomUUID(),label:`${label} ${tool.name}`,action,detail,toolIds:[id]});}
  return {project:{...project,controls,gameTools:project.gameTools.map(t=>t.id===id?{...t,inToolbox:true,inOverlayBuild:true}:t)},controlId:controls.find(c=>c.action===`timer.show.${id}`)!.id};
 }
 if(tool?.type==='coin-toss'){const cycle=project.controls.find(control=>control.action===`coin.cycle.${id}`);if(cycle)return {project:{...project,gameTools:project.gameTools.map(item=>item.id===id?{...item,inToolbox:true,inOverlayBuild:true}:item)},controlId:cycle.id};}
 if(tool?.type==='bank'){
  // The scoreboard model: connecting the Bank places it in the overlay
  // build and adds ONE show/remove button. The rounds themselves run from
  // the Bank's host panel (press value + Start Round, the add press and
  // the bank press), never from auto-wired controls.
  const existing=project.controls.find(control=>control.action===`bank.toggle.${id}`);
  const control:ProjectEvent=existing||{id:crypto.randomUUID(),label:`Show ${tool.name}`,action:`bank.toggle.${id}`,detail:'Press once to show; press the same button again to remove.',toolIds:[id]};
  return {project:{...project,controls:existing?project.controls:[...project.controls,control],gameTools:project.gameTools.map(item=>item.id===id?{...item,inToolbox:true,inOverlayBuild:true,config:{...item.config,triggerOnly:true}}:item)},controlId:control.id};
 }
 if(tool&&(tool.type==='sound-board'||tool.type==='dj-deck')){
  // The radio music tools (Jessica, 2026-11-23): connecting one
  // places it in the overlay build and adds ONE show/remove button
  // for its face — the Bank's model. The music itself runs from the
  // tool's host panel (pads, transport, merge), never from
  // auto-wired controls, and it plays from the overlay page whether
  // or not the face is showing.
  const existing=project.controls.find(control=>control.action===`audio.toggle.${id}`);
  const control:ProjectEvent=existing||{id:crypto.randomUUID(),label:`Show ${tool.name}`,action:`audio.toggle.${id}`,detail:'Press once to show; press the same button again to remove.',toolIds:[id]};
  return {project:{...project,controls:existing?project.controls:[...project.controls,control],gameTools:project.gameTools.map(item=>item.id===id?{...item,inToolbox:true,inOverlayBuild:true,config:{...item.config,triggerOnly:true}}:item)},controlId:control.id};
 }
 if(tool&&(tool.type==='random-picker'||['scoreboard','game-tool-list'].includes(tool.type))){
  const action=`cards.toggle.${id}`,noun=tool.type==='random-picker'?(tool.config.source==='images'?'image':'card'):tool.name;
  let controls=project.controls.filter(c=>!(tool.type==='random-picker'&&c.action===`cards.clear.${id}`)).map(c=>c.action===`cards.draw.${id}`||c.action===`tool.${id}`?{...c,action,toolIds:[id],label:tool.type==='random-picker'?`Draw random ${noun}: ${tool.name}`:`Show ${tool.name}`,detail:'Press once to show; press the same button again to remove'}:c);
  if(!controls.some(c=>c.action===action))controls.push({id:crypto.randomUUID(),label:tool.type==='random-picker'?`Draw random ${noun}: ${tool.name}`:`Show ${tool.name}`,action,detail:tool.type==='random-picker'?'Draw an unused item randomly; press again to remove. No repeats this game.':'Show or remove '+tool.name,toolIds:[id]});
  return {project:{...project,controls,gameTools:project.gameTools.map(t=>t.id===id?{...t,inToolbox:true,inOverlayBuild:true,config:{...t.config,triggerOnly:true}}:t)},controlId:controls.find(c=>c.action===action)!.id};
 }
 if(tool?.type==='question-card'){
  next=connectQuestionCard(project,id);
  if(!next.controls.some(c=>c.action===`cards.clear.${id}`))next={...next,controls:[...next.controls,{id:crypto.randomUUID(),label:'Clear '+tool.name,action:`cards.clear.${id}`,detail:'Hide the question or answer card',toolIds:[id]}]};
  return {project:next,controlId:next.controls.find(c=>c.action===`cards.toggle.${id}`)!.id};
 }
 const action=asset?`asset.show.${id}`:composition?`composition.play.${id}`:tool?.type==='blank-card'?`cards.blank.${id}`:`tool.${id}`;
 const name=(asset||tool||composition)!.name;
 const playsMedia=!!composition||!!asset&&["audio","video"].includes(mediaKind(asset));
 const verb=playsMedia?"Play ":tool?.type==="wheel"?"Spin ":tool?.type==="dice"?"Roll ":tool?.type==="coin-toss"?"Flip ":tool?.type==="plinko"?"Drop ":"Show ";
 let control=project.controls.find(c=>c.action===action);
 if(!control)control={id:crypto.randomUUID(),label:verb+name,action,detail:playsMedia?`${verb}${name} — keeps playing until Stop is pressed`:`${verb}${name} — stays on the overlay until Hide is pressed`,toolIds:tool?[id]:[],compositionId:composition?.id,overlayResult:placementForNewControl(project,tool)};
 // Wiring an asset to its button takes it OFF the standing overlay
 // (the button shows it now) — placement only. Its filing is not
 // touched: the asset stays saved in the project (lib/asset-filing).
 next={...project,assets:project.assets.map(a=>a===asset?{...a,inOverlayBuild:false,edits:{...a.edits,loop:a.edits?.loop??false,sound:a.edits?.sound??['audio','video'].includes(mediaKind(a)),volume:a.edits?.volume??80}}:a),gameTools:project.gameTools.map(t=>t===tool?{...t,inToolbox:true,inOverlayBuild:true,config:chanceToolTypes.includes(t.type)?{...t.config}:{...t.config,triggerOnly:true}}:t),compositions:project.compositions?.map(c=>c===composition?{...c,inProject:true}:c),controls:project.controls.some(c=>c.id===control!.id)?project.controls:[...project.controls,control]};
 const hideAction=tool?.type==='blank-card'?`cards.clear.${id}`:`result.hide.${control.id}`;
 if(!next.controls.some(c=>c.action===hideAction))next={...next,controls:[...next.controls,{id:crypto.randomUUID(),label:(playsMedia?'Stop ':'Hide ')+name,action:hideAction,detail:playsMedia?'Stop playing '+name:'Remove '+name+' from the overlay',...(tool?.type==='blank-card'?{toolIds:[id]}:{})}]};
 // A letter board with a puzzle pool gets a Next Puzzle button too
 // (Jessica, 2026-12-13): the board moves to the next puzzle from
 // its pool — a new category and a new phrase — when the host presses
 // it. The button is added when the board is wired, alongside Show.
 if(tool?.type==='blank-board'&&Array.isArray(tool.config.wordPool)&&tool.config.wordPool.length>0){
  const nextAction=`board.next.${id}`;
  if(!next.controls.some(c=>c.action===nextAction))next={...next,controls:[...next.controls,{id:crypto.randomUUID(),label:'Next Puzzle',action:nextAction,detail:'Start the next puzzle from the pool — new category, new phrase',toolIds:[id]}]};
 }
 return {project:next,controlId:control.id};
}
export type ButtonFacts={does:string;clicks:string;effect:boolean};
const factInfoTypes=['scoreboard','game-tool-list'];
function factObject(label:string):string{return label.replace(/^(show|hide|stop|play|roll|spin|flip|drop|open|start|clear|draw|reveal)\s+/i,'');}
export function buttonFacts(control:ProjectEvent,project:Project):ButtonFacts{
 const action=control.action||'';
 const tool=control.toolIds?.length===1?project.gameTools.find(t=>t.id===control.toolIds![0]):undefined;
 const card=action.match(/^cards\.(toggle|score|award|draw|show|reveal|clear|new-game|blank|immunity|use-immunity)\.(.+)$/);
 if(action==='sequence')return {does:'Runs its steps',clicks:control.sequenceMode==='per-press'?'One step per click':'One click runs all its steps',effect:false};
 if(action.startsWith('result.hide.')){const stop=/^stop/i.test(control.label);return {does:(stop?'Stops: ':'Hides: ')+factObject(control.label),clicks:stop?'One click stops it':'One click hides it',effect:false};}
 if(action.startsWith('coin.cycle.'))return {does:'Coin: show, flip, hide',clicks:'One step per click',effect:false};
 if(action.startsWith('bank.toggle.'))return {does:'Shows: '+(tool?.name||factObject(control.label)),clicks:'Click to show · click again to hide',effect:false};
 if(action.startsWith('audio.toggle.'))return {does:'Shows: '+(tool?.name||factObject(control.label)),clicks:'Click to show · click again to hide',effect:false};
 if(action.startsWith('timer.')){const op=action.split('.')[1];return {does:op==='toggle'?'Starts / pauses the timer':op==='reset'?'Resets the timer':op==='hide'?'Hides the timer':'Shows the timer',clicks:op==='toggle'?'Click to start · click again to pause':op==='reset'?'One click resets it':op==='hide'?'One click hides it':'One click shows it',effect:false};}
 if(card){const kind=card[1];const name=tool?.name||factObject(control.label);
  if(kind==='toggle'&&tool?.type==='question-card')return {does:'Question card: draw, reveal, clear',clicks:'One button: press to draw · press again to reveal · press again to clear',effect:false};
  if(kind==='toggle')return {does:'Shows: '+name,clicks:'Click to show · click again to hide',effect:false};
  if(kind==='draw')return {does:'Draws: '+name,clicks:'Click to draw · click again to remove',effect:false};
  if(kind==='reveal')return {does:'Reveals the answer',clicks:'One click reveals it',effect:false};
  if(kind==='clear')return {does:'Clears the card',clicks:'One click clears it',effect:false};
  if(kind==='new-game')return {does:'Starts a new game',clicks:'One click starts it',effect:false};
  if(kind==='score'||kind==='award')return {does:control.label,clicks:'One click does it',effect:false};
  return {does:'Shows the card',clicks:'One click shows it',effect:false};}
 if(action.startsWith('asset.show.')){const asset=project.assets.find(a=>(a.storageKey||a.name)===action.slice(11));const plays=!!asset&&['audio','video'].includes(mediaKind(asset));return {does:(plays?'Plays: ':'Shows: ')+(asset?.name||factObject(control.label)),clicks:plays?'One click plays it':'One click shows it',effect:!!asset&&mediaKind(asset)!=='audio'};}
 if(control.compositionId||action.startsWith('composition.play.')){const composition=project.compositions?.find(c=>c.id===control.compositionId||action===`composition.play.${c.id}`);return {does:'Plays: '+(composition?.name||factObject(control.label)),clicks:'One click plays it',effect:true};}
 if(action.startsWith('background.show.'))return {does:'Changes the background',clicks:'One click changes it',effect:false};
 if(action==='overlay.background-only')return {does:'Shows only the looping background video',clicks:'Press once to hide everything else',effect:false};
 if(action==='overlay.background-only.restore')return {does:'Brings back what was showing',clicks:'Press once to restore',effect:false};
 if(action==='overlay.background-mute')return {does:'Mutes the background video sound',clicks:'Press once to mute the sound',effect:false};
 if(action==='overlay.background-unmute')return {does:'Turns the background video sound back on',clicks:'Press once to unmute the sound',effect:false};
 if(action.startsWith('tool.')&&tool){
  if(tool.type==='youtube')return {does:'Opens YouTube search',clicks:'Search stays on the dashboard',effect:false};
  if(tool.type==='dice')return {does:'Rolls the dice',clicks:'Every click rolls again',effect:true};
  if(tool.type==='wheel')return {does:'Spins: '+tool.name,clicks:'Every click spins again',effect:true};
  if(tool.type==='coin-toss')return {does:'Flips the coin',clicks:'Every click flips again',effect:true};
  if(tool.type==='plinko')return {does:'Drops a ball',clicks:'Every click drops again',effect:true};
  if(tool.type==='trivia-list')return {does:'Next question, then its answer',clicks:'Every click: next one',effect:true};
  return {does:control.label,clicks:'Every click does it again',effect:!factInfoTypes.includes(tool.type)};}
 return {does:control.label||'Not set yet',clicks:'One click',effect:false};
}
export function controlEffectResult(control:ProjectEvent,project:Project,entrance:OverlayResult['entrance']):OverlayResult{
 const tool=control.toolIds?.length===1?project.gameTools.find(t=>t.id===control.toolIds![0]):undefined;
 const placed=tool?.config.placement as Partial<OverlayResult>|undefined;
 // A control stamped with the bare default never sat anywhere on
 // purpose — it is the "never positioned" marker, not a choice. The
 // tool's own saved placement (a template's designed spot, a drag in
 // Build Space) is the real position, so it wins over the default.
 // A control whose result differs from the default IS a deliberate
 // position (a drag, a named size) and keeps winning.
 const fromControl=control.overlayResult && !isDefaultOverlayResult(control.overlayResult) ? {...control.overlayResult} : undefined;
 const base:OverlayResult=fromControl || (tool?{...initialResult,x:placed?.x??initialResult.x,y:placed?.y??initialResult.y,width:placed?.width??initialResult.width,height:placed?.height??initialResult.height}:{x:0,y:0,width:100,height:100,entrance:'fade',exit:'fade',entranceSeconds:.3,exitSeconds:.3,layer:10});
 return {...base,entrance,entranceSeconds:entrance!=='none'&&!base.entranceSeconds?0.3:base.entranceSeconds};
}
// --- Measured stage fit (Build Space overlay preview) ---
// The overlay stage is sized by width alone (width + aspect-ratio:16/9), so on
// shorter screens its height overruns the overlay canvas and the frame's
// bottom is cut off. The CSS dvh caps estimate the space; this helper instead
// computes the stage width from the canvas's REAL content box, measured in
// BuildSpace: the widest 16:9 frame whose height still leaves room for the
// stage's siblings inside the canvas (the "Draft overlay" heading and the
// placed-items row), so the whole frame and the row below it fit inside the
// canvas on any screen.
// Returns undefined when there is no usable measurement (the canvas is hidden
// behind the Dashboard preview, or not laid out yet) — the caller keeps its
// last fitted width. Returns null when the canvas is measurable but cannot
// fit a stage at least 200px wide — the caller clears its inline width and
// the CSS caps govern, rather than squeezing the stage into a sliver.
// Otherwise returns the fitted width in px, floored so the derived height
// (width x 9 / 16) never exceeds the room available.
export function stageFitWidth(contentWidth:number,contentHeight:number,siblingsHeight:number):number|null|undefined{
 if(!(contentWidth>0)||!(contentHeight>0))return undefined;
 const availableHeight=contentHeight-siblingsHeight;
 if(!(availableHeight>0))return null;
 const width=Math.min(contentWidth,Math.floor(availableHeight*16/9));
 return width>=200?width:null;
}

// --- Countdown timer placement (locked, no drag frame) ---
// The countdown timer is GLUED to the dynamite box on the
// question-card frame (Jessica, 2026-12-17/18): 173x56 at (874,
// 937) — components/GameInfoTools DYNAMITE_BOX. It has no drag
// frame in Set the Stage and no placement fields in its editor,
// so it cannot be moved, shifted, or bumped off the dynamite —
// only the time value is editable. The live overlay renders it
// at that spot whenever the frame is up (see FrameTimer in
// components/RuntimeActionLayers), whatever any saved placement
// or control position says — so there is no drag placement to
// compute here anymore. The old countdownDragPlacement (a firing
// control's position wins, else the tool's saved placement, else
// the dynamite box) was removed with the drag frame: a host used
// to drag the timer into the dynamite box once; now it lives
// there permanently and cannot be dragged out.
