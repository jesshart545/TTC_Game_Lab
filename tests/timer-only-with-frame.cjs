const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');

// The countdown timer lives on the question-card frame's dynamite box
// (Jessica, 2026-12-17): it exists only while the frame is visible.
// No frame, no timer — it never shows on the backdrop, the YouTube
// frame, or on its own. A timer shown before a question is drawn
// appears once the card (and its frame) is up, and a timer whose card
// is cleared goes away with the frame. A shown-but-gated timer counts
// down invisibly and must never fire the steal trigger at zero with
// nothing on screen.

const qc = load('lib/question-cards.ts');
const { isQuestionCardFrameVisible } = qc;

function projectWith(tools, assets = []) {
  return { id: 'timer-frame-test', assets, assetPools: [], compositions: [], controls: [], gameTools: tools, overlay: {} };
}
const frameAsset = { storageKey: 'frame-key', name: 'image_9c05f11a.jpg', type: 'image/jpeg', url: 'https://example.test/frame.png' };
const unlinkedAsset = { storageKey: 'missing-key', name: 'gone.png', type: 'image/png' };
const framedDesign = { backgroundKey: 'frame-key', x: 0, y: 0, width: 100, height: 100 };
const plainDesign = { backgroundColor: '#101827', textColor: '#ffffff', fontSize: 48 };
const cardTool = (id, overrides = {}) => ({
  id, type: 'question-card', name: 'Question Cards', enabled: true, inToolbox: true, inOverlayBuild: true,
  config: { poolId: 'list1', questionCard: { ...plainDesign }, answerCard: { ...plainDesign }, ...overrides },
});
const pickerTool = (id, overrides = {}) => ({
  id, type: 'random-picker', name: 'Pick Five Draw', enabled: true, inToolbox: true, inOverlayBuild: true,
  config: { source: 'cards', listId: 'list1', questionCard: { ...plainDesign }, ...overrides },
});
const timerTool = (id = 'timer1', seconds = 20) => ({
  id, type: 'countdown', name: 'Timer', enabled: true, inToolbox: true, inOverlayBuild: true,
  config: { seconds, placement: { x: 46, y: 87, width: 8, height: 7 } },
});
const drawn = (overrides = {}) => ({
  version: 1, gameId: 'g1', used: ['q1'],
  question: { id: 'q1', question: 'Give five examples of a heist movie.', answer: 'Any five.' },
  shownAt: Date.now(), revealAt: null, cleared: false, selectedDesign: {}, ...overrides,
});
const cleared = { version: 1, gameId: 'g1', used: [], question: null, shownAt: 0, revealAt: null, cleared: true };

