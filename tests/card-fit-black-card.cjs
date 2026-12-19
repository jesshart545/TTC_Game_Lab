const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');

// Card-fit formatting (Jessica, 2026-12-18 18:37–18:39 CST): every
// trivia question, trivia answer, and Pick Five topic fits ENTIRELY
// within its 1084x720 black card on all four edges — no overflow, no
// clipping, nothing spilling off any side — centered on the card, in
// white, yellow, or fluorescent lettering. The card is 1084x720 at
// x=420, y=184 on the 1920x1080 Yippee Ki Yay frame, every time.
// And the hard line: no pool card shows on the overlay unless the
// frame is present at 1920x1080 first.

const qc = load('lib/question-cards.ts');
const { YIPPEE_BLACK_CARD_BOX, yippeeBlackCardTextBox, yippeeFramePresent } = qc;
const FRAME_KEY = 'projects/project-1/980ff67f-yippee-ki-yay-frame-with-scoreboards.jpg';

// ---------- Part A: the locked box and the gate (pure lib) ----------
assert.deepEqual(
  JSON.parse(JSON.stringify(YIPPEE_BLACK_CARD_BOX)),
  { x: 420 / 1920 * 100, y: 184 / 1080 * 100, width: 1084 / 1920 * 100, height: 720 / 1080 * 100 },
  'the locked black card is 1084x720 at x=420, y=184 on the 1920x1080 frame',
);
const px2 = n => Math.round(n * 100) / 100;
assert.deepEqual(
  { x: px2(YIPPEE_BLACK_CARD_BOX.x / 100 * 1920), y: px2(YIPPEE_BLACK_CARD_BOX.y / 100 * 1080), width: px2(YIPPEE_BLACK_CARD_BOX.width / 100 * 1920), height: px2(YIPPEE_BLACK_CARD_BOX.height / 100 * 1080) },
  { x: 420, y: 184, width: 1084, height: 720 },
  'the locked box measures exactly 1084x720 at 420,184 on a 1920x1080 overlay',
);

const frameAsset = { storageKey: FRAME_KEY, name: 'yippee-ki-yay-frame-with-scoreboards.jpg', type: 'image/jpeg', url: 'https://example.test/frame.jpg' };
const projectWithFrame = { id: 'fit-test', assets: [frameAsset], assetPools: [], compositions: [], controls: [], gameTools: [], overlay: {} };
const projectWithoutFrame = { ...projectWithFrame, assets: [] };
const framedDesign = { backgroundKey: FRAME_KEY, x: 0, y: 0, width: 100, height: 100, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 };
assert.deepEqual(
  JSON.parse(JSON.stringify(yippeeBlackCardTextBox(projectWithFrame, framedDesign))),
  JSON.parse(JSON.stringify(YIPPEE_BLACK_CARD_BOX)),
  'a card on the Yippee frame fits its text in the locked black-card box',
);
assert.equal(yippeeBlackCardTextBox(projectWithFrame, { backgroundKey: 'other-bg.png' }), null, 'a card on any other background keeps its own design geometry');
assert.equal(yippeeBlackCardTextBox(projectWithFrame, {}), null, 'a card with no background keeps its own design geometry');
assert.equal(yippeeBlackCardTextBox(projectWithoutFrame, framedDesign), null, 'a named frame with no asset never reaches a text box — the gate keeps it off the overlay');
assert.equal(yippeeFramePresent(projectWithFrame, framedDesign), true, 'a named frame whose asset resolves may show');
assert.equal(yippeeFramePresent(projectWithoutFrame, framedDesign), false, 'a named frame whose asset is missing may NOT show — the hard line');
assert.equal(yippeeFramePresent(projectWithoutFrame, { backgroundKey: 'other-bg.png' }), true, 'a card naming a different background is unaffected by the frame gate');
assert.equal(yippeeFramePresent(projectWithFrame, {}), true, 'a card naming no frame is unaffected by the frame gate');
console.log('PASS: the locked 1084x720 black-card box, and the frame-present gate (pure lib).');

