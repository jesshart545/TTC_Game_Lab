const assert=require('node:assert/strict'),fs=require('node:fs'),load=require('./load.cjs');
const {repairSequenceTargets}=load('lib/sequence-repair.ts');
const {sequenceControls,runSequence}=load('lib/sequences.ts');
const {controlConnectionError}=load('lib/control-connections.ts');

// The Yippee Ki Yay shape (2026-12-17): Jewel deleted the single-action
// buttons the Trivia, Pick Five and Wheel cycle buttons point at, so
// every step dangles and pressing a cycle shows nothing on the overlay.
function yippeeProject(){
 return {id:'project-1794933069810',name:'Yippee Ki Yay',slug:'yippee',kind:'gameshow',assets:[],gameTools:[
  {id:'trivia-1',type:'question-card',name:'Trivia',enabled:true,inToolbox:true,inOverlayBuild:true,config:{poolId:'pool-1'}},
  {id:'pool-1',type:'trivia-list',name:'Trivia questions',enabled:true,config:{questions:[{question:'Q1',answer:'A1'},{question:'Q2',answer:'A2'}]}},
  {id:'pick5',type:'random-picker',name:'Pick Five',enabled:true,inToolbox:true,inOverlayBuild:true,config:{}},
  {id:'wheel-1',type:'wheel',name:'Game Wheel',enabled:true,inToolbox:true,inOverlayBuild:true,config:{segments:['Trivia','Movie','Pick 5','T.V. Themes','W U Rather','Music']}},
  {id:'bank-1',type:'bank',name:'Bank',enabled:true,inToolbox:true,inOverlayBuild:true,config:{}},
 ],controls:[
  {id:'seq-trivia',label:'Trivia',action:'sequence',detail:'Each press runs the next action; repeats after the last.',buttonMode:'chain',sequenceMode:'per-press',chain:[
   {id:'s-t1',kind:'control',refId:'gone-1',label:'Trivia · Show question',timing:{mode:'immediate'}},
   {id:'s-t2',kind:'control',refId:'gone-2',label:'Trivia · Reveal answer',timing:{mode:'immediate'}},
   {id:'s-t3',kind:'control',refId:'gone-3',label:'Trivia · Remove card',timing:{mode:'immediate'}}]},
  {id:'seq-pick5',label:'Pick Five',action:'sequence',detail:'Each press runs the next action; repeats after the last.',buttonMode:'chain',sequenceMode:'per-press',chain:[
   {id:'s-p1',kind:'control',refId:'gone-4',label:'show: Draw random card: Pick Five',timing:{mode:'immediate'}},
   {id:'s-p2',kind:'control',refId:'gone-5',label:'hide: Draw random card: Pick Five',timing:{mode:'immediate'}}]},
  {id:'seq-wheel',label:'Wheel',action:'sequence',detail:'Each press runs the next action; repeats after the last.',buttonMode:'chain',sequenceMode:'per-press',chain:[
   {id:'s-w1',kind:'control',refId:'gone-6',label:'show: Spin Game Wheel',timing:{mode:'immediate'}},
   {id:'s-w2',kind:'control',refId:'gone-7',label:'spin: Spin Game Wheel',timing:{mode:'immediate'}},
   {id:'s-w3',kind:'control',refId:'gone-8',label:'hide: Hide Game Wheel',timing:{mode:'immediate'}}]},
  {id:'btn-bank',label:'Show Bank',action:'bank.toggle.bank-1',detail:'Press once to show; press the same button again to remove.',toolIds:['bank-1']},
  {id:'seq-bank',label:'Bank',action:'sequence',detail:'Each press runs the next action; repeats after the last.',buttonMode:'chain',sequenceMode:'per-press',chain:[
   {id:'s-b1',kind:'control',refId:'btn-bank',label:'Bank · Show / remove',timing:{mode:'immediate'}}]},
  {id:'seq-mystery',label:'Mystery',action:'sequence',detail:'Each press runs the next action; repeats after the last.',buttonMode:'chain',sequenceMode:'per-press',chain:[
   {id:'s-m1',kind:'control',refId:'gone-9',label:'Do something mysterious',timing:{mode:'immediate'}}]},
 ]};
}
const project=yippeeProject(),before=project.controls.length;
assert.throws(()=>sequenceControls(project,project.controls.find(c=>c.id==='seq-trivia')),/single-action/);
// The builder page wires the repair into load (app/project/[id]/page.tsx):
// it runs in the conversion step, so the guarded save-back below it
// fires exactly when the repair changed the project — a repaired
// project is saved once, an untouched project is not saved at all —
// and the repaired project is what staging renders and publish sends.
{
 const page=fs.readFileSync('app/project/[id]/page.tsx','utf8');
 assert(page.includes('import { repairSequenceTargets } from "../../../lib/sequence-repair";'),'the page imports the repair');
 const start=page.indexOf('let hydrated = found;');
 const end=page.indexOf('setWorkflowStep(',start);
 assert(start>=0&&end>start,'the load-path block is found');
 const loadBlock=page.slice(start,end);
 assert(loadBlock.includes('repairSequenceTargets(convertPrizeWheelTools(healed))'),'the repair runs on load, in the conversion step');
 assert(loadBlock.includes('setProject(loadedProject);'),'staging renders the repaired project');
 assert(loadBlock.includes('if (healed !== hydrated || converted !== healed) void enqueueSave(loadedProject);'),'a repaired project is saved back once through the guarded queue');
 assert(!loadBlock.includes('saveProjectToServer'),'the repair never direct-saves around the guarded queue');
}
const result=repairSequenceTargets(project);
// The original document is untouched: the caller saves the repaired
// copy back (the builder page's load-time heal), it never mutates
// the loaded project in place.
assert.equal(project.controls.length,before);
assert.equal(project.controls.find(c=>c.id==='seq-trivia').chain[0].refId,'gone-1');
assert.equal(result.unrepaired.length,1);
assert.equal(result.unrepaired[0].stepId,'s-m1');
assert.equal(result.repaired.length,8);
const repaired=result.project;
const added=repaired.controls.filter(c=>!project.controls.some(x=>x.id===c.id));
assert.equal(added.length,6);
assert.ok(added.every(c=>c.sequenceOnly===true),'recreated buttons are hidden sequence-only buttons, never dashboard buttons');
// Trivia: press 1 draws a question (no answer), press 2 shows the
// answer, press 3 hides it.
const trivia=repaired.controls.find(c=>c.id==='seq-trivia');
assert.deepEqual(sequenceControls(repaired,trivia).map(s=>s.control.action),['cards.show.trivia-1','cards.reveal.trivia-1','cards.clear.trivia-1']);
assert.equal(controlConnectionError(repaired,trivia),null);
// Pick Five: press 1 draws and shows, press 2 hides — one shared
// toggle button, exactly as the editor reuses a button by action.
const pick5=repaired.controls.find(c=>c.id==='seq-pick5');
const pick5Steps=sequenceControls(repaired,pick5);
assert.deepEqual(pick5Steps.map(s=>s.control.action),['cards.toggle.pick5','cards.toggle.pick5']);
assert.equal(pick5Steps[0].control.id,pick5Steps[1].control.id);
assert.equal(controlConnectionError(repaired,pick5),null);
// Wheel: press 1 shows the wheel, press 2 spins it, press 3 hides
// it. The wheel's own action shows and spins to a landing — there is
// no show-without-spin action — and the hide hangs off that button.
const wheel=repaired.controls.find(c=>c.id==='seq-wheel');
const wheelSteps=sequenceControls(repaired,wheel);
assert.equal(wheelSteps[0].control.action,'tool.wheel-1');
assert.equal(wheelSteps[1].control.action,'tool.wheel-1');
assert.equal(wheelSteps[0].control.id,wheelSteps[1].control.id);
assert.equal(wheelSteps[2].control.action,'result.hide.'+wheelSteps[0].control.id);
assert.equal(controlConnectionError(repaired,wheel),null);
// The healthy Bank sequence and its button are untouched, and no
// duplicate Bank button was invented.
const bank=repaired.controls.find(c=>c.id==='seq-bank');
assert.equal(bank.chain[0].refId,'btn-bank');
assert.equal(repaired.controls.filter(c=>c.action==='bank.toggle.bank-1').length,1);
(async()=>{
 // Pressing each cycle fires its actions in order, per press, and
 // wraps back to the first step after the last.
 const fired=[];
 for(const [id,presses] of [['seq-trivia',4],['seq-pick5',3],['seq-wheel',4]]){
  const control=repaired.controls.find(c=>c.id===id),progress={};
  for(let i=0;i<presses;i++)await runSequence(repaired,control,async c=>{fired.push(c.action);},new AbortController().signal,progress);
 }
 assert.deepEqual(fired,['cards.show.trivia-1','cards.reveal.trivia-1','cards.clear.trivia-1','cards.show.trivia-1','cards.toggle.pick5','cards.toggle.pick5','cards.toggle.pick5','tool.wheel-1','tool.wheel-1','result.hide.'+wheelSteps[0].control.id,'tool.wheel-1']);
 // Idempotent: repairing the repaired project changes nothing.
 const again=repairSequenceTargets(repaired);
 assert.equal(again.project,repaired);
 assert.equal(again.repaired.length,0);
 assert.equal(again.unrepaired.length,1);
 assert.equal(again.unrepaired[0].stepId,'s-m1');
 // A hide step with no primary to hang off invents nothing: a wheel
 // cycle with only a hide step stays dangling and gains no buttons.
 const hideOnly={...yippeeProject(),controls:[{id:'seq-wheel',label:'Wheel',action:'sequence',detail:'',buttonMode:'chain',sequenceMode:'per-press',chain:[{id:'s-w3',kind:'control',refId:'gone-8',label:'hide: Hide Game Wheel',timing:{mode:'immediate'}}]}]};
 const hideResult=repairSequenceTargets(hideOnly);
 assert.equal(hideResult.project,hideOnly);
 assert.equal(hideResult.repaired.length,0);
 assert.equal(hideResult.unrepaired.length,1);
 // A label naming two tools matches neither — fail closed, no guess.
 const ambiguous={...yippeeProject(),gameTools:[{id:'t1',type:'question-card',name:'Trivia',enabled:true,config:{}},{id:'t2',type:'question-card',name:'Night',enabled:true,config:{}}],controls:[{id:'seq-x',label:'X',action:'sequence',detail:'',buttonMode:'chain',sequenceMode:'per-press',chain:[{id:'s-x1',kind:'control',refId:'gone-1',label:'show: Trivia Night',timing:{mode:'immediate'}}]}]};
 const ambResult=repairSequenceTargets(ambiguous);
 assert.equal(ambResult.project,ambiguous);
 assert.equal(ambResult.repaired.length,0);
 assert.equal(ambResult.unrepaired.length,1);
 // A step whose label names the tool but carries no operation still
 // repairs by position in the standard pattern (Jessica, 2026-12-17):
 // a 3-step Trivia cycle with vague labels is show, reveal, clear.
 const vague={...yippeeProject(),controls:[{id:'seq-trivia',label:'Trivia',action:'sequence',detail:'',buttonMode:'chain',sequenceMode:'per-press',chain:[
  {id:'s-v1',kind:'control',refId:'gone-1',label:'Trivia',timing:{mode:'immediate'}},
  {id:'s-v2',kind:'control',refId:'gone-2',label:'Trivia',timing:{mode:'immediate'}},
  {id:'s-v3',kind:'control',refId:'gone-3',label:'Trivia',timing:{mode:'immediate'}}]},
  {id:'seq-pick5',label:'Pick Five',action:'sequence',detail:'',buttonMode:'chain',sequenceMode:'per-press',chain:[
  {id:'s-v4',kind:'control',refId:'gone-4',label:'Pick Five',timing:{mode:'immediate'}},
  {id:'s-v5',kind:'control',refId:'gone-5',label:'Pick Five',timing:{mode:'immediate'}}]},
  {id:'seq-wheel',label:'Wheel',action:'sequence',detail:'',buttonMode:'chain',sequenceMode:'per-press',chain:[
  {id:'s-v6',kind:'control',refId:'gone-6',label:'Wheel',timing:{mode:'immediate'}},
  {id:'s-v7',kind:'control',refId:'gone-7',label:'Wheel',timing:{mode:'immediate'}},
  {id:'s-v8',kind:'control',refId:'gone-8',label:'Wheel',timing:{mode:'immediate'}}]}]};
 const vagueResult=repairSequenceTargets(vague);
 assert.equal(vagueResult.unrepaired.length,0,'vague steps in the standard pattern all resolve');
 const vagueRepaired=vagueResult.project;
 assert.deepEqual(sequenceControls(vagueRepaired,vagueRepaired.controls.find(c=>c.id==='seq-trivia')).map(s=>s.control.action),['cards.show.trivia-1','cards.reveal.trivia-1','cards.clear.trivia-1'],'a vague 3-step Trivia cycle is show, reveal, clear by position');
 assert.deepEqual(sequenceControls(vagueRepaired,vagueRepaired.controls.find(c=>c.id==='seq-pick5')).map(s=>s.control.action),['cards.toggle.pick5','cards.toggle.pick5'],'a vague 2-step Pick Five cycle shares one toggle by position');
 const vagueWheel=sequenceControls(vagueRepaired,vagueRepaired.controls.find(c=>c.id==='seq-wheel'));
 assert.equal(vagueWheel[0].control.action,'tool.wheel-1');
 assert.equal(vagueWheel[1].control.action,'tool.wheel-1');
 assert.equal(vagueWheel[2].control.action,'result.hide.'+vagueWheel[0].control.id,'a vague 3-step Wheel cycle is show, spin, hide by position');
 assert.equal(controlConnectionError(vagueRepaired,vagueRepaired.controls.find(c=>c.id==='seq-trivia')),null);
 assert.equal(controlConnectionError(vagueRepaired,vagueRepaired.controls.find(c=>c.id==='seq-wheel')),null);
 console.log('PASS: deleted cycle targets are recreated from the step labels and re-pointed, so Trivia, Pick Five and Wheel fire again; healthy and unresolvable steps are left alone.');
})().catch(e=>{console.error(e);process.exitCode=1});
