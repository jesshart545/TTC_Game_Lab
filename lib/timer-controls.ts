import type {GameTool, Project} from './project';
export type TimerState={visible:boolean;running:boolean;remaining:number;at:number;seconds?:number;target?:TimerVideoTarget};
/** Where the timer video plays (Jessica, 2026-12-20): 'question'
 *  is the dynamite spot on the question card (the default — the
 *  timer's existing behavior); 'clip' is the little timer screen
 *  on the clip card. The host flips it with the Question/Clip
 *  toggle above the timer-value picker. One timer, two display
 *  spots by which card is up. */
export type TimerVideoTarget='question'|'clip';
export const TIMER_VALUE_CHOICES=[5,10,15,20,30] as const;
/** The timer videos (Jessica, 2026-12-20): the LED countdown videos
 *  for the host's chosen value — one set sized for the question
 *  card's dynamite spot (173x56 at X 874, Y 937), one set sized for
 *  the clip card's little timer screen. The files live in
 *  public/game-art (uploaded through the GitHub web upload); the
 *  paths here are the references the overlay renders. A value with
 *  no video falls back to 30, the host's standing fallback. */
export function timerVideoSeconds(seconds:number):number{
 const value=Math.trunc(seconds);
 return (TIMER_VALUE_CHOICES as readonly number[]).includes(value)?value:30;
}
export function timerVideoSrc(target:TimerVideoTarget,seconds:number):string{
 const ss=String(timerVideoSeconds(seconds)).padStart(2,'0');
 return target==='clip'?`/game-art/timer-clipcard-${ss}-00.mp4`:`/game-art/timer-dynamite-${ss}-00.mp4`;
}
/** The ONE timer a dashboard shows controls for (Jessica,
 *  2026-12-18: one timer only — the Pick Five Timer — one
 *  start/pause button, one value picker, one consistent value).
 *  When the document somehow holds more than one enabled
 *  countdown tool — the Yippee document still files a second
 *  one (the Trivia Timer Jewel "removed" in Step 6a), so the
 *  staging test showed TWO "Start / Pause Timer" buttons and
 *  two pickers reading different values (7 seconds in one
 *  group, 20 sec selected in another) — the dashboards and the
 *  heal agree on the same one: the tool the host's timer
 *  buttons already point at (most toggle + value controls),
 *  tie-break the first in gameTools order (the Pick Five Timer
 *  predates the Trivia Timer). One tool, or undefined when the
 *  project holds no enabled countdown tool at all. */
export function singleTimerTool(project: Project): GameTool | undefined {
  const tools = (project.gameTools || []).filter(t => t.type === 'countdown' && t.enabled);
  if (!tools.length) return undefined;
  if (tools.length === 1) return tools[0];
  const timerControlCount = (toolId: string) => (project.controls || []).filter(c => {
    const parsed = timerAction(c.action || '');
    return parsed && parsed.toolId === toolId && (parsed.operation === 'toggle' || parsed.operation === 'set');
  }).length;
  return [...tools].sort((a, b) => timerControlCount(b.id) - timerControlCount(a.id))[0];
}
/** Parse a timer action. `timer.set.<toolId>.<seconds>` chooses the
 *  ONE timer's value (Jessica, 2026-12-18: the host picks 5/10/15/
 *  20/30 on the dashboard when the question card appears, and the
 *  single timer button then starts/pauses it). The seconds ride in
 *  the action, so the same action works in staging and on the live
 *  dashboard — no separate clock per value. */
export function timerAction(action:string){const set=/^timer\.set\.(.+)\.(\d+)$/.exec(action);if(set)return{operation:'set',toolId:set[1],seconds:Math.max(1,Math.min(86400,Number(set[2])))};
 const target=/^timer\.target\.(.+)\.(question|clip)$/.exec(action);if(target)return{operation:'target',toolId:target[1],target:target[2] as TimerVideoTarget};
 const match=/^timer\.(show|toggle|reset|hide)\.(.+)$/.exec(action);return match?{operation:match[1],toolId:match[2]}:null;}
