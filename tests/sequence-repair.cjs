const assert=require('node:assert/strict'),fs=require('node:fs'),load=require('./load.cjs');
const {repairSequenceTargets,healProjectDocument}=load('lib/sequence-repair.ts');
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
 assert(page.includes('import { healProjectDocument } from "../../../lib/sequence-repair";'),'the page imports the shared heal');
 const start=page.indexOf('let hydrated = found;');
 const end=page.indexOf('setWorkflowStep(',start);
 assert(start>=0&&end>start,'the load-path block is found');
 const loadBlock=page.slice(start,end);
 assert(loadBlock.includes('healProjectDocument(convertPrizeWheelTools(healed))'),'the heal runs on load, in the conversion step');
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

// ---------------------------------------------------------------------------
// Re-test after PR #286 (2026-12-17): the repair did not take effect in
// the live game. Trivia and Pick Five still showed nothing, and the
// publishing check still said "Choose an existing single-action button
// for each sequence step" — because the repair resolved the tool ONLY
// from step labels, and Yippee has BOTH a question-card "Trivia" and a
// "Trivia Board", so "Trivia" was ambiguous and every Trivia step was
// left unrepaired, while the sequences themselves carry the direct
// pointer (sequence.toolIds) that build edits set — which the repair
// never read. The repair now reads toolIds first, and disambiguates
// an ambiguous name by the locked press pattern (3 steps = question
// card or wheel, 2 steps = random picker).
// ---------------------------------------------------------------------------
{
  // The real Yippee shape: a question-card "Trivia" AND a "Trivia
  // Board" in the same project, and a Trivia cycle whose steps carry
  // vague labels — the exact ambiguity that left Trivia unrepaired.
  const ambiguousTrivia = {
    ...yippeeProject(),
    gameTools: [
      ...yippeeProject().gameTools,
      { id: 'board-1', type: 'trivia-board', name: 'Trivia Board', enabled: true, inToolbox: true, inOverlayBuild: true, config: { categories: [] } },
    ],
    controls: [
      { id: 'seq-trivia', label: 'Trivia', action: 'sequence', detail: '', buttonMode: 'chain', sequenceMode: 'per-press', toolIds: ['trivia-1'], chain: [
        { id: 's-a1', kind: 'control', refId: 'gone-1', label: 'Trivia', timing: { mode: 'immediate' } },
        { id: 's-a2', kind: 'control', refId: 'gone-2', label: 'Trivia', timing: { mode: 'immediate' } },
        { id: 's-a3', kind: 'control', refId: 'gone-3', label: 'Trivia', timing: { mode: 'immediate' } },
      ]},
    ],
  };
  const byToolIds = repairSequenceTargets(ambiguousTrivia);
  assert.equal(byToolIds.unrepaired.length, 0, 'a Trivia cycle with toolIds repairs even when a Trivia Board makes the name ambiguous');
  assert.deepEqual(
    sequenceControls(byToolIds.project, byToolIds.project.controls.find(c => c.id === 'seq-trivia')).map(s => s.control.action),
    ['cards.show.trivia-1', 'cards.reveal.trivia-1', 'cards.clear.trivia-1'],
    'toolIds point at the question card, never the board');
  assert.equal(controlConnectionError(byToolIds.project, byToolIds.project.controls.find(c => c.id === 'seq-trivia')), null);

  // The same cycle with NO toolIds still repairs: a 3-step cycle
  // belongs to the question card, not the board (the locked shape).
  const noToolIds = { ...ambiguousTrivia, controls: [{ ...ambiguousTrivia.controls[0], toolIds: undefined }] };
  const byPattern = repairSequenceTargets(noToolIds);
  assert.equal(byPattern.unrepaired.length, 0, 'an ambiguous name in a 3-step cycle resolves to the question card by pattern');
  assert.deepEqual(
    sequenceControls(byPattern.project, byPattern.project.controls.find(c => c.id === 'seq-trivia')).map(s => s.control.action),
    ['cards.show.trivia-1', 'cards.reveal.trivia-1', 'cards.clear.trivia-1']);

  // Pick Five with toolIds and labels that name nothing at all:
  // the pointer alone carries it, by position (2-step picker).
  const pickFivePointer = {
    ...yippeeProject(),
    controls: [
      { id: 'seq-pick5', label: 'Pick Five', action: 'sequence', detail: '', buttonMode: 'chain', sequenceMode: 'per-press', toolIds: ['pick5'], chain: [
        { id: 's-b1', kind: 'control', refId: 'gone-1', label: 'Step 1', timing: { mode: 'immediate' } },
        { id: 's-b2', kind: 'control', refId: 'gone-2', label: 'Step 2', timing: { mode: 'immediate' } },
      ]},
    ],
  };
  const pickResult = repairSequenceTargets(pickFivePointer);
  assert.equal(pickResult.unrepaired.length, 0, 'a Pick Five cycle with toolIds repairs even when its labels name nothing');
  assert.deepEqual(
    sequenceControls(pickResult.project, pickResult.project.controls.find(c => c.id === 'seq-pick5')).map(s => s.control.action),
    ['cards.toggle.pick5', 'cards.toggle.pick5']);
  assert.equal(controlConnectionError(pickResult.project, pickResult.project.controls.find(c => c.id === 'seq-pick5')), null);
  console.log('PASS: the repair reads sequence.toolIds first and disambiguates an ambiguous name by the locked press pattern, so Trivia repairs even beside a Trivia Board.');
}

// ---------------------------------------------------------------------------
// healProjectDocument: the ONE heal every writer must call — the
// document AND its publishedSnapshot (sequences, wheel segments, the
// Yippee Clear Board seed). Wired into POST /api/projects (the
// choke point for Jewel, the AI, clones and stale bundles), the
// project load/save helpers, and the builder page.
// ---------------------------------------------------------------------------
{
  const project = yippeeProject();
  const withSnapshot = { ...project, publishedSnapshot: yippeeProject() };
  const healed = healProjectDocument(withSnapshot);
  // The document is healed: Trivia, Pick Five and Wheel all pass
  // the publishing check, and the wheel segments are canonical.
  for (const id of ['seq-trivia', 'seq-pick5', 'seq-wheel']) {
    assert.equal(controlConnectionError(healed, healed.controls.find(c => c.id === id)), null, `${id} passes the publishing check after the heal`);
  }
  const wheel = healed.gameTools.find(t => t.id === 'wheel-1');
  assert.deepEqual([...wheel.config.segments], ['TRIVIA', 'PICK FIVE', 'TV THEME SONGS', 'MOVIE CLIP', 'WOULD YOU RATHER', 'NAME THAT ARTIST'], 'the wheel segments are canonicalized in locked order');
  // The Clear Board button is seeded for Yippee: two hidden
  // single-action buttons plus the visible per-press 2-step sequence.
  const showOnly = healed.controls.find(c => c.action === 'overlay.background-only');
  const bringBack = healed.controls.find(c => c.action === 'overlay.background-only.restore');
  assert.ok(showOnly && showOnly.sequenceOnly, 'the "Show only the background" button is seeded as a hidden single-action button');
  assert.ok(bringBack && bringBack.sequenceOnly, 'the "Bring everything back" button is seeded as a hidden single-action button');
  const backgroundOnly = healed.controls.find(c => c.action === 'sequence' && c.label === 'Clear Board');
  assert.ok(backgroundOnly, 'the visible "Clear Board" sequence is seeded');
  assert.equal(backgroundOnly.chain.map(s => s.refId).join(','), [showOnly.id, bringBack.id].join(','), 'the Clear Board sequence presses show-only then bring-back');
  assert.equal(controlConnectionError(healed, backgroundOnly), null, 'the Clear Board sequence passes the publishing check');
  // The published snapshot is healed the same way — the live server
  // resolves a posted controlId against the SAVED project and the
  // published overlay renders the snapshot, so a repair that lives
  // only in the document never reaches the live game.
  const snapshot = healed.publishedSnapshot;
  assert.ok(snapshot && snapshot !== withSnapshot.publishedSnapshot, 'the snapshot is healed, not left as the unhealed original');
  for (const id of ['seq-trivia', 'seq-pick5', 'seq-wheel']) {
    assert.equal(controlConnectionError(snapshot, snapshot.controls.find(c => c.id === id)), null, `${id} passes the publishing check in the snapshot`);
  }
  assert.deepEqual([...snapshot.gameTools.find(t => t.id === 'wheel-1').config.segments], ['TRIVIA', 'PICK FIVE', 'TV THEME SONGS', 'MOVIE CLIP', 'WOULD YOU RATHER', 'NAME THAT ARTIST'], 'the wheel segments are canonicalized in the snapshot');
  assert.ok(snapshot.controls.some(c => c.action === 'sequence' && c.label === 'Clear Board'), 'the Clear Board sequence is seeded in the snapshot');
  // Idempotent: healing the healed project changes nothing, and a
  // second heal never duplicates the seeded button or sequence.
  const healedAgain = healProjectDocument(healed);
  assert.equal(healedAgain, healed, 'healing a healed project returns the same reference');
  assert.equal(healed.controls.filter(c => c.action === 'sequence' && c.label === 'Clear Board').length, 1, 'the Clear Board sequence is never duplicated');
  // A project healed before the rename carries the old label — the
  // seed still recognises it and never duplicates the sequence.
  const legacy = { ...healed, controls: healed.controls.map(c => c.id === backgroundOnly.id ? { ...c, label: 'Background only' } : c) };
  const healedLegacy = healProjectDocument(legacy);
  assert.equal(healedLegacy.controls.filter(c => c.action === 'sequence' && (c.label === 'Clear Board' || c.label === 'Background only')).length, 1, 'a pre-rename "Background only" sequence is recognised, not duplicated');
  // Any other project is left alone by the seed: nothing appears on
  // a dashboard or overlay until the user puts it there.
  const other = { id: 'project-other', name: 'Other', slug: 'other', kind: 'gameshow', assets: [], gameTools: [], controls: [] };
  assert.equal(healProjectDocument(other), other, 'a non-Yippee project with nothing to repair is returned unchanged');
  assert.equal(healProjectDocument(other).controls.length, 0, 'no Background-only button is seeded for another project');
  // The wiring: every writer heals. POST /api/projects is the choke
  // point, the load/save helpers heal, and the builder page heals on
  // load and on every save.
  const route = fs.readFileSync('app/api/projects/route.ts', 'utf8');
  assert.ok(route.includes('import { healProjectDocument } from "../../../lib/sequence-repair";'), 'the projects API imports the heal');
  assert.ok(route.includes('healProjectDocument(data'), 'the projects API heals the final payload before the Neon upsert');
  const projectLib = fs.readFileSync('lib/project.ts', 'utf8');
  assert.ok(projectLib.includes('healProjectDocument(repairGameStartOnePress(project))'), 'saving to the server heals');
  assert.ok(projectLib.includes('healProjectDocument(repairGameStartOnePress(data.project as Project))'), 'loading from the server heals');
  const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  assert.ok(page.includes('const storedNext: Project = healProjectDocument({'), 'every builder save heals');
  console.log('PASS: healProjectDocument repairs the document and its published snapshot (sequences, wheel order, Background-only seed), is idempotent, seeds only Yippee, and is wired into the API, the load/save helpers and the builder page.');
}

