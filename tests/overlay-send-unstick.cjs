const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');

// The overlay-send failure (Jessica, 2026-12-19 22:18 CST): pressing
// ANY dashboard button meant to send something to the overlay sent
// nothing — not even Reset, which should have taken the overlay back
// to the main background image. Three breaks combined into it:
//   1. A per-press button whose step threw stayed stuck on that step
//      forever — the Dec 18 Would You Rather draw was still showing,
//      so the draw step threw "Remove the current item before drawing
//      another", the progress never advanced, and the button could
//      never reach its hide step to clear the stale image.
//   2. The overlay render was gated on a stored URL the site strips
//      off saved files — an image draw, a text card, the frame, and
//      the background all refused to render when the asset carried
//      only its storage key, so the overlay rendered nothing at all.
//   3. The stale Dec 18 draw itself had to be cleared: the unstick
//      lets the button reach hide, and Reset returns a cleared state.

const { runSequence } = load('lib/sequences.ts');
const qc = load('lib/question-cards.ts');
const {
  YIPPEE_BLACK_CARD_BOX, YIPPEE_WYR_IMAGE_BOX,
  yippeeBlackCardTextBox, yippeeWyrImageBox, yippeeFramePresent,
  isQuestionCardFrameVisible, questionCardFrameUrl,
  cardTransition, cardPhase, scrubCardState,
} = qc;

const FRAME_KEY = 'projects/project-1/980ff67f-yippee-ki-yay-frame-with-scoreboards.jpg';
const WYR_KEY = 'projects/project-1/abc123-13.png';
// The Dec 18 stale draw: a Would You Rather image still showing,
// never hidden, never reset — "5 YEARS OF CONFINEMENT…", #13.png.
const staleWyrState = {
  version: 3, gameId: 'game-dec18', used: ['img-1'],
  question: { id: 'img-1', question: '5 YEARS OF CONFINEMENT…', answer: '' },
  selectedAssetKey: WYR_KEY, shownAt: Date.now(), revealAt: null, cleared: false, frameDrawn: true,
};
const framedCard = overrides => ({
  backgroundKey: FRAME_KEY, x: 0, y: 0, width: 100, height: 100,
  marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  fontSize: 48, padding: 28, textColor: '#ffffff', alignment: 'center', vertical: 'center',
  fontFamily: 'Arial, sans-serif', backgroundColor: '#101827', accentColor: '#20e8ff',
  ...overrides,
});
const wyrTool = (overrides = {}) => ({
  id: 'wyr', type: 'random-picker', name: 'Would You Rather', enabled: true, inToolbox: true, inOverlayBuild: true,
  config: { source: 'images', questionCard: framedCard(), answerCard: framedCard(), ...overrides },
});
const triviaTool = (overrides = {}) => ({
  id: 'cards', type: 'question-card', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true,
  config: { poolId: 'list1', questionCard: framedCard(), answerCard: framedCard(), ...overrides },
});

// ---------- Part A: a failed step still advances the per-press position ----------
(async () => {
  const project = {
    id: 'unstick-test', assets: [], assetPools: [], compositions: [],
    controls: [
      { id: 'wyr-draw', label: 'Draw', action: 'cards.draw.wyr' },
      { id: 'wyr-hide', label: 'Hide', action: 'cards.clear.wyr' },
      {
        id: 'wyr-btn', label: 'Would You Rather', action: 'sequence', sequenceMode: 'per-press',
        chain: [
          { kind: 'control', refId: 'wyr-draw', timing: { mode: 'immediate' } },
          { kind: 'control', refId: 'wyr-hide', timing: { mode: 'immediate' } },
        ],
      },
    ],
    gameTools: [wyrTool()],
  };
  const button = project.controls.find(c => c.id === 'wyr-btn');
  // A per-press cycle still advances on success, one step per press.
  const progressOk = {};
  const order = [];
  await runSequence(project, button, async c => { order.push(c.id); }, new AbortController().signal, progressOk);
  assert.deepEqual(order, ['wyr-draw'], 'per-press runs one step per press');
  assert.equal(progressOk['wyr-btn'].next, 1, 'a successful step advances the position');

  // The deadlock: the draw step throws because the stale image is
  // still showing — the button must NOT stay stuck on step 1.
  const progress = {};
  let state = { ...staleWyrState };
  await assert.rejects(
    runSequence(project, button, async c => {
      if (c.id === 'wyr-draw') throw new Error('Remove the current item before drawing another.');
      state = cardTransition(project, wyrTool(), state, 'clear', Date.now());
    }, new AbortController().signal, progress),
    /Remove the current item/,
    'a failed step still rejects, exactly as before',
  );
  // The failed draw advanced the position to step 2 (hide).
  assert.equal(progress['wyr-btn'].next, 1, 'a failed draw still advances the position to the hide step');
  // The next press reaches hide and clears the stale draw.
  await runSequence(project, button, async c => {
    assert.equal(c.id, 'wyr-hide', 'the press after a failed draw reaches the hide step');
    state = cardTransition(project, wyrTool(), state, 'clear', Date.now());
  }, new AbortController().signal, progress);
  assert.equal(state.cleared, true, 'the hide step clears the stale Dec 18 draw');
  assert.equal(progress['wyr-btn'].next, 0, 'after hide the cycle wraps back to draw');
  assert.equal(cardPhase(project, wyrTool(), state), 'hidden', 'the cleared draw no longer shows');
  console.log('PASS: a failed per-press step still advances, so the next press reaches hide and clears the stale draw.');
})().catch(e => { console.error(e); process.exitCode = 1; });