export function timerTransition(previous:TimerState|undefined,operation:string,seconds:number,at:number,target?:TimerVideoTarget):TimerState{
 const state=previous||{visible:false,running:false,remaining:seconds,at};
 const remaining=state.running?Math.max(0,state.remaining-(at-state.at)/1000):state.remaining;
 if(operation==='show')return {...state,visible:true,remaining,at};
 if(operation==='hide')return {...state,visible:false,running:false,remaining,at};
 // target: the Question/Clip toggle re-points the timer video at
 // the other card's spot — the clock itself is untouched (a running
 // timer keeps running, a paused one stays paused, the remaining
 // time is unchanged), so the video moves spots at the same
 // remaining time instead of restarting.
 if(operation==='target')return {...state,target:target??state.target??'question',remaining,at};
 // set: the host's chosen value becomes the timer's value — the
 // countdown stops at the new value and waits for the timer button.
 // The choice is kept on the state (seconds), so a later start, a
 // pause/resume, and a restart after zero all use the CHOSEN value,
 // not the saved Build Space duration, until another value is set.
 if(operation==='set')return {...state,visible:state.visible,running:false,remaining:seconds,seconds,at};
 if(operation==='reset')return {...state,visible:state.visible,running:false,remaining:state.seconds??seconds,seconds:state.seconds,at};
 // toggle: show and start, or pause; restart from the chosen value
 // when remaining is zero or when starting from hidden, so a hide
 // ends the round and the next start is fresh. A timer that has hit
 // zero has STOPPED (Jessica, 2026-12-18): the next press restarts
 // it from the chosen value in ONE press — it must not take a first
 // press to flip the still-running flag off and a second to start.
 const atZero=remaining<=0;
 return {...state,visible:true,running:atZero?true:!state.running,remaining:(remaining>0&&state.visible)?remaining:(state.seconds??seconds),seconds:state.seconds,at};
}
export function timerShowOnlyIntent(text:string){
 return /\b(?:timer|countdown)\b/i.test(text)&&/\b(?:add|show|display|place|put)\b/i.test(text)&&/\b(?:overlay|screen|button)\b/i.test(text)&&(/\b(?:only|just)\b/i.test(text)||/\b(?:don.t|do not|without|shouldn.t|mustn.t|not)\b[^.\n]{0,35}\bstart/i.test(text)||/\b(?:separate|another|different)\s+button\b[^.\n]{0,40}\bstart/i.test(text));
}
/** Automatic removal requires an explicit request, not a general styling request. */
export function timerLifecycleIntent(text:string){
 if(timerShowOnlyIntent(text)||/\b(?:don.t|do not|never|without|no)\b[^.\n]{0,45}\b(?:hide|remove|clear|dismiss|auto[- ]?hide)\b/i.test(text))return false;
 if(!/\b(?:timer|countdown)\b/i.test(text))return false;
 return /\b(?:hide|remove|clear|dismiss|disappear)\b[^.\n]{0,80}\b(?:automatically|when|after|once|zero|ends?|finishes?|expires?)\b/i.test(text)
  || /\b(?:automatically|auto[- ]?hide)\b[^.\n]{0,80}\b(?:timer|countdown|hide|remove|clear|dismiss)\b/i.test(text)
  || /\b(?:when|after|once)\b[^.\n]{0,80}\b(?:ends?|finishes?|expires?|zero)\b[^.\n]{0,80}\b(?:hide|remove|clear|dismiss)\b/i.test(text);
}
export function timerControlRequest(request:string,history:unknown,project:Project,selection?:{kind?:string;id?:string}|null){
 const recent=Array.isArray(history)?history.filter(item=>item?.role==='user').slice(-3).map(item=>String(item.text||'')).join('\n'):'';
 const correction=/^(?:no\b|that isn't|that isnt)/i.test(request.trim());
 const specific=/\b(?:timer|countdown)\b/i.test(request)&&/\b(?:add|show|display|place|put|start|stop|reset|update|change)\b/i.test(request);
 if(correction&&!specific&&/\b(?:timer|countdown)\b/i.test(recent))return {reply:'What should the timer button do instead? I have not changed it.',changes:{},manualSteps:[],action:null,needsClarification:true};
 const text=request;
 // Let the model carry out every part of compound edits, including duration changes.
 if(/\b(?:style|restyle|aesthetic|appearance|colou?r|font|match|size|resize|position|move|background|transparent|duration|seconds?|minutes?|blue|red|green|yellow|purple|pink|orange|black|white|gold|silver|cyan)\b/i.test(text))return null;
 if(timerLifecycleIntent(text)){
  const tools=project.gameTools.filter(t=>t.type==='countdown'&&t.enabled),selected=project.controls.find(c=>selection?.kind==='control'&&c.id===selection.id);
  const tool=tools.find(t=>selection?.kind==='tool'&&t.id===selection.id||selected?.toolIds?.includes(t.id))||(tools.length===1?tools[0]:undefined);
  if(!tool)return {reply:'Which timer should start and then hide when it ends? Select the timer in Build Space, or name it, then ask again.',changes:{},manualSteps:[],action:null};
  const seconds=Math.max(1,Math.min(86400,Number(tool.config.seconds)||10));
  return {reply:`Prepared a Start control for ${tool.name} that begins the ${seconds}s countdown, plus an automatic hide when time reaches zero. Manual Show, Pause, Reset and Hide buttons stay available.`,changes:{timerLifecycle:[{toolId:tool.id,autoHide:true}]},manualSteps:[],action:null};
 }
 if(!timerShowOnlyIntent(text))return null;
 const tools=project.gameTools.filter(t=>t.type==='countdown'&&t.enabled),selected=project.controls.find(c=>selection?.kind==='control'&&c.id===selection.id);
 const tool=tools.find(t=>selection?.kind==='tool'&&t.id===selection.id||selected?.toolIds?.includes(t.id))||(tools.length===1?tools[0]:undefined);
 if(!tool)return {reply:'Which timer should this button show? Select the timer in Build Space, then ask again.',changes:{},manualSteps:[],action:null};
 return {reply:'The Show Timer button will display the timer without starting or resetting it. A separate Start / Stop Timer button controls the countdown. Your saved duration stays unchanged.',changes:{timerControls:[{toolId:tool.id,...(selected?.toolIds?.includes(tool.id)?{controlId:selected.id}:{})}]},manualSteps:[],action:null};
}

