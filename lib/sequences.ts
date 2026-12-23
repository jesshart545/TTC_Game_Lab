import type {Project,ProjectEvent} from './project';
export function sequenceControls(project:Project,control:ProjectEvent){
 if(control.action!=='sequence'||!control.chain?.length)throw new Error('This sequence has no connected actions.');
 if(control.chain.length>30)throw new Error('Use at most 30 actions in a sequence.');
 let total=0;
 return control.chain.map(step=>{
  const target=project.controls.find(c=>c.id===step.refId);
  if(step.kind!=='control'||!target||target.id===control.id||target.buttonMode==='chain'||target.action==='sequence')throw new Error('Choose an existing single-action button for each sequence step.');
  const seconds=step.timing.mode==='delay'?Number(step.timing.seconds||0):0;
  if(!Number.isFinite(seconds)||seconds<0||seconds>300||(total+=seconds)>300)throw new Error('Keep the complete sequence within five minutes.');
  let action=target;
  if(step.cardAction){const match=target.action.match(/^cards\.(?:toggle|show|draw|reveal|clear)\.(.+)$/);if(!match||!['clear','reveal'].includes(step.cardAction))throw new Error('Choose a card control for this sequence action.');action={...target,action:`cards.${step.cardAction}.${match[1]}`,label:step.label};}
  return {control:action,delayMs:seconds*1000};
 });
}
export type SequenceProgress = Record<string,{signature:string;next:number}>;
/** The next step a per-press sequence will run, from the saved
 *  progress — 0 when there is no saved position, or when the saved
 *  signature no longer matches the resolved step actions (a heal
 *  rewrote what a press does). Shared by runSequence and by the
 *  dashboards that label a toggle button from what its next press
 *  will do (the Mute background button reads "Mute background"
 *  while the next step is the mute, "Unmute background" while the
 *  next step is the unmute). */
export function sequenceNextIndex(project:Project,control:ProjectEvent,progress:SequenceProgress):number{
 const steps=sequenceControls(project,control);
 // The progress signature is the RESOLVED step actions, not the raw
 // chain: a heal may rewrite step ids, labels or timing without
 // changing what a press does, and a signature over the raw chain
 // would reset the cycle to step 1 on the next press. A reset cycle
 // is exactly the live Trivia failure (2026-12-17): every press ran
 // step 1 (show) again — a no-op error while a question was pending,
 // a fresh draw once the answer was showing — instead of advancing
 // to reveal, then hide. The actions are what a press executes, so
 // only a change of actions resets the position.
 const signature=JSON.stringify([project.id,control.id,steps.map(s=>s.control.action)]);
 const saved=progress[control.id],index=saved?.signature===signature?saved.next:0;
 return index%steps.length;
}
/** Whether a control is the "Mute background" per-press sequence:
 *  exactly two steps, mute then unmute. The dashboards use this to
 *  label the button from what its next press will do, and the
 *  runtime uses it to resync the saved position from the overlay
 *  (a press with no wheel showing starts at step 1, the same
 *  resync the wheel cycle got in PR #335). */
// Whether a per-press sequence drives a card (Jessica,
// 2026-12-21): Reset Turn drops the saved step of every card
// button, so the next press starts at step 1 — a stale step-3
// position carried over from an unfinished round is the Trivia
// off-by-one. Wheel and mute sequences keep their positions:
// both already resync from the overlay on their next press.
export function sequenceDrivesCard(project:Project,control:ProjectEvent):boolean{
 if(control.action!=='sequence'||!control.chain?.length)return false;
 try{return sequenceControls(project,control).some(s=>s.control.action.startsWith('cards.'));}catch{return false;}
}
export function isBackgroundMuteSequence(project:Project,control:ProjectEvent):boolean{
 if(control.action!=='sequence'||!control.chain?.length)return false;
 try{
  const steps=sequenceControls(project,control);
  const actions=steps.map(s=>s.control.action);
  return actions.length===2&&actions[0]==='overlay.background-mute'&&actions[1]==='overlay.background-unmute';
 }catch{return false;}
}
/** Whether a control is the "Clear Board" per-press sequence
 *  (Jessica, 2026-12-22): exactly two steps, hide-everything-but-
 *  the-background then bring-everything-back. The dashboards use
 *  this to label the button "Clear Board" whatever its stored label
 *  says — the stored label was "Background only" before the rename,
 *  so a render-time mapping (not a data rewrite) is what renames
 *  the button on the already-published game. */
