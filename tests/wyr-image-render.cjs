const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');

// Would You Rather image draws must actually RENDER on the overlay
// (Jessica, 2026-12-18 22:04 CST, staging test): Press 1 drew
// "#13.png" — the dashboard registered the press, the pick showed
// on the dashboard, the overlay DOM held an image element named
// "#13.png" — and nothing appeared on the overlay. Two defects in
// the one render path:
//   1. The <img> was fed the asset's stored presigned URL verbatim.
//      That URL is minted with a 7-day expiry, and a direct
//      cross-origin fetch of it can fail silently — so the element
//      lands in the DOM and never decodes. The rest of the app
//      resolves server-stored assets through the same-origin
//      asset route; the drawn-image path never did.
//   2. The drawn image's frame div sat at zIndex 40, below every
//      text card at 50 — so a draw made while the trivia question
//      was still up never appeared at all, behind the card.

// ---------- Part A: the display URL (pure lib) ----------
const { displayAssetUrl } = load('lib/asset-store.ts');
assert.equal(
  displayAssetUrl({ storageKey: 'projects/project-1794933069810/abc123-13.png', name: '#13.png', type: 'image/png', url: 'https://example.test/expired-presigned?X-Amz-Expires=1' }),
  '/api/assets/content?key=projects%2Fproject-1794933069810%2Fabc123-13.png',
  'a server-stored asset loads through the same-origin asset route, not the stored presigned URL',
);
assert.equal(
  displayAssetUrl({ storageKey: 'projects/project-1/uuid-a b.png', name: 'a b.png', type: 'image/png', url: 'https://example.test/old' }),
  '/api/assets/content?key=projects%2Fproject-1%2Fuuid-a%20b.png',
  'the asset key is encoded in the route URL',
);
assert.equal(
  displayAssetUrl({ storageKey: 'wyr-img', name: 'wyr-1.png', type: 'image/png', url: 'https://example.test/wyr.png' }),
  'https://example.test/wyr.png',
  'a browser-stored asset keeps its stored URL — the route cannot serve it',
);
assert.equal(
  displayAssetUrl({ name: 'plain.png', type: 'image/png', url: 'https://example.test/plain.png' }),
  'https://example.test/plain.png',
  'an asset with no storage key keeps its stored URL',
);
assert.equal(
  displayAssetUrl({ storageKey: 'projects/project-1/abc.png', name: 'x.png', type: 'image/png' }),
  '/api/assets/content?key=projects%2Fproject-1%2Fabc.png',
  'a server-stored asset with no stored URL still resolves through the route',
);
assert.equal(
  displayAssetUrl({ name: 'x.png', type: 'image/png' }),
  undefined,
  'an asset with no URL at all resolves to nothing',
);
console.log('PASS: a drawn image loads through the same-origin asset route for server-stored assets, and keeps its stored URL otherwise.');