// ---------- Part A: the frame-visible rule (pure lib) ----------
assert.equal(isQuestionCardFrameVisible(projectWith([timerTool()]), {}), false, 'a timer-only project has no frame');
assert.equal(isQuestionCardFrameVisible(projectWith([cardTool('cards', { questionCard: { ...framedDesign } })], [frameAsset]), {}), false, 'a card tool with no state has no frame');
assert.equal(isQuestionCardFrameVisible(projectWith([cardTool('cards', { questionCard: { ...framedDesign } })], [frameAsset]), { cards: cleared }), false, 'a cleared card has no frame');
assert.equal(isQuestionCardFrameVisible(projectWith([cardTool('cards')], [frameAsset]), { cards: drawn() }), false, 'a drawn card with no frame background has no frame');
assert.equal(isQuestionCardFrameVisible(projectWith([cardTool('cards', { questionCard: { backgroundKey: 'missing-key' } })], [frameAsset]), { cards: drawn() }), false, 'a background key that resolves to no asset is no frame');
assert.equal(isQuestionCardFrameVisible(projectWith([cardTool('cards', { questionCard: { backgroundKey: 'missing-key' } })], [frameAsset, unlinkedAsset]), { cards: drawn() }), false, 'a background key resolving to an asset with no URL is no frame');
assert.equal(isQuestionCardFrameVisible(projectWith([cardTool('cards', { questionCard: { ...framedDesign } })], [frameAsset]), { cards: drawn() }), true, 'a drawn card on a framed design shows the frame');
assert.equal(isQuestionCardFrameVisible(projectWith([cardTool('cards', { questionCard: { ...framedDesign } })], [frameAsset]), { cards: drawn({ selectedAssetKey: 'wyr-img' }) }), true, 'an image draw on a framed design shows the frame');
assert.equal(isQuestionCardFrameVisible(projectWith([pickerTool('pick-five', { questionCard: { ...framedDesign } })], [frameAsset]), { 'pick-five': drawn() }), true, 'a drawn picker on a framed design shows the frame');
{
  const disabled = cardTool('cards', { questionCard: { ...framedDesign } });
  disabled.enabled = false;
  assert.equal(isQuestionCardFrameVisible(projectWith([disabled], [frameAsset]), { cards: drawn() }), false, 'a disabled card tool shows no frame');
}
{
  const unstaged = cardTool('cards', { questionCard: { ...framedDesign } });
  unstaged.inOverlayBuild = false;
  assert.equal(isQuestionCardFrameVisible(projectWith([unstaged], [frameAsset]), { cards: drawn() }), false, 'a card tool that is not staged shows no frame');
}
{
  const blank = { id: 'blank1', type: 'blank-card', name: 'Blank Card', enabled: true, inToolbox: true, inOverlayBuild: true, config: { questionCard: { ...framedDesign } } };
  assert.equal(isQuestionCardFrameVisible(projectWith([blank], [frameAsset]), { blank1: drawn() }), false, 'a blank card is not a frame target');
}
// The frame follows the current phase: the answer design governs
// after the reveal, the question design before it.
{
  const now = Date.now();
  const tool = cardTool('cards', { questionCard: { ...plainDesign }, answerCard: { ...framedDesign } });
  assert.equal(isQuestionCardFrameVisible(projectWith([tool], [frameAsset]), { cards: drawn({ revealAt: now - 1000 }) }, now), true, 'after the reveal the answer design carries the frame');
  assert.equal(isQuestionCardFrameVisible(projectWith([tool], [frameAsset]), { cards: drawn() }, now), false, 'before the reveal the question design without a frame shows none');
  const flipped = cardTool('cards', { questionCard: { ...framedDesign }, answerCard: { ...plainDesign } });
  assert.equal(isQuestionCardFrameVisible(projectWith([flipped], [frameAsset]), { cards: drawn({ revealAt: now - 1000 }) }, now), false, 'after the reveal a frameless answer design shows no frame');
}
console.log('PASS: the frame is visible exactly while a drawn card sits on a framed design (question or answer phase, card or picker).');

// ---------- Part B: the timer renders only with the frame ----------
const Null = () => null;
function compileQuestionCards() {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync('components/QuestionCards.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    require: id => {
      if (id === 'react') return React;
      if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
      if (id === './GameInfoTools') return { GameInfoOverlay: Null, DYNAMITE_BOX: { x: 46, y: 87, width: 8, height: 7 } };
      if (id.endsWith('.css')) return {};
      if (id === '../lib/tool-style') return load('lib/tool-style.ts');
      if (id === '../lib/game-tools') return load('lib/game-tools.ts');
      if (id === '../lib/question-cards') return load('lib/question-cards.ts');
      if (id === '../lib/asset-store') return load('lib/asset-store.ts');
      throw new Error('unstubbed import in QuestionCards harness: ' + id);
    },
    crypto: require('node:crypto').webcrypto,
    console, setTimeout, clearTimeout, setInterval, clearInterval, Date, Math,
    window: global.window, document: global.document,
    ResizeObserver: global.ResizeObserver,
  });
  return exports;
}

