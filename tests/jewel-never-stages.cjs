const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');

const { validateNavigate } = load('lib/workflow-progress.ts');
// Values loaded through the vm test loader live in another realm, so
// structural comparisons go through JSON rather than deepStrictEqual.
const eq = (actual, expected, msg) => assert.equal(JSON.stringify(actual), JSON.stringify(expected), msg);

function baseProject(overrides = {}) {
  return {
    id: 'p1', name: 'New Project', slug: 'p1-x', description: '', status: 'Draft', theme: 'cyan',
    updatedAt: 'now', prompt: '', messages: [], controls: [], assets: [], assetPools: [], compositions: [],
    overlay: { title: '', subtitle: '', showChat: false, showAlerts: false, showCharacter: false },
    wheel: { enabled: false, title: '', segments: [], spinning: false, visible: false },
    gameTools: [], gamePlan: {},
    ...overrides,
  };
}

// LOCK (Jessica, 2026-12-13 — Word Smith, live: Jewel built the
// background and the page moved the user to staging, the first thing
// it did, confusing him from the jump): generating a piece must NEVER
// move the user to staging or place the piece in staging. Everything
// Jewel builds lands in the Library; the user stays in Imagine and
// Create until all his items are built, and staging comes only when
// he says he is finished with media — and then Jewel opens the
// Library, never staging itself. This test is the lock: it fails if
// any layer of that rule breaks. The removed-sections half of the
// strip (the page holds ONLY the title input, the idea input, and
// Jewel's conversation) is pinned by tests/six-fix-batch.cjs,
// tests/gameshow-imagine-create.cjs, tests/talkshow-imagine-create.cjs,
// tests/radio-stage.cjs, tests/game-night-builder.cjs and
// tests/uploads-library-access.cjs; this file pins the
// generation-never-stages half.

// --- 1. The server lock: validateNavigate strips every stage-1/2 directive ---
{
  const project = baseProject({
    kind: 'gameshow',
    controls: [{ id: 'c1', label: 'Show', action: 'tool.w1', detail: '' }],
    gameTools: [{ id: 'w1', type: 'wheel', enabled: true, config: {} }],
    assets: [{ name: 'Backdrop', type: 'image/png', storageKey: 'projects/p1/bg.png' }],
  });
  // The Word Smith case, exactly: Jewel builds the background, then
  // directs the creator to the Set the Stage background step.
  assert.equal(validateNavigate(project, { stage: 1, stepId: 'background' }), null, 'building a background never moves the creator to staging');
  assert.equal(validateNavigate(project, { stage: 1, stepId: 'rehearsed' }), null, 'a Set the Stage step is stripped');
  assert.equal(validateNavigate(project, { stage: 1, stepId: 'placed', targetId: 'projects/p1/bg.png' }), null, 'a saved asset does not rescue a staging directive');
  assert.equal(validateNavigate(project, { stage: 1, stepId: 'buttons', targetId: 'c1' }), null, 'a saved control does not rescue a staging directive');
  assert.equal(validateNavigate(project, { stage: 2 }), null, 'a Showtime! directive is stripped');
  assert.equal(validateNavigate(project, { stage: 2, stepId: 'published' }), null, 'a Showtime! step is stripped');
  const talk = baseProject({ kind: 'talk' });
  assert.equal(validateNavigate(talk, { stage: 1, skipStepId: 'missed' }), null, 'a final skip never rides a move to Set the Stage');
  // And the directives that must still work — all inside stage 0.
  eq(validateNavigate(project, { stage: 0, stepId: 'media' }), { stage: 0, stepId: 'media' });
  eq(validateNavigate(project, { stage: 0, stepId: 'library' }), { stage: 0, stepId: 'library' });
  eq(validateNavigate(project, { stage: 0, stepId: 'media', targetId: 'projects/p1/bg.png' }), { stage: 0, stepId: 'media', targetId: 'projects/p1/bg.png' });
  eq(validateNavigate(talk, { stage: 0, stepId: 'media', skipStepId: 'quiz' }), { stage: 0, stepId: 'media', skipStepId: 'quiz' });
  eq(validateNavigate(talk, { stage: 0, stepId: 'missed', skipStepId: 'missed' }), { stage: 0, stepId: 'missed', skipStepId: 'missed' });
  console.log('PASS: server lock — validateNavigate strips every stage-1/2 directive and keeps every stage-0 one.');
}