export function isBackgroundOnlySequence(project:Project,control:ProjectEvent):boolean{
 if(control.action!=='sequence'||!control.chain?.length)return false;
 try{
  const steps=sequenceControls(project,control);
  const actions=steps.map(s=>s.control.action);
  return actions.length===2&&actions[0]==='overlay.background-only'&&actions[1]==='overlay.background-only.restore';
 }catch{return false;}
}
/** Where a host's per-press position survives a reload, a remount or
 *  a new tab: the dashboard and the draft builder both keep their
 *  progress in this browser-storage entry (one entry per browser,
 *  keyed inside by control id). The progress object itself is keyed
 *  by control id; the signature inside each entry guards against a
 *  changed step list. Callers load once per mount and save after
 *  every press; runSequence itself stays pure so tests can pass an
 *  in-memory progress object. The storage argument exists for tests
 *  (a fake `{getItem,setItem}`); callers omit it and the guarded
 *  browser localStorage is used, or nothing when storage is
 *  unavailable (private mode, server render). */
const SEQUENCE_PROGRESS_STORAGE_KEY = "ttc-sequence-progress";
type SequenceStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };
function sequenceStorage(storage?: SequenceStorage | null): SequenceStorage | null {
  if (storage !== undefined) return storage;
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}
export function loadSequenceProgress(storage?: SequenceStorage | null): SequenceProgress {
  const store = sequenceStorage(storage);
  if (!store) return {};
  try {
    const raw = store.getItem(SEQUENCE_PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const next: SequenceProgress = {};
    for (const [id, entry] of Object.entries(parsed as Record<string, unknown>)) {
      const e = entry as { signature?: unknown; next?: unknown };
      if (e && typeof e.signature === "string" && Number.isSafeInteger(e.next) && (e.next as number) >= 0) next[id] = { signature: e.signature, next: e.next as number };
    }
    return next;
  } catch { return {}; }
}
export function saveSequenceProgress(progress: SequenceProgress, storage?: SequenceStorage | null): void {
  const store = sequenceStorage(storage);
  if (!store) return;
  try { store.setItem(SEQUENCE_PROGRESS_STORAGE_KEY, JSON.stringify(progress)); } catch { /* a full or blocked store never breaks a press */ }
}
export async function runSequence(project:Project,control:ProjectEvent,execute:(control:ProjectEvent)=>Promise<void>,signal:AbortSignal,progress:SequenceProgress={}){
 const steps=sequenceControls(project,control);
 const signature=JSON.stringify([project.id,control.id,steps.map(s=>s.control.action)]);
 const index=sequenceNextIndex(project,control,progress);
 for(const step of control.sequenceMode==='per-press'?[steps[index%steps.length]]:steps){
  if(signal.aborted)return;
  if(step.delayMs)await new Promise<void>(resolve=>{
   const cancel=()=>{clearTimeout(timer);resolve();};
   const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},step.delayMs);
   signal.addEventListener('abort',cancel,{once:true});
  });
  if(signal.aborted)return;
  // A failed step must not deadlock the button on that step
  // (Yippee staging, 2026-12-19): the Dec 18 Would You Rather draw
  // was still showing, so the draw step threw "Remove the current
  // item before drawing another" — and the progress line below only
  // ran after a successful execute, so the button stayed on step 1
  // (draw) forever and could never reach step 2 (hide) to clear the
  // stale image. The progress advances even when the step throws,
  // so the next press reaches the hide/clear step. The error still
  // propagates (the caller catches it into the feedback line as
  // today); nothing is shown on the dashboard about it.
  try {
   await execute(step.control);
  } finally {
   if(control.sequenceMode==='per-press'&&!signal.aborted)progress[control.id]={signature,next:(index+1)%steps.length};
  }
 }
}