// ---------- Part B: the gates accept a renderable address ----------
// The frame asset as the site saves it: its presigned URL stripped,
// only the storage key left — a server-stored asset that resolves
// through the same-origin asset route.
const frameAssetNoUrl = { storageKey: FRAME_KEY, name: 'yippee-ki-yay-frame-with-scoreboards.jpg', type: 'image/jpeg' };
const projectKeyOnly = { id: 'key-only-test', assets: [frameAssetNoUrl], assetPools: [], compositions: [], controls: [], gameTools: [], overlay: {} };
const framedDesign = { backgroundKey: FRAME_KEY, x: 0, y: 0, width: 100, height: 100, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 };
assert.equal(yippeeFramePresent(projectKeyOnly, framedDesign), true, 'a frame whose asset resolves through the asset route is still present');
assert.deepEqual(
  JSON.parse(JSON.stringify(yippeeBlackCardTextBox(projectKeyOnly, framedDesign))),
  JSON.parse(JSON.stringify(YIPPEE_BLACK_CARD_BOX)),
  'a card on a storage-key-only frame still fits its text in the locked black-card box',
);
assert.deepEqual(
  JSON.parse(JSON.stringify(yippeeWyrImageBox(projectKeyOnly, framedDesign))),
  JSON.parse(JSON.stringify(YIPPEE_WYR_IMAGE_BOX)),
  'a Would You Rather image on a storage-key-only frame still keeps its locked box',
);
assert.equal(
  yippeeFramePresent({ ...projectKeyOnly, assets: [] }, framedDesign), false,
  'a named frame with no asset at all still may NOT show — the hard line stands',
);
const showingTriviaState = {
  version: 1, gameId: 'g1', used: ['q1'],
  question: { id: 'q1', question: 'What is the capital of France?', answer: 'Paris' },
  shownAt: Date.now(), revealAt: null, cleared: false,
};
assert.equal(
  isQuestionCardFrameVisible({ ...projectKeyOnly, gameTools: [triviaTool()] }, { cards: showingTriviaState }), true,
  'the frame is visible while a card shows on it, even when the frame asset resolves only through the asset route',
);
assert.equal(
  questionCardFrameUrl({ storageKey: 'projects/project-1/frame.jpg', name: 'yippee-ki-yay-frame-with-scoreboards.jpg' }),
  '/api/assets/content?key=projects%2Fproject-1%2Fframe.jpg',
  'a server-stored frame with no stored URL still resolves through the same-origin asset route',
);
assert.equal(
  questionCardFrameUrl({ storageKey: 'local-key', name: 'frame.jpg' }),
  undefined,
  'a browser-stored frame with no URL still resolves to nothing — the route cannot serve it',
);
console.log('PASS: the frame gates accept a renderable address, and the frame URL resolves through the asset route.');

// ---------- Part C: Reset clears the stale draw ----------{
const resetState = cardTransition(projectKeyOnly, wyrTool(), staleWyrState, 'new-game', Date.now());
assert.equal(resetState.cleared, true, 'Reset clears the showing draw');
assert.equal(resetState.question, null, 'Reset wipes the drawn question');
assert.equal(cardPhase(projectKeyOnly, wyrTool(), resetState), 'hidden', 'the reset state shows nothing on the overlay');
const scrubbedReset = scrubCardState(projectKeyOnly, wyrTool(), resetState);
assert.equal(scrubbedReset.frameDrawn, undefined, 'Reset strips the sticky frame flag from the cleared state');
console.log('PASS: Reset returns a cleared state for the stale draw, with the sticky frame flag stripped.');

// ---------- Part D: the drawn image renders from a storage key ----------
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
  const { default: QuestionCards } = compileQuestionCards();
  async function render(element) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await React.act(async () => root.render(element));
    return { container, unmount: async () => { await React.act(async () => root.unmount()); container.remove(); } };
  }
  // The drawn image and the frame both as the site saves them: no
  // stored URL anywhere, only storage keys.
  const wyrAssetNoUrl = { storageKey: WYR_KEY, name: '#13.png', type: 'image/png' };
  const project = {
    id: 'render-key-only', name: 'Render key only', kind: 'talk', status: 'Draft', updatedAt: 'now',
    assets: [frameAssetNoUrl, wyrAssetNoUrl], assetPools: [], compositions: [], controls: [],
    gameTools: [wyrTool()],
    wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
    gamePlan: {},
  };
  const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { wyr: staleWyrState } }));
  const img = container.querySelector('img');
  assert(img, 'a drawn image renders on the overlay even when its asset carries only a storage key');
  assert.equal(
    img.getAttribute('src'),
    '/api/assets/content?key=projects%2Fproject-1%2Fabc123-13.png',
    'the drawn image loads through the same-origin asset route, not a missing stored URL',
  );
  assert(
    container.innerHTML.includes('980ff67f-yippee-ki-yay-frame-with-scoreboards.jpg'),
    'the frame still fills the overlay behind the drawn image, from its storage key',
  );
  await unmount();
  console.log('PASS: a storage-key-only draw and frame render on the overlay through the asset route.');
})().catch(e => { console.error(e); process.exitCode = 1; });