// ---------------------------------------------------------------------------
// Pick Five cycle seed (Jessica, 2026-12-20): the live test stopped at
// Pick Five press 1 — one press drew AND hid in the same instant, so
// nothing ever showed on the overlay. The sequence ran in
// sequenceMode "all" instead of "per-press", and the generic repair
// could not resolve the picker (a card-list and a picker can both be
// named "Pick Five"). The seed forces the canonical shape on every
// heal, mirroring the Trivia seed.
// ---------------------------------------------------------------------------
{
  const broken = yippeeProject();
  const pick5 = broken.controls.find(c => c.id === 'seq-pick5');
  pick5.sequenceMode = 'all';
  delete pick5.toolIds;
  const healed = healProjectDocument(broken);
  const seq = healed.controls.find(c => c.id === 'seq-pick5');
  assert.equal(seq.sequenceMode, 'per-press', 'a Pick Five cycle left at mode "all" is healed to per-press');
  assert.deepEqual([...seq.toolIds], ['pick5'], 'the healed Pick Five cycle points at the picker');
  assert.deepEqual([...sequenceControls(healed, seq).map(s => s.control.action)], ['cards.toggle.pick5', 'cards.toggle.pick5'], 'both Pick Five steps share the one toggle');
  const toggle = healed.controls.find(c => c.action === 'cards.toggle.pick5');
  assert.ok(toggle, 'the shared Pick Five toggle exists');
  assert.equal(sequenceControls(healed, seq)[0].control.id, toggle.id, 'the first Pick Five step points at the shared toggle');
  assert.equal(sequenceControls(healed, seq)[1].control.id, toggle.id, 'the second Pick Five step points at the shared toggle');
  assert.equal(controlConnectionError(healed, seq), null, 'the healed Pick Five cycle passes the publishing check');
  // A missing Pick Five sequence is minted, and a second heal changes nothing.
  const noSeq = yippeeProject();
  noSeq.controls = noSeq.controls.filter(c => c.id !== 'seq-pick5');
  const minted = healProjectDocument(noSeq);
  const fresh = minted.controls.find(c => c.action === 'sequence' && c.label === 'Pick Five');
  assert.ok(fresh, 'a missing Pick Five sequence is minted');
  assert.equal(fresh.sequenceMode, 'per-press', 'the minted Pick Five sequence is per-press');
  assert.deepEqual([...sequenceControls(minted, fresh).map(s => s.control.action)], ['cards.toggle.pick5', 'cards.toggle.pick5'], 'the minted Pick Five sequence shares the one toggle');
  assert.equal(healProjectDocument(healed), healed, 'healing a healed Pick Five cycle returns the same reference');
  console.log('PASS: the Pick Five cycle seed forces per-press with both steps on the one shared toggle, mints a missing cycle, and is idempotent.');
}