// ---------- Part B: the fitted render ----------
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
  const wyrAsset = { storageKey: 'wyr-img', name: 'wyr-1.png', type: 'image/png', url: 'https://example.test/wyr.png' };

  async function render(element) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await React.act(async () => root.render(element));
    return { container, root, unmount: async () => { await React.act(async () => root.unmount()); container.remove(); } };
  }
  const framedCard = overrides => ({
    backgroundKey: FRAME_KEY, x: 0, y: 0, width: 100, height: 100,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
    fontSize: 48, padding: 28, textColor: '#ffffff', alignment: 'center', vertical: 'center',
    fontFamily: 'Arial, sans-serif', backgroundColor: '#101827', accentColor: '#20e8ff',
    ...overrides,
  });
  function cardProject(tools, assets) {
    return {
      id: 'fit-render', name: 'Fit render', kind: 'talk', status: 'Draft', updatedAt: 'now',
      assets, assetPools: [], compositions: [], controls: [], gameTools: tools,
      wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
      gamePlan: {},
    };
  }
  const triviaTool = (overrides = {}) => ({
    id: 'cards', type: 'question-card', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true,
    config: {
      poolId: 'list1',
      questionCard: framedCard(), answerCard: framedCard(),
      ...overrides,
    },
  });
  const pickerTool = (overrides = {}) => ({
    id: 'pick-five', type: 'random-picker', name: 'Pick Five Draw', enabled: true, inToolbox: true, inOverlayBuild: true,
    config: { source: 'cards', listId: 'list1', questionCard: framedCard(), answerCard: framedCard(), ...overrides },
  });
  const drawState = (overrides = {}) => ({
    version: 1, gameId: 'g1', used: ['q1'],
    question: { id: 'q1', question: 'The Pampas is a vast grassland region primarily found in which South American country?', answer: 'Argentina' },
    shownAt: Date.now(), revealAt: null, cleared: false, selectedDesign: {}, ...overrides,
  });
  const textBoxOf = container => {
    const card = container.querySelector('.fitted-card');
    assert(card, 'a card renders');
    const text = container.querySelector('.fitted-card-text');
    assert(text, 'a framed card renders its text in the black-card layer');
    return { card, text };
  };
  const assertLockedBox = (text, label) => {
    assert.equal(text.style.left, '420px', `${label}: the text sits at the black card's left edge`);
    assert.equal(text.style.top, '184px', `${label}: the text sits at the black card's top edge`);
    assert.equal(text.style.width, '1084px', `${label}: the text is exactly as wide as the black card`);
    assert.equal(text.style.height, '720px', `${label}: the text is exactly as tall as the black card`);
    assert.equal(text.style.textAlign, 'center', `${label}: the text is centered on the black card`);
    assert.equal(text.style.alignItems, 'center', `${label}: the text is centered vertically on the black card`);
  };

  // A real trivia question from the live pool fits the black card at
  // full size, centered, on the frame — the frame fills the overlay
  // behind it, with no border or panel painted over the frame art.
  {
    const project = cardProject([triviaTool()], [frameAsset]);
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { cards: drawState() } }));
    const { card, text } = textBoxOf(container);
    assert(card.style.backgroundImage.includes('frame.jpg'), 'the frame fills the overlay behind the question');
    assert.equal(card.style.border, '', 'no border is painted around the frame');
    assert.equal(text.style.backgroundImage, '', 'no panel is painted over the frame art behind the text');
    assertLockedBox(text, 'a trivia question');
    assert.equal(text.style.fontSize, '48px', 'a normal-length question keeps its full 48px size');
    assert.equal(text.style.color, 'rgb(255, 255, 255)', 'the question lettering is white on the black card');
    await unmount();
  }
  // The answer lands on the same black card, in the same box.
  {
    const project = cardProject([triviaTool()], [frameAsset]);
    const state = drawState({ revealAt: Date.now() - 1000 });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { cards: state } }));
    const { text } = textBoxOf(container);
    assertLockedBox(text, 'a trivia answer');
    assert(text.textContent.includes('Argentina'), 'the answer shows on the card');
    await unmount();
  }
  // A Pick Five topic sits on the same black card, centered, white.
  {
    const project = cardProject([
      pickerTool(),
      { id: 'list1', type: 'card-list', name: 'Pick Five Challenges', enabled: true, inToolbox: true, inOverlayBuild: false, config: { cards: [{ id: 'c1', text: 'Name five European capital cities', design: {} }] } },
    ], [frameAsset]);
    const state = drawState({ question: { id: 'c1', question: 'Name five European capital cities', answer: '' } });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { 'pick-five': state } }));
    const { text } = textBoxOf(container);
    assertLockedBox(text, 'a Pick Five topic');
    assert.equal(text.style.color, 'rgb(255, 255, 255)', 'the Pick Five lettering is white on the black card');
    await unmount();
  }
  // A very long question shrinks its font to stay inside the card —
  // the box never moves, never grows, never spills off any edge.
  {
    const long = 'In the history of the Die Hard films, which of the following sequences of events, characters, and locations most accurately describes the full arc of John McClane as he moves from a New York cop visiting his estranged wife at a Los Angeles Christmas party through a Washington airport at Christmas and finally to a New York City under siege, and what does each chapter reveal about how an ordinary man keeps getting pulled back into extraordinary trouble?';
    const project = cardProject([triviaTool()], [frameAsset]);
    const state = drawState({ question: { id: 'q-long', question: long, answer: 'The long way round.' } });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { cards: state } }));
    const { text } = textBoxOf(container);
    assertLockedBox(text, 'a very long question');
    const font = parseFloat(text.style.fontSize);
    assert(font < 48, `a very long question shrinks below 48px (got ${font}px) instead of spilling off the card`);
    assert(font >= 12, `a very long question stays readable (got ${font}px)`);
    await unmount();
  }
  // A multiple-choice question with long options wraps and shrinks
  // inside the card instead of running off its sides.
  {
    const mc = 'Which of these cities is the capital of Australia?\n\nA. Sydney, the largest city on the eastern seaboard\nB. Melbourne, the cultural capital of Victoria\nC. Canberra, the planned city in the Australian Capital Territory\nD. Perth, the isolated capital of Western Australia';
    const project = cardProject([triviaTool()], [frameAsset]);
    const state = drawState({ question: { id: 'q-mc', question: mc, answer: 'C. Canberra' } });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { cards: state } }));
    const { text } = textBoxOf(container);
    assertLockedBox(text, 'a multiple-choice question');
    assert(parseFloat(text.style.fontSize) <= 48, 'a multiple-choice question never grows past its designed size');
    await unmount();
  }
  // One long unbroken word shrinks to fit the card's width instead
  // of running off its side.
  {
    const word = 'Supercalifragilisticexpialidocious-antidisestablishmentarianism-pneumonoultramicroscopicsilicovolcanoconiosis';
    const project = cardProject([triviaTool()], [frameAsset]);
    const state = drawState({ question: { id: 'q-word', question: word, answer: 'A very long word.' } });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { cards: state } }));
    const { text } = textBoxOf(container);
    assertLockedBox(text, 'one long unbroken word');
    assert(parseFloat(text.style.fontSize) < 48, 'one long unbroken word shrinks instead of spilling off the side');
    await unmount();
  }
  // A card that never named the frame keeps its own design geometry
  // — the lock touches only cards drawn on the Yippee frame.
  {
    const plain = { x: 17.5, y: 30, width: 65, height: 25, marginTop: 6, marginBottom: 6, marginLeft: 5, marginRight: 5, fontSize: 48, padding: 28, textColor: '#ffffff', alignment: 'center', vertical: 'center', fontFamily: 'Arial, sans-serif', backgroundColor: '#101827', accentColor: '#20e8ff' };
    const tool = triviaTool({ questionCard: plain, answerCard: plain });
    const project = cardProject([tool], []);
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { cards: drawState() } }));
    const card = container.querySelector('.fitted-card');
    assert(card, 'an unframed card renders');
    assert.equal(container.querySelector('.fitted-card-text'), null, 'an unframed card has no black-card layer');
    assert.equal(card.style.left, '336px', 'an unframed card keeps its design left edge');
    assert.equal(card.style.top, '324px', 'an unframed card keeps its design top edge');
    assert.equal(card.style.width, '1248px', 'an unframed card keeps its design width');
    assert.equal(card.style.height, '270px', 'an unframed card keeps its design height');
    await unmount();
  }
  // The hard line, text path: the frame named but its asset missing
  // means NO card shows — never a frameless dark card.
  {
    const project = cardProject([triviaTool()], []);
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { cards: drawState() } }));
    assert.equal(container.querySelector('.fitted-card'), null, 'with the frame missing, no trivia card shows at all');
    await unmount();
  }
  // The hard line, image path: the frame named but its asset missing
  // means NO Would You Rather image shows — never a bare image.
  {
    const project = cardProject([pickerTool()], [wyrAsset]);
    const state = drawState({ selectedAssetKey: 'wyr-img' });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { 'pick-five': state } }));
    assert.equal(container.querySelector('img[src*="wyr.png"]'), null, 'with the frame missing, no Would You Rather image shows at all');
    await unmount();
  }
  // The hard line does not touch a draw that never named the frame:
  // an image draw with no frame set still renders, exactly as before.
  {
    const plain = { x: 0, y: 0, width: 100, height: 100 };
    const project = cardProject([pickerTool({ questionCard: plain, answerCard: plain })], [wyrAsset]);
    const state = drawState({ selectedAssetKey: 'wyr-img' });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { 'pick-five': state } }));
    assert(container.querySelector('img[src*="wyr.png"]'), 'an image draw that never named a frame still renders');
    await unmount();
  }
  console.log('PASS: trivia questions, answers, and Pick Five topics fit entirely inside the locked 1084x720 black card at 420,184, centered, shrinking instead of spilling — and no pool card shows without the Yippee frame present.');
})().catch(error => { console.error(error); process.exit(1); });