(async () => {
  const dom = new JSDOM('<!doctype html><html><body><main id="root"></main></body></html>', { url: 'https://example.test' });
  global.window = dom.window;
  global.document = dom.window.document;
  global.HTMLElement = dom.window.HTMLElement;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Object.defineProperty(dom.window.document, 'fonts', { value: { load: async () => [] }, configurable: true });

  const questionCardsExports = compileQuestionCards();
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
      './ChanceTools': { WheelDisplay: Null, DiceDisplay: Null, CoinDisplay: Null, PlinkoDisplay: Null, HigherLowerDisplay: Null, CliffhangerDisplay: Null },
      './CityCrimeSceneOverlay': { default: Null },
      '../lib/coin-cycle': { nextCoinPhase: () => 'show' },
      '../lib/timer-controls': load('lib/timer-controls.ts'),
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
      './QuestionCards': questionCardsExports,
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
      window: global.window, document: global.document,
      console, setInterval, clearInterval, setTimeout, clearTimeout,
    });
    return exports;
  }
  const { default: RuntimeActionLayers, useRuntimeActions } = compileRuntime();
  const expired = [];
  const runtimeApi = {};
  function Harness({ project, live }) {
    const runtime = useRuntimeActions(project, undefined, undefined, toolId => { expired.push(toolId); });
    runtimeApi.fire = control => { try { runtime.fire(control); } catch (e) { runtimeApi.error = e; } };
    runtimeApi.reset = () => runtime.resetGame();
    return React.createElement(RuntimeActionLayers, { runtime, project, live });
  }
  async function render(element) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await React.act(async () => root.render(element));
    return { container, root, unmount: async () => { await React.act(async () => root.unmount()); container.remove(); } };
  }
  function framedCardProject({ state = 'drawn', seconds = 20, framed = true } = {}) {
    const design = framed
      ? { backgroundKey: 'frame-key', x: 0, y: 0, width: 100, height: 100, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 }
      : { backgroundColor: '#101827', textColor: '#ffffff', fontSize: 48 };
    const tools = [
      { id: 'cards', type: 'question-card', name: 'Question Cards', enabled: true, inToolbox: true, inOverlayBuild: true,
        config: { poolId: 'list1', questionCard: { ...design }, answerCard: { ...design } } },
      timerTool('timer1', seconds),
      { id: 'list1', type: 'trivia-list', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: false,
        config: { questions: [{ question: 'Q1?', answer: 'A1' }, { question: 'Q2?', answer: 'A2' }] } },
    ];
    const states = {};
    if (state === 'drawn') states.cards = drawn();
    if (state === 'drawn-sticky') states.cards = drawn({ frameDrawn: true });
    if (state === 'cleared') states.cards = cleared;
    return {
      id: 'timer-frame-runtime', name: 'Timer frame runtime', kind: 'talk', status: 'Draft', updatedAt: 'now',
      assets: [frameAsset], assetPools: [], compositions: [],
      gameTools: tools,
      controls: [
        { id: 'c-show', label: 'Show Timer', detail: 'Show the timer', action: 'timer.show.timer1', toolIds: ['timer1'] },
        { id: 'c-toggle', label: 'Start / Stop Timer', detail: 'Start or stop the timer', action: 'timer.toggle.timer1', toolIds: ['timer1'] },
        { id: 'c-draw', label: 'Draw Question', detail: 'Draw a question', action: 'cards.show.cards', toolIds: ['cards'] },
        { id: 'c-clear', label: 'Clear Card', detail: 'Clear the card', action: 'cards.clear.cards', toolIds: ['cards'] },
      ],
      cardPreviewStates: states,
      wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
      gamePlan: {},
    };
  }
  const timerOnlyProject = (seconds = 20) => ({
    id: 'timer-frame-runtime', name: 'Timer frame runtime', kind: 'talk', status: 'Draft', updatedAt: 'now',
    assets: [frameAsset], assetPools: [], compositions: [],
    gameTools: [timerTool('timer1', seconds)],
    controls: [
      { id: 'c-show', label: 'Show Timer', detail: 'Show the timer', action: 'timer.show.timer1', toolIds: ['timer1'] },
      { id: 'c-toggle', label: 'Start / Stop Timer', detail: 'Start or stop the timer', action: 'timer.toggle.timer1', toolIds: ['timer1'] },
    ],
    wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
    gamePlan: {},
  });
  const timerSection = container => container.querySelector('section[aria-label="Timer"]');

  // A shown timer with no frame on the overlay renders nothing — no
  // timer on the backdrop, and no timer on its own.
  {
    const project = timerOnlyProject();
    const { container, unmount } = await render(React.createElement(Harness, { project, live: false }));
    await React.act(async () => runtimeApi.fire(project.controls[0]));
    assert.equal(timerSection(container), null, 'a shown timer with no frame renders nothing');
    await React.act(async () => runtimeApi.reset());
    await unmount();
  }
  // A shown timer with a drawn card on a framed design renders in
  // the dynamite box.
  {
    const project = framedCardProject({ state: 'drawn' });
    const { container, unmount } = await render(React.createElement(Harness, { project, live: false }));
    await React.act(async () => runtimeApi.fire(project.controls[0]));
    const section = timerSection(container);
    assert(section, 'a shown timer with a framed card drawn renders');
    assert.equal(section.style.left, '46%', 'the timer sits in the dynamite box with the frame up');
    assert.equal(section.style.top, '87%');
    assert.equal(section.textContent, '00:20', 'the timer shows only its MM:SS count in the box');
    await React.act(async () => runtimeApi.reset());
    await unmount();
  }
  // Clearing the card takes the frame — and the timer — away with it.
  {
    const project = framedCardProject({ state: 'drawn' });
    const { container, unmount } = await render(React.createElement(Harness, { project, live: false }));
    await React.act(async () => runtimeApi.fire(project.controls[0]));
    assert(timerSection(container), 'the timer renders while the framed card is drawn');
    await React.act(async () => runtimeApi.fire(project.controls[3]));
    assert.equal(timerSection(container), null, 'clearing the card hides the timer with the frame');
    await React.act(async () => runtimeApi.reset());
    await unmount();
  }
  // A card drawn and then cleared keeps the frame (the frame is one
  // persistent card) but the timer leaves with the card: frameDrawn
  // is sticky through a clear, so frame visibility alone would leave
  // "00:20" in the dynamite box with nothing drawn (re-test,
  // 2026-12-17: Show/Hide Timer produced a timer with no question
  // drawn). The timer needs a card actually showing, not just a frame.
  {
    const project = framedCardProject({ state: 'drawn-sticky' });
    const { container, unmount } = await render(React.createElement(Harness, { project, live: false }));
    await React.act(async () => runtimeApi.fire(project.controls[0]));
    assert(timerSection(container), 'the timer renders while the framed card is drawn, even with a sticky frame');
    await React.act(async () => runtimeApi.fire(project.controls[3]));
    assert.equal(timerSection(container), null, 'clearing the card hides the timer even though the frame stays drawn');
    await React.act(async () => runtimeApi.reset());
    await unmount();
  }
  // A timer shown before the frame appears comes up once a question
  // is drawn — Show/Hide still creates the run, the frame gates
  // only whether it renders.
  {
    const project = framedCardProject({ state: 'cleared' });
    const { container, unmount } = await render(React.createElement(Harness, { project, live: false }));
    await React.act(async () => runtimeApi.fire(project.controls[0]));
    assert.equal(timerSection(container), null, 'a shown timer stays hidden while the card is cleared');
    await React.act(async () => runtimeApi.fire(project.controls[2]));
    assert(timerSection(container), 'drawing a question brings the shown timer up with the frame');
    await React.act(async () => runtimeApi.reset());
    await unmount();
  }
  // A drawn card on an unframed design shows no timer either — the
  // box the timer sits on is the frame itself.
  {
    const project = framedCardProject({ state: 'drawn', framed: false });
    const { container, unmount } = await render(React.createElement(Harness, { project, live: false }));
    await React.act(async () => runtimeApi.fire(project.controls[0]));
    assert.equal(timerSection(container), null, 'a drawn card without a frame background shows no timer');
    await React.act(async () => runtimeApi.reset());
    await unmount();
  }
  // A running timer that reaches zero while the frame is down never
  // fires the steal trigger with nothing on screen.
  {
    expired.length = 0;
    const project = timerOnlyProject(1);
    const { container, unmount } = await render(React.createElement(Harness, { project, live: false }));
    await React.act(async () => runtimeApi.fire(project.controls[1]));
    assert.equal(timerSection(container), null, 'the running timer stays hidden without a frame');
    await React.act(async () => { await new Promise(resolve => setTimeout(resolve, 1800)); });
    assert.deepEqual(expired, [], 'a gated timer reaching zero does not fire the steal trigger');
    await React.act(async () => runtimeApi.reset());
    await unmount();
  }
  // The same running timer WITH the frame up fires the trigger at
  // zero, as before — the gate does not break normal expiry.
  {
    expired.length = 0;
    const project = framedCardProject({ state: 'drawn', seconds: 1 });
    const { container, unmount } = await render(React.createElement(Harness, { project, live: false }));
    await React.act(async () => runtimeApi.fire(project.controls[1]));
    assert(timerSection(container), 'the running timer renders with the frame up');
    await React.act(async () => { await new Promise(resolve => setTimeout(resolve, 1800)); });
    assert.deepEqual(expired, ['timer1'], 'a running timer with the frame up fires the trigger at zero');
    await React.act(async () => runtimeApi.reset());
    await unmount();
  }
  console.log('PASS: the timer renders only while the question-card frame is visible, appears once a question is drawn, leaves with the frame, and never fires the steal trigger at zero with nothing on screen.');
})().catch(error => { console.error(error); process.exit(1); });
