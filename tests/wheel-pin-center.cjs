const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');

// The Wheel is pinned to the centre of the overlay (Jessica,
// 2026-12-22): it used to land in a different vertical slot every
// time it was fired, because its top came from the index cascade
// (12 + index * (76 / count)%) — the slot moved with however many
// other runs were showing and the order they fired in, even when
// nothing else was visible (an invisible timer run still counts
// toward the list). The pin is a wheel-only override in ToolRun:
// left/top 50% with the standalone `translate` property centring
// the box on its own centre, spread last so it wins over the
// cascade, any saved placement and any dragged position. Every
// other tool keeps the cascade exactly as before.
//
// The test fires the wheel at different index/count slots and
// asserts its rendered section is always dead centre — and that a
// non-wheel tool fired in the same slots still follows the cascade.

const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');

const Null = () => null;
function compileRuntime() {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const stubs = {
    react: React,
    'react/jsx-runtime': require('react/jsx-runtime'),
    './OverlayAsset': { overlayAssetStyle: () => ({}) },
    '../lib/sequences': { runSequence: async () => {}, loadSequenceProgress: () => ({}), saveSequenceProgress: () => {}, isBackgroundMuteSequence: () => false },
    '../lib/control-connections': { controlConnectionError: () => '' },
    '../lib/board-design': { mediaKind: () => 'image' },
    '../lib/build-controls': load('lib/build-controls.ts'),
    './ChanceTools': { WheelDisplay: Null, DiceDisplay: Null, CoinDisplay: Null, PlinkoDisplay: Null, HigherLowerDisplay: Null, CliffhangerDisplay: Null, wheelColors: () => [], wheelVariant: () => 'classic' },
    './CityCrimeSceneOverlay': { default: Null },
    '../lib/coin-cycle': { nextCoinPhase: () => 'show' },
    '../lib/timer-controls': { timerAction: () => null, timerTransition: () => ({ visible: false }), singleTimerTool: () => null },
    '../lib/coin-toss': { coinOutcome: () => 'Heads' },
    './BoardDesigner': { BoardSurface: Null },
    './GameInfoTools': { GameInfoOverlay: Null },
    './TimerVideo': { default: Null },
    '../lib/game-tools': load('lib/game-tools.ts'),
    '../lib/plinko-art': load('lib/plinko-art.ts'),
    '../lib/chance-art': load('lib/chance-art.ts'),
    '../lib/bank': load('lib/bank.ts'),
    '../lib/dj-deck': load('lib/dj-deck.ts'),
    '../lib/sound-board': load('lib/sound-board.ts'),
    './QuestionCards': { default: Null, FittedCard: Null, StyledTimer: Null },
    '../lib/question-cards': load('lib/question-cards.ts'),
    '../lib/yippee-wheel-draw': load('lib/yippee-wheel-draw.ts'),
    '../lib/project': load('lib/project.ts'),
    '../lib/tool-style': load('lib/tool-style.ts'),
    '../lib/audio-unlock': load('lib/audio-unlock.ts'),
    './CompositionPlayer': { default: Null, defaultOverlayResult: { x: 0, y: 0, width: 100, height: 100, entrance: 'fade', exit: 'fade', entranceSeconds: 0.3, exitSeconds: 0.3, layer: 10 } },
    './GameToolEditor': { toolStyle: () => ({}), ToolArtwork: Null, overlayToolPlacement: () => ({}) },
  };
  vm.runInNewContext(code, {
    exports,
    require: id => {
      if (stubs[id]) return stubs[id];
      throw new Error('unstubbed import in RuntimeActionLayers harness: ' + id);
    },
    crypto: require('node:crypto').webcrypto,
    window: global.window,
    console,
    setInterval, clearInterval, setTimeout, clearTimeout,
  });
  return exports;
}

// The bare default stamp: the wheel was never positioned (the real
// Yippee wheel carries exactly this), so no saved placement and no
// dragged position can pin it — the cascade is all it had.
const defaultStamp = { x: 15, y: 20, width: 70, height: 60, layer: 20, entrance: 'none', exit: 'none', entranceSeconds: 0, exitSeconds: 0 };

function projectWith(wheelOverlayResult) {
  return {
    id: 'wheel-pin-1', name: 'Wheel Pin', kind: 'talk', status: 'Draft', updatedAt: 'now',
    assets: [], assetPools: [], compositions: [],
    gameTools: [
      { id: 'w1', type: 'wheel', name: 'Game Wheel', enabled: true, inToolbox: true, inOverlayBuild: false, config: { segments: ['A', 'B', 'C', 'D', 'E', 'F'] } },
      { id: 'd1', type: 'dice', name: 'Dice', enabled: true, inToolbox: true, inOverlayBuild: false, config: { sides: 6 } },
      { id: 'c1', type: 'coin-toss', name: 'Coin Toss', enabled: true, inToolbox: true, inOverlayBuild: false, config: {} },
    ],
    controls: [
      { id: 'c-wheel', label: 'Game Wheel', detail: 'Show the wheel', action: 'tool.w1', toolIds: ['w1'], overlayResult: wheelOverlayResult },
      { id: 'c-dice', label: 'Dice', detail: 'Roll the dice', action: 'tool.d1', toolIds: ['d1'], overlayResult: { ...defaultStamp } },
      { id: 'c-coin', label: 'Coin Toss', detail: 'Flip the coin', action: 'tool.c1', toolIds: ['c1'], overlayResult: { ...defaultStamp } },
    ],
    wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
    gamePlan: {},
  };
}

function assertWheelPinned(section, where) {
  assert.equal(section.style.left, '50%', `the wheel sits at left 50% (${where})`);
  assert.equal(section.style.top, '50%', `the wheel sits at top 50% (${where})`);
  assert.equal(section.style.translate, '-50% -50%', `the wheel is centred on its own centre (${where})`);
}

