const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');
const { repairGameStartOnePress, YIPPEE_KI_YAY_PROJECT_ID } = load('lib/project.ts');
const { runSequence } = load('lib/sequences.ts');

// Game Start (Yippee Ki Yay, Jessica 2026-12-17): ONE press runs it
// all — the countdown clip plays once, then the library music plays
// while the backdrop loops until a trigger changes it. Jewel built
// the control as a per-press sequence (press 1 countdown, press 2
// stop countdown + music, press 3 stop/hide everything), so the host
// had to press three times. The repair flips that one control to
// sequenceMode "all"; these tests fail if the 3-press behavior comes
// back for Game Start, or if any other control's mode is touched.

const YIPPEE = YIPPEE_KI_YAY_PROJECT_ID;
assert.equal(YIPPEE, 'project-1794933069810');

function singleAction(id, label, action) {
  return { id, label, action, detail: label, buttonMode: 'single' };
}

function gameStartProject(mode, overrides = {}) {
  return {
    id: YIPPEE, name: 'Yippee Ki Yay', slug: 'new-live-experience-9bpnv',
    status: 'Published', theme: 'cyan', updatedAt: 'just now', prompt: '', messages: [],
    overlay: {}, wheel: { enabled: false, title: '', segments: [], spinning: false, visible: false },
    gameTools: [], assets: [],
    controls: [
      singleAction('play-countdown', 'Play countdown', 'asset.play.countdown-clip'),
      singleAction('play-music', 'Play intro music', 'asset.play.intro-music'),
      singleAction('hide-countdown', 'Hide countdown', 'result.hide.play-countdown'),
      singleAction('draw-trivia', 'Draw trivia', 'tool.trivia-draw'),
      singleAction('show-answer', 'Show answer', 'tool.trivia-answer'),
      singleAction('hide-trivia', 'Hide trivia', 'result.hide.draw-trivia'),
      {
        id: 'game-start', label: 'Game Start', action: 'sequence',
        detail: 'Each press runs the next action; repeats after the last.',
        buttonMode: 'chain', sequenceMode: mode,
        chain: [
          { id: 'step-1', kind: 'control', refId: 'play-countdown', label: 'Play countdown', timing: { mode: 'immediate', seconds: 0 } },
          { id: 'step-2', kind: 'control', refId: 'play-music', label: 'Play intro music', timing: { mode: 'delay', seconds: 0.01 } },
          { id: 'step-3', kind: 'control', refId: 'hide-countdown', label: 'Hide countdown', timing: { mode: 'immediate', seconds: 0 } },
        ],
      },
      {
        id: 'trivia-cycle', label: 'Trivia', action: 'sequence',
        detail: 'Each press runs the next action; repeats after the last.',
        buttonMode: 'chain', sequenceMode: 'per-press',
        chain: [
          { id: 't-1', kind: 'control', refId: 'draw-trivia', label: 'Draw trivia', timing: { mode: 'immediate', seconds: 0 } },
          { id: 't-2', kind: 'control', refId: 'show-answer', label: 'Show answer', timing: { mode: 'immediate', seconds: 0 } },
          { id: 't-3', kind: 'control', refId: 'hide-trivia', label: 'Hide trivia', timing: { mode: 'immediate', seconds: 0 } },
        ],
      },
    ],
    ...overrides,
  };
}

function gameStartOf(project) {
  return project.controls.find(c => c.id === 'game-start');
}

// ---------- Part A: the repair flips only Game Start ----------
{
  const before = gameStartProject('per-press');
  const after = repairGameStartOnePress(before);
  assert.notStrictEqual(after, before, 'a project needing the repair comes back as a new object');
  assert.equal(gameStartOf(after).sequenceMode, 'all', 'Game Start runs in all mode after the repair');
  assert.equal(gameStartOf(after).detail, 'One press runs all actions in order.');
  assert.deepEqual(gameStartOf(after).chain, gameStartOf(before).chain, 'the repair never touches the chain steps or their delays');
  assert.equal(after.controls.find(c => c.id === 'trivia-cycle').sequenceMode, 'per-press', 'the Trivia cycle stays per-press');
  assert.deepEqual(
    after.controls.filter(c => c.id !== 'game-start'),
    before.controls.filter(c => c.id !== 'game-start'),
    'no other control is touched',
  );
  assert.strictEqual(repairGameStartOnePress(after), after, 'an already-fixed project comes back untouched');
  const alreadyAll = gameStartProject('all');
  assert.strictEqual(repairGameStartOnePress(alreadyAll), alreadyAll, 'all-mode Game Start is left alone');
}

// ---------- Part B: nothing to fix means the same object ----------
{
  const otherProject = gameStartProject('per-press', { id: 'project-someone-else' });
  assert.strictEqual(repairGameStartOnePress(otherProject), otherProject, 'another project’s Game Start keeps its mode');
  const noGameStart = gameStartProject('per-press');
  noGameStart.controls = noGameStart.controls.filter(c => c.id !== 'game-start');
  assert.strictEqual(repairGameStartOnePress(noGameStart), noGameStart, 'a Yippee project with no Game Start control is untouched');
  const notASequence = gameStartProject('per-press');
  gameStartOf(notASequence).action = 'asset.play.countdown-clip';
  assert.strictEqual(repairGameStartOnePress(notASequence), notASequence, 'a non-sequence control labelled Game Start is untouched');
}