// ---------------------------------------------------------------------------
// Pick Five rewire (Jessica, 2026-12-21): the live test showed the
// Pick Five button never pushed the card to the overlay and started
// the timer on its own. The live picker is named "Pick Five
// Challenge Draw", so the seed's exact-name lookup never found it
// and the mis-wired 4-step "all" chain (reset timer, draw card,
// show timer, START timer) survived every heal — one press played
// the timer without the Start/Pause Timer button, which is 100%
// required to trigger the timer and can never be bypassed. The seed
// now finds the picker by tool (the card-source random-picker that
// is not dashboard-only) and rewrites any Pick Five sequence — by
// label, by toolIds, by a step driving the picker's toggle, or by a
// "Pick Five …" variant whose steps all resolve to timer actions —
// to the canonical 2-step per-press cycle on the shared toggle.
// The picker is never renamed: its name is user-facing.
// ---------------------------------------------------------------------------
{
  // The live shape: picker named "Pick Five Challenge Draw" with a
  // card source, the 4-step "all" Pick Five chain ending in
  // timer.toggle, and the timer single-action buttons it points at.
  function livePickFiveProject() {
    const project = yippeeProject();
    const picker = project.gameTools.find(t => t.id === 'pick5');
    picker.name = 'Pick Five Challenge Draw';
    picker.config = { source: 'cards', listId: 'list-p5' };
    project.gameTools.push(
      { id: 'list-p5', type: 'card-list', name: 'Pick Five Challenges', enabled: true, inToolbox: true, config: { cards: [
        { id: 'p5-1', text: 'Name five common fruits', design: {} },
        { id: 'p5-2', text: 'Name five animals that live in the ocean', design: {} },
      ] } },
      { id: 'timer-p5', type: 'countdown', name: 'Pick Five Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 30 } },
    );
    project.controls.push(
      { id: 'btn-draw', label: 'Draw Pick Five Challenge', action: 'cards.toggle.pick5', detail: '', toolIds: ['pick5'], sequenceOnly: true },
      { id: 'btn-reset', label: 'Reset Pick Five Timer', action: 'timer.reset.timer-p5', detail: '', toolIds: ['timer-p5'], sequenceOnly: true },
      { id: 'btn-show', label: 'Show Pick Five Timer', action: 'timer.show.timer-p5', detail: '', toolIds: ['timer-p5'], sequenceOnly: true },
      { id: 'btn-toggle', label: 'Start / pause Pick Five Timer', action: 'timer.toggle.timer-p5', detail: '', toolIds: ['timer-p5'], sequenceOnly: true },
    );
    return project;
  }
  function livePickFiveChain() {
    return [
      { id: 's-p1', kind: 'control', refId: 'btn-reset', label: 'Reset Pick Five Timer', timing: { mode: 'immediate' } },
      { id: 's-p2', kind: 'control', refId: 'btn-draw', label: 'Draw Pick Five Challenge', timing: { mode: 'immediate' } },
      { id: 's-p3', kind: 'control', refId: 'btn-show', label: 'Show Pick Five Timer', timing: { mode: 'immediate' } },
      { id: 's-p4', kind: 'control', refId: 'btn-toggle', label: 'Start / pause Pick Five Timer', timing: { mode: 'immediate' } },
    ];
  }
  // (i) The live 4-step "all" chain heals to the canonical cycle —
  // the picker is found by tool even though its name is not exactly
  // "Pick Five", and the picker is NOT renamed.
  {
    const broken = livePickFiveProject();
    const seq = broken.controls.find(c => c.id === 'seq-pick5');
    seq.sequenceMode = 'all';
    delete seq.toolIds;
    seq.chain = livePickFiveChain();
    const healed = healProjectDocument(broken);
    const fixed = healed.controls.find(c => c.id === 'seq-pick5');
    assert.equal(fixed.sequenceMode, 'per-press', 'the live 4-step "all" Pick Five chain heals to per-press');
    assert.deepEqual([...fixed.toolIds], ['pick5'], 'the healed Pick Five cycle points at the picker');
    assert.deepEqual([...sequenceControls(healed, fixed).map(s => s.control.action)], ['cards.toggle.pick5', 'cards.toggle.pick5'], 'both Pick Five steps share the one toggle — no timer action is fired');
    assert.equal(healed.gameTools.find(t => t.id === 'pick5').name, 'Pick Five Challenge Draw', 'the picker is not renamed by the heal');
    assert.equal(controlConnectionError(healed, fixed), null, 'the healed Pick Five cycle passes the publishing check');
    assert.equal(healProjectDocument(healed), healed, 'healing the healed Pick Five cycle returns the same reference');
  }
  // (i) A "Pick Five Challenge" variant whose steps all resolve to
  // timer actions heals the same way.
  {
    const broken = livePickFiveProject();
    broken.controls = broken.controls.filter(c => c.id !== 'seq-pick5');
    broken.controls.push({
      id: 'seq-pick5x', label: 'Pick Five Challenge', action: 'sequence', detail: '', buttonMode: 'chain', sequenceMode: 'all', chain: [
        { id: 's-x1', kind: 'control', refId: 'btn-reset', label: 'Reset Pick Five Timer', timing: { mode: 'immediate' } },
        { id: 's-x2', kind: 'control', refId: 'btn-toggle', label: 'Start / pause Pick Five Timer', timing: { mode: 'immediate' } },
      ]});
    const healed = healProjectDocument(broken);
    const fixed = healed.controls.find(c => c.id === 'seq-pick5x');
    assert.equal(fixed.sequenceMode, 'per-press', 'a "Pick Five Challenge" variant left at mode "all" heals to per-press');
    assert.deepEqual([...sequenceControls(healed, fixed).map(s => s.control.action)], ['cards.toggle.pick5', 'cards.toggle.pick5'], 'both variant steps share the one toggle — no timer action is fired');
    assert.equal(controlConnectionError(healed, fixed), null, 'the healed variant cycle passes the publishing check');
  }
  // (ii) End to end: the wheel stages a topic behind the scenes,
  // press 1 shows it on the black card with the timer still, press
  // 2 hides it. The timer only ever plays from the Start/Pause
  // Timer button — no Pick Five press may start it.
  {
    const { cardTransition, freshCardState, cardPhase, isAnyCardShowing } = load('lib/question-cards.ts');
    const { timerAction, timerTransition } = load('lib/timer-controls.ts');
    const { sequenceNextIndex } = load('lib/sequences.ts');
    const broken = livePickFiveProject();
    const seq = broken.controls.find(c => c.id === 'seq-pick5');
    seq.sequenceMode = 'all';
    delete seq.toolIds;
    seq.chain = livePickFiveChain();
    const healed = healProjectDocument(broken);
    const fixed = healed.controls.find(c => c.id === 'seq-pick5');
    const picker = healed.gameTools.find(t => t.id === 'pick5');
    const now = Date.now();
    // The wheel lands on Pick Five: the draw happens behind the
    // scenes and the topic is staged, hidden from the overlay.
    let state = cardTransition(healed, picker, freshCardState(), 'draw-private', now, () => 0);
    assert.equal(state.question.question, 'Name five common fruits', 'the wheel draw stages the first unused topic');
    assert.equal(cardPhase(healed, picker, state, now), 'hidden', 'the staged topic is hidden until the button calls it');
    // Presses run through the healed per-press cycle, one step per
    // press, exactly as runSequence advances them; a fired timer
    // action drives the timer state the way the overlay engine
    // does, so a running timer after a Pick Five press would show.
    const progress = {};
    const timerStates = {};
    function press() {
      const steps = sequenceControls(healed, fixed);
      const index = sequenceNextIndex(healed, fixed, progress);
      const step = steps[index % steps.length];
      progress[fixed.id] = { signature: JSON.stringify([healed.id, fixed.id, steps.map(s => s.control.action)]), next: (index + 1) % steps.length };
      const parsed = timerAction(step.control.action || '');
      if (parsed) timerStates[parsed.toolId] = timerTransition(timerStates[parsed.toolId], parsed.operation, parsed.seconds ?? 30, Date.now(), parsed.target);
      return step.control.action;
    }
    assert.equal(press(), 'cards.toggle.pick5', 'Pick Five press 1 fires only the card toggle');
    state = cardTransition(healed, picker, state, 'toggle', now);
    assert.equal(cardPhase(healed, picker, state, now), 'question', 'press 1 shows the staged topic on the card');
    assert.equal(state.question.question, 'Name five common fruits', 'press 1 shows the staged topic, not a fresh draw');
    assert.equal(isAnyCardShowing(healed, { pick5: state }, now), true, 'the card counts as showing after press 1');
    assert.equal((timerStates['timer-p5'] || { running: false }).running, false, 'the timer is still after press 1 — only the Start/Pause Timer button may start it');
    assert.equal(press(), 'cards.toggle.pick5', 'Pick Five press 2 fires only the card toggle');
    state = cardTransition(healed, picker, state, 'toggle', now);
    assert.equal(cardPhase(healed, picker, state, now), 'hidden', 'press 2 hides the card');
    assert.equal((timerStates['timer-p5'] || { running: false }).running, false, 'the timer is still after press 2');
  }
  console.log('PASS: the Pick Five rewire heals the live mis-wired chain (and a timer-only variant) to the canonical 2-step cycle, and the wheel draw → press 1 shows the staged topic with the timer still → press 2 hides it.');
}

// ---------------------------------------------------------------------------
// Draw-target render gate (Jessica, 2026-12-21): PR #340 fixed the
// Pick Five chain and the deploy went live, but the card still
// never rendered on the overlay — the Pick Five picker's
// inOverlayBuild was false in the staging document, and
// QuestionCards only renders tools that are enabled AND
// inOverlayBuild. The draw still succeeded, so the status read a
// clean "Wheel → Pick Five" with no error: a silent failure. The
// live read (2026-12-21 04:49–05:03 CST) confirmed it: no "Pick
// Five Challenge Draw" PickerHostPanel anywhere on the staging
// dashboard, while Trivia renders correctly. The heal now forces
// every wheel draw target that renders a card — the Trivia
// question-card, the Pick Five card picker, and the Would You
// Rather image picker — to inOverlayBuild: true when it is
// enabled and has a valid pool. A picker that is disabled,
// dashboard-only, or pool-less is left alone.
// ---------------------------------------------------------------------------
{
  // The live shape with the render gate closed: the Pick Five
  // picker (named "Pick Five Challenge Draw"), the Trivia card
  // and the Would You Rather picker are all out of the overlay
  // build, while the chain is already the canonical per-press
  // 2-step cycle (PR #340) — so this test isolates the gate,
  // not the chain.
  function renderGateProject() {
    const project = yippeeProject();
    const picker = project.gameTools.find(t => t.id === 'pick5');
    picker.name = 'Pick Five Challenge Draw';
    picker.config = { source: 'cards', listId: 'list-p5' };
    picker.inOverlayBuild = false;
    project.gameTools.push(
      { id: 'list-p5', type: 'card-list', name: 'Pick Five Challenges', enabled: true, inToolbox: true, config: { cards: [
        { id: 'p5-1', text: 'Name five common fruits', design: {} },
        { id: 'p5-2', text: 'Name five animals that live in the ocean', design: {} },
      ] } },
      { id: 'timer-p5', type: 'countdown', name: 'Pick Five Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 30 } },
      { id: 'wyr-1', type: 'random-picker', name: 'W U Rather Draw', enabled: true, inToolbox: true, inOverlayBuild: false, config: { source: 'images', assetPoolId: 'pool-wyr' } },
      // A dashboard-only card picker and a disabled card picker:
      // both must be left alone by the gate repair.
      { id: 'bonus-pick', type: 'random-picker', name: 'Bonus Cards', enabled: true, inToolbox: true, inOverlayBuild: false, config: { source: 'cards', listId: 'list-bonus', dashboardOnly: true } },
      { id: 'list-bonus', type: 'card-list', name: 'Bonus Cards', enabled: true, inToolbox: true, config: { cards: [{ id: 'b-1', text: 'Bonus one', design: {} }] } },
      { id: 'pick5-off', type: 'random-picker', name: 'Pick Five Old', enabled: false, inToolbox: true, inOverlayBuild: false, config: { source: 'cards', listId: 'list-p5' } },
    );
    project.gameTools.find(t => t.id === 'trivia-1').inOverlayBuild = false;
    project.assetPools = [{ id: 'pool-wyr', name: 'Would You Rather images', assetKeys: ['wyr-1.png'] }];
    project.assets = [{ name: 'wyr-1.png', storageKey: 'wyr-1.png', url: 'https://example.com/wyr-1.png', type: 'image/png' }];
    project.controls.push(
      { id: 'btn-draw', label: 'Draw Pick Five Challenge', action: 'cards.toggle.pick5', detail: '', toolIds: ['pick5'], sequenceOnly: true },
    );
    const seq = project.controls.find(c => c.id === 'seq-pick5');
    seq.toolIds = ['pick5'];
    seq.chain = [
      { id: 's-p1', kind: 'control', refId: 'btn-draw', label: 'Pick Five · Draw topic', timing: { mode: 'immediate' } },
      { id: 's-p2', kind: 'control', refId: 'btn-draw', label: 'Pick Five · Hide topic', timing: { mode: 'immediate' } },
    ];
    return project;
  }
  // The QuestionCards render gate, as components/QuestionCards.tsx
  // filters it: a tool renders only when it is enabled, in the
  // overlay build, and a card-rendering type.
  function rendersOnOverlay(project, toolId) {
    return project.gameTools.some(t => t.id === toolId && t.enabled && t.inOverlayBuild && (t.type === 'question-card' || t.type === 'random-picker'));
  }
  // (i) The gate opens for every draw target with a valid pool —
  // and stays shut for a dashboard-only picker and a disabled one.
  {
    const broken = renderGateProject();
    assert.equal(rendersOnOverlay(broken, 'pick5'), false, 'before the heal the Pick Five picker fails the render gate');
    assert.equal(rendersOnOverlay(broken, 'wyr-1'), false, 'before the heal the Would You Rather picker fails the render gate');
    assert.equal(rendersOnOverlay(broken, 'trivia-1'), false, 'before the heal the Trivia card fails the render gate');
    const healed = healProjectDocument(broken);
    assert.equal(healed.gameTools.find(t => t.id === 'pick5').inOverlayBuild, true, 'the heal puts the Pick Five picker in the overlay build');
    assert.equal(healed.gameTools.find(t => t.id === 'wyr-1').inOverlayBuild, true, 'the heal puts the Would You Rather picker in the overlay build');
    assert.equal(healed.gameTools.find(t => t.id === 'trivia-1').inOverlayBuild, true, 'the heal puts the Trivia card in the overlay build');
    assert.equal(healed.gameTools.find(t => t.id === 'pick5').name, 'Pick Five Challenge Draw', 'the picker is not renamed by the gate repair');
    assert.equal(rendersOnOverlay(healed, 'pick5'), true, 'after the heal the Pick Five picker passes the render gate');
    assert.equal(rendersOnOverlay(healed, 'wyr-1'), true, 'after the heal the Would You Rather picker passes the render gate');
    assert.equal(rendersOnOverlay(healed, 'trivia-1'), true, 'after the heal the Trivia card passes the render gate');
    assert.equal(healed.gameTools.find(t => t.id === 'bonus-pick').inOverlayBuild, false, 'a dashboard-only picker is left out of the overlay build');
    assert.equal(healed.gameTools.find(t => t.id === 'pick5-off').inOverlayBuild, false, 'a disabled picker is left out of the overlay build');
    assert.equal(healProjectDocument(healed), healed, 'healing the healed gate returns the same reference');
  }
  // (ii) A picker with no valid pool stays shut: a list that is
  // disabled, and an image pool with no matching assets.
  {
    const noList = renderGateProject();
    noList.gameTools.find(t => t.id === 'list-p5').enabled = false;
    const healedList = healProjectDocument(noList);
    assert.equal(healedList.gameTools.find(t => t.id === 'pick5').inOverlayBuild, false, 'a Pick Five picker whose card list is disabled stays out of the overlay build');
    assert.equal(healedList.gameTools.find(t => t.id === 'wyr-1').inOverlayBuild, true, 'the Would You Rather picker still heals when only the Pick Five pool is broken');
    const noImages = renderGateProject();
    noImages.assetPools = [{ id: 'pool-wyr', name: 'Would You Rather images', assetKeys: ['gone.png'] }];
    const healedImages = healProjectDocument(noImages);
    assert.equal(healedImages.gameTools.find(t => t.id === 'wyr-1').inOverlayBuild, false, 'a Would You Rather picker whose image pool resolves nothing stays out of the overlay build');
    assert.equal(healedImages.gameTools.find(t => t.id === 'pick5').inOverlayBuild, true, 'the Pick Five picker still heals when only the image pool is broken');
  }
  // (iii) The published snapshot is repaired too: the live game
  // renders the snapshot, so a gate left shut there would still
  // show nothing.
  {
    const broken = renderGateProject();
    broken.publishedSnapshot = JSON.parse(JSON.stringify(broken));
    const healed = healProjectDocument(broken);
    assert.equal(healed.publishedSnapshot.gameTools.find(t => t.id === 'pick5').inOverlayBuild, true, 'the snapshot Pick Five picker is in the overlay build too');
    assert.equal(healed.publishedSnapshot.gameTools.find(t => t.id === 'wyr-1').inOverlayBuild, true, 'the snapshot Would You Rather picker is in the overlay build too');
    assert.equal(healed.publishedSnapshot.gameTools.find(t => t.id === 'bonus-pick').inOverlayBuild, false, 'the snapshot dashboard-only picker stays out');
  }
  // (iv) End to end: the wheel stages a topic, press 1 shows it
  // on the black card with the timer still — and this time the
  // picker passes the render gate, so the overlay would show it.
  {
    const { cardTransition, freshCardState, cardPhase, isAnyCardShowing } = load('lib/question-cards.ts');
    const { timerAction, timerTransition } = load('lib/timer-controls.ts');
    const { sequenceNextIndex } = load('lib/sequences.ts');
    const broken = renderGateProject();
    const healed = healProjectDocument(broken);
    const fixed = healed.controls.find(c => c.id === 'seq-pick5');
    const picker = healed.gameTools.find(t => t.id === 'pick5');
    const now = Date.now();
    let state = cardTransition(healed, picker, freshCardState(), 'draw-private', now, () => 0);
    assert.equal(state.question.question, 'Name five common fruits', 'the wheel draw stages the first unused topic');
    assert.equal(cardPhase(healed, picker, state, now), 'hidden', 'the staged topic is hidden until the button calls it');
    const progress = {};
    const timerStates = {};
    function press() {
      const steps = sequenceControls(healed, fixed);
      const index = sequenceNextIndex(healed, fixed, progress);
      const step = steps[index % steps.length];
      progress[fixed.id] = { signature: JSON.stringify([healed.id, fixed.id, steps.map(s => s.control.action)]), next: (index + 1) % steps.length };
      const parsed = timerAction(step.control.action || '');
      if (parsed) timerStates[parsed.toolId] = timerTransition(timerStates[parsed.toolId], parsed.operation, parsed.seconds ?? 30, Date.now(), parsed.target);
      return step.control.action;
    }
    assert.equal(press(), 'cards.toggle.pick5', 'Pick Five press 1 fires only the card toggle');
    state = cardTransition(healed, picker, state, 'toggle', now);
    assert.equal(cardPhase(healed, picker, state, now), 'question', 'press 1 shows the staged topic on the card');
    assert.equal(isAnyCardShowing(healed, { pick5: state }, now), true, 'the card counts as showing after press 1');
    assert.equal(rendersOnOverlay(healed, 'pick5'), true, 'the picker passes the render gate after press 1 — the overlay would show the card');
    assert.equal((timerStates['timer-p5'] || { running: false }).running, false, 'the timer is still after press 1 — only the Start/Pause Timer button may start it');
    assert.equal(press(), 'cards.toggle.pick5', 'Pick Five press 2 fires only the card toggle');
    state = cardTransition(healed, picker, state, 'toggle', now);
    assert.equal(cardPhase(healed, picker, state, now), 'hidden', 'press 2 hides the card');
  }
  console.log('PASS: the draw-target render gate heals Pick Five, Would You Rather and Trivia into the overlay build (and the published snapshot), leaves a disabled, dashboard-only or pool-less picker alone, and the wheel draw → press 1 shows the staged topic with the timer still and the picker passing the render gate.');
}

// ---------------------------------------------------------------------------
// Pick Five topics as individual black cards (Jessica, 2026-12-21
// 05:19 and 06:25 CST): the 298 topics sit in the pool as one single
// list of plain words ({id, text, design:{}}), never separated into
// their own individual cards — so the overlay shows the "Pick Five
// Challenge Draw" box pulling the ENTIRE list at once, and the drawn
// topic never lands on a card of its own. Her locked spec: each
// topic exists in its pool already written out on its own black
// background card, and the randomly drawn topic lands on the
// question card just like the Trivia question. The heal stamps the
// black-card design (backgroundColor black, textColor white) into
// every entry of the Pick Five list, so each topic IS its own black
// card in the data — and the draw carries that design onto the
// rendered card (QuestionCards merges the picked entry's design
// over the picker tool's design, keeping the frame backgroundKey).
// ---------------------------------------------------------------------------
{
  function separateCardsProject() {
    const project = yippeeProject();
    const picker = project.gameTools.find(t => t.id === 'pick5');
    picker.name = 'Pick Five Challenge Draw';
    picker.config = { source: 'cards', listId: 'list-p5', triggerOnly: true };
    project.gameTools.push(
      { id: 'list-p5', type: 'card-list', name: 'Pick Five Challenges', enabled: true, inToolbox: true, config: { cards: [
        { id: 'p5-1', text: 'Name five common fruits', design: {} },
        { id: 'p5-2', text: 'Name five animals that live in the ocean', design: { fontSize: 60 } },
        { id: 'p5-3', text: 'Name five colors of the rainbow', design: { backgroundColor: '#ff0000', textColor: '#ffff00' } },
        { id: 'p5-4', text: 'Name five US states', design: { backgroundColor: '#000000', textColor: '#ffffff' } },
      ] } },
    );
    return project;
  }
  function entryDesigns(project) {
    return project.gameTools.find(t => t.id === 'list-p5').config.cards.map(c => ({ id: c.id, text: c.text, design: c.design }));
  }
  // (i) Every entry is stamped its own black card: black background,
  // white text, id and text preserved — and nothing else about the
  // entry is touched.
  {
    const plain = separateCardsProject();
    assert.deepEqual(entryDesigns(plain)[0].design, {}, 'the first entry starts as a plain word with an empty design');
    const healed = healProjectDocument(plain);
    const stamped = entryDesigns(healed);
    assert.equal(stamped.length, 4, 'no entry is added or dropped by the stamp');
    for (const entry of stamped) {
      assert.equal(entry.design.backgroundColor, '#000000', `entry ${entry.id} is on a black card`);
      assert.equal(entry.design.textColor, '#ffffff', `entry ${entry.id} is white text on its black card`);
      assert(entry.text.length > 0, `entry ${entry.id} keeps its topic`);
    }
    assert.equal(stamped[0].text, 'Name five common fruits', 'the first topic is unchanged by the stamp');
    assert.equal(stamped[1].design.fontSize, 60, 'an entry keeps its own font size alongside the black-card design');
    assert.equal(stamped[3].design.backgroundColor, '#000000', 'an entry already on a black card stays on it');
    assert.equal(healProjectDocument(healed), healed, 'healing the stamped list returns the same reference');
  }
  // (ii) The published snapshot is stamped too: the live game
  // renders the snapshot, so plain-word entries there would still
  // draw a frameless fallback card.
  {
    const plain = separateCardsProject();
    plain.publishedSnapshot = JSON.parse(JSON.stringify(plain));
    const healed = healProjectDocument(plain);
    assert(healed.publishedSnapshot.gameTools.find(t => t.id === 'list-p5').config.cards.every(c => c.design.backgroundColor === '#000000' && c.design.textColor === '#ffffff'), 'every snapshot entry is stamped its own black card too');
  }
  // (iii) Fail-closed: a picker with no list, and a list that is
  // disabled, are left alone — the heal never invents a pool.
  {
    const noList = separateCardsProject();
    noList.gameTools.find(t => t.id === 'pick5').config.listId = 'list-gone';
    const healedNoList = healProjectDocument(noList);
    assert.equal(healedNoList.gameTools.find(t => t.id === 'list-p5').config.cards[0].design.backgroundColor, undefined, 'a picker pointing at no list leaves the list unstamped');
    const offList = separateCardsProject();
    offList.gameTools.find(t => t.id === 'list-p5').enabled = false;
    const healedOff = healProjectDocument(offList);
    assert.equal(healedOff.gameTools.find(t => t.id === 'list-p5').config.cards[0].design.backgroundColor, undefined, 'a disabled list is left unstamped');
  }
  // (iv) End to end: the wheel stages a topic and the drawn card
  // carries the black-card design — white text on its own black
  // card, not the #101827 fallback — and the picker still passes
  // the render gate, so the overlay shows it.
  {
    const { cardTransition, freshCardState, cardPhase } = load('lib/question-cards.ts');
    const plain = separateCardsProject();
    const healed = healProjectDocument(plain);
    const picker = healed.gameTools.find(t => t.id === 'pick5');
    const now = Date.now();
    const state = cardTransition(healed, picker, freshCardState(), 'draw-private', now, () => 0);
    assert.equal(state.question.question, 'Name five common fruits', 'the wheel draw stages the first unused topic');
    assert.equal(state.selectedDesign.backgroundColor, '#000000', 'the staged topic carries a black card background');
    assert.equal(state.selectedDesign.textColor, '#ffffff', 'the staged topic carries white text on its black card');
    const shown = cardTransition(healed, picker, state, 'toggle', now);
    assert.equal(cardPhase(healed, picker, shown, now), 'question', 'press 1 shows the staged topic on the card');
    assert.equal(healed.gameTools.find(t => t.id === 'pick5').inOverlayBuild, true, 'the picker still passes the render gate after the stamp');
  }
  // (v) Trivia is untouched: the stamp only ever writes the Pick
  // Five list — the Trivia pool keeps its plain entries exactly.
  {
    const plain = separateCardsProject();
    const before = JSON.stringify(plain.gameTools.find(t => t.id === 'pool-1').config.questions);
    const healed = healProjectDocument(plain);
    assert.equal(JSON.stringify(healed.gameTools.find(t => t.id === 'pool-1').config.questions), before, 'the Trivia pool is byte-identical after the heal');
  }
  console.log('PASS: the heal stamps every Pick Five entry its own black card (black background, white text, id and text preserved, snapshot included), leaves a list-less or disabled picker alone, the drawn card carries the black-card design, and Trivia is untouched.');
}

// ---------------------------------------------------------------------------
// Wheel cycle seed (Jessica, 2026-12-20 06:52 CST): press 1 the wheel
// APPEARS on the overlay, press 2 it SPINS, press 3 it HIDES. The
// live test stopped at the Wheel button — one press ran all 3 steps
// in mode "all", so the wheel was added then removed before the
// overlay ever rendered it. The wheel is the entry point for the
// whole game: it spins and draws the task from the category's pool
// behind the scenes, then the host presses that category's button
// to put the drawn task on the overlay — so until the wheel works,
// Trivia and Pick Five cannot be tested at all. The seed forces the
// canonical 3-step per-press shape, mirroring the Pick Five seed.
// ---------------------------------------------------------------------------
{
  const broken = yippeeProject();
  const wheel = broken.controls.find(c => c.id === 'seq-wheel');
  wheel.sequenceMode = 'all';
  delete wheel.toolIds;
  // A 4th highlight step from the older press-3 spec: the seed
  // rewrites to the locked 3-step shape, it does not keep the extra.
  wheel.chain.push({ id: 's-w4', kind: 'control', refId: 'gone-10', label: 'highlight: Highlight chosen task', timing: { mode: 'immediate' } });
  const healed = healProjectDocument(broken);
  const seq = healed.controls.find(c => c.id === 'seq-wheel');
  assert.equal(seq.sequenceMode, 'per-press', 'a Wheel cycle left at mode "all" is healed to per-press');
  assert.deepEqual([...seq.toolIds], ['wheel-1'], 'the healed Wheel cycle points at the wheel tool');
  assert.equal(seq.chain.length, 3, 'the healed Wheel cycle is the locked 3-step shape — the 4th highlight step is gone');
  const steps = sequenceControls(healed, seq);
  assert.equal(steps[0].control.action, 'tool.wheel-1', 'Wheel press 1 fires the primary button');
  assert.equal(steps[1].control.action, 'tool.wheel-1', 'Wheel press 2 fires the same primary button');
  assert.equal(steps[0].control.id, steps[1].control.id, 'the show and spin steps share the one primary button');
  assert.equal(steps[2].control.action, 'result.hide.' + steps[0].control.id, 'Wheel press 3 hides the wheel off the primary button');
  assert.equal(controlConnectionError(healed, seq), null, 'the healed Wheel cycle passes the publishing check');
  // A missing Wheel sequence is minted, and a second heal changes nothing.
  const noSeq = yippeeProject();
  noSeq.controls = noSeq.controls.filter(c => c.id !== 'seq-wheel');
  const minted = healProjectDocument(noSeq);
  const fresh = minted.controls.find(c => c.action === 'sequence' && c.label === 'Wheel');
  assert.ok(fresh, 'a missing Wheel sequence is minted');
  assert.equal(fresh.sequenceMode, 'per-press', 'the minted Wheel sequence is per-press');
  assert.deepEqual([...sequenceControls(minted, fresh).map(s => s.control.action)], ['tool.wheel-1', 'tool.wheel-1', 'result.hide.' + sequenceControls(minted, fresh)[0].control.id], 'the minted Wheel sequence is show, spin, hide on the one primary button');
  assert.equal(healProjectDocument(healed), healed, 'healing a healed Wheel cycle returns the same reference');
  console.log('PASS: the Wheel cycle seed forces per-press 3-step (show, spin, hide) on the one shared primary button, drops a 4th highlight step, mints a missing cycle, and is idempotent.');
}

// ---------------------------------------------------------------------------
// Would You Rather cycle seed (Jessica, 2026-12-20 07:11 CST): until
// the wheel works, Would You Rather is the ONLY task that can be
// tested at all, because the host can pick a specific picture with
// the chooser, which stages it in place of the random draw — so the
// WYR button must work on its own. Press 1 shows the drawn or
// chosen picture on the overlay; press 2 hides it. The generic
// repair could never resolve the WYR sequence by name (the picker
// is "W U Rather Draw", the tile is "Would You Rather"), so the
// seed forces the canonical 2-step per-press shape on the shared
// toggle, mirroring the Pick Five seed.
// ---------------------------------------------------------------------------
{
  const wyrProject = () => ({
    ...yippeeProject(),
    gameTools: [
      ...yippeeProject().gameTools,
      { id: 'wyr-1', type: 'random-picker', name: 'W U Rather Draw', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'images' } },
    ],
    controls: [
      ...yippeeProject().controls,
      { id: 'seq-wyr', label: 'Would You Rather', action: 'sequence', detail: 'Each press runs the next action; repeats after the last.', buttonMode: 'chain', sequenceMode: 'all', chain: [
        { id: 's-y1', kind: 'control', refId: 'gone-11', label: 'Would You Rather · Draw image', timing: { mode: 'immediate' } },
        { id: 's-y2', kind: 'control', refId: 'gone-12', label: 'Would You Rather · Hide image', timing: { mode: 'immediate' } },
      ]},
    ],
  });
  const broken = wyrProject();
  const healed = healProjectDocument(broken);
  const seq = healed.controls.find(c => c.id === 'seq-wyr');
  assert.equal(seq.sequenceMode, 'per-press', 'a Would You Rather cycle left at mode "all" is healed to per-press');
  assert.deepEqual([...seq.toolIds], ['wyr-1'], 'the healed Would You Rather cycle points at the image picker');
  const steps = sequenceControls(healed, seq);
  assert.deepEqual([...steps.map(s => s.control.action)], ['cards.toggle.wyr-1', 'cards.toggle.wyr-1'], 'both Would You Rather steps share the one toggle');
  assert.equal(steps[0].control.id, steps[1].control.id, 'the draw and hide steps point at the same toggle button');
  assert.equal(controlConnectionError(healed, seq), null, 'the healed Would You Rather cycle passes the publishing check');
  // A missing Would You Rather sequence is minted, and a second heal changes nothing.
  const noSeq = wyrProject();
  noSeq.controls = noSeq.controls.filter(c => c.id !== 'seq-wyr');
  const minted = healProjectDocument(noSeq);
  const fresh = minted.controls.find(c => c.action === 'sequence' && c.label === 'Would You Rather');
  assert.ok(fresh, 'a missing Would You Rather sequence is minted');
  assert.equal(fresh.sequenceMode, 'per-press', 'the minted Would You Rather sequence is per-press');
  assert.deepEqual([...sequenceControls(minted, fresh).map(s => s.control.action)], ['cards.toggle.wyr-1', 'cards.toggle.wyr-1'], 'the minted Would You Rather sequence shares the one toggle');
  assert.equal(healProjectDocument(healed), healed, 'healing a healed Would You Rather cycle returns the same reference');
  console.log('PASS: the Would You Rather cycle seed forces per-press with both steps on the one shared toggle, mints a missing cycle, and is idempotent.');
}

// ---------------------------------------------------------------------------
// Clip Card cycle seed (Jessica, 2026-12-20): the Clip Card button
// is a 2-press sequence — display the staged card (and play it,
// the clip starts the moment the card appears) → hide it — and NO
// code enforced its shape, so a mode of "all" would show+hide in one
// press and nothing would appear. Its live press behavior has never
// been tested (no test run has reached Step 4 Clip Card yet). The seed
// forces per-press AND rewrites the chain to the canonical clip-card
// steps. The old seed deliberately preserved the chain on the
// assumption that "the steps' existing targets are the live wiring"
// — on 2026-12-20 15:56–15:57 CST Jessica reported the staged clip
// card never reached the overlay because the live chain pointed at the
// Yippee drop video's play/stop controls, so pressing the button
// replayed the drop video. Preserving a wrong chain is the bug, not
// the fix: the healed chain points at hidden controls carrying the
// youtube.clip.display / hide actions, which the dashboards translate
// into the YouTube display/hide command for the live card state.
// Anchoring the sequence to the youtube tool would break the button,
// because both dashboards intercept a control whose toolIds include an
// enabled youtube tool. A missing Clip Card sequence is NOT minted —
// invented steps could point at nothing the host staged. A third step
// used to play the displayed card; the 2026-12-20 17:35 deploy
// re-check found press 2 starting playback instead of hiding the card,
// which is not the spec (Jessica, 2026-12-20 16:03 CST) — so display
// now plays, and there is no play step.
// ---------------------------------------------------------------------------
{
  const clipProject = () => ({
    ...yippeeProject(),
    gameTools: [
      ...yippeeProject().gameTools,
      { id: 'youtube-1', type: 'youtube', name: 'YouTube', enabled: true, inToolbox: true, inOverlayBuild: true, config: {} },
    ],
    controls: [
      ...yippeeProject().controls,
      { id: 'btn-show-clip', label: 'Clip Card · Show paused', action: 'cards.show.youtube-1', detail: '', sequenceOnly: true },
      { id: 'btn-play-clip', label: 'Clip Card · Play clip', action: 'cards.reveal.youtube-1', detail: '', sequenceOnly: true },
      { id: 'btn-hide-clip', label: 'Clip Card · Hide clip', action: 'cards.clear.youtube-1', detail: '', sequenceOnly: true },
      { id: 'btn-clip', label: 'Clip Card', action: 'sequence', detail: 'Press 1 shows and plays the clip; press 2 hides it.', buttonMode: 'chain', sequenceMode: 'all', toolIds: [], chain: [
        { id: 's-c1', kind: 'control', refId: 'btn-show-clip', label: 'Clip Card · Show paused', timing: { mode: 'immediate' } },
        { id: 's-c2', kind: 'control', refId: 'btn-play-clip', label: 'Clip Card · Play clip', timing: { mode: 'immediate' } },
        { id: 's-c3', kind: 'control', refId: 'btn-hide-clip', label: 'Clip Card · Hide clip', timing: { mode: 'immediate' } },
      ]},
    ],
  });
  const broken = clipProject();
  const healed = healProjectDocument(broken);
  const seq = healed.controls.find(c => c.id === 'btn-clip');
  assert.equal(seq.sequenceMode, 'per-press', 'a Clip Card cycle left at mode "all" is healed to per-press');
  assert.deepEqual([...(seq.toolIds || [])], [], 'the healed Clip Card cycle is NOT anchored to the youtube tool — its toolIds stay empty');
  // The old placeholder steps (cards.show/reveal/clear on the youtube
  // tool — actions that never displayed a clip card) are replaced by
  // the canonical display → play → hide steps.
  const steps = sequenceControls(healed, seq);
  assert.deepEqual([...steps.map(s => s.control.action)], ['youtube.clip.display', 'youtube.clip.hide'], 'the healed Clip Card chain is display → hide, in order');
  assert.equal((seq.chain || []).length, 2, 'the healed Clip Card chain has two steps');
  assert(!(seq.chain || []).some(s => s.refId === 'btn-show-clip' || s.refId === 'btn-play-clip' || s.refId === 'btn-hide-clip'), 'no healed Clip Card step points at the old placeholder controls any more');
  assert(steps.every(s => s.control.sequenceOnly), 'the Clip Card step controls are hidden from the dashboard remote');
  assert.equal(controlConnectionError(healed, seq), null, 'the healed Clip Card cycle passes the publishing check');
  assert.equal(healProjectDocument(healed), healed, 'healing a healed Clip Card cycle returns the same reference');
  // A missing Clip Card sequence is NOT minted — invented steps
  // could point at nothing that displays the clip.
  const noSeq = clipProject();
  noSeq.controls = noSeq.controls.filter(c => c.id !== 'btn-clip');
  const unminted = healProjectDocument(noSeq);
  assert.ok(!unminted.controls.some(c => c.action === 'sequence' && c.label === 'Clip Card'), 'no Clip Card sequence is minted when none exists');
  console.log('PASS: the Clip Card cycle seed forces per-press and rewrites the chain to the canonical display/hide steps, mints nothing, and is idempotent.');
}

// ---------------------------------------------------------------------------
// Remove smoothent1's three extra buttons (Jessica, 2026-12-18): he
// went into his Yippee Ki Yay page while the fixes were landing and
// added "Yippee Ki Yay Frame", "Hide yippee-ki-yay-youtube-frame.png"
// and "Remove Pick Five Card", which broke what had just been fixed.
// Two of them are wrong on their face — a frame is an ITEM, not a
// button (Jessica, 2026-12-18 16:03 CST: "the frames are things
// theirselves they don't get buttons they are items buttons control
// what items do"). The frame IS the card; it just exists, and
// buttons control what it does. Matched by EXACT label only, so the
// locked "Clip Card" clip button, the ONE timer button and the
// immunity controls are never touched.
// ---------------------------------------------------------------------------
{
  const extraButtonsProject = () => ({
    ...yippeeProject(),
    controls: [
      ...yippeeProject().controls,
      { id: 'btn-frame', label: 'Yippee Ki Yay Frame', action: 'tool.frame-1', detail: 'Show the frame.' },
      { id: 'btn-hide-frame', label: 'Hide yippee-ki-yay-youtube-frame.png', action: 'result.hide.btn-frame', detail: 'Hide the frame.' },
      { id: 'btn-remove-pick5', label: 'Remove Pick Five Card', action: 'cards.clear.pick5', detail: 'Remove the Pick Five card.' },
      { id: 'btn-clip', label: 'Yippee Ki Yay', action: 'sequence', detail: 'Press 1 plays the clip; press 2 removes it.', buttonMode: 'chain', sequenceMode: 'per-press', chain: [
        { id: 's-c1', kind: 'control', refId: 'btn-pick5-toggle', label: 'Yippee Ki Yay · Play clip', timing: { mode: 'immediate' } },
        { id: 's-c2', kind: 'control', refId: 'btn-pick5-toggle', label: 'Yippee Ki Yay · Remove clip', timing: { mode: 'immediate' } },
      ]},
      { id: 'btn-show-timer', label: 'Show/Hide Timer', action: 'timer.show.timer-1', detail: 'Show or hide the timer.' },
      { id: 'btn-start-timer', label: 'Start/Stop Timer', action: 'timer.toggle.timer-1', detail: 'Start the countdown or pause it.' },
      { id: 'btn-immunity', label: 'Use Immunity', action: 'scoreboard.immunity.team-1', detail: 'Use one immunity.' },
      { id: 'btn-pick5-toggle', label: 'Pick Five · Draw / hide', action: 'cards.toggle.pick5', detail: 'Draw a Pick Five card; press again to hide it.' },
    ],
  });
  // The Pick Five cycle's hide step points at the extra "Remove Pick
  // Five Card" button — the repair must re-point it to the locked
  // toggle once the extra button is gone, not leave it dangling.
  const withPick5PointingAtExtra = extraButtonsProject();
  withPick5PointingAtExtra.controls.find(c => c.id === 'seq-pick5').chain[1].refId = 'btn-remove-pick5';
  const withSnapshot = { ...withPick5PointingAtExtra, publishedSnapshot: extraButtonsProject() };
  withSnapshot.publishedSnapshot.controls.find(c => c.id === 'seq-pick5').chain[1].refId = 'btn-remove-pick5';
  const healed = healProjectDocument(withSnapshot);
  const labels = healed.controls.map(c => c.label);
  assert.ok(!labels.includes('Yippee Ki Yay Frame'), 'the "Yippee Ki Yay Frame" button is removed from the document');
  assert.ok(!labels.includes('Hide yippee-ki-yay-youtube-frame.png'), 'the "Hide yippee-ki-yay-youtube-frame.png" button is removed from the document');
  assert.ok(!labels.includes('Remove Pick Five Card'), 'the "Remove Pick Five Card" button is removed from the document');
  const snapshotLabels = healed.publishedSnapshot.controls.map(c => c.label);
  assert.ok(!snapshotLabels.includes('Yippee Ki Yay Frame'), 'the frame button is removed from the published snapshot too');
  assert.ok(!snapshotLabels.includes('Hide yippee-ki-yay-youtube-frame.png'), 'the hide-frame button is removed from the published snapshot too');
  assert.ok(!snapshotLabels.includes('Remove Pick Five Card'), 'the remove-Pick-Five button is removed from the published snapshot too');
  // The locked buttons survive — the clip button (renamed "Clip
  // Card", Jessica 2026-12-18 23:23 CST, so nobody mistakes the
  // project's name for the card's button), the ONE timer button
  // (Jessica, 2026-12-18: Show/Hide Timer is gone, the single
  // start/pause button is "Start / Pause Timer") and the immunity
  // control are NOT the extra buttons, even though their names
  // overlap ("Clip Card" is not "Yippee Ki Yay Frame").
  assert.ok(!labels.includes('Show/Hide Timer'), 'the "Show/Hide Timer" button is gone — the card shows and hides the timer itself');
  assert.ok(!snapshotLabels.includes('Show/Hide Timer'), 'the "Show/Hide Timer" button is gone from the snapshot too');
  assert.ok(!labels.includes('Yippee Ki Yay'), 'the old "Yippee Ki Yay" label is gone — the clip button is now "Clip Card"');
  assert.ok(!snapshotLabels.includes('Yippee Ki Yay'), 'the old "Yippee Ki Yay" label is gone from the snapshot too');
  for (const label of ['Clip Card', 'Start / Pause Timer', 'Use Immunity', 'Trivia', 'Pick Five', 'Wheel']) {
    assert.ok(labels.includes(label), `the locked "${label}" button survives the removal`);
    assert.ok(snapshotLabels.includes(label), `the locked "${label}" button survives in the snapshot`);
  }
  // The Pick Five cycle still works: its hide step was re-pointed
  // from the removed button to the locked toggle.
  const pick5 = healed.controls.find(c => c.id === 'seq-pick5');
  assert.deepEqual([...sequenceControls(healed, pick5).map(s => s.control.action)], ['cards.toggle.pick5', 'cards.toggle.pick5'], 'the Pick Five hide step is re-pointed to the locked toggle');
  assert.equal(controlConnectionError(healed, pick5), null, 'the Pick Five cycle passes the publishing check after the removal');
  assert.equal(controlConnectionError(healed.publishedSnapshot, healed.publishedSnapshot.controls.find(c => c.id === 'seq-pick5')), null, 'the Pick Five cycle passes in the snapshot too');
  // Idempotent: healing the healed project changes nothing.
  assert.equal(healProjectDocument(healed), healed, 'healing a healed project returns the same reference');
  // Any other project keeps a button with the same label — the
  // removal is Yippee-only, never site-wide.
  const other = { id: 'project-other', name: 'Other', slug: 'other', kind: 'gameshow', assets: [], gameTools: [], controls: [{ id: 'btn-frame', label: 'Yippee Ki Yay Frame', action: 'tool.frame-1', detail: '' }] };
  assert.equal(healProjectDocument(other), other, 'a non-Yippee project with the same label is returned unchanged');
  console.log('PASS: the three extra buttons smoothent1 added are removed from the document and the snapshot (exact label match only), the locked buttons survive, and a Pick Five step that pointed at the removed button is re-pointed to the locked toggle.');
}

// ---------------------------------------------------------------------------
// Rename the YouTube Clip Card's dashboard button (Jessica,
// 2026-12-18 23:23 CST): the card's one permanent control button
// was labeled "Yippee Ki Yay" — the project's name, not the card's
// — so nobody could tell which button runs the clip card. It is now
// "Clip Card", the card's own name, so there is no confusion. Only
// the visible label changes: the button keeps its id, its sequence
// action, its press cycle, its detail and its chain steps, and it
// stays tied to the card id, never to one video. The "YouTube"
// button (which only opens YouTube search) is never touched, and
// neither is "Yippee Ki Yay Frame" — that label belongs to one of
// smoothent1's extra buttons, which the removal above takes out.
// The label lives in the project document, not in code, so the
// rename happens in the heal, on the document AND its published
// snapshot.
// ---------------------------------------------------------------------------
{
  const clipButtonProject = () => ({
    ...yippeeProject(),
    controls: [
      ...yippeeProject().controls,
      { id: 'btn-youtube', label: 'YouTube', action: 'tool.youtube-1', detail: 'Open private YouTube search.' },
      { id: 'btn-frame', label: 'Yippee Ki Yay Frame', action: 'tool.frame-1', detail: 'Show the frame.' },
      { id: 'btn-pick5-toggle', label: 'Pick Five · Draw / hide', action: 'cards.toggle.pick5', detail: 'Draw a Pick Five card; press again to hide it.' },
      { id: 'btn-clip', label: 'Yippee Ki Yay', action: 'sequence', detail: 'Press 1 plays the clip; press 2 removes it.', buttonMode: 'chain', sequenceMode: 'per-press', chain: [
        { id: 's-c1', kind: 'control', refId: 'btn-pick5-toggle', label: 'Yippee Ki Yay · Play clip', timing: { mode: 'immediate' } },
        { id: 's-c2', kind: 'control', refId: 'btn-pick5-toggle', label: 'Yippee Ki Yay · Remove clip', timing: { mode: 'immediate' } },
      ]},
      { id: 'btn-hidden-clip', label: 'Yippee Ki Yay', action: 'sequence', detail: 'A hidden step target, not a dashboard button.', buttonMode: 'chain', sequenceMode: 'per-press', sequenceOnly: true, chain: [] },
    ],
  });
  const withSnapshot = { ...clipButtonProject(), publishedSnapshot: clipButtonProject() };
  const healed = healProjectDocument(withSnapshot);
  const clip = healed.controls.find(c => c.id === 'btn-clip');
  assert.equal(clip.label, 'Clip Card', 'the clip button is renamed "Clip Card" on the document');
  const snapshotClip = healed.publishedSnapshot.controls.find(c => c.id === 'btn-clip');
  assert.equal(snapshotClip.label, 'Clip Card', 'the clip button is renamed "Clip Card" on the published snapshot too');
  const labels = healed.controls.map(c => c.label);
  const visibleLabels = healed.controls.filter(c => !c.sequenceOnly).map(c => c.label);
  assert.ok(!visibleLabels.includes('Yippee Ki Yay'), 'no visible dashboard button is still labeled "Yippee Ki Yay"');
  assert.ok(!healed.publishedSnapshot.controls.filter(c => !c.sequenceOnly).map(c => c.label).includes('Yippee Ki Yay'), 'no snapshot button is still labeled "Yippee Ki Yay" either');
  // Only the visible label changed: the button keeps its id, its
  // sequence action, its press cycle, its detail and its chain.
  assert.equal(clip.id, 'btn-clip', 'the renamed button keeps its id');
  assert.equal(clip.action, 'sequence', 'the renamed button keeps its sequence action');
  assert.equal(clip.buttonMode, 'chain', 'the renamed button keeps its chain mode');
  assert.equal(clip.sequenceMode, 'per-press', 'the renamed button keeps its per-press mode');
  assert.equal(clip.detail, 'Press 1 plays the clip; press 2 removes it.', 'the renamed button keeps its detail');
  assert.deepEqual(clip.chain, clipButtonProject().controls.find(c => c.id === 'btn-clip').chain, 'the renamed button keeps its chain steps untouched');
  // Nothing else is renamed: the "YouTube" button (search only),
  // the other locked buttons and the project name are untouched,
  // and a hidden step target sharing the old label is left alone.
  assert.equal(healed.controls.find(c => c.id === 'btn-youtube').label, 'YouTube', 'the "YouTube" button is never renamed');
  assert.equal(healed.name, 'Yippee Ki Yay', 'the project name is untouched — only the button label changes');
  assert.equal(healed.controls.find(c => c.id === 'btn-hidden-clip').label, 'Yippee Ki Yay', 'a hidden sequenceOnly control sharing the old label is left alone');
  assert.ok(!labels.includes('Yippee Ki Yay Frame'), 'the extra "Yippee Ki Yay Frame" button is still removed, not renamed');
  // Idempotent: healing the healed project changes nothing.
  assert.equal(healProjectDocument(healed), healed, 'healing a healed project returns the same reference');
  // Any other project keeps a button with the same label — the
  // rename is Yippee-only, never site-wide.
  const other = { id: 'project-other', name: 'Other', slug: 'other', kind: 'gameshow', assets: [], gameTools: [], controls: [{ id: 'btn-clip', label: 'Yippee Ki Yay', action: 'sequence', detail: '', buttonMode: 'chain', sequenceMode: 'per-press', chain: [] }] };
  assert.equal(healProjectDocument(other), other, 'a non-Yippee project with the same label is returned unchanged');
  console.log('PASS: the YouTube Clip Card button is renamed "Yippee Ki Yay" to "Clip Card" on the document and the snapshot — id, action, cycle, detail and chain untouched, "YouTube" untouched, other projects untouched.');
}

// ---------------------------------------------------------------------------
// The Yippee timer buttons (Jessica, 2026-12-18 16:05–16:10 CST):
// ONE timer button, start/pause only — the separate Show/Hide
// Timer button comes out (the card shows and hides the timer
// itself), and five hidden value buttons (5/10/15/20/30) are
// minted for the dashboard picker.
// ---------------------------------------------------------------------------
{
  const timerProject = () => ({
    ...yippeeProject(),
    gameTools: [
      ...yippeeProject().gameTools,
      { id: 'timer-1', type: 'countdown', name: 'Pick Five Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 20 } },
    ],
    controls: [
      ...yippeeProject().controls,
      { id: 'btn-show-timer', label: 'Show/Hide Timer', action: 'timer.show.timer-1', detail: 'Show or hide the timer.' },
      { id: 'btn-hide-timer', label: 'Hide Timer', action: 'timer.hide.timer-1', detail: 'Hide the timer.' },
      { id: 'btn-start-timer', label: 'Start/Stop Timer', action: 'timer.toggle.timer-1', detail: 'Start the countdown or pause it.' },
      { id: 'btn-start-timer-dup', label: 'Start/Stop Timer', action: 'timer.toggle.timer-1', detail: 'A duplicate start button.' },
      { id: 'btn-show-internal', label: 'Internal show', action: 'timer.show.timer-1', detail: 'A sequence step target.', sequenceOnly: true },
    ],
  });
  const withSnapshot = { ...timerProject(), publishedSnapshot: timerProject() };
  const healed = healProjectDocument(withSnapshot);
  const timerControls = healed.controls.filter(c => (c.action || '').startsWith('timer.'));
  assert.equal(timerControls.filter(c => !c.sequenceOnly).length, 1, 'exactly one visible timer button remains on the dashboard');
  const toggle = timerControls.find(c => !c.sequenceOnly);
  assert.equal(toggle.action, 'timer.toggle.timer-1', 'the one visible timer button is the start/pause toggle');
  assert.equal(toggle.label, 'Start / Pause Timer', 'the toggle is labeled for what it does — start and pause, never stop');
  assert.ok(!timerControls.some(c => !c.sequenceOnly && /^timer\.(show|hide|reset)\./.test(c.action || '')), 'no visible Show, Hide or Reset timer button remains');
  assert.ok(timerControls.some(c => c.id === 'btn-show-internal' && c.sequenceOnly), 'a hidden sequence step target is left alone, not removed');
  for (const seconds of [5, 10, 15, 20, 30]) {
    const set = timerControls.find(c => c.action === `timer.set.timer-1.${seconds}`);
    assert.ok(set, `a hidden value button exists for ${seconds} seconds`);
    assert.equal(set.sequenceOnly, true, `the ${seconds}-second value button never renders as its own dashboard button`);
  }
  const snapshotTimer = healed.publishedSnapshot.controls.filter(c => (c.action || '').startsWith('timer.'));
  assert.equal(snapshotTimer.filter(c => !c.sequenceOnly).length, 1, 'the snapshot keeps exactly one visible timer button too');
  assert.ok(snapshotTimer.some(c => c.action === 'timer.set.timer-1.30' && c.sequenceOnly), 'the snapshot carries the value buttons too');
  // The Trivia, Pick Five and Wheel cycles still pass their check
  // after the consolidation — no cycle pointed at a timer button.
  for (const label of ['Trivia', 'Pick Five', 'Wheel']) {
    const cycle = healed.controls.find(c => c.action === 'sequence' && c.label === label);
    assert.equal(controlConnectionError(healed, cycle), null, `the ${label} cycle still passes after the timer consolidation`);
  }
  // Idempotent: healing the healed project changes nothing.
  assert.equal(healProjectDocument(healed), healed, 'healing a healed timer consolidation returns the same reference');
  // A timer with no button at all still gets its one toggle.
  const noButton = { ...timerProject(), controls: yippeeProject().controls };
  const healedNoButton = healProjectDocument(noButton);
  assert.ok(healedNoButton.controls.some(c => c.action === 'timer.toggle.timer-1' && !c.sequenceOnly), 'a timer with no button gets its single start/pause button');
  // Any other project keeps its timer buttons — the consolidation
  // is Yippee-only, never site-wide.
  const other = { id: 'project-other', name: 'Other', slug: 'other', kind: 'gameshow', assets: [], gameTools: [{ id: 'timer-1', type: 'countdown', name: 'Timer', enabled: true, config: { seconds: 20 } }], controls: [{ id: 'btn-show', label: 'Show/Hide Timer', action: 'timer.show.timer-1', detail: '' }] };
  assert.equal(healProjectDocument(other), other, 'a non-Yippee project with the same timer buttons is returned unchanged');
  console.log('PASS: the Yippee timer is one Start/Pause button (Show/Hide/Reset out, duplicates out), five hidden 5/10/15/20/30 value buttons are minted, the cycles still pass, and the heal is idempotent and Yippee-only.');
}

// ---------------------------------------------------------------------------
// ONE timer total (Jessica, 2026-12-18): the Yippee document still
// files a second enabled countdown tool — the Trivia Timer Jewel
// "removed" in Step 6a, still filed in the library — so the staging
// test showed TWO "Start / Pause Timer" buttons and two pickers
// reading different values (7 seconds in one group, 20 sec selected
// in another). One timer, one button, one value: the heal mints a
// toggle only for the one timer tool, removes every other visible
// toggle, and both dashboards render one picker for that tool.
// ---------------------------------------------------------------------------
{
  const { singleTimerTool } = load('lib/timer-controls.ts');
  const twoTimerProject = () => ({
    ...yippeeProject(),
    gameTools: [
      ...yippeeProject().gameTools,
      { id: 'timer-1', type: 'countdown', name: 'Pick Five Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 20 } },
      { id: 'timer-2', type: 'countdown', name: 'Trivia Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 7 } },
    ],
    controls: [
      ...yippeeProject().controls,
      { id: 'btn-toggle-1', label: 'Start/Stop Timer', action: 'timer.toggle.timer-1', detail: 'Start the countdown or pause it.' },
      { id: 'btn-toggle-2', label: 'Start/Stop Timer', action: 'timer.toggle.timer-2', detail: 'Start the countdown or pause it.' },
      ...[5, 10, 15, 20, 30].flatMap(seconds => [
        { id: `btn-set-1-${seconds}`, label: `Timer ${seconds} seconds`, action: `timer.set.timer-1.${seconds}`, detail: `Set the timer to ${seconds} seconds. The timer button starts and pauses it.`, sequenceOnly: true },
        { id: `btn-set-2-${seconds}`, label: `Timer ${seconds} seconds`, action: `timer.set.timer-2.${seconds}`, detail: `Set the timer to ${seconds} seconds. The timer button starts and pauses it.`, sequenceOnly: true },
      ]),
    ],
  });
  // singleTimerTool picks the one timer: both tools hold the same
  // number of timer controls here, so the tie-break is gameTools
  // order — the Pick Five Timer predates the Trivia Timer.
  assert.equal(singleTimerTool(twoTimerProject())?.id, 'timer-1', 'one timer tool is chosen — the Pick Five Timer, first in gameTools order on a tie');
  assert.equal(singleTimerTool({ ...twoTimerProject(), gameTools: twoTimerProject().gameTools.filter(t => t.type !== 'countdown') }), undefined, 'no enabled countdown tool means no timer tool');
  const withSnapshot = { ...twoTimerProject(), publishedSnapshot: twoTimerProject() };
  const healed = healProjectDocument(withSnapshot);
  const timerControls = healed.controls.filter(c => (c.action || '').startsWith('timer.'));
  assert.equal(timerControls.filter(c => !c.sequenceOnly).length, 1, 'exactly one visible timer button remains with two countdown tools in the document');
  const toggle = timerControls.find(c => !c.sequenceOnly);
  assert.equal(toggle.action, 'timer.toggle.timer-1', 'the one visible timer button drives the Pick Five Timer');
  assert.equal(toggle.label, 'Start / Pause Timer', 'the toggle is labeled for what it does');
  assert.ok(!timerControls.some(c => (c.action || '').startsWith('timer.set.timer-2.')), 'no value button remains for the second timer — no second value can show');
  for (const seconds of [5, 10, 15, 20, 30]) {
    assert.ok(timerControls.some(c => c.action === `timer.set.timer-1.${seconds}` && c.sequenceOnly), `the ${seconds}-second value button survives for the one timer`);
  }
  const snapshotTimer = healed.publishedSnapshot.controls.filter(c => (c.action || '').startsWith('timer.'));
  assert.equal(snapshotTimer.filter(c => !c.sequenceOnly).length, 1, 'the snapshot keeps exactly one visible timer button too');
  // Idempotent: healing the healed project changes nothing.
  assert.equal(healProjectDocument(healed), healed, 'healing a healed two-timer consolidation returns the same reference');
  // An orphan toggle (a deleted timer's id) with a real toggle
  // present comes out — it does nothing when pressed.
  const orphan = twoTimerProject();
  orphan.controls.push({ id: 'btn-orphan', label: 'Start / Pause Timer', action: 'timer.toggle.deleted-timer', detail: 'A toggle for a timer that no longer exists.' });
  const healedOrphan = healProjectDocument(orphan);
  assert.ok(!healedOrphan.controls.some(c => c.action === 'timer.toggle.deleted-timer'), 'an orphan toggle for a deleted timer is removed when the real timer button remains');
  assert.equal(healedOrphan.controls.filter(c => !c.sequenceOnly && (c.action || '').startsWith('timer.toggle.')).length, 1, 'one toggle remains after the orphan is removed');
  // Both dashboards render one picker: each render site picks the
  // same single tool, never one picker per countdown tool.
  const stageReview = fs.readFileSync('components/StageReview.tsx', 'utf8');
  assert.equal((stageReview.match(/<TimerValuePicker/g) || []).length, 1, 'the staging dashboard renders the picker at exactly one site');
  assert.ok(stageReview.includes('const timerTool = singleTimerTool(project);'), 'the staging dashboard computes the single timer tool');
  assert.ok(stageReview.includes('tool={timerTool}'), 'the staging picker renders for the single timer tool');
  const published = fs.readFileSync('app/published/[slug]/page.tsx', 'utf8');
  assert.equal((published.match(/<TimerValuePicker/g) || []).length, 1, 'the published dashboard renders the picker at exactly one site');
  assert.ok(published.includes('const timerTool = singleTimerTool(project);'), 'the published dashboard computes the single timer tool');
  assert.ok(published.includes('tool={timerTool}'), 'the published picker renders for the single timer tool');
  // The picker is always on the dashboard (Jessica, 2026-12-20):
  // it used to render only while a question card was showing, so
  // it vanished the moment the last card cleared — and it is the
  // only way to set the value, so the host could not set it
  // before calling a card or between cards. Neither dashboard
  // gates it on a showing card any more.
  assert.ok(!stageReview.includes('isAnyCardShowing(project, cardStates) && timerTool'), 'the staging picker is not gated on a showing card — it is always on the dashboard');
  assert.ok(!published.includes('isAnyCardShowing(project,cards.states) && timerTool'), 'the published picker is not gated on a showing card — it is always on the dashboard');
  console.log('PASS: with two countdown tools in the document the Yippee timer is still one Start/Pause button and one value (the Pick Five Timer), an orphan toggle comes out, and both dashboards render one picker for that one tool.');
}

// ---------------------------------------------------------------------------
// ONE timer button, NO retiming button, "Play Opener" (Jessica,
// 2026-12-19 17:10–17:26 CST, corrected 19:07 CST): the timer
// button does ONLY start and pause. PR #309 added one extra
// button as the retiming button ("Change Timer Value", cycling
// 5/10/15/20/30) — but the "Timer value" picker already sets
// the value directly, and the host does not need both, so the
// retiming button is OUT (Jessica, 2026-12-19 19:07 CST: keep
// the picker, remove the button). The live document's
// "Start/Stop Timer" sequence — the one PR #309 repurposed as
// the retiming button — comes out with it. The "Show/Hide
// Timer" sequence comes out — the timer can't be hidden, it
// lives on the question board constantly. The "Game Start"
// button is NOT deleted: its chain IS the opening sequence (PR
// #278) — the countdown clip plays full-screen once, then the
// music clip plays, then the countdown hides — so the button
// must exist, under its true name. "Game Start" is misleading
// (it makes the host believe the button runs the game, and it
// doesn't), so it is renamed "Play Opener" — same id, same
// chain, same one-press mode. "Clear Board" stays —
// fallback only, in case the background doesn't come back up
// as it should. And the two buttons in scope show their title
// only: no description text under them on any dashboard (the
// detail stays on the control — the builder's edit panel still
// reads it — the dashboards just don't print it).
// ---------------------------------------------------------------------------
{
  const retimingProject = () => ({
    ...yippeeProject(),
    gameTools: [
      ...yippeeProject().gameTools,
      { id: 'timer-1', type: 'countdown', name: 'Pick Five Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 20 } },
    ],
    controls: [
      ...yippeeProject().controls,
      { id: 'btn-toggle-1', label: 'Start/Stop Timer', action: 'timer.toggle.timer-1', detail: 'Start the countdown or pause it.' },
      { id: 'seq-show-timer', label: 'Show/Hide Timer', action: 'sequence', detail: 'Each press runs the next action; repeats after the last.', buttonMode: 'chain', sequenceMode: 'per-press', chain: [
        { id: 's-st1', kind: 'control', refId: 'btn-toggle-1', label: 'Show/Hide Timer · Show timer', timing: { mode: 'immediate' } },
        { id: 's-st2', kind: 'control', refId: 'btn-toggle-1', label: 'Show/Hide Timer · Hide timer', timing: { mode: 'immediate' } },
      ]},
      { id: 'seq-start-timer', label: 'Start/Stop Timer', action: 'sequence', detail: 'Each press runs the next action; repeats after the last.', buttonMode: 'chain', sequenceMode: 'per-press', chain: [
        { id: 's-ss1', kind: 'control', refId: 'btn-toggle-1', label: 'Start/Stop Timer · Start timer', timing: { mode: 'immediate' } },
        { id: 's-ss2', kind: 'control', refId: 'btn-toggle-1', label: 'Start/Stop Timer · Stop timer', timing: { mode: 'immediate' } },
      ]},
      { id: 'seq-show-hidden', label: 'Show/Hide Timer', action: 'sequence', detail: '', sequenceOnly: true, chain: [] },
      { id: 'play-countdown', label: 'Play countdown', action: 'asset.play.countdown-clip', detail: 'Play countdown' },
      { id: 'play-music', label: 'Play intro music', action: 'asset.play.intro-music', detail: 'Play intro music' },
      { id: 'hide-countdown', label: 'Hide countdown', action: 'result.hide.play-countdown', detail: 'Hide countdown' },
      { id: 'seq-game-start', label: 'Game Start', action: 'sequence', detail: 'One press runs all actions in order.', buttonMode: 'chain', sequenceMode: 'all', chain: [
        { id: 's-g1', kind: 'control', refId: 'play-countdown', label: 'Play countdown', timing: { mode: 'immediate' } },
        { id: 's-g2', kind: 'control', refId: 'play-music', label: 'Play intro music', timing: { mode: 'delay', seconds: 0.01 } },
        { id: 's-g3', kind: 'control', refId: 'hide-countdown', label: 'Hide countdown', timing: { mode: 'immediate' } },
      ]},
      { id: 'seq-bg-only', label: 'Clear Board', action: 'sequence', detail: 'Press once to show only the background; press again to bring everything back.', buttonMode: 'chain', sequenceMode: 'per-press', chain: [
        { id: 's-bg1', kind: 'control', refId: 'btn-toggle-1', label: 'Show only the background', timing: { mode: 'immediate' } },
        { id: 's-bg2', kind: 'control', refId: 'btn-toggle-1', label: 'Bring everything back', timing: { mode: 'immediate' } },
      ]},
      { id: 'btn-pick5-toggle', label: 'Pick Five · Draw / hide', action: 'cards.toggle.pick5', detail: 'Draw a Pick Five card; press again to hide it.' },
    ],
  });
  // The Pick Five cycle's hide step points at the Show/Hide Timer
  // sequence button — the repair must re-point it to the locked
  // toggle once that button is gone, not leave it dangling.
  const withPick5PointingAtSeq = retimingProject();
  withPick5PointingAtSeq.controls.find(c => c.id === 'seq-pick5').chain[1].refId = 'seq-show-timer';
  const withSnapshot = { ...withPick5PointingAtSeq, publishedSnapshot: retimingProject() };
  withSnapshot.publishedSnapshot.controls.find(c => c.id === 'seq-pick5').chain[1].refId = 'seq-show-timer';
  const healed = healProjectDocument(withSnapshot);
  const visibleLabels = healed.controls.filter(c => !c.sequenceOnly).map(c => c.label);
  // Exactly one start/pause timer button, and NO retiming
  // button — no Show/Hide Timer, no Game Start label, no
  // Change Timer Value. The picker sets the value now.
  assert.ok(!visibleLabels.includes('Show/Hide Timer'), 'no visible dashboard button is still labeled "Show/Hide Timer" — the timer cannot be hidden');
  assert.ok(!visibleLabels.includes('Start/Stop Timer'), 'no visible dashboard button is still labeled "Start/Stop Timer" — the sequence comes out with the retiming button');
  assert.ok(!visibleLabels.includes('Change Timer Value'), 'no visible dashboard button is still labeled "Change Timer Value" — the picker sets the value now');
  assert.ok(!visibleLabels.includes('Game Start'), 'no visible dashboard button is still labeled "Game Start" — the name misleads the host into thinking the button runs the game');
  assert.ok(!healed.controls.some(c => c.id === 'seq-show-timer'), 'the "Show/Hide Timer" sequence is removed from the document');
  assert.ok(!healed.controls.some(c => c.id === 'seq-start-timer'), 'the "Start/Stop Timer" sequence is removed from the document — it was the retiming button');
  const timerButtons = healed.controls.filter(c => !c.sequenceOnly && ((c.action || '').startsWith('timer.') || (c.action === 'sequence' && /timer/i.test(c.label || ''))));
  assert.equal(timerButtons.length, 1, 'exactly one visible timer button remains: the start/pause toggle — the retiming button is gone');
  const toggle = timerButtons.find(c => (c.action || '').startsWith('timer.toggle.'));
  assert.ok(toggle, 'the start/pause toggle survives');
  assert.equal(toggle.label, 'Start / Pause Timer', 'the toggle is labeled for what it does — start and pause, never stop');
  assert.equal(toggle.titleOnly, true, 'the start/pause toggle shows its title only — no description text under it');
  assert.ok(typeof toggle.detail === 'string' && toggle.detail.length > 0, 'the toggle keeps its detail on the control — the dashboards hide it, they do not delete it');
  // "Play Opener": the Game Start control renamed, never deleted.
  // Same id, same chain, same one-press mode — only the label
  // changes, plus titleOnly.
  const opener = healed.controls.find(c => c.id === 'seq-game-start');
  assert.ok(opener, 'the opening-sequence control is NOT deleted — it survives the heal');
  assert.equal(opener.label, 'Play Opener', 'the opening-sequence button is renamed "Play Opener"');
  assert.equal(opener.action, 'sequence', 'the opener is still a sequence');
  assert.equal(opener.sequenceMode, 'all', 'the opener still runs the whole opening on one press');
  assert.equal(opener.detail, 'One press runs all actions in order.', 'the opener keeps its detail on the control');
  assert.equal(opener.titleOnly, true, 'the opener shows its title only');
  assert.deepEqual([...opener.chain.map(s => s.refId)], ['play-countdown', 'play-music', 'hide-countdown'], 'the opener keeps its chain steps untouched');
  assert.deepEqual([...sequenceControls(healed, opener).map(s => s.control.action)], ['asset.play.countdown-clip', 'asset.play.intro-music', 'result.hide.play-countdown'], 'one press on the opener plays the countdown clip once, then the music, then hides the countdown');
  assert.equal(controlConnectionError(healed, opener), null, 'the opener passes the publishing check');
  // "Clear Board" stays — fallback only. The heal still only
  // flags the three timer/opener buttons, but the dashboards hide
  // every button's description at render (Jessica, 2026-12-19
  // 19:11 CST), so "Clear Board" shows title only too,
  // without needing the flag.
  assert.ok(visibleLabels.includes('Clear Board'), '"Clear Board" is still on the dashboard');
  const bgOnly = healed.controls.find(c => c.label === 'Clear Board');
  assert.equal(bgOnly.titleOnly, undefined, 'the heal does not set titleOnly on "Clear Board" — the dashboards hide its description at render anyway');
  // The snapshot mirrors the document.
  const snapshotVisible = healed.publishedSnapshot.controls.filter(c => !c.sequenceOnly).map(c => c.label);
  assert.ok(!snapshotVisible.includes('Show/Hide Timer'), 'no visible "Show/Hide Timer" button remains in the snapshot either');
  assert.ok(!snapshotVisible.includes('Game Start'), 'no visible "Game Start" button remains in the snapshot either');
  assert.ok(!snapshotVisible.includes('Change Timer Value'), 'no visible "Change Timer Value" button remains in the snapshot either — the retiming button is gone there too');
  assert.ok(!snapshotVisible.includes('Start/Stop Timer'), 'no visible "Start/Stop Timer" button remains in the snapshot either');
  assert.ok(snapshotVisible.includes('Clear Board'), '"Clear Board" is in the snapshot too');
  assert.ok(snapshotVisible.includes('Start / Pause Timer'), 'the start/pause toggle is in the snapshot too');
  assert.ok(snapshotVisible.includes('Play Opener'), 'the opener is in the snapshot too, renamed');
  assert.equal(healed.publishedSnapshot.controls.find(c => c.id === 'seq-game-start').label, 'Play Opener', 'the snapshot opener is renamed too');
  // The Pick Five cycle still works: its hide step was re-pointed
  // from the removed sequence button to the locked toggle.
  const pick5 = healed.controls.find(c => c.id === 'seq-pick5');
  assert.deepEqual([...sequenceControls(healed, pick5).map(s => s.control.action)], ['cards.toggle.pick5', 'cards.toggle.pick5'], 'the Pick Five hide step is re-pointed to the locked toggle');
  assert.equal(controlConnectionError(healed, pick5), null, 'the Pick Five cycle passes the publishing check after the removal');
  assert.equal(controlConnectionError(healed.publishedSnapshot, healed.publishedSnapshot.controls.find(c => c.id === 'seq-pick5')), null, 'the Pick Five cycle passes in the snapshot too');
  // The Trivia and Wheel cycles still pass too.
  for (const label of ['Trivia', 'Wheel']) {
    const cycle = healed.controls.find(c => c.action === 'sequence' && c.label === label);
    assert.equal(controlConnectionError(healed, cycle), null, `the ${label} cycle still passes after the timer button changes`);
  }
  // Idempotent: healing the healed project changes nothing.
  assert.equal(healProjectDocument(healed), healed, 'healing a healed project returns the same reference');
  // A timer with no Start/Stop sequence at all still gets NO
  // retiming button minted — a healed document has none.
  const noSeq = { ...retimingProject(), controls: retimingProject().controls.filter(c => c.id !== 'seq-start-timer') };
  const healedNoSeq = healProjectDocument(noSeq);
  assert.ok(!healedNoSeq.controls.some(c => !c.sequenceOnly && c.action === 'sequence' && c.label === 'Change Timer Value'), 'a document with no Start/Stop sequence gains no retiming button');
  assert.ok(healedNoSeq.controls.some(c => !c.sequenceOnly && c.action === 'timer.toggle.timer-1' && c.label === 'Start / Pause Timer'), 'a document with no Start/Stop sequence still keeps its one start/pause toggle');
  // HOLD: a Game Start control whose opening step dangles is
  // renamed, never deleted — the button must exist even while
  // its chain needs repair, so Jessica can see the findings and
  // decide.
  const dangling = retimingProject();
  dangling.controls.find(c => c.id === 'seq-game-start').chain[1].refId = 'gone-9';
  const healedDangling = healProjectDocument(dangling);
  const heldOpener = healedDangling.controls.find(c => c.id === 'seq-game-start');
  assert.ok(heldOpener, 'a Game Start control with a dangling opening step is held, not deleted');
  assert.equal(heldOpener.label, 'Play Opener', 'the held opener is renamed all the same');
  // Any other project keeps its buttons — the changes are
  // Yippee-only, never site-wide.
  const other = { id: 'project-other', name: 'Other', slug: 'other', kind: 'gameshow', assets: [], gameTools: [{ id: 'timer-1', type: 'countdown', name: 'Timer', enabled: true, config: { seconds: 20 } }], controls: [
    { id: 'seq-show', label: 'Show/Hide Timer', action: 'sequence', detail: '', buttonMode: 'chain', sequenceMode: 'per-press', chain: [] },
    { id: 'seq-start', label: 'Game Start', action: 'sequence', detail: '', buttonMode: 'chain', sequenceMode: 'all', chain: [] },
  ] };
  assert.equal(healProjectDocument(other), other, 'a non-Yippee project with the same buttons is returned unchanged');
  // The picker follows the timer's saved value, so a value
  // choice shows in the picker — the picker clears its
  // own picked value whenever the saved seconds change.
  const pickerSrc = fs.readFileSync('components/TimerValuePicker.tsx', 'utf8');
  assert.ok(pickerSrc.includes('useEffect'), 'the picker syncs its selection when the saved value changes');
  assert.ok(pickerSrc.includes('setPicked(null)'), 'the picker clears its own picked value so the saved value shows');
  assert.ok(pickerSrc.includes('tool.config.seconds'), 'the picker reads the timer\'s saved seconds as its selection');
  // The published dashboard updates the saved value when a timer
  // value is set, so the picker follows there too.
  const publishedSrc = fs.readFileSync('app/published/[slug]/page.tsx', 'utf8');
  assert.ok(publishedSrc.includes('timerAction'), 'the published dashboard parses timer actions');
  assert.ok(publishedSrc.includes("timerSet.operation==='set'"), 'the published dashboard spots a timer value choice');
  assert.ok(publishedSrc.includes('seconds: setSeconds'), 'the published dashboard writes the chosen seconds into the tool config');
  // Title-only is rendered, not just stored: no dashboard renders
  // a description element for a control button at all (Jessica,
  // 2026-12-19 19:11 CST) — every button shows its title only,
  // on every dashboard surface, whatever its titleOnly flag says.
  const buildSpaceSrc = fs.readFileSync('components/BuildSpace.tsx', 'utf8');
  assert.ok(!buildSpaceSrc.includes('!c.titleOnly'), 'the builder dashboard preview no longer gates the description on a flag — it never renders one');
  assert.ok(!buildSpaceSrc.includes('c.detail||"Choose an action"'), 'the builder dashboard preview never renders a button description');
  const stageReviewSrc = fs.readFileSync('components/StageReview.tsx', 'utf8');
  assert.ok(!stageReviewSrc.includes('!c.titleOnly'), 'the staging review no longer gates the description on a flag — it never renders one');
  assert.ok(!stageReviewSrc.includes('c.detail || "Choose an action"'), 'the staging review never renders a button description');
  assert.ok(!publishedSrc.includes('!control.titleOnly'), 'the published host dashboard no longer gates the description on a flag — it never renders one');
  assert.ok(!publishedSrc.includes('Reveal the current clue answer') && !publishedSrc.includes('Close the clue and continue the game'), 'the published trivia buttons show their titles only too');
  const referenceSrc = fs.readFileSync('app/reference/page.tsx', 'utf8');
  assert.ok(!referenceSrc.includes('|| control.detail}'), 'the reference practice page never renders a button description either');
  console.log('PASS: one start/pause timer button and NO retiming button ("Change Timer Value" is gone, "Start/Stop Timer" sequence comes out with it) — "Show/Hide Timer" is gone, "Game Start" is renamed "Play Opener" with its opening chain intact, "Clear Board" stays, every dashboard button shows title only on every dashboard, the picker follows the saved value on both dashboards, and the heal is idempotent and Yippee-only.');
}
