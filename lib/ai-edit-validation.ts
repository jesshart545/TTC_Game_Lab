import {assignControlAction,controlConnectionError} from './control-connections';
import {requestedFont,resolveFont,isSupportedFont} from './fonts';
import {unlinkedInGameTools} from './tool-linkage';
import {assetPlaced} from './asset-filing';
const record=(v:unknown):Record<string,any>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,any>:{};

function validateOverlayResult(value:unknown){
 const settings=record(value);
 for(const field of ['entrance','exit'])if(settings[field]!==undefined&&!['none','fade','slide','zoom'].includes(settings[field]))throw new Error('Use a supported '+field+' transition: none, fade, slide or zoom.');
 for(const field of ['entranceSeconds','exitSeconds'])if(settings[field]!==undefined&&(typeof settings[field]!=='number'||!Number.isFinite(settings[field])||settings[field]<0||settings[field]>100))throw new Error('Transition durations must be numbers from 0 to 100 seconds.');
}

// Catch omitted explicit settings before the application accepts a model edit.
export function validateExplicitSettings(request:string,response:unknown){
 const responseData=record(response),draftChanges=record(responseData.changes);
 // A press cycle is requested whenever the user describes more than one timer action across presses, in any plain words — not only when they say the word "cycle". Count the distinct timer actions named; two or more means the user is describing a multi-step button.
 const timerActionMentions=(request.match(/\b(?:show|display|start|begin|stop|pause|hide|remove|reset|clear)\b/gi)||[]).map(word=>({show:'show',display:'show',start:'start',begin:'start',stop:'stop',pause:'stop',hide:'hide',remove:'hide',reset:'reset',clear:'reset'} as Record<string,string>)[word.toLowerCase()]||word.toLowerCase());
 const pressSequence=/\b(?:cycle|cycles|cycling)\b|\b(?:1st|2nd|3rd|\d+(?:st|nd|rd|th))\s+(?:press|click|tap)\b|\b(?:first|second|third)\s+(?:press|click|tap)\b|\b(?:press|click|tap)\b[^.\n]{0,40}\bagain\b|\bone\s+(?:button|press|click|tap)\b[^.\n]{0,80}\b(?:then|next|after)\b|\b(?:one|each)\s+at\s+a\s+time\b|\bstep\s+by\s+step\b/i.test(request)||new Set(timerActionMentions).size>=2;
 if(/\btimer\b/i.test(request)&&/\b(?:cycle|cycles|cycling)\b/i.test(String(responseData.reply||''))&&!pressSequence)throw new Error('The user did not request a timer press cycle. Timer show, start/pause, reset and hide are separate supported actions. Do not invent a duration editor on a button.');
 const perPress=/\b(?:each|every)\s+(?:press|click|tap)\b|\b(?:first|second|third|1st|2nd|3rd|\d+(?:st|nd|rd|th))\s+(?:press|click|tap)\b|\b(?:press|click|tap)\b[^.\n]{0,40}\bagain\b|\b(?:one|each)\s+at\s+a\s+time\b|\bstep\s+by\s+step\b/i.test(request);
 const wholeSequence=/\b(?:each|every)\s+(?:press|click)\b[^.\n]{0,45}\b(?:all|entire|whole)\b/i.test(request);
 if(perPress&&!wholeSequence&&Array.isArray(draftChanges.sequences)&&draftChanges.sequences.some((s:any)=>s.sequenceMode!=='per-press'))throw new Error('This request advances one action per press. Set changes.sequences[].sequenceMode to per-press, or use coinCycles for a coin Show / Flip / Remove cycle.');
 if(wholeSequence&&draftChanges.sequences?.some((s:any)=>s.sequenceMode==='per-press'))throw new Error('The user requested all actions on each press. Set sequenceMode all.');
 const transitions=[...(Array.isArray(draftChanges.controls)?draftChanges.controls:[]).map((c:any)=>record(c.overlayResult)),...(Array.isArray(draftChanges.sequences)?draftChanges.sequences:[]).flatMap((s:any)=>(s.steps||[]).map((step:any)=>record(step.overlayResult)))];
 for(const effect of ['fade','slide','zoom'])for(const direction of ['in','out'])if(new RegExp('\\b'+effect+'\\s+(?:it\\s+)?'+direction+'\\b','i').test(request)&&transitions.length&&!transitions.some((r:any)=>r[direction==='in'?'entrance':'exit']===effect))throw new Error('Save the requested '+effect+' '+direction+' on the shown action overlayResult.');
 const sequenceRequest=/\bsequence\b|\b(?:button|action|function)[ -](?:string|chain)\b|\b(?:string|chain|link|combine|connect)\b[^.\n]{0,70}\b(?:buttons?|actions?|functions?)\b/i.test(request);
 const promisedSequence=/\bI(?:'ll| will| have| am going to|’ll)\b[^.\n]{0,100}\b(?:set up|creat(?:e|ed)|add(?:ed)?|connect(?:ed)?|link(?:ed)?|build|built)\b/i.test(String(responseData.reply||''));
 if(sequenceRequest&&promisedSequence&&!responseData.action&&!Object.keys(draftChanges).length&&!String(responseData.reply||'').includes('?'))throw new Error('Return the actual requested changes.sequences with connected steps, or ask for missing information. Do not promise a button without saved changes.');
 const r=record(response),changes=record(r.changes),tools=[...(Array.isArray(changes.newTools)?changes.newTools:[]),...(Array.isArray(changes.gameTools)?changes.gameTools:[]),...(r.action?.type==='tool'?[{type:r.action.toolType,config:r.action.config}]:[])];
 if(/\bstrikes?\b/i.test(request)&&/\b(?:score\s*board|tally|counter|count|accumulat\w*)\b/i.test(request)&&tools.length&&!tools.some(t=>record(t.config).scoreMode==='strikes'))throw new Error('Use the supported scoreboard with config.scoreMode strikes for this team strike tally. Do not return a points scoreboard or an unsupported tool type.');
 if(/\bstrikes?\b/i.test(request)&&/\b(?:score\s*board|tally|counter)\b/i.test(request)&&/\b(?:add|create|make|want|need|set up)\b/i.test(request)&&!tools.length&&!Object.keys(changes).length&&!String(r.reply||'').includes('?'))throw new Error('Team strike tallies are supported. Return an actual scoreboard creation or edit with scoreMode strikes, or ask for missing team names. Do not refuse this supported task.');
 if (/\b(?:connect|link|wire)\b[^.\n]{0,90}\b(?:dashboard|controls?|buttons?)\b/i.test(request) && Array.isArray(changes.newTools) && changes.newTools.some((tool:any)=>tool.connect!==true)) throw new Error('The user requested new tools connected to dashboard controls. Include connect:true for the requested newTools; creating an unconnected tool does not fulfill that request.');
 const controls=Array.isArray(changes.controls)?changes.controls:[],assets=Array.isArray(changes.assets)?changes.assets:[];
 if(!tools.length&&!controls.length&&!assets.length)return;
 const placements=[...tools.flatMap(t=>[record(t.config).placement,record(t.config).questionCard,record(t.config).answerCard]),...controls.map(c=>c.overlayResult),...assets.map(a=>record(a.edits).placement),...(draftChanges.sequences||[]).flatMap((s:any)=>(s.steps||[]).map((step:any)=>step.overlayResult))].map(record);
 for(const field of ['x','y','width','height']){
  const match=request.match(new RegExp('\\b'+field+'\\s*(?:to|of|at|=|:)??\\s*(\\d+(?:\\.\\d+)?)\\s*(%|pixels?|px)?','i'));
  if(!match)continue;
  // A stated size or position with no unit is in PERCENT — unless the
  // number itself cannot be one: a placement field never exceeds
  // 100, so a bare value above 100 can only be pixels on the
  // 1920x1080 canvas, the same conversion the model is instructed to
  // make. Treating "width 960" as 960% demanded a placement the
  // model could never return, so the whole move was refused.
  const asPixels=match[2]?match[2]!=='%':Number(match[1])>100;
  const expected=Number(match[1])*(asPixels?100/(field==='x'||field==='width'?1920:1080):1);
  if(!placements.some(p=>Number.isFinite(p[field])&&Math.abs(p[field]-expected)<.1))throw new Error('Include the requested '+field+' '+match[1]+(match[2]||(asPixels?'px':'%'))+' in the saved placement.');
 }
 const appearances=[...tools.map(t=>record(t.config).appearance),...controls.map(c=>c.appearance),...tools.flatMap(t=>[record(t.config).questionCard,record(t.config).answerCard])].map(record);
 if(/\b(?:transparent|no background|remove (?:the |its |my )?background)\b/i.test(request)&&!appearances.some(a=>a.transparentBackground===true||a.backgroundColor==='transparent'))throw new Error('Save the requested transparent background with appearance.transparentBackground true, preserving the tool content.');
 if(/\b(?:no title|without (?:a |the )?title|hide (?:the |its |my )?title|remove (?:the |its |my )?title)\b/i.test(request)&&!appearances.some(a=>a.showTitle===false)&&!tools.some(t=>record(t.config).title===''||record(t.config).label===''))throw new Error('Save the requested hidden title with appearance.showTitle false; keep the tool name for organization.');
 const shape=/\brounded rectangle\b/i.test(request)?'rounded':/\b(?:circle|circular)\b/i.test(request)?'circle':/\boval\b/i.test(request)?'oval':/\brectangle\b/i.test(request)?'rectangle':null;
 if(shape&&!appearances.some(a=>a.shape===shape))throw new Error('Save the requested '+shape+' shape in appearance.shape.');
 const font=requestedFont(request)?.name;
 if(font&&!appearances.some(a=>a.fontFamily&&resolveFont(a.fontFamily)===resolveFont(font)))throw new Error('Include the requested '+font+' font in the saved appearance.');
 if(/\b(?:background|button)\b[^.\n]{0,50}\b(?:colou?r|purple|blue|red|green|black|white|pink)\b|\b(?:purple|blue|red|green|black|white|pink)\b[^.\n]{0,20}\bbackground\b/i.test(request)&&!appearances.some(a=>a.backgroundColor))throw new Error('Include the requested background color in the saved appearance.');
 const colors=request.match(/#[0-9a-f]{6}\b/gi)||[];
 for(const color of colors)if(!appearances.some(a=>[a.backgroundColor,a.textColor,a.color,a.accentColor].some(v=>String(v||'').toLowerCase()===color.toLowerCase())))throw new Error('Include the requested color '+color+' in the saved appearance.');
}

export function validateSavedReferences(project:any,input:unknown) {
 const changes=record(input);
 // Character Studio edits: a list of profile edits; an entry that
 // carries an id patches a saved character, so that id must be one —
 // creates omit the id entirely (the app makes it), so only stated
 // ids are checked, never required.
 if(changes.characters!==undefined){
  if(!Array.isArray(changes.characters))throw new Error('changes.characters must be a list of edits.');
  for(const raw of changes.characters) {
   const item=record(raw);
   if(item.id!==undefined&&!(project?.characters||[]).some((existing:any)=>existing.id===item.id))throw new Error('changes.characters references an unknown saved id. Use the exact saved character id to edit one, or omit id to create a new character.');
  }
 }
 const fields=[['gameTools','gameTools','id'],['controls','controls','id'],['compositions','compositions','id'],['assets','assets','storageKey']] as const;
 for(const [field,collection,key] of fields) {
  if(changes[field]!==undefined&&!Array.isArray(changes[field]))throw new Error(`changes.${field} must be a list of edits.`);
  for(const raw of changes[field]||[]) {
   const item=record(raw);
   if(!project?.[collection]?.some((existing:any)=>(field==='assets'?(existing.storageKey||existing.name):existing.id)===item[key]))throw new Error(`changes.${field} references an unknown saved ${key}. Use the exact saved identity; do not invent or rename IDs.`);
  }
 }
 for(const raw of changes.controls||[]) {
  const item=record(raw),control=project.controls.find((c:any)=>c.id===item.id);
  validateOverlayResult(item.overlayResult);
  if(typeof item.action==='string') {
   const action=item.action;
   const grammar=/^(?:timer\.(?:show|toggle|reset|hide)\..+|coin\.cycle\..+|asset\.show\..+|result\.hide\..+|cards\.(?:toggle|show|draw|reveal|clear|blank|score|award|new-game|immunity|use-immunity)\..+|tool\..+|background\.show\..+|composition\.play\..+|alert\.[a-z0-9._-]+|effect\.trigger|wheel\.spin|sequence)$/i;
   if(!grammar.test(action))throw new Error('The requested control action cannot execute. Use supported saved actions, not invented functions such as sequence.ID; new sequence controls are created by changes.sequences.');
   if(action.startsWith('background.show.')&&!project.assets?.some((a:any)=>(a.storageKey||a.name)===action.slice(16)))throw new Error('The background action references an unknown saved asset.');
   if(action.startsWith('composition.play.')&&!project.compositions?.some((c:any)=>c.id===action.slice(17)&&c.inProject))throw new Error('The composition action references an unavailable saved composition.');
   const error=controlConnectionError(project,assignControlAction(project,control,action));
   if(error)throw new Error(`The requested control action cannot execute: ${error}. New sequence buttons are created by changes.sequences; do not add or invent a control action sequence.ID.`);
  }
 }
 for(const field of ['controlOrder','removeControls']) {
  if(changes[field]!==undefined&&!Array.isArray(changes[field]))throw new Error(`changes.${field} must be a list of existing control IDs.`);
  if(changes[field]?.some((id:unknown)=>!project?.controls?.some((c:any)=>c.id===id)))throw new Error(`changes.${field} contains an unknown control ID. New IDs are created by the app; order/remove only existing controls.`);
 }
 for(const raw of changes.gameTools||[]) {
  const item=record(raw),tool=project.gameTools.find((t:any)=>t.id===item.id);
  if(tool?.type!=='countdown')continue;
  const config=record(item.config),old=record(tool.config),allowed=['seconds','display','placement','appearance','label','triggerOnly'];
  for(const key of Object.keys(config))if(!allowed.includes(key)&&JSON.stringify(config[key])!==JSON.stringify(old[key]))throw new Error(`Countdown config.${key} is not rendered or executed. Use documented countdown fields instead of ignored settings.`);
  const appearance=record(config.appearance),previous=record(old.appearance),fields=['backgroundColor','textColor','accentColor','fontFamily','fontSize','borderRadius','shape','showTitle','transparentBackground','showBorder'];
  for(const key of Object.keys(appearance))if(!fields.includes(key)&&JSON.stringify(appearance[key])!==JSON.stringify(previous[key]))throw new Error(`Countdown appearance.${key} is not supported by its renderer. Do not claim an artwork or animation edit from ignored fields.`);
  for(const key of ['backgroundColor','textColor','accentColor'])if(appearance[key]!==undefined&&!(typeof appearance[key]==='string'&&/^#[0-9a-f]{6}$/i.test(appearance[key])))throw new Error(`Use a valid six-digit hex color for countdown appearance.${key}.`);
  if(appearance.fontFamily!==undefined&&!isSupportedFont(appearance.fontFamily))throw new Error('Use one of the available fonts in countdown appearance.fontFamily.');
  if(config.display!==undefined&&!['numbers','bar','circle','numbers-bar','numbers-circle'].includes(config.display))throw new Error('Use an available countdown display mode.');
 }
 if(changes.sequences!==undefined&&!Array.isArray(changes.sequences))throw new Error('changes.sequences must be a list.');
 for(const raw of changes.sequences||[]) {
  const item=record(raw);
  for(const step of item.steps||[])validateOverlayResult(step.overlayResult);
  if(item.sequenceMode!==undefined&&!['all','per-press'].includes(item.sequenceMode))throw new Error('Use sequenceMode all or per-press.');
  // A sequence entry whose id names no saved sequence is a NEW sequence
  // the model mislabeled — it invented an id, or reused the selected
  // button/tool id. Drop the id so the entry is created as a new sequence
  // instead of refusing the creator's request over a label they never
  // saw. An id that DOES name a saved sequence keeps edit behavior
  // exactly as before. item is the caller's own entry object, so the
  // delete lands in the changes the routes go on to apply and return.
  if(item.id!==undefined&&!project?.controls?.some((c:any)=>c.id===item.id&&c.action==='sequence'))delete item.id;
 }
}
export function validateCompletionClaim(response:unknown) {
 const r=record(response),changes=record(r.changes);
 if(/\bI(?: have|'ve|’ve)?\s+(?:removed|deleted)\s+(?:(?:the|your|my|a|an|automatic|blank)\s+){0,4}(?:sequence|button|control|tool|board)\b/i.test(String(r.reply||'')))throw new Error('A draft proposal has not executed any removal. Describe what the prepared patch will remove only when removal is requested; never narrate rejected proposals as saved changes.');
 if(!r.action&&!Object.keys(changes).length&&(r.outcome==='edit'||/\b(?:I(?: have|'ve|’ve)?|I've|I’ve)\s+(?:successfully\s+)?(?:updated|changed|created|connected|configured|applied|added|removed|completed|made)\b|^\s*(?:done|completed|updated)[.!\s]/i.test(String(r.reply||''))))throw new Error('A completion claim has no executable action or saved changes. Return the actual supported edits, or a truthful clarification/limitation; do not report success from text alone.');
}

// Blanket dashboard-coverage claims ("every tool has a button",
// "everything is wired up", "your buttons are all set") are checked
// against the project the response leaves behind (Jessica, 2026-11-29:
// Jewel announced full button coverage in a project whose Game Wheel
// and Scoreboard had no button at all). When an in-game tool still has
// no dashboard button, the claim is refused and the correction names
// the tools still missing one, so the retry can say the true thing
// instead. A reply that names a still-buttonless tool is talking about
// the gap, not papering over it, and passes; so does any reply that
// makes no coverage claim, and every reply once coverage is real.
const buttonCoverageClaimPatterns=[
 /\b(?:every|all|each)\s+(?:of\s+)?(?:the\s+|your\s+)?(?:game\s+)?tools?\b[^.!?\n]{0,80}?\b(?:buttons?|connected|wired|assigned|hooked up)\b/i,
 /\beverything\b[^.!?\n]{0,50}?\b(?:buttons?|connected|wired|assigned|hooked up)\b/i,
 /\ball\s+(?:of\s+)?(?:the\s+|your\s+)?buttons?\b[^.!?\n]{0,40}?\b(?:set|assigned|wired|connected|covered|done|ready|decided)\b/i,
 /\bbuttons?\s+are\s+all\s+(?:set|assigned|wired|connected|covered|done|ready|decided)\b/i,
 /\bevery\s+buttons?\b[^.!?\n]{0,50}?\bdecided\s+job\b/i,
 /\ball\s+(?:wired|connected|hooked up)\b/i,
 /\bno\s+(?:game\s+)?tools?\b[^.!?\n]{0,50}?\bwithout\b[^.!?\n]{0,30}?\bbuttons?\b/i,
];
export function validateButtonCoverageClaim(response:unknown,project:unknown) {
 const reply=String(record(response).reply||'');
 if(!reply||!project||typeof project!=='object')return;
 const unlinked=unlinkedInGameTools(project as any);
 if(!unlinked.length)return;
 if(!buttonCoverageClaimPatterns.some(pattern=>pattern.test(reply)))return;
 const lowered=reply.toLowerCase();
 if(unlinked.some(tool=>tool.name&&lowered.includes(tool.name.toLowerCase())))return;
 const names=unlinked.map(tool=>tool.name||tool.type).join(', ');
 throw new Error(`Your reply claims every tool has a dashboard button, but ${names} still ${unlinked.length===1?'has':'have'} no dashboard button. Do not claim full button coverage. Name the tools still missing a button instead — ${names} — and say they can be connected in Set the Stage, or connect them now if that is what the creator asked for.`);
}


// Placement claims ("it's on your overlay", "everything is placed",
// "your background is on the stage") are checked against the project
// the response leaves behind — the same facts the Set the Stage
// evaluators verify (lib/workflow-progress: backgroundComplete,
// placedComplete). A claim that names something that IS placed passes;
// a blanket claim while nothing is placed is refused, so the retry
// says the true thing instead.
const BOARD_TYPES = ["trivia-board", "blank-board"];
const backgroundPlacementClaimPatterns = [
 /\bbackground\b[^.!?\n]{0,25}\b(?:is|are)\s+(?:now\s+)?(?:on (?:the )?(?:overlay|stage)|placed|standing)\b/i,
 /\b(?:placed|set|put)\b[^.!?\n]{0,30}\b(?:the\s+)?background\b[^.!?\n]{0,30}\bon\b/i,
];
const placementClaimPatterns = [
 /\beverything\b[^.!?\n]{0,50}\bplaced\b/i,
 /\b(?:all|every)\s+(?:of\s+)?(?:the\s+|your\s+)?(?:pieces?|items?|tools?)\b[^.!?\n]{0,50}\b(?:placed|on (?:the )?(?:overlay|stage))\b/i,
 /\bpieces?\b[^.!?\n]{0,40}\bare\s+(?:now\s+)?on\b/i,
 /\b(?:is|are|it'?s)\s+(?:now\s+)?on\s+(?:the\s+|your\s+)?(?:overlay|stage)\b/i,
];
export function validatePlacementClaim(response:unknown,project:unknown) {
 const reply=String(record(response).reply||'');
 if(!reply||!project||typeof project!=='object')return;
 const p=project as any;
 const backgroundPlaced=(p.assets||[]).some((a:any)=>a.role==="background"&&assetPlaced(a))
  ||(p.gameTools||[]).some((t:any)=>t.enabled&&t.inOverlayBuild&&BOARD_TYPES.includes(t.type));
 const placedAssets=(p.assets||[]).filter((a:any)=>assetPlaced(a)&&a.role!=="background").length;
 const placedTools=(p.gameTools||[]).filter((t:any)=>t.inOverlayBuild).length;
 const anythingPlaced=backgroundPlaced||placedAssets+placedTools>0||(p.controls||[]).length>0;
 const placedNames=[...(p.assets||[]).filter((a:any)=>assetPlaced(a)).map((a:any)=>a.name||''),
  ...(p.gameTools||[]).filter((t:any)=>t.inOverlayBuild).map((t:any)=>t.name||'')].filter(Boolean);
 const lowered=reply.toLowerCase();
 if(placedNames.some(name=>lowered.includes(String(name).toLowerCase())))return;
 if(!backgroundPlaced&&backgroundPlacementClaimPatterns.some(pattern=>pattern.test(reply)))
  throw new Error('Your reply says the background is on the overlay or stage, but no background is placed there yet. Do not claim it is placed. Say the background is saved and ask whether to put it on the overlay, or place it now if that is what the creator asked for.');
 if(!anythingPlaced&&placementClaimPatterns.some(pattern=>pattern.test(reply)))
  throw new Error('Your reply says pieces are placed on the stage, but nothing is placed yet — no piece on the overlay and no dashboard button. Do not claim placement. Say what is saved in the library and ask what to place first.');
}

// Publish claims ("you're published", "it's live", "gone live") are
// checked the same way: only a project with a published snapshot (or
// Published status) may be described as published or live. Anything
// else is refused, so the retry points at the Publish step instead.
const publishClaimPatterns = [
 /\b(?:is|are|it'?s|you'?re|we'?re)\s+(?:now\s+)?(?:published|live)\b/i,
 /\bjust published\b/i,
 /\bpublished your (?:show|experience|latest)\b/i,
 /\bgone live\b/i,
];
export function validatePublishClaim(response:unknown,project:unknown) {
 const reply=String(record(response).reply||'');
 if(!reply||!project||typeof project!=='object')return;
 const p=project as any;
 if(Boolean(p.publishedSnapshot)||p.status==="Published")return;
 if(!publishClaimPatterns.some(pattern=>pattern.test(reply)))return;
 throw new Error('Your reply says the show is published or live, but it is not published yet. Do not claim it is published or live. Say the publish checks instead, and that publishing happens from the Showtime! step.');
}

export function validateSequenceBehavior(before:any,after:any,input:unknown) {
 const changes=record(input);
 for(const raw of changes.sequences||[]) {
  const specification=record(raw);
  for(const step of specification.steps||[]) {
   const original=before.controls?.find((c:any)=>c.id===step.controlId);
   const current=after.controls?.find((c:any)=>c.id===step.controlId);
   if(original?.action?.startsWith('tool.')&&before.gameTools?.some((t:any)=>t.type==='countdown'&&original.action===`tool.${t.id}`)&&current?.action!==original.action)throw new Error('The sequence references a countdown Start control that this same response changed to show-only or another action. It would not begin the saved countdown. Preserve the Start action and use exact existing Start/Hide control IDs; do not add timerControls unless a separate show-only button is requested.');
  }
 }
}

export function validateRequestedAutomation(request:string,input:unknown) {
 const changes=record(input);
 const timed=(changes.sequences||[]).some((sequence:any)=>(sequence.steps||[]).some((step:any)=>Number(step.delaySeconds)>0));
 const requested=/\b(?:sequence|automatically|automatic|auto[- ]?(?:hide|remove)|wait|delay)\b|\bwhen\b[^.\n]{0,100}\b(?:ends?|finishes?|expires?|zero)\b|\bafter\b[^.\n]{0,50}\b(?:seconds?|countdown|timer|finishes?|ends?)\b/i.test(request);
 if(timed&&!requested)throw new Error('Timed automation was not explicitly requested. Preserve manual controls; apply unambiguous edits and ask whether removal should be automatic at countdown end or manual. Do not assume automatic behavior from a vague request to streamline.');
}

// Wiring is never a side effect (Jessica, 2026-12-12): Jewel must not
// connect, stage or wire anything — dashboard connections, timer
// buttons, timer auto-hide, or a coin press-cycle — unless the creator
// explicitly asked for that connection in the same request. In Set the
// Stage (workspaceStage "build") a request to add an existing item is
// itself the ask for its connection, so connections pass there; timer
// and coin wiring still need their own explicit ask. A refused wiring
// throws, and the retry must say so in plain words instead of wiring.
export function validateUnrequestedWiring(request:string,input:unknown,workspaceStage?:string){
 const changes=record(input);
 const connections=Array.isArray(changes.connections)?changes.connections:[];
 const timerControls=Array.isArray(changes.timerControls)?changes.timerControls:[];
 const timerLifecycle=Array.isArray(changes.timerLifecycle)?changes.timerLifecycle:[];
 const coinCycles=Array.isArray(changes.coinCycles)?changes.coinCycles:[];
 if(!connections.length&&!timerControls.length&&!timerLifecycle.length&&!coinCycles.length)return;
 const placeAsk=/\b(?:connect|link|wire|hook\s*up)\b[^.\n]{0,90}\b(?:dashboard|overlay|stage|button|control)s?\b|\b(?:put|place|add|stage|show|send)\b[^.\n]{0,50}\b(?:on|onto|to)\b[^.\n]{0,30}\b(?:my\s+)?(?:dashboard|overlay|stage)\b/i.test(request);
 const timerAsk=/\b(?:timer|countdown)\b[^.\n]{0,70}\b(?:show|add|button|start|stop|display|hide|auto\w*|only|separate)\b|\b(?:show|start|stop)\b[^.\n]{0,40}\b(?:timer|countdown)\b|\badd\b[^.\n]{0,30}\bbutton\b[^.\n]{0,30}\b(?:timer|countdown)\b/i.test(request);
 const coinAsk=/\bcoin\b[^.\n]{0,70}\b(?:press|click|tap|flip|cycle|show|reveal|remove)\b|\b(?:flip|show)\b[^.\n]{0,40}\bcoin\b/i.test(request);
 if(connections.length&&!placeAsk&&workspaceStage!=='build')throw new Error('The creator did not ask for anything to be placed or wired. Do not connect it — say in plain words that it is filed in the library and they can ask you to put it on the dashboard or stage when they are ready.');
 if((timerControls.length||timerLifecycle.length)&&!timerAsk)throw new Error('The creator did not ask for a timer button or timer wiring. Do not wire the timer — say in plain words what the timer can do and ask which button they want.');
 if(coinCycles.length&&!coinAsk)throw new Error('The creator did not ask for a coin press-cycle. Do not wire the coin button — say in plain words what it can do and ask how they want it to work.');
}

/**
 * Sequences create their own dashboard button, and a creator may ask for
 * a sequence and other tools in one breath. The applier already creates
 * bundled tools and the sequence independently in a single pass (a
 * sequence step can only reference controls and saved items that already
 * exist, never a same-pass tool's fresh id), so a combined payload is
 * applied whole rather than refused for mixing the two — the creator
 * never has to split their request into pieces. The one addition still
 * rejected is the placeholder this rule was written against: a blank
 * board bundled with a sequence the creator never asked a board for can
 * only be a stand-in for the sequence's own button, so it is dropped
 * from changes.newTools while the rest of the request applies. As the
 * response's action it cannot be dropped silently — the route derives
 * the executed action from it — so that one case still refuses and the
 * validation retry lets the model drop it and keep the sequence.
 */
export function validateSequenceAdditions(request:string,input:unknown,action?:unknown) {
 const changes=record(input);
 if(!Array.isArray(changes.sequences)||!changes.sequences.length)return;
 const toolAction=record(action);
 const boardGrounded=/\b(?:boards?|panels?)\b/i.test(request);
 if(Array.isArray(changes.newTools)){
  changes.newTools=changes.newTools.filter((raw:unknown)=>!(String(record(raw).type)==='blank-board'&&!boardGrounded));
 }
 if(toolAction.type==='tool'&&String(toolAction.toolType)==='blank-board'&&!boardGrounded)throw new Error('A new blank-board is unrelated to this sequence request. changes.sequences creates its own dashboard button; omit placeholder or unrelated newTools. Add a separate tool only when that tool is part of the user\'s request.');
}

/** Saved IDs can be valid and still identify the wrong item explicitly named by the user. */
export function validateRequestedTargets(request:string,project:any,input:unknown){
 const changes=record(input),text=request.toLowerCase();
 const named=(name:unknown)=>typeof name==='string'&&name.length>=4&&text.includes(name.toLowerCase());
 const controls=Array.isArray(project?.controls)?project.controls:[],assets=Array.isArray(project?.assets)?project.assets:[];
 const namedSequences=controls.filter((c:any)=>c.action==='sequence'&&named(c.label));
 if(/\b(?:update|edit|change|modify|adjust|existing)\b/i.test(request)&&namedSequences.length){
  for(const raw of changes.sequences||[])if(!namedSequences.some((c:any)=>c.id===raw.id))throw new Error('Update the existing named button using its saved sequence ID; do not create a replacement or edit another button. Named sequence IDs: '+namedSequences.map((c:any)=>c.label+' = '+c.id).join(', '));
 }
 const namedAssets=assets.filter((a:any)=>named(a.name));
 if(!namedAssets.length)return;
 const allowed=new Set(namedAssets.map((a:any)=>a.storageKey||a.name));
 const assetForControl=(id:string):string|undefined=>{
  const c=controls.find((c:any)=>c.id===id);if(!c)return;
  if(c.action.startsWith('asset.show.'))return c.action.slice(11);
  if(c.action.startsWith('background.show.'))return c.action.slice(16);
  if(c.action.startsWith('result.hide.')){const shown=controls.find((other:any)=>other.id===c.action.slice(12));if(shown?.action?.startsWith('asset.show.'))return shown.action.slice(11);}
 };
 const referenced=[...(changes.assets||[]).filter((a:any)=>a.inProject!==false&&a.inOverlayBuild!==false).map((a:any)=>a.storageKey),...(changes.connections||[]).filter((c:any)=>c.kind==='asset').map((c:any)=>c.id),...(changes.sequences||[]).flatMap((s:any)=>(s.steps||[]).map((step:any)=>step.kind==='asset'?step.refId:assetForControl(step.controlId))),...(changes.controls||[]).map((c:any)=>assetForControl(c.id))].filter(Boolean);
 for(const key of referenced)if(!allowed.has(key))throw new Error('Use the explicitly named media, not a different selected image. Named media IDs: '+namedAssets.map((a:any)=>a.name+' = '+(a.storageKey||a.name)).join(', '));
}
