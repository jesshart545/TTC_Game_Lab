const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict'), ts = require('typescript'), React = require('react'), { renderToStaticMarkup } = require('react-dom/server'), load = require('./load.cjs');
const { healProjectDocument } = load('lib/sequence-repair.ts');

// The Wheel cycle (Jessica, 2026-12-20 06:52 CST): press 1 SHOWS
// the wheel paused on the overlay, press 2 SPINS it, press 3 HIDES
// it. On 2026-12-20 14:54 CST Jessica reported press 2 did not spin
// the wheel on the live site. The runtime's happy path already
// replaced the run on a re-fire, so the cycle is locked at three
// levels: the show is a real paused state (a re-fire cannot be
// mistaken for a spin, and a spin cannot be swallowed by a stale
// run), the heal rewrites any wheel sequence — whatever its label
// or step targets — to the canonical shape, and the sequence itself
// is driven through the real runtime here, not just the primary
// button (the earlier status test only fired the primary directly).

function yippeeProject(sequenceVariant) {
  const project = {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [],
    gameTools: [
      { id: 'pool-trivia', type: 'trivia-list', name: 'Trivia Pool', enabled: true, inToolbox: true, config: { questions: [{ question: 'Q1', answer: 'A1' }] } },
      { id: 'card-trivia', type: 'question-card', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true, config: { poolId: 'pool-trivia' } },
      { id: 'list-movies', type: 'card-list', name: 'Movies (100)', enabled: true, inToolbox: true, config: { cards: [{ id: 'm1', text: 'Gladiator (2000)', design: {} }, { id: 'm2', text: 'Remember the Titans (2000)', design: {} }] } },
      { id: 'picker-movies', type: 'random-picker', name: 'Movie Clip', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list-movies', dashboardOnly: true } },
      { id: 'wheel-1', type: 'wheel', name: 'Game Wheel', enabled: true, inToolbox: true, inOverlayBuild: true, config: { segments: ['Movie Clip'] } },
    ],
    controls: [
      { id: 'primary-1', label: 'Spin wheel', action: 'tool.wheel-1', detail: '', sequenceOnly: true, toolIds: ['wheel-1'] },
      { id: 'hide-1', label: 'Hide Game Wheel', action: 'result.hide.primary-1', detail: 'Stop this item and remove its result from the overlay.', sequenceOnly: true },
    ],
  };
  const step = (id, refId, label) => ({ id, kind: 'control', refId, label, timing: { mode: 'immediate' } });
  if (sequenceVariant === 'canonical') {
    project.controls.push({ id: 'seq-1', label: 'Wheel', action: 'sequence', detail: 'Each press runs the next action; repeats after the last.', buttonMode: 'chain', sequenceMode: 'per-press', toolIds: ['wheel-1'], chain: [step('s1', 'primary-1', 'Wheel · Show wheel'), step('s2', 'primary-1', 'Wheel · Spin wheel'), step('s3', 'hide-1', 'Wheel · Hide wheel')] });
  }
  if (sequenceVariant === 'stale-all-4') {
    project.controls.push({ id: 'seq-1', label: 'Game Wheel', action: 'sequence', buttonMode: 'chain', sequenceMode: 'all', toolIds: ['wheel-1'], chain: [step('s1', 'primary-1', 'Wheel · Show wheel'), step('s2', 'primary-1', 'Wheel · Spin wheel'), step('s3', 'hide-1', 'Wheel · Hide wheel'), step('s4', 'primary-1', 'Wheel · Spin wheel')] });
  }
  if (sequenceVariant === 'stale-step-2') {
    // Step 2 points at a legacy spin control that does nothing (the
    // project has no legacy p.wheel), so before the heal press 2 was
    // a dead press: the wheel showed on press 1 and hid on press 3,
    // but never spun.
    project.controls.push({ id: 'legacy-spin', label: 'Spin', action: 'wheel.spin', detail: '', sequenceOnly: true });
    project.controls.push({ id: 'seq-1', label: 'Game Wheel', action: 'sequence', buttonMode: 'chain', sequenceMode: 'per-press', toolIds: ['wheel-1'], chain: [step('s1', 'primary-1', 'Wheel · Show wheel'), step('s2', 'legacy-spin', 'Wheel · Spin wheel'), step('s3', 'hide-1', 'Wheel · Hide wheel')] });
  }
  return project;
}

function makeRuntime(testProject, lines) {
  const timerRuntime = load('lib/timer-controls.ts');
  const coins = load('lib/coin-cycle.ts'), chances = load('lib/coin-toss.ts'), connections = load('lib/control-connections.ts');
  const questionCards = load('lib/question-cards.ts');
  const slots = []; let cursor = 0; const exports = {};
  const react = {
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef: initial => { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; },
    useEffect() {}, useCallback: fn => fn,
  };
  const dependencies = {
    '../lib/timer-controls': timerRuntime, '../lib/question-cards': questionCards, '../lib/coin-cycle': coins,
    '../lib/coin-toss': chances, '../lib/control-connections': connections,
    '../lib/yippee-wheel-draw': load('lib/yippee-wheel-draw.ts'), '../lib/project': load('lib/project.ts'),
    '../lib/bank': load('lib/bank.ts'), '../lib/dj-deck': load('lib/dj-deck.ts'), '../lib/sound-board': load('lib/sound-board.ts'),
    '../lib/sequences': load('lib/sequences.ts'), '../lib/board-design': load('lib/board-design.ts'),
    '../lib/game-tools': load('lib/game-tools.ts'), '../lib/plinko-art': load('lib/plinko-art.ts'),
    '../lib/chance-art': load('lib/chance-art.ts'), '../lib/tool-style': load('lib/tool-style.ts'),
    '../lib/build-controls': load('lib/build-controls.ts'),
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports, require: id => id === 'react' ? react : id === 'react/jsx-runtime' ? require(id) : dependencies[id] || {},
    crypto: require('node:crypto').webcrypto, setTimeout, clearTimeout, Date, Math, Uint32Array, AbortController,
  });
  return () => { cursor = 0; return exports.useRuntimeActions(testProject, undefined, undefined, undefined, line => { lines.push(line); }); };
}