// --- 2. The page lock: honorJewelNavigate refuses any move out of Create ---
{
  const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  const fn = page.slice(page.indexOf('function honorJewelNavigate'), page.indexOf('const [saveBusy'));
  assert(fn.length > 0, 'honorJewelNavigate stands on the page');
  // The guard stands before any movement: the Library drawer (no move)
  // is handled first, then the stage refusal, and only then the
  // stage-0 area/target handling and goToWorkflowStep.
  const libraryAt = fn.indexOf('navigate.stepId === "library"');
  const guardAt = fn.indexOf('if (navigate.stage !== 0) {');
  const goAt = fn.indexOf('goToWorkflowStep(navigate.stage');
  assert(libraryAt > -1 && guardAt > libraryAt, 'the Library drawer is handled before the stage guard — opening the Library is not a move');
  assert(guardAt > -1 && goAt > guardAt, 'the stage guard stands before goToWorkflowStep — no Jewel directive can reach a stage move');
  assert(fn.slice(guardAt, goAt).includes('if (navigate.skipStepId) skipTalkArea(navigate.skipStepId);'), 'a skip riding along is still recorded when the move is refused');
  assert(fn.slice(guardAt, goAt).includes('return;'), 'the guard returns without moving');
  assert(fn.includes('LOCK (Jessica, 2026-12-13'), 'the guard carries the lock note with its date and cause');
  // No Jewel target reaches staging either: the target block calls
  // neither staging entry, a tool opens in its Imagine and Create
  // folder, and an asset opens in the workshop library.
  assert(!fn.includes('requestBuildFix('), 'no Jewel target calls the staging fix entry');
  assert(!fn.includes('requestBuildEntry('), 'no Jewel target calls the staging entry');
  assert(fn.includes('openWorkshopToolForFix(target.id)'), 'a tool target opens in its Imagine and Create folder');
  assert(fn.includes('openSavedWorkshop(1); return;'), 'an asset target opens in the workshop library, in Create');
  // The turn still ends by honoring her directive — through the guard.
  assert(page.includes('if (status !== "failed" && jewelNavigate) honorJewelNavigate(jewelNavigate);'), 'a finished Jewel turn still runs her directive through the guard');
  console.log('PASS: page lock — honorJewelNavigate refuses any Jewel move out of Imagine and Create, and still records a riding skip.');
}

// --- 3. Generation files without placing: nothing lands in staging on its own ---
{
  const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  // A generated backdrop is filed unplaced: role background, in the
  // project, inOverlayBuild false — it reaches the overlay only
  // through a placement action.
  assert(page.includes('{ ...fittedAsset, role: "background", inProject: true, inOverlayBuild: false }'), 'a generated backdrop is filed with inOverlayBuild false');
  // Its destination chooser renders only in Set the Stage, after the
  // creator moves there themselves — and places only when the creator
  // picks a destination and taps "Use background".
  assert(page.includes('workflowStep === 1 && backgroundDestinationKey'), 'the background destination chooser renders only in Set the Stage');
  const chooser = page.slice(page.indexOf('function BackgroundDestination'), page.indexOf('function BackgroundDestination') + 4000);
  assert(chooser.includes('disabled={!destination}'), 'the chooser cannot place until the creator picks a destination');
  assert(chooser.includes('onClick={apply}'), 'placement happens only on the creator\'s tap');
  assert(chooser.includes("if(destination==='overlay')"), 'the overlay is one destination the creator may choose — never the default');
  // Jewel's change application runs file-only in the create area.
  assert(page.includes('applyBuildChanges(baseProject, data.changes, { createArea: workflowStep !== 1 })'), 'Jewel\'s turn applies changes as create-area (file-only) outside Build Space');
  const edits = fs.readFileSync('lib/build-edits.ts', 'utf8');
  assert(edits.includes('if(item.connect===true&&!createArea)'), 'a connection is never created in the create area');
  assert(edits.includes('inOverlayBuild:createArea?t.inOverlayBuild:true'), 'a tool Jewel creates in the create area keeps its own unplaced state');
  console.log('PASS: generation files without placing — backdrops file unplaced, the destination chooser waits for the creator\'s tap in Set the Stage, Jewel\'s changes apply file-only in Create.');
}

// --- 4. Jewel is told the lock in her own instructions ---
{
  const route = fs.readFileSync('app/api/jewel/route.ts', 'utf8');
  assert(route.includes('never send stage 1 (Set the Stage) or stage 2 (Showtime!)'), 'her NAVIGATION section forbids stage 1/2 directives by name');
  assert(route.includes('tell them in plain words to tap "Set the Stage"'), 'when the creator asks to go to staging, she tells them to tap the tab — she does not move them');
  assert(!route.includes('{"stage":0|1|2'), 'the old permissive navigate shape is gone from her instructions');
  assert(route.includes('open their Library with "navigate": {"stage": 0, "stepId": "library"}'), 'finished-with-media still opens the Library, in stage 0');
  console.log('PASS: Jewel\'s instructions carry the lock — never stage 1/2, tap the tab instead, Library on finished-with-media.');
}

// --- 5. The Create stages themselves never switch areas ---
{
  for (const file of ['components/GameshowStage.tsx', 'components/TalkshowStage.tsx', 'components/RadioStage.tsx', 'components/GameNightStage.tsx']) {
    const stage = fs.readFileSync(file, 'utf8');
    for (const call of ['chooseWorkflowStep', 'setWorkflowStep', 'requestBuildEntry', 'goToWorkflowStep', 'honorJewelNavigate']) {
      assert(!stage.includes(call), `${file}: no ${call} — the stage never moves the creator`);
    }
    assert(stage.includes('<YourShow'), `${file}: the title + idea block stands`);
    assert(stage.includes('{jewelPanel}'), `${file}: Jewel's conversation stands`);
  }
  console.log('PASS: the four Create stages never switch areas — title, idea, and Jewel only.');
}

console.log('jewel-never-stages: all assertions passed');
