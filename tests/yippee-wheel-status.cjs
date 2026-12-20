const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict'), ts = require('typescript'), load = require('./load.cjs');
const { healProjectDocument } = load('lib/sequence-repair.ts');

// The Yippee project the wheel draws from: the pools the wheel
// landing picks from, the wheel itself, and its two buttons.
function yippeeProject() {
  return {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [],
    gameTools: [
      { id: 'pool-trivia', type: 'trivia-list', name: 'Trivia Pool', enabled: true, inToolbox: true, config: { questions: [
        { question: 'First question', answer: 'First answer' },
        { question: 'Second question', answer: 'Second answer' },
        { question: 'Third question', answer: 'Third answer' },
      ] } },
      { id: 'card-trivia', type: 'question-card', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true, config: { poolId: 'pool-trivia' } },
      { id: 'list-pickfive', type: 'card-list', name: 'Pick Five (298)', enabled: true, inToolbox: true, config: { cards: [
        { id: 'pf-1', text: 'Pick five one', design: {} }, { id: 'pf-2', text: 'Pick five two', design: {} },
      ] } },
      { id: 'picker-pickfive', type: 'random-picker', name: 'Pick Five', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list-pickfive' } },
      { id: 'list-movies', type: 'card-list', name: 'Movies (100)', enabled: true, inToolbox: true, config: { cards: [
        { id: 'movies-001', text: 'Gladiator (2000)', design: {} }, { id: 'movies-002', text: 'Remember the Titans (2000)', design: {} },
      ] } },
      { id: 'picker-movies', type: 'random-picker', name: 'Movie Clip', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list-movies', dashboardOnly: true } },
      { id: 'list-tv', type: 'card-list', name: 'TV Theme Songs (100)', enabled: true, inToolbox: true, config: { cards: [
        { id: 'tv-001', text: 'Show One (2001)', design: {} }, { id: 'tv-002', text: 'Show Two (2002)', design: {} },
      ] } },
      { id: 'picker-tv', type: 'random-picker', name: 'TV Theme Songs', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list-tv', dashboardOnly: true } },
      { id: 'list-artist', type: 'card-list', name: 'Name That Artist (100)', enabled: true, inToolbox: true, config: { cards: [
        { id: 'nta-001', text: 'Song One (2001)', design: {} }, { id: 'nta-002', text: 'Song Two (2002)', design: {} },
      ] } },
      { id: 'picker-artist', type: 'random-picker', name: 'Name That Artist', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list-artist', dashboardOnly: true } },
      { id: 'picker-wyr', type: 'random-picker', name: 'W U Rather Draw', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'images' } },
      { id: 'wheel-1', type: 'wheel', name: 'Game Wheel', enabled: true, inToolbox: true, inOverlayBuild: true, config: { segments: ['Movie Clip'] } },
    ],
    controls: [
      { id: 'primary-1', label: 'Spin wheel', action: 'tool.wheel-1', detail: '', sequenceOnly: true, toolIds: ['wheel-1'] },
      { id: 'hide-1', label: 'Hide Game Wheel', action: 'result.hide.primary-1', detail: 'Stop this item and remove its result from the overlay.', sequenceOnly: true },
    ],
  };
}

// ---------- (a) the status box shows the spin result ----------
// Jessica, 2026-12-20: the box shows the result of each wheel spin
// — the last drawn category, AND the title if that category was a
// clip category (the host needs the title to search YouTube). It
// does NOT show every button press. The draw happens on press 2
// (the spin), never on press 1 (the show).
(async () => {
  const timerRuntime = load('lib/timer-controls.ts');
  const coins = load('lib/coin-cycle.ts'), chances = load('lib/coin-toss.ts'), connections = load('lib/control-connections.ts');
  const questionCards = load('lib/question-cards.ts');
  const lines = [];
  function runtime(testProject) {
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
      crypto: require('node:crypto').webcrypto, setTimeout, clearTimeout, Date, Math, Uint32Array,
    });
    return () => { cursor = 0; return exports.useRuntimeActions(testProject, undefined, undefined, undefined, line => { lines.push(line); }); };
  }
  const project = yippeeProject();
  const primary = project.controls.find(c => c.id === 'primary-1');
  const hide = project.controls.find(c => c.id === 'hide-1');
  const render = runtime(project);
  // Press 1 shows the wheel — and draws NOTHING. Drawing on the
  // show would consume a pool item for a category the wheel never
  // landed on.
  render().fire(primary);
  assert.equal(render().runs.length, 1, 'press 1 shows the wheel on the overlay');
  assert.equal(render().runs[0].tool.id, 'wheel-1', 'the run on the overlay is the wheel');
  assert.equal(lines.length, 0, 'press 1 draws nothing, so the status box stays as it was');
  // Press 2 spins the wheel — the draw happens now, behind the
  // scenes, and the status box gets the category and the title.
  render().fire(primary);
  assert.equal(render().runs.length, 1, 'press 2 keeps the one wheel on the overlay');
  assert.equal(lines.length, 1, 'press 2 writes one line to the status box');
  assert.match(lines[0], /^Wheel → Movie Clip → (Gladiator \(2000\)|Remember the Titans \(2000\))$/, 'the status box shows the drawn category and the title for a clip category');
  // A later button press does not erase it: the line stands until
  // the next spin.
  render().fire({ id: 'bg-1', label: 'Show background', action: 'background.show.bg-1', detail: '', sequenceOnly: false });
  assert.equal(lines.length, 1, 'a later button press does not erase the draw line');
  assert.match(lines[0], /^Wheel → Movie Clip → /, 'the line still shows the last spin');
  // Press 3 hides the wheel from the overlay.
  render().fire(hide);
  assert.equal(render().runs.length, 1, 'press 3 marks the wheel exiting');
  assert(render().runs[0].exitingAt, 'the wheel run is exiting on press 3');
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(render().runs.length, 0, 'the wheel is gone from the overlay after press 3');
  // Press 1 again shows it once more.
  render().fire(primary);
  assert.equal(render().runs.length, 1, 'press 1 shows the wheel again after a hide');
  assert.equal(lines.length, 1, 'showing the wheel again draws nothing');
  console.log('PASS: the status box shows the drawn category and title after a press-2 spin, and the wheel hides on press 3.');
})().catch(error => { console.error(error); process.exitCode = 1; });

// ---------- (b) the stale 4-step chain is repaired ----------
// Jessica, 2026-12-20: the wheel sequence is press 1 show, press 2
// spin, press 3 hide. A stale 4-step 'all' chain — show, spin, hide,
// spin again — hides the wheel on press 3 and re-spins it in the
// same press, so it never stays hidden. The heal truncates it to
// the locked shape, taking the buttons from the chain itself.
{
  const project = yippeeProject();
  const step = (id, refId, label) => ({ id, kind: 'control', refId, label, timing: { mode: 'immediate' } });
  project.controls.push({
    id: 'seq-1', label: 'Game Wheel', action: 'sequence', buttonMode: 'chain', sequenceMode: 'all', toolIds: ['wheel-1'],
    chain: [step('s1', 'primary-1', 'Wheel · Show wheel'), step('s2', 'primary-1', 'Wheel · Spin wheel'), step('s3', 'hide-1', 'Wheel · Hide wheel'), step('s4', 'primary-1', 'Wheel · Spin wheel')],
  });
  const healed = healProjectDocument(project);
  const seq = healed.controls.find(c => c.id === 'seq-1');
  assert.equal(seq.sequenceMode, 'per-press', 'the repaired wheel sequence runs one step per press');
  assert.equal(seq.chain.length, 3, 'the stale 4-step chain is truncated to the locked 3 steps');
  assert.equal(seq.chain[0].refId, 'primary-1', 'press 1 shows the wheel');
  assert.equal(seq.chain[1].refId, 'primary-1', 'press 2 spins the wheel');
  assert.equal(seq.chain[2].refId, 'hide-1', 'press 3 hides the wheel');
  console.log('PASS: the stale 4-step wheel chain is repaired to show, spin, hide.');
}

// ---------- (c) the page keeps the draw line in the status box ----------
// The dashboard writes the draw line into the status box (the
// dash-screen) instead of the latest press line, and the box shows
// it until the next spin.
{
  const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  assert(page.includes('wheelDrawNote.current'), 'the page listens for the wheel draw line');
  assert(page.includes('setLastWheelDraw(line)'), 'the page keeps the draw line as the status box text');
  assert(page.includes('feedback={lastWheelDraw ?? eventLog[0]}'), 'the status box shows the last draw line first, falling back to the latest press');
  const review = fs.readFileSync('components/StageReview.tsx', 'utf8');
  assert(review.includes('{sequenceError || feedback}'), 'the status box shows the draw line (or an error), never every press');
  console.log('PASS: the page keeps the wheel draw line in the status box until the next spin.');
}
