const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict'), ts = require('typescript'), load = require('./load.cjs');

// The "Clear Board" button (Jessica, 2026-12-17 as "Background
// only", renamed 2026-12-22): one dashboard button that hides
// everything on the overlay except the looping background video. Press 1 hides every overlay element; press 2
// brings back exactly what was showing. It is a hide-only view —
// nothing is removed, cleared or deleted, and the background video
// keeps looping. These tests fail if any part of that stops working.

// ---------- Part A: the reusable builder (pure lib) ----------
const build = load('lib/build-controls.ts');
const connections = load('lib/control-connections.ts');
const { addBackgroundOnlyControl, buttonFacts } = build;
const { controlConnectionError } = connections;

const baseProject = {
  id: 'bg-only-test', kind: 'Host a Gameshow Live', assets: [],
  controls: [{ id: 'existing', label: 'Trivia', action: 'cards.draw.trivia', toolIds: ['trivia'] }],
  gameTools: [{ id: 'trivia', name: 'Trivia', type: 'trivia', enabled: true, inToolbox: true, config: {} }],
  overlay: {},
};
const before = JSON.stringify(baseProject);
const first = addBackgroundOnlyControl(baseProject);
assert.equal(JSON.stringify(baseProject), before, 'the builder does not mutate the input project');
assert.equal(first.project.controls.length, 4, 'the builder adds exactly three controls to a project that has one');
const visible = first.project.controls.find(c => c.id === first.controlId);
assert.ok(visible, 'the builder returns the visible button id');
assert.equal(visible.label, 'Clear Board', 'the visible button is clearly named Clear Board');
assert.equal(visible.action, 'sequence', 'the visible button is a sequence');
assert.equal(visible.sequenceMode, 'per-press', 'press 1 hides, press 2 restores, then it repeats');
assert.equal(visible.chain.length, 2, 'the button has two steps');
const hide = first.project.controls.find(c => c.action === 'overlay.background-only');
const restore = first.project.controls.find(c => c.action === 'overlay.background-only.restore');
assert.ok(hide && restore, 'the two hidden step controls exist');
assert.equal(hide.sequenceOnly, true, 'the hide step is hidden from the dashboard');
assert.equal(restore.sequenceOnly, true, 'the restore step is hidden from the dashboard');
assert.equal(visible.chain[0].refId, hide.id, 'step 1 is the hide step');
assert.equal(visible.chain[1].refId, restore.id, 'step 2 is the restore step');
assert.equal(first.project.controls[0].id, 'existing', 'existing controls are preserved');
assert.equal(controlConnectionError(first.project, hide), null, 'the hide action passes control validation');
assert.equal(controlConnectionError(first.project, restore), null, 'the restore action passes control validation');
assert.equal(controlConnectionError(first.project, visible), null, 'the sequence passes control validation');
const hideFacts = buttonFacts(hide, first.project);
assert.ok(hideFacts.does.toLowerCase().includes('background'), 'the hide step describes itself as background-only');
const restoreFacts = buttonFacts(restore, first.project);
assert.ok(restoreFacts.does.toLowerCase().includes('bring'), 'the restore step describes itself as bringing things back');

// Idempotent: a second call returns the same button and adds nothing.
const second = addBackgroundOnlyControl(first.project);
assert.equal(second.controlId, first.controlId, 'a second call returns the same button');
assert.equal(second.project.controls.length, 4, 'a second call adds no duplicate controls');
assert.equal(second.project.controls.filter(c => c.action === 'overlay.background-only').length, 1, 'only one hide step exists');
assert.equal(second.project.controls.filter(c => c.action === 'overlay.background-only.restore').length, 1, 'only one restore step exists');