async function driveCycle(variant) {
  const lines = [];
  const project = healProjectDocument(yippeeProject(variant));
  const seq = project.controls.find(c => c.action === 'sequence' && /wheel/i.test(c.label || ''));
  assert(seq, `${variant}: a Wheel sequence exists after the heal`);
  assert.equal(seq.sequenceMode, 'per-press', `${variant}: the wheel sequence runs one step per press`);
  assert.equal((seq.chain || []).length, 3, `${variant}: the wheel sequence is the locked 3 steps`);
  assert.equal(seq.chain[1].refId, project.controls.find(c => c.action === 'tool.wheel-1').id, `${variant}: press 2 fires the shared primary button`);
  const render = makeRuntime(project, lines);
  const run = () => render().runs[0];
  // Press 1 shows the wheel PAUSED: one run, paused, no spin counted,
  // and no draw — drawing on the show would consume a pool item for a
  // category the wheel never landed on.
  const settled1 = render().fire(seq);
  assert(settled1 && typeof settled1.then === 'function', `${variant}: press 1 returns its outcome`);
  assert.equal((await settled1).ok, true, `${variant}: press 1 succeeds`);
  assert.equal(render().runs.length, 1, `${variant}: press 1 shows the wheel on the overlay`);
  assert.equal(run().tool.id, 'wheel-1', `${variant}: the run on the overlay is the wheel`);
  assert.equal(run().wheelPaused, true, `${variant}: press 1 shows the wheel paused, not spinning`);
  assert.equal(run().spinNumber, 0, `${variant}: a show is not a spin, so no spin is counted yet`);
  assert.equal(lines.length, 0, `${variant}: press 1 draws nothing, so the status box stays as it was`);
  // Press 2 spins the wheel: the run is REPLACED (a new run id, a
  // fresh start), it is no longer paused, the first spin is counted,
  // and the draw happens behind the scenes with its line.
  const runId1 = run().id;
  const settled2 = render().fire(seq);
  assert.equal((await settled2).ok, true, `${variant}: press 2 succeeds`);
  assert.equal(render().runs.length, 1, `${variant}: press 2 keeps the one wheel on the overlay`);
  assert.notEqual(run().id, runId1, `${variant}: press 2 replaces the wheel run, so the spin restarts from the beginning`);
  assert.equal(run().wheelPaused, false, `${variant}: press 2 spins the wheel`);
  assert.equal(run().spinNumber, 1, `${variant}: press 2 is the first spin`);
  assert.equal(lines.length, 1, `${variant}: press 2 writes one line to the status box`);
  assert.match(lines[0], /^Wheel → Movie Clip → .+ \(\d{4}\)$/, `${variant}: the status box shows the drawn category and the title for a clip category`);
  // Press 3 hides the wheel from the overlay.
  const settled3 = render().fire(seq);
  assert.equal((await settled3).ok, true, `${variant}: press 3 succeeds`);
  assert.equal(render().runs.length, 1, `${variant}: press 3 marks the wheel exiting`);
  assert(run().exitingAt, `${variant}: the wheel run is exiting on press 3`);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(render().runs.length, 0, `${variant}: the wheel is gone from the overlay after press 3`);
  // Press 1 again shows it paused once more — and the spin count is
  // kept, so the next spin reads as the second spin, not the first.
  const settled4 = render().fire(seq);
  assert.equal((await settled4).ok, true, `${variant}: press 1 again succeeds`);
  assert.equal(render().runs.length, 1, `${variant}: press 1 shows the wheel again after a hide`);
  assert.equal(run().wheelPaused, true, `${variant}: showing the wheel again is paused, not a spin`);
  assert.equal(run().spinNumber, 1, `${variant}: the spin count survives a hide and a re-show`);
  assert.equal(lines.length, 1, `${variant}: showing the wheel again draws nothing`);
}