// ---------- Part B: the drawn image in the render ----------
// jsdom has no layout, so the harness stubs the measurements the fit
// reads: the host is a 1920x1080 overlay, and the probe measures text
// with a greedy word-wrap estimator (Arial averages half an em per
// character, line-height 1.2 — the same 1.2 the probe CSS sets).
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
  // The overlay host is 1920x1080.
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientWidth', { get() { return 1920; }, configurable: true });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientHeight', { get() { return 1080; }, configurable: true });
  // Greedy word-wrap measurement for the probe: words wrap whole,
  // a single word longer than the line shrinks the font instead.
  const wrapSize = el => {
    const font = parseFloat(el.style.fontSize) || 16;
    const width = parseFloat(el.style.width) || 0;
    if (!width) return { height: 0, width: 0 };
    const text = el.textContent || '';
    const cw = 0.5 * font;
    const words = text.split(/\s+/).filter(Boolean);
    let lines = 1, lineW = 0, maxW = 0;
    for (const word of words) {
      const ww = word.length * cw;
      if (lineW > 0 && lineW + cw + ww > width) { maxW = Math.max(maxW, lineW); lines += 1; lineW = ww; }
      else lineW += (lineW > 0 ? cw : 0) + ww;
    }
    maxW = Math.max(maxW, lineW);
    return { height: lines * font * 1.2, width: maxW };
  };
  Object.defineProperty(dom.window.HTMLElement.prototype, 'scrollHeight', { get() { return wrapSize(this).height; }, configurable: true });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'scrollWidth', { get() { return wrapSize(this).width; }, configurable: true });

  const { default: QuestionCards } = compileQuestionCards();
  const FRAME_KEY = 'projects/project-1/980ff67f-yippee-ki-yay-frame-with-scoreboards.jpg';
  const frameAsset = { storageKey: FRAME_KEY, name: 'yippee-ki-yay-frame-with-scoreboards.jpg', type: 'image/jpeg', url: 'https://example.test/frame.jpg' };
  // The drawn pick from the failing test: a server-stored image
  // whose stored URL is a stale presigned URL.
  const wyrServerAsset = { storageKey: 'projects/project-1/abc123-13.png', name: '#13.png', type: 'image/png', url: 'https://example.test/expired-presigned?X-Amz-Expires=1' };
  const wyrLocalAsset = { storageKey: 'wyr-img', name: 'wyr-1.png', type: 'image/png', url: 'https://example.test/wyr.png' };

  async function render(element) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await React.act(async () => root.render(element));
    return { container, root, unmount: async () => { await React.act(async () => root.unmount()); container.remove(); } };
  }
  const px2 = n => Math.round(n * 100) / 100;
  const framedCard = overrides => ({
    backgroundKey: FRAME_KEY, x: 0, y: 0, width: 100, height: 100,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
    fontSize: 48, padding: 28, textColor: '#ffffff', alignment: 'center', vertical: 'center',
    fontFamily: 'Arial, sans-serif', backgroundColor: '#101827', accentColor: '#20e8ff',
    ...overrides,
  });
  function cardProject(tools, assets) {
    return {
      id: 'wyr-render', name: 'WYR render', kind: 'talk', status: 'Draft', updatedAt: 'now',
      assets, assetPools: [], compositions: [], controls: [], gameTools: tools,
      wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
      gamePlan: {},
    };
  }
  const triviaTool = (overrides = {}) => ({
    id: 'cards', type: 'question-card', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true,
    config: { poolId: 'list1', questionCard: framedCard(), answerCard: framedCard(), ...overrides },
  });
  const pickerTool = (overrides = {}) => ({
    id: 'pick-five', type: 'random-picker', name: 'Would You Rather', enabled: true, inToolbox: true, inOverlayBuild: true,
    config: { source: 'images', questionCard: framedCard(), answerCard: framedCard(), ...overrides },
  });
  const drawState = (overrides = {}) => ({
    version: 1, gameId: 'g1', used: ['q1'],
    question: { id: 'q1', question: 'The Rhine River originates in the Alps of which country?', answer: 'Switzerland' },
    shownAt: Date.now(), revealAt: null, cleared: false, selectedDesign: {}, ...overrides,
  });

  // A framed draw from a server-stored asset loads through the
  // asset route — never the stale stored URL — at the locked fit.
  {
    const project = cardProject([pickerTool()], [frameAsset, wyrServerAsset]);
    const state = drawState({ question: { id: 'wyr-13', question: '#13.png', answer: '' }, selectedAssetKey: 'projects/project-1/abc123-13.png' });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { 'pick-five': state } }));
    const img = container.querySelector('img[alt="#13.png"]');
    assert(img, 'a drawn Would You Rather image renders on the overlay');
    assert.equal(img.getAttribute('src'), '/api/assets/content?key=projects%2Fproject-1%2Fabc123-13.png', 'the image loads through the same-origin asset route, not the stale stored URL');
    assert.deepEqual(
      { x: px2(parseFloat(img.style.left) / 100 * 1920), y: px2(parseFloat(img.style.top) / 100 * 1080), width: px2(parseFloat(img.style.width) / 100 * 1920), height: px2(parseFloat(img.style.height) / 100 * 1080) },
      { x: 428, y: 270, width: 1064, height: 559 },
      'the image still sits at the locked 1064x559 fit at 428,270',
    );
    assert.equal(img.style.objectFit, 'cover', 'the image fills the locked fit (cover)');
    // The WYR pool's own rule (Jessica, 2026-12-18): a Would You
    // Rather image is an IMAGE, not a card — it renders directly
    // on the frame, with NO black card behind it. The black card
    // is only for text (Trivia questions and answers, Pick Five
    // topics). The image's only backing is the frame image itself.
    assert.equal(container.querySelector('.fitted-card'), null, 'a Would You Rather image draw renders no black card');
    assert.equal(container.querySelector('.fitted-card-text'), null, 'a Would You Rather image draw renders no black-card text layer');
    assert(img.parentElement && img.parentElement.style.backgroundImage.includes('frame.jpg'), 'the image sits directly on the frame image, with nothing between them');
    await unmount();
  }
  // The frame with the image on it is ONE item (Jessica,
  // 2026-12-18): the button press calls it onto the overlay as a
  // unit — the draw lands on the visible card behind the scenes,
  // and the press shows the card with the draw on it as one single
  // item — and clearing the draw takes the whole thing off as a
  // unit. Frame and image never separate, and no bare image or
  // empty frame is left behind.
  {
    const project = cardProject([pickerTool()], [frameAsset, wyrServerAsset]);
    const state = drawState({ question: { id: 'wyr-13', question: '#13.png', answer: '' }, selectedAssetKey: 'projects/project-1/abc123-13.png', cleared: true });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { 'pick-five': state } }));
    assert.equal(container.querySelector('img[alt="#13.png"]'), null, 'a cleared draw shows no image');
    assert.equal(container.querySelector('div[style*="frame.jpg"]'), null, 'a cleared draw leaves no frame behind either — the item leaves as one unit');
    await unmount();
  }
  // When the asset route cannot serve the image (an anonymous
  // viewer on the published overlay), the image falls back to the
  // stored URL once — instead of staying broken — and a second
  // error does not loop it.
  {
    const project = cardProject([pickerTool()], [frameAsset, wyrServerAsset]);
    const state = drawState({ question: { id: 'wyr-13', question: '#13.png', answer: '' }, selectedAssetKey: 'projects/project-1/abc123-13.png' });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { 'pick-five': state } }));
    const img = container.querySelector('img[alt="#13.png"]');
    assert(img, 'a drawn image renders before the fallback');
    await React.act(async () => { img.dispatchEvent(new dom.window.Event('error', { bubbles: true })); });
    assert.equal(img.getAttribute('src'), 'https://example.test/expired-presigned?X-Amz-Expires=1', 'a failed asset-route load falls back to the stored URL');
    await React.act(async () => { img.dispatchEvent(new dom.window.Event('error', { bubbles: true })); });
    assert.equal(img.getAttribute('src'), 'https://example.test/expired-presigned?X-Amz-Expires=1', 'a second error does not loop the fallback');
    await unmount();
  }
  // A draw from a browser-stored asset keeps its stored URL — the
  // route cannot serve it, so no fallback dance is needed.
  {
    const project = cardProject([pickerTool()], [frameAsset, wyrLocalAsset]);
    const state = drawState({ question: { id: 'wyr-1', question: 'wyr-1.png', answer: '' }, selectedAssetKey: 'wyr-img' });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { 'pick-five': state } }));
    const img = container.querySelector('img[alt="wyr-1.png"]');
    assert(img, 'a browser-stored draw renders');
    assert.equal(img.getAttribute('src'), 'https://example.test/wyr.png', 'a browser-stored draw keeps its stored URL');
    await unmount();
  }
  // A draw made while the trivia question is still up sits ABOVE
  // the trivia card: the drawn image is the current card on the
  // frame, so its layer is higher than the text card's — the
  // overlay shows the draw, not only the question underneath.
  {
    const project = cardProject([triviaTool(), pickerTool()], [frameAsset, wyrServerAsset]);
    const states = {
      cards: drawState(),
      'pick-five': drawState({ question: { id: 'wyr-13', question: '#13.png', answer: '' }, selectedAssetKey: 'projects/project-1/abc123-13.png' }),
    };
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states }));
    const triviaCard = container.querySelector('.fitted-card');
    assert(triviaCard, 'the trivia question is still showing underneath');
    const img = container.querySelector('img[alt="#13.png"]');
    assert(img, 'the drawn image renders while the trivia question is showing');
    const frameDiv = img.parentElement;
    assert(frameDiv && frameDiv.style.backgroundImage.includes('frame.jpg'), 'the image sits on the frame behind it');
    assert(
      parseFloat(frameDiv.style.zIndex) > parseFloat(triviaCard.style.zIndex),
      `the drawn image layer (zIndex ${frameDiv.style.zIndex}) sits above the trivia card (zIndex ${triviaCard.style.zIndex})`,
    );
    await unmount();
  }
  console.log('PASS: a drawn Would You Rather image renders on the overlay through the asset route (with a stored-URL fallback), at the locked fit, above a text card still showing underneath.');
})().catch(error => { console.error(error); process.exit(1); });