// ---------- Part B: the runtime flag (vm-loaded hook, coin-cycle pattern) ----------
const coins = load('lib/coin-cycle.ts'), chances = load('lib/coin-toss.ts');
function runtimeFor(project) {
  const slots = []; let cursor = 0; const exports = {};
  const react = {
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef: initial => { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; },
    useEffect() {}, useCallback: fn => fn,
  };
  const dependencies = {
    '../lib/timer-controls': load('lib/timer-controls.ts'),
    '../lib/question-cards': load('lib/question-cards.ts'),
    '../lib/coin-cycle': coins, '../lib/coin-toss': chances,
    '../lib/control-connections': connections,
    '../lib/sequences': load('lib/sequences.ts'),
    '../lib/game-tools': load('lib/game-tools.ts'),
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: id => id === 'react' ? react : id === 'react/jsx-runtime' ? require(id) : dependencies[id] || {}, crypto: require('node:crypto').webcrypto, setTimeout, clearTimeout, Date, Math, Uint32Array, AbortController, AbortSignal });
  return () => { cursor = 0; return exports.useRuntimeActions(project); };
}

(async () => {
  const built = addBackgroundOnlyControl({
    id: 'bg-only-runtime', kind: 'Host a Gameshow Live', assets: [], controls: [],
    gameTools: [{ id: 'coin', name: 'Coin', type: 'coin-toss', enabled: true, inToolbox: true, config: { triggerOnly: true } }],
    overlay: {},
  });
  const project = built.project;
  const button = project.controls.find(c => c.id === built.controlId);
  const coin = { id: 'coin-button', label: 'Coin', action: 'coin.cycle.coin', toolIds: ['coin'] };
  project.controls.push(coin);
  const render = runtimeFor(project);
  let state = render();
  assert.equal(state.backgroundOnly, false, 'background-only starts off');

  // Something is showing on the overlay first (a coin run).
  state.fire(coin); state = render();
  assert.equal(state.runs.length, 1, 'a coin run is showing before the button is pressed');

  // Press 1: hide everything but the background. The run is NOT removed.
  state.fire(button); state = render();
  assert.equal(state.backgroundOnly, true, 'press 1 turns background-only on');
  assert.equal(state.runs.length, 1, 'press 1 does not delete the shown run — it only hides it');
  await new Promise(r => setTimeout(r, 0));

  // Press 2: bring back what was showing — the same run, untouched.
  state.fire(button); state = render();
  assert.equal(state.backgroundOnly, false, 'press 2 turns background-only off');
  assert.equal(state.runs.length, 1, 'press 2 brings back the run that was showing');
  assert.equal(state.runs[0].coinPhase, 'show', 'the restored run is exactly what was showing');
  await new Promise(r => setTimeout(r, 0));

  // Press 3: it repeats — hides again.
  state.fire(button); state = render();
  assert.equal(state.backgroundOnly, true, 'press 3 hides again, like a cycle');
  await new Promise(r => setTimeout(r, 0));

  // Reset game clears background-only mode.
  state.resetGame(); state = render();
  assert.equal(state.backgroundOnly, false, 'reset game clears background-only mode');

  // The direct step controls also work on their own.
  const hideControl = project.controls.find(c => c.action === 'overlay.background-only');
  const restoreControl = project.controls.find(c => c.action === 'overlay.background-only.restore');
  state.fire(hideControl); state = render();
  assert.equal(state.backgroundOnly, true, 'the hide step turns background-only on');
  state.fire(restoreControl); state = render();
  assert.equal(state.backgroundOnly, false, 'the restore step turns background-only off');

  // ---------- Part C: both overlays gate on the flag ----------
  const published = fs.readFileSync('app/published/[slug]/overlay/page.tsx', 'utf8');
  assert.ok(published.includes('{!runtime.backgroundOnly && (<>'), 'the published overlay gates everything but the background on the flag');
  assert.ok(published.indexOf('background playing') < published.indexOf('{!runtime.backgroundOnly && (<>'), 'the published background video renders before — and outside — the gate, so it keeps looping');
  assert.ok(published.includes('</>)}</main>'), 'the published overlay closes the gate before the page ends');
  const staging = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  assert.ok(staging.includes('if(runtime.backgroundOnly)return <>{bg && <OverlayAsset asset={bg} background playing'), 'the staging preview returns only the background video when background-only is on');
  assert.ok(staging.includes('{!runtime.backgroundOnly && (<><StandingTools'), 'the staging preview hides the standing tools, runs, engines and YouTube player when background-only is on');

  console.log('PASS: Clear Board hides every overlay element except the looping background video on press 1, brings back exactly what was showing on press 2, deletes nothing, repeats, resets, and is a reusable per-press button.');
})().catch(e => { console.error(e); process.exit(1); });