(async () => {
  await driveCycle('canonical');
  console.log('PASS: the canonical Wheel sequence shows paused on press 1, spins on press 2, hides on press 3.');
  await driveCycle('stale-all-4');
  console.log('PASS: the stale 4-step Game Wheel chain heals to the locked cycle and spins on press 2.');
  await driveCycle('missing');
  console.log('PASS: a missing Wheel sequence is minted and spins on press 2.');
  await driveCycle('stale-step-2');
  console.log('PASS: a Game Wheel chain whose spin step pointed at a dead control heals to the shared primary and spins on press 2.');
})().catch(error => { console.error(error); process.exitCode = 1; });

// ---------- the paused wheel renders paused ----------
// Press 1 must LOOK paused: "Ready to spin", the idle sheen, the disc
// still, no result revealed and no landed readout — while a spinning
// wheel still reads "Spinning…". A landed wheel shows NO text below
// it (Jessica, 2026-12-22): no result name, no landed-category line
// — the winning segment is still highlighted on the disc itself —
// and it still counts the spin.
{
  const exportsObject = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/ChanceTools.tsx', 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: exportsObject, require: id => id.endsWith('.css') ? {} : require(id), Math });
  const { WheelDisplay } = exportsObject;
  const six = ['TRIVIA', 'PICK FIVE', 'TV THEME SONGS', 'MOVIE CLIP', 'WOULD YOU RATHER', 'NAME THAT ARTIST'];
  let html = renderToStaticMarkup(React.createElement(WheelDisplay, { entries: six, result: 'PICK FIVE', elapsed: 9000, paused: true, spinCount: 0, faceSrc: '/game-art/wheel-face-default.jpg' }));
  assert(html.includes('Ready to spin'), 'a paused wheel reads Ready to spin even long after it appeared');
  assert(html.includes('chance-wheel is-idle'), 'a paused wheel carries the idle sheen, not the spinning flapper');
  assert(!html.includes('Spinning'), 'a paused wheel never reads as spinning');
  assert(!html.includes('LANDED CATEGORY'), 'a paused wheel reveals no landed category');
  assert(!html.includes('>PICK FIVE</strong>'), 'a paused wheel reveals no result');
  assert(html.includes('Wheel ready to spin'), 'a paused wheel says so to assistive tech');
  html = renderToStaticMarkup(React.createElement(WheelDisplay, { entries: six, result: 'PICK FIVE', elapsed: 200, spinCount: 1, faceSrc: '/game-art/wheel-face-default.jpg' }));
  assert(html.includes('Spinning'), 'a spinning wheel still reads Spinning…');
  assert(html.includes('chance-wheel is-spinning'), 'a spinning wheel carries the spinning flapper');
  html = renderToStaticMarkup(React.createElement(WheelDisplay, { entries: six, result: 'PICK FIVE', elapsed: 4000, spinCount: 1, faceSrc: '/game-art/wheel-face-default.jpg' }));
  assert(!html.includes('LANDED CATEGORY'), 'a landed wheel shows no landed-category text below it');
  assert(!html.includes('>PICK FIVE</strong>'), 'a landed wheel shows no result name below it');
  assert(html.includes('Total spins: 1'), 'a landed wheel still counts the one spin');
  console.log('PASS: a paused wheel renders paused, a spinning wheel still spins, and a landed wheel shows no readout.');
}