// ---------- Part C: a stored published snapshot is repaired too ----------
{
  const draft = gameStartProject('per-press');
  draft.publishedSnapshot = gameStartProject('per-press');
  const after = repairGameStartOnePress(draft);
  assert.equal(gameStartOf(after).sequenceMode, 'all', 'the draft Game Start is repaired');
  assert.equal(gameStartOf(after.publishedSnapshot).sequenceMode, 'all', 'the published snapshot Game Start is repaired too');
  assert.equal(after.publishedSnapshot.controls.find(c => c.id === 'trivia-cycle').sequenceMode, 'per-press', 'the snapshot Trivia cycle stays per-press');
  const clean = gameStartProject('all');
  clean.publishedSnapshot = gameStartProject('all');
  assert.strictEqual(repairGameStartOnePress(clean), clean, 'a clean draft and snapshot come back untouched');
}

// ---------- Part D: one press runs the whole opening; per-press takes three ----------
(async () => {
  const stored = gameStartProject('per-press');
  const repaired = repairGameStartOnePress(stored);
  const order = [];
  await runSequence(repaired, gameStartOf(repaired), async c => { order.push(c.id); }, new AbortController().signal);
  assert.deepEqual(order, ['play-countdown', 'play-music', 'hide-countdown'], 'one press on the repaired Game Start runs countdown, then music, then hides the countdown');

  const onePress = [];
  await runSequence(stored, gameStartOf(stored), async c => { onePress.push(c.id); }, new AbortController().signal);
  assert.deepEqual(onePress, ['play-countdown'], 'the unrepaired per-press Game Start still runs only one step per press');
  console.log('PASS: Game Start runs countdown, then music, then hides the countdown on a single press; other per-press controls and other projects are unchanged.');
})().catch(e => { console.error(e); process.exitCode = 1; });

// ---------- Part E: the load and save paths apply the repair ----------
// lib/project.ts is loaded in a sandbox with a stubbed fetch, so the
// two server loaders and the save can be checked without a server.
function loadProjectModule(fetchImpl) {
  const code = ts.transpileModule(
    fs.readFileSync(path.join(__dirname, '..', 'lib', 'project.ts'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } },
  ).outputText;
  const exports = {};
  const sandbox = {
    exports, require: id => { if (id === './sequence-repair') return load('lib/sequence-repair.ts'); if (id.startsWith('.')) throw new Error('unexpected relative import ' + id); return require(id); },
    fetch: fetchImpl, console, Date, Math, Set, JSON, Promise, AbortController, AbortSignal, setTimeout, clearTimeout,
  };
  vm.runInNewContext(code, sandbox);
  return exports;
}

(async () => {
  const stored = gameStartProject('per-press');
  const projectModule = loadProjectModule(async url => {
    if (String(url).startsWith('/api/published/')) return { status: 200, ok: true, json: async () => ({ project: structuredClone(stored) }) };
    if (String(url).startsWith('/api/projects/')) return { status: 200, ok: true, json: async () => ({ project: structuredClone(stored) }) };
    if (String(url) === '/api/projects') return { status: 200, ok: true, json: async () => ({ ok: true }) };
    throw new Error('Unexpected fetch ' + url);
  });
  const loadedDraft = await projectModule.loadProjectFromServer(YIPPEE);
  assert.equal(loadedDraft.controls.find(c => c.id === 'game-start').sequenceMode, 'all', 'loading the draft repairs Game Start');
  assert.equal(loadedDraft.controls.find(c => c.id === 'trivia-cycle').sequenceMode, 'per-press', 'loading the draft leaves the Trivia cycle alone');
  const loadedPublished = await projectModule.loadPublishedProjectFromServer('new-live-experience-9bpnv');
  assert.equal(loadedPublished.controls.find(c => c.id === 'game-start').sequenceMode, 'all', 'loading the published project repairs Game Start');

  let postedBody = null;
  const savingModule = loadProjectModule(async (url, init) => {
    postedBody = JSON.parse(init.body);
    return { status: 200, ok: true, json: async () => ({ ok: true }) };
  });
  await savingModule.saveProjectToServer(stored);
  assert.equal(postedBody.project.controls.find(c => c.id === 'game-start').sequenceMode, 'all', 'saving persists the repaired mode');
  assert.equal(postedBody.project.controls.find(c => c.id === 'trivia-cycle').sequenceMode, 'per-press', 'saving leaves the Trivia cycle alone');
  assert.equal(gameStartOf(stored).sequenceMode, 'per-press', 'saving never mutates the project it was handed');
  console.log('PASS: loading and saving a Yippee Ki Yay project repairs Game Start to one-press mode.');
})().catch(e => { console.error(e); process.exitCode = 1; });