(async () => {
  const dom = new JSDOM('<!doctype html><html><body><main id="root"></main></body></html>', { url: 'https://example.test' });
  global.window = dom.window;
  global.document = dom.window.document;
  global.HTMLElement = dom.window.HTMLElement;
  global.IS_REACT_ACT_ENVIRONMENT = true;

  const { default: RuntimeActionLayers, useRuntimeActions } = compileRuntime();
  const api = {};
  function Harness({ project, live }) {
    const runtime = useRuntimeActions(project);
    api.fire = control => { try { runtime.fire(control); } catch { /* the page logs it */ } };
    api.reset = () => runtime.resetGame();
    return React.createElement(RuntimeActionLayers, { runtime, project, live });
  }
  const container = document.getElementById('root');
  const wheelSections = () => [...container.querySelectorAll('section[aria-label="Game Wheel"]')];
  const diceSections = () => [...container.querySelectorAll('section[aria-label="Dice"]')];
  const coinSections = () => [...container.querySelectorAll('section[aria-label="Coin Toss"]')];
  const project = projectWith({ ...defaultStamp });

  // 1. The wheel alone (index 0, count 1): the cascade would put it
  // at top 12%. The pin holds it dead centre.
  const root = createRoot(container);
  await React.act(async () => root.render(React.createElement(Harness, { project, live: false })));
  await React.act(async () => api.fire(project.controls[0]));
  assert.equal(wheelSections().length, 1, 'one wheel run renders after firing');
  assertWheelPinned(wheelSections()[0], 'alone on the overlay');
  assert.equal(wheelSections()[0].style.width, 'auto', 'the pin sets position only — the wheel keeps its content-sized width');
  await React.act(async () => { api.reset(); });
  // The pin is position-only: the wheel still appears only when
  // fired and hides when the run is cleared — it never stands on
  // the overlay on its own.
  assert.equal(wheelSections().length, 0, 'the wheel is gone after reset — the pin never makes it stand');

  // 2. The wheel fired second, after the dice (index 1, count 2):
  // the cascade would put it at top 50%. The pin holds it centre,
  // and the dice still follows the cascade.
  await React.act(async () => root.render(React.createElement(Harness, { project, live: false })));
  await React.act(async () => api.fire(project.controls[1]));
  await React.act(async () => api.fire(project.controls[0]));
  assert.equal(wheelSections().length, 1, 'one wheel run renders when fired second');
  assertWheelPinned(wheelSections()[0], 'fired second, after the dice');
  assert.equal(diceSections().length, 1, 'the dice run is still showing');
  assert.equal(diceSections()[0].style.left, '20%', 'a non-wheel tool keeps the cascade left');
  assert.equal(diceSections()[0].style.top, '12%', 'a non-wheel tool fired first keeps the cascade top');
  await React.act(async () => { api.reset(); });

  // 3. The wheel fired third, after the dice and the coin (index 2,
  // count 3): the cascade would put it at top 62.7%. The pin holds
  // it centre, and the coin still follows the cascade.
  await React.act(async () => root.render(React.createElement(Harness, { project, live: false })));
  await React.act(async () => api.fire(project.controls[1]));
  await React.act(async () => api.fire(project.controls[2]));
  await React.act(async () => api.fire(project.controls[0]));
  assert.equal(wheelSections().length, 1, 'one wheel run renders when fired third');
  assertWheelPinned(wheelSections()[0], 'fired third, after the dice and the coin');
  assert.equal(coinSections().length, 1, 'the coin run is still showing');
  assert.ok(Math.abs(parseFloat(coinSections()[0].style.top) - (12 + 76 / 3)) < 1e-9, 'a non-wheel tool fired second of three keeps the cascade top');
  await React.act(async () => { api.reset(); root.unmount(); });

  // 4. The wheel with a deliberate entrance and a dragged position:
  // the placement spread and the slide animation must not move it.
  // A slide entrance animates `transform`, and the pin centres with
  // the standalone `translate` property, so the two compose — the
  // wheel still slides in, and still settles dead centre.
  const root2 = createRoot(container);
  const slidProject = projectWith({ ...defaultStamp, entrance: 'slide', entranceSeconds: 0.5 });
  await React.act(async () => root2.render(React.createElement(Harness, { project: slidProject, live: false })));
  await React.act(async () => api.fire(slidProject.controls[0]));
  assert.equal(wheelSections().length, 1, 'one wheel run renders with a slide entrance');
  assertWheelPinned(wheelSections()[0], 'with a slide entrance and a dragged position');
  assert.ok(wheelSections()[0].style.animation.includes('overlay-slide'), 'the slide entrance still plays — the pin does not kill the appear animation');
  await React.act(async () => { api.reset(); root2.unmount(); });

  // 5. The published overlay (live) pins the wheel the same way —
  // both surfaces render through ToolRun.
  const root3 = createRoot(container);
  await React.act(async () => root3.render(React.createElement(Harness, { project, live: true })));
  await React.act(async () => api.fire(project.controls[1]));
  await React.act(async () => api.fire(project.controls[0]));
  assert.equal(wheelSections().length, 1, 'one wheel run renders on the published overlay');
  assertWheelPinned(wheelSections()[0], 'on the published overlay, fired second');
  await React.act(async () => { api.reset(); root3.unmount(); });

  console.log('PASS: the wheel is pinned dead centre — left 50%, top 50%, centred on itself — whether it fires alone, second or third, with a slide entrance, and on both the staging and published overlays; every other tool still follows the index cascade.');
})().catch(error => { console.error(error); process.exitCode = 1; });