// ---------- the cycle resyncs when the wheel is gone ----------
// The per-press position is saved in the browser (lib/sequences:
// it survives a reload, a remount and a new tab) but the wheel run
// is not — runs are in-memory, and Reset clears them without
// touching the saved position (components/RuntimeActionLayers
// resetGame). So after a Reset — or a reload — the overlay is empty
// while the saved position can still point at the hide step: the
// next press runs hide (a no-op) and the whole cycle shifts one
// press late. On 2026-12-20 ~16:00 CST the live re-check saw
// exactly that on a fresh load: press 1 showed nothing, press 2
// showed the wheel paused, press 3 spun it instead of hiding it.
// The cycle must resync from the overlay state: whenever no wheel
// run is showing, the next press starts at step 1 (show, paused).
(async () => {
  const lines = [];
  const project = healProjectDocument(yippeeProject('canonical'));
  const seq = project.controls.find(c => c.action === 'sequence' && /wheel/i.test(c.label || ''));
  assert(seq, 'resync: a Wheel sequence exists after the heal');
  const render = makeRuntime(project, lines);
  const run = () => render().runs[0];
  // Press 1 shows paused, press 2 spins — the saved position is
  // now past the show step, pointing at hide.
  assert.equal((await render().fire(seq)).ok, true, 'resync: press 1 succeeds');
  assert.equal(render().runs.length, 1, 'resync: press 1 shows the wheel');
  assert.equal(run().wheelPaused, true, 'resync: press 1 shows the wheel paused');
  assert.equal((await render().fire(seq)).ok, true, 'resync: press 2 succeeds');
  assert.equal(run().wheelPaused, false, 'resync: press 2 spins the wheel');
  assert.equal(run().spinNumber, 1, 'resync: press 2 is the first spin');
  // Reset clears the overlay — but not the saved position.
  render().resetGame();
  assert.equal(render().runs.length, 0, 'resync: Reset clears the wheel from the overlay');
  // The next press must start the cycle over at step 1 (show,
  // paused) — not run the saved hide step as a silent no-op.
  const settled = render().fire(seq);
  assert.equal((await settled).ok, true, 'resync: the press after Reset succeeds');
  assert.equal(render().runs.length, 1, 'resync: the press after Reset shows the wheel on the overlay');
  assert.equal(run().wheelPaused, true, 'resync: the press after Reset shows the wheel paused, not spinning');
  assert.equal(run().spinNumber, 0, 'resync: a show after Reset is not a spin');
  // And the cycle continues correctly from there: spin, then hide.
  assert.equal((await render().fire(seq)).ok, true, 'resync: the next press succeeds');
  assert.equal(run().wheelPaused, false, 'resync: the next press spins the wheel');
  assert.equal(run().spinNumber, 1, 'resync: the next press is the first spin after Reset');
  assert.equal((await render().fire(seq)).ok, true, 'resync: the hide press succeeds');
  assert(run().exitingAt, 'resync: the hide press removes the wheel from the overlay');
  console.log('PASS: after a Reset the Wheel cycle starts over at step 1 — no press is swallowed by a stale hide step.');
})().catch(error => { console.error(error); process.exitCode = 1; });
