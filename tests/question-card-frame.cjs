const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');

// The question-card frame (Jessica, 2026-12-17/18): one image set as
// the background of every question card, filling the whole overlay,
// so no draw ever shows up stacked on the backdrop — and every drawn
// card (Would You Rather image, trivia question/answer, Pick Five)
// is one 1084x720 card at (420, 184) on that frame, the frame first
// and the card on top of it, the frame's title and dynamite layered
// in front of the card's edges. The Library action that sets the
// frame, the render that shows it, and the timer that sits in its
// dynamite box must all keep working — these tests fail if any of
// them stops.

const qc = load('lib/question-cards.ts');
const { withQuestionCardFrame, questionCardFrameTargets, QUESTION_CARD_FRAME_BOX, QUESTION_CARD_FRAME_CENTER } = qc;

function projectWith(tools) {
  return { id: 'frame-test', assets: [], assetPools: [], compositions: [], controls: [], gameTools: tools, overlay: {} };
}
const cardTool = (id, overrides = {}) => ({
  id, type: 'question-card', name: 'Question Cards', enabled: true, inToolbox: true, inOverlayBuild: true,
  config: {
    poolId: 'list1',
    questionCard: { backgroundColor: '#101827', textColor: '#ffffff', fontSize: 48, x: 17.5, y: 30, width: 65, height: 25 },
    answerCard: { backgroundColor: '#241139', textColor: '#ffffff', fontSize: 48, x: 17.5, y: 30, width: 65, height: 25 },
    ...overrides,
  },
});
const pickerTool = (id, overrides = {}) => ({
  id, type: 'random-picker', name: 'Pick Five Draw', enabled: true, inToolbox: true, inOverlayBuild: true,
  config: { source: 'cards', listId: 'list1', questionCard: { backgroundColor: '#101827', textColor: '#ffffff', fontSize: 48 }, ...overrides },
});

// ---------- Part A: the Library action's rule (pure lib) ----------
// The box is created inside the loaded module's vm context, so
// compare through JSON (the existing tests do the same for
// vm-created values) rather than by prototype.
assert.deepEqual(JSON.parse(JSON.stringify(QUESTION_CARD_FRAME_BOX)), { x: 0, y: 0, width: 100, height: 100 });
assert.deepEqual(JSON.parse(JSON.stringify(QUESTION_CARD_FRAME_CENTER)), { x: 21.875, y: 17.04, width: 56.46, height: 66.67 }, 'the black-center box is the ONE card placement on the 1920x1080 frame (Jessica, 2026-12-17/18): the card is exactly 1084x720 at top-left (420, 184) — 420/1920, 184/1080, 1084/1920, 720/1080 in percent. The frame\'s title dips to ~y262 and the dynamite starts at ~y835, both overlapping this box, so the frame\'s foreground art is layered above the card in the render — never the card on top of the title');

const base = projectWith([
  cardTool('cards'),
  pickerTool('pick-five'),
  { id: 'timer', type: 'countdown', name: 'Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 20 } },
  { id: 'board', type: 'scoreboard', name: 'Scoreboard', enabled: true, inToolbox: true, inOverlayBuild: true, config: { scoreMode: 'strikes', entries: [] } },
  cardTool('disabled-cards', {}),
]);
base.gameTools[4].enabled = false;
const before = JSON.stringify(base);
const targets = questionCardFrameTargets(base);
assert.deepEqual(targets.map(t => t.id), ['cards', 'pick-five'], 'the frame applies to the question-card tool and the random picker, not to timers, scoreboards, or disabled tools');
const framed = withQuestionCardFrame(base, 'frame-key');
assert.equal(framed.count, 2, 'two card tools take the frame');
assert.equal(JSON.stringify(base), before, 'the input project is not mutated');
const questionCard = framed.project.gameTools[0];
assert.equal(questionCard.config.questionCard.backgroundKey, 'frame-key', 'the question card takes the frame as its background');
assert.deepEqual(
  { x: questionCard.config.questionCard.x, y: questionCard.config.questionCard.y, width: questionCard.config.questionCard.width, height: questionCard.config.questionCard.height },
  { x: 0, y: 0, width: 100, height: 100 },
  'the question card fills the whole overlay',
);
assert.equal(questionCard.config.questionCard.textColor, '#ffffff', 'the card keeps its own text colour');
assert.equal(questionCard.config.questionCard.fontSize, 48, 'the card keeps its own font size');
assert.equal(questionCard.config.answerCard.backgroundKey, 'frame-key', 'the answer side keeps the frame through the reveal');
assert.deepEqual(
  { x: questionCard.config.answerCard.x, y: questionCard.config.answerCard.y, width: questionCard.config.answerCard.width, height: questionCard.config.answerCard.height },
  { x: 0, y: 0, width: 100, height: 100 },
  'the answer card fills the whole overlay too',
);
const picker = framed.project.gameTools[1];
assert.equal(picker.config.questionCard.backgroundKey, 'frame-key', 'the picker draw takes the frame as its card background');
assert.equal(picker.config.questionCard.x, 0, 'the picker card fills the whole overlay');
assert.equal(framed.project.gameTools[2], base.gameTools[2], 'the timer is untouched');
assert.equal(framed.project.gameTools[3], base.gameTools[3], 'the scoreboard is untouched');
assert.equal(framed.project.gameTools[4], base.gameTools[4], 'a disabled card tool is untouched');
const empty = withQuestionCardFrame(projectWith([{ id: 'timer', type: 'countdown', name: 'Timer', enabled: true, config: { seconds: 20 } }]), 'frame-key');
assert.equal(empty.count, 0, 'no card tool means nothing is applied');
assert.equal(empty.project.gameTools.length, 1, 'the project is unchanged when there is nothing to apply to');
const noKey = withQuestionCardFrame(base, '');
assert.equal(noKey.count, 0, 'an empty asset key applies nothing');
console.log('PASS: the Library frame action sets the image as the background of every question card, full-overlay, preserving the rest of the design.');

// ---------- Part A2: the frame is ONE persistent card (pure lib) ----------
// Jessica, 2026-12-17: the frame (scoreboards, timer) IS a card — one
// card, the same card. A new question lands ON it; the card is not
// redrawn for each question. The frameDrawn RECORD stays once drawn
// (through idle, through a Reset, through hiding a card) — but the
// frame is only ever VISIBLE while a drawn card sits on it
// (Jessica, 2026-12-17 19:30 CST: a blank card must NEVER be visible
// on the overlay; the card is only visible when it actually has a
// question on it). A Reset or a clear leaves no card showing, so the
// frame is not up — the overlay reverts to the animated background
// (with the scoreboard marks in the four corners) instead of showing
// the frame image with an empty black center.
{
  const { cardTransition, freshCardState, isQuestionCardFrameVisible } = qc;
  const framedProject = withQuestionCardFrame(projectWith([
    cardTool('cards'),
    { id: 'board', type: 'scoreboard', name: 'Scoreboard', enabled: true, inToolbox: true, inOverlayBuild: true, config: { scoreMode: 'strikes', entries: [{ id: 't1', name: 'Team 1', score: 0 }] } },
  ]), 'frame-key').project;
  framedProject.assets = [{ storageKey: 'frame-key', name: 'frame.jpg', type: 'image', url: '/frame.jpg' }];
  // The card tool needs a pool to draw from (a trivia-list).
  framedProject.gameTools[0].config.poolId = 'list1';
  framedProject.gameTools.push({ id: 'list1', type: 'trivia-list', name: 'Questions', enabled: true, config: { questions: [{ question: 'What is the answer?', answer: 'This one.' }, { question: 'What is the second answer?', answer: 'That one.' }] } });
  const card = framedProject.gameTools[0];
  const board = framedProject.gameTools[1];
  let cardState = freshCardState();
  let states = { cards: cardState, board: freshCardState() };
  assert.equal(isQuestionCardFrameVisible(framedProject, states), false, 'before any draw the frame is not up');
  cardState = cardTransition(framedProject, card, cardState, 'show', 1, () => 0);
  assert.equal(cardState.frameDrawn, true, 'a draw marks the frame card drawn');
  states = { cards: cardState, board: states.board };
  assert.equal(isQuestionCardFrameVisible(framedProject, states), true, 'while the card shows, the frame is up');
  // A new question lands ON the same frame card: draw again, the
  // frame stays drawn (it is not redrawn).
  cardState = cardTransition(framedProject, card, cardState, 'clear', 2);
  cardState = cardTransition(framedProject, card, cardState, 'show', 2, () => 0);
  assert.equal(cardState.frameDrawn, true, 'a second draw keeps the same frame card drawn');
  // A Reset zeroes the scores but does NOT undraw the frame.
  const boardState = cardTransition(framedProject, board, states.board, 'score', 1, () => 0, JSON.stringify({ id: 't1', delta: 1 }));
  assert.equal(boardState.scores.t1, 1);
  cardState = cardTransition(framedProject, card, cardState, 'new-game', 3);
  const boardAfterReset = cardTransition(framedProject, board, boardState, 'new-game', 3);
  assert.equal(cardState.frameDrawn, true, 'a Reset does not undraw the frame card');
  assert.equal(boardAfterReset.scores, undefined, 'a Reset zeroes the scores');
  assert.equal(boardAfterReset.cleared, false, 'a Reset restarts the scoreboard shown, never vanished');
  assert.equal(boardAfterReset.blankText, 'Scoreboard', 'a Reset restarts the scoreboard shown, never vanished');
  states = { cards: cardState, board: boardAfterReset };
  assert.equal(isQuestionCardFrameVisible(framedProject, states), false, 'after a Reset no card is showing, so the frame is not up — the overlay reverts to the animated background, never a blank card');
  // Hiding a card removes the question from the frame — and the frame
  // goes with it (Jessica, 2026-12-17 19:30 CST: a blank card must
  // NEVER be visible). The frameDrawn record stays (the card is one
  // persistent card; the next draw lands on it), but nothing renders
  // from a sticky frameDrawn alone. Only "Background only" hides the
  // overlay — and a clear hides the card.
  cardState = cardTransition(framedProject, card, cardState, 'clear', 4);
  assert.equal(cardState.frameDrawn, true, 'hiding a card leaves the frame card drawn');
  states = { cards: cardState, board: boardAfterReset };
  assert.equal(isQuestionCardFrameVisible(framedProject, states), false, 'after hiding a card the frame is not up — no question on it means no card visible');
}
console.log('PASS: the frame is one persistent card — a draw marks it drawn, a new question lands on it, a Reset keeps the scoreboard shown, and the frame is visible only while a card is actually showing on it (never a blank card after a Reset or a clear).');

// ---------- Part A3: the frame URL rule (pure lib) ----------
// The 1920x1080 frame is the Yippee Ki Yay frame WITH the Team 1–4
// scoreboards (Jessica, 2026-12-17/18). The old 1152x864
// image_9c05f11a.jpg is different art with no scoreboards and must
// never render as the question-card frame: a Library asset pointing
// at it resolves to the bundled scoreboard frame instead. A frame
// asset with no usable URL resolves to nothing — and the render
// then shows no card at all, never a card without its frame.
{
  const { questionCardFrameUrl, isLegacyQuestionCardFrame, QUESTION_CARD_FRAME_IMAGE_URL } = qc;
  assert.equal(QUESTION_CARD_FRAME_IMAGE_URL, '/game-art/yippee-ki-yay-frame-with-scoreboards.jpg', 'the bundled frame is the scoreboard frame image');
  assert.equal(isLegacyQuestionCardFrame({ name: 'image_9c05f11a.jpg', url: 'https://example.test/old.jpg' }), true, 'the 1152x864 jpg is the legacy frame');
  assert.equal(isLegacyQuestionCardFrame({ name: 'yippee-ki-yay-frame-with-scoreboards.jpg', url: 'https://example.test/frame.png' }), false, 'the scoreboard frame is not the legacy frame');
  assert.equal(isLegacyQuestionCardFrame(undefined), false, 'no asset is not the legacy frame');
  assert.equal(questionCardFrameUrl({ storageKey: 'frame-key', name: 'yippee-ki-yay-frame-with-scoreboards.jpg', url: 'https://example.test/frame.png' }), 'https://example.test/frame.png', 'a real frame asset renders from its own URL');
  assert.equal(questionCardFrameUrl({ storageKey: 'old-key', name: 'image_9c05f11a.jpg', url: 'https://example.test/old.jpg' }), '/game-art/yippee-ki-yay-frame-with-scoreboards.jpg', 'the legacy jpg is replaced with the bundled scoreboard frame, never rendered as the frame');
  assert.equal(questionCardFrameUrl(undefined), undefined, 'no frame asset resolves to no URL — the render shows nothing');
  assert.equal(questionCardFrameUrl({ storageKey: 'no-url', name: 'frame.jpg' }), undefined, 'a frame asset with no URL resolves to no URL — the render shows nothing');
}
console.log('PASS: the legacy 1152x864 frame is replaced with the bundled scoreboard frame, and a frame with no URL resolves to nothing.');

// ---------- Shared jsdom + compile harness for the render tests ----------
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
      if (id === './GameInfoTools') return { GameInfoOverlay: Null, DYNAMITE_BOX: { x: 45.52, y: 86.76, width: 9.01, height: 5.19 } };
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

  const questionCardsExports = compileQuestionCards();
  const { default: QuestionCards, StyledTimer } = questionCardsExports;
  const frameAsset = { storageKey: 'frame-key', name: 'yippee-ki-yay-frame-with-scoreboards.jpg', type: 'image/jpeg', url: 'https://example.test/frame.png' };
  const wyrAsset = { storageKey: 'wyr-img', name: 'wyr-1.png', type: 'image/png', url: 'https://example.test/wyr.png' };

  async function render(element) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await React.act(async () => root.render(element));
    return { container, root, unmount: async () => { await React.act(async () => root.unmount()); container.remove(); } };
  }
  // A framed draw renders its card only once the frame image has
  // actually loaded (frame first, then the card on top of it) — so
  // tests fire the frame img's load event before asserting the card.
  async function loadFrame(container) {
    const frameImg = container.querySelector('img[src*="frame.png"]');
    assert(frameImg, 'the frame image renders');
    await React.act(async () => { frameImg.dispatchEvent(new dom.window.Event('load')); });
    return frameImg;
  }
  // The one card placement: 1084x720 at (420, 184) on the 1920x1080
  // frame, in percent.
  const specRect = { left: '21.875%', top: '17.04%', width: '56.46%', height: '66.67%' };
  function assertSpecRect(el, what) {
    assert.equal(el.style.left, specRect.left, `${what} sits at the locked left edge (420/1920)`);
    assert.equal(el.style.top, specRect.top, `${what} sits at the locked top edge (184/1080)`);
    assert.equal(el.style.width, specRect.width, `${what} is exactly 1084 wide (1084/1920)`);
    assert.equal(el.style.height, specRect.height, `${what} is exactly 720 tall (720/1080)`);
  }
  function pickerProject(questionCard, placement) {
    return {
      id: 'frame-render', name: 'Frame render', kind: 'talk', status: 'Draft', updatedAt: 'now',
      assets: [frameAsset, wyrAsset], assetPools: [], compositions: [], controls: [],
      gameTools: [
        { id: 'picker1', type: 'random-picker', name: 'Pick Five Draw', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list1', questionCard, ...(placement ? { placement } : {}) } },
        { id: 'list1', type: 'card-list', name: 'Pick Five Challenges', enabled: true, inToolbox: true, inOverlayBuild: false, config: { cards: [{ id: 'c1', text: 'Give five examples', design: {} }] } },
      ],
      wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
      gamePlan: {},
    };
  }
  const drawState = (overrides = {}) => ({
    version: 1, gameId: 'g1', used: ['q1'],
    question: { id: 'q1', question: 'Give five examples of a heist movie.', answer: 'Any five.' },
    shownAt: Date.now(), revealAt: null, cleared: false, selectedDesign: {}, ...overrides,
  });

  // A picker draw renders as a black card on the frame (Jessica,
  // 2026-12-17/18): the drawn item is a black 1084x720 card at
  // (420, 184), white lettering centered on black — not bare text
  // on the frame image, and not a list of words.
  {
    const project = pickerProject({ backgroundKey: 'frame-key', x: 0, y: 0, width: 100, height: 100, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0, textColor: '#ffffff' });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { picker1: drawState() } }));
    await loadFrame(container);
    const card = container.querySelector('.fitted-card');
    assert(card, 'a picker draw renders a card');
    const black = card.parentElement;
    assertSpecRect(black, 'the Pick Five black card');
    assert.equal(black.style.backgroundColor, 'rgb(0, 0, 0)', 'the drawn card is a black card');
    assert(!card.style.backgroundImage, 'the black card carries no frame image as its background');
    assert.equal(card.style.color, 'rgb(255, 255, 255)', 'the lettering is white on the black card');
    assert(card.textContent.includes('Give five examples of a heist movie.'), 'the black card carries the drawn question text');
    await unmount();
  }
  // On the frame, a picked card's own background does NOT replace
  // the black card (Jessica, 2026-12-17/18): the drawn item is the
  // black card, whatever the picked card's own design says.
  {
    const project = pickerProject({ backgroundKey: 'frame-key', x: 0, y: 0, width: 100, height: 100 });
    project.assets.push({ storageKey: 'own-key', name: 'own.png', type: 'image/png', url: 'https://example.test/own.png' });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { picker1: drawState({ selectedDesign: { backgroundKey: 'own-key' } }) } }));
    await loadFrame(container);
    const card = container.querySelector('.fitted-card');
    assert(card, 'a picker draw with its own design renders a card');
    assert(!card.style.backgroundImage.includes('own.png'), 'on the frame, a picked card does not keep its own background — the black card wins');
    assert.equal(card.parentElement.style.backgroundColor, 'rgb(0, 0, 0)', 'on the frame, the drawn card is the black card');
    await unmount();
  }
  // Without a frame, a picked card keeps its own background — the
  // old behavior, unchanged.
  {
    const project = pickerProject({});
    project.assets.push({ storageKey: 'own-key', name: 'own.png', type: 'image/png', url: 'https://example.test/own.png' });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { picker1: drawState({ selectedDesign: { backgroundKey: 'own-key' } }) } }));
    const card = container.querySelector('.fitted-card');
    assert(card, 'an unframed picker draw with its own design renders a card');
    assert(card.style.backgroundImage.includes('own.png'), 'without a frame, a picked card keeps its own background over the tool frame');
    await unmount();
  }
  // An image draw sits on the frame when one is set, and alone when not.
  // Frame first, then the card: before the frame image loads, no card
  // shows on the overlay at all — not even for a moment.
  {
    const project = pickerProject({ backgroundKey: 'frame-key', x: 0, y: 0, width: 100, height: 100 });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { picker1: drawState({ selectedAssetKey: 'wyr-img' }) } }));
    assert(!container.querySelector('img[src*="wyr.png"]'), 'before the frame loads, the drawn image does not show');
    const frameImg = await loadFrame(container);
    assert.equal(frameImg.style.width, '100%', 'the frame image fills the overlay');
    assert.equal(frameImg.style.height, '100%', 'the frame image fills the overlay');
    assert.equal(frameImg.style.objectFit, 'fill', 'the frame image fills the whole overlay');
    const img = container.querySelector('img[src*="wyr.png"]');
    assert(img, 'once the frame is up, the image draw renders the picked image');
    assertSpecRect(img, 'the framed image');
    assert.equal(img.style.objectFit, 'contain', 'the card image is fitted contain — never stretched, never cropped');
    const bands = [...container.querySelectorAll('div')].filter(d => d.style.clipPath);
    assert.equal(bands.length, 2, 'the frame title and dynamite are layered in front of the card edges');
    assert(bands.some(d => d.style.clipPath.includes('75.74%')), 'the title band covers the top down to the title letters (~y262)');
    assert(bands.some(d => d.style.clipPath.includes('77.31%')), 'the dynamite band covers from the dynamite top (~y835)');
    await unmount();
  }
  // If the frame image fails to load, nothing renders at all — a card
  // never appears without its frame.
  {
    const project = pickerProject({ backgroundKey: 'frame-key', x: 0, y: 0, width: 100, height: 100 });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { picker1: drawState({ selectedAssetKey: 'wyr-img' }) } }));
    const frameImg = container.querySelector('img[src*="frame.png"]');
    assert(frameImg, 'the frame image renders');
    await React.act(async () => { frameImg.dispatchEvent(new dom.window.Event('error')); });
    assert(!container.querySelector('img[src*="wyr.png"]'), 'a failed frame shows no card');
    assert(!container.querySelector('img[src*="frame.png"]'), 'a failed frame shows no frame either');
    await unmount();
  }
  // A framed draw with no frame asset to sit on shows nothing.
  {
    const project = pickerProject({ backgroundKey: 'missing-key', x: 0, y: 0, width: 100, height: 100 });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { picker1: drawState({ selectedAssetKey: 'wyr-img' }) } }));
    assert(!container.querySelector('img[src*="wyr.png"]'), 'a framed image draw with an unresolvable frame shows nothing');
    assert(!container.querySelector('img[src*="frame.png"]'), 'a framed image draw with an unresolvable frame shows no frame');
    await unmount();
  }
  {
    const project = pickerProject({});
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { picker1: drawState({ selectedAssetKey: 'wyr-img' }) } }));
    const img = container.querySelector('img[src*="wyr.png"]');
    assert(img, 'an image draw without a frame still renders the picked image');
    assert(!container.querySelector('img[src*="frame.png"]'), 'with no frame set, no frame layer is added');
    await unmount();
  }
  // A framed image draw sits in the frame's black center even when
  // the tool itself is staged in a slot on the side (the Would You
  // Rather draw slot on the right, Jessica 2026-12-17): the staged
  // placement is where the picker stands before a draw, not where a
  // drawn image goes — the draw goes on the frame, the image in its
  // black center, exactly 1084x720 at (420, 184). A saved drag size
  // is ignored too: the element stays 1084x720 at (420, 184), no
  // manual resizing mid-game.
  {
    const project = pickerProject({ backgroundKey: 'frame-key', x: 0, y: 0, width: 100, height: 100 }, { x: 72, y: 20, width: 25, height: 60 });
    project.gameTools[0].config.cardImagePlacement = { x: 72, y: 20, width: 25, height: 60 };
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { picker1: drawState({ selectedAssetKey: 'wyr-img' }) } }));
    await loadFrame(container);
    const img = container.querySelector('img[src*="wyr.png"]');
    assert(img, 'a framed image draw renders the picked image');
    assertSpecRect(img, 'the framed image');
    assert.equal(img.style.objectFit, 'contain', 'the framed image is fitted contain in its 1084x720 box — never stretched, never cropped');
    const frameImg = container.querySelector('img[src*="frame.png"]');
    assert(frameImg, 'the frame fills the overlay behind the picked image');
    assert.equal(frameImg.style.width, '100%', 'the frame layer covers the whole overlay');
    assert.equal(frameImg.style.height, '100%', 'the frame layer covers the whole overlay');
    await unmount();
  }
  // Without a frame, an image draw keeps the tool's staged placement —
  // the old behavior, unchanged.
  {
    const project = pickerProject({}, { x: 72, y: 20, width: 25, height: 60 });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { picker1: drawState({ selectedAssetKey: 'wyr-img' }) } }));
    const img = container.querySelector('img[src*="wyr.png"]');
    assert(img, 'an unframed image draw still renders the picked image');
    assert.equal(img.style.left, '72%', 'without a frame the image keeps the tool placement');
    assert.equal(img.style.top, '20%', 'without a frame the image keeps the tool placement');
    assert.equal(img.style.width, '25%', 'without a frame the image keeps the tool placement');
    assert.equal(img.style.height, '60%', 'without a frame the image keeps the tool placement');
    await unmount();
  }
  // The frame only ever shows when a card is drawn, never on its own:
  // no draw state, and a cleared draw, both leave the overlay frameless.
  {
    const project = pickerProject({ backgroundKey: 'frame-key', x: 0, y: 0, width: 100, height: 100 });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: {} }));
    assert(!container.querySelector('img[src*="frame.png"]'), 'with no draw, the frame stays off the overlay');
    await unmount();
  }
  {
    const project = pickerProject({ backgroundKey: 'frame-key', x: 0, y: 0, width: 100, height: 100 });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { picker1: drawState({ selectedAssetKey: 'wyr-img', cleared: true }) } }));
    assert(!container.querySelector('img[src*="frame.png"]'), 'with the draw cleared, the frame stays off the overlay');
    assert(!container.querySelector('img[src*="wyr.png"]'), 'with the draw cleared, the image stays off the overlay');
    await unmount();
  }
  // A trivia question and its answer render on the SAME black card
  // (Jessica, 2026-12-17/18): the question shows on the black
  // 1084x720 card at (420, 184); when the answer is triggered, the
  // answer replaces the question on that same card — the card does
  // not move, resize, or redraw elsewhere.
  {
    const framed = { backgroundKey: 'frame-key', x: 0, y: 0, width: 100, height: 100, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 };
    const project = {
      id: 'trivia-black-card', name: 'Trivia black card', kind: 'talk', status: 'Draft', updatedAt: 'now',
      assets: [frameAsset], assetPools: [], compositions: [], controls: [],
      gameTools: [cardTool('cards', { questionCard: { ...framed, backgroundColor: '#101827', textColor: '#ffffff', fontSize: 48 }, answerCard: { ...framed, backgroundColor: '#241139', textColor: '#ffffff', fontSize: 48 } })],
      wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
      gamePlan: {},
    };
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { cards: drawState() } }));
    await loadFrame(container);
    const card = container.querySelector('.fitted-card');
    assert(card, 'a trivia question renders a card');
    const black = card.parentElement;
    assertSpecRect(black, 'the trivia question card');
    assert.equal(black.style.backgroundColor, 'rgb(0, 0, 0)', 'the trivia question is on a black card');
    assert(!card.style.backgroundImage, 'the trivia card carries no frame image as its background');
    assert(card.textContent.includes('Give five examples of a heist movie.'), 'the black card carries the question text');
    await unmount();
  }
  {
    const framed = { backgroundKey: 'frame-key', x: 0, y: 0, width: 100, height: 100, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 };
    const project = {
      id: 'trivia-answer-card', name: 'Trivia answer card', kind: 'talk', status: 'Draft', updatedAt: 'now',
      assets: [frameAsset], assetPools: [], compositions: [], controls: [],
      gameTools: [cardTool('cards', { questionCard: { ...framed, backgroundColor: '#101827', textColor: '#ffffff', fontSize: 48 }, answerCard: { ...framed, backgroundColor: '#241139', textColor: '#ffffff', fontSize: 48 } })],
      wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
      gamePlan: {},
    };
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { cards: drawState({ revealAt: 500 }) } }));
    await loadFrame(container);
    const card = container.querySelector('.fitted-card');
    assert(card, 'a trivia answer renders a card');
    const black = card.parentElement;
    assertSpecRect(black, 'the trivia answer card');
    assert.equal(black.style.backgroundColor, 'rgb(0, 0, 0)', 'the trivia answer is on the same black card');
    assert(card.textContent.includes('Any five.'), 'the answer replaces the question on the same card');
    assert(!card.textContent.includes('Give five examples of a heist movie.'), 'the question is gone once the answer replaces it');
    await unmount();
  }
  // A framed text draw with no frame asset to sit on shows nothing.
  {
    const project = pickerProject({ backgroundKey: 'missing-key', x: 0, y: 0, width: 100, height: 100 });
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states: { picker1: drawState() } }));
    assert(!container.querySelector('.fitted-card'), 'a framed text draw with an unresolvable frame shows no card');
    assert(!container.querySelector('img[src*="frame.png"]'), 'a framed text draw with an unresolvable frame shows no frame');
    await unmount();
  }
  // The countdown timer renders exactly at its glued spot — the
  // dynamite digits box on the frame, 173x56 at (874, 937)
  // (x 45.52, y 86.76, 9.01 by 5.19).
  {
    const tool = { id: 'timer1', type: 'countdown', name: 'Timer', config: { seconds: 20, placement: { x: 45.52, y: 86.76, width: 9.01, height: 5.19 }, appearance: { textColor: '#ff453a', accentColor: '#ff453a' } } };
    const { container, unmount } = await render(React.createElement(StyledTimer, { tool, remaining: 20, total: 20 }));
    const section = container.querySelector('section[aria-label="Timer"]');
    assert(section, 'the timer renders');
    assert.equal(section.style.left, '45.52%', 'the timer sits at the dynamite digits left edge (874/1920)');
    assert.equal(section.style.top, '86.76%', 'the timer sits at the dynamite digits top edge (937/1080)');
    assert.equal(section.style.width, '9.01%', 'the timer is exactly as wide as the digits spot (173/1920)');
    assert.equal(section.style.height, '5.19%', 'the timer is exactly as tall as the digits spot (56/1080)');
    assert.equal(section.textContent.includes('00:20'), true, 'the timer shows its count as a digital clock, MM:SS');
    const timer = container.querySelector('[role="timer"]');
    assert(timer, 'the timer number renders');
    assert.equal(timer.textContent, '00:20', '20 seconds remaining reads 00:20');
    await unmount();
  }
  // The timer reads as MM:SS for any duration: 30 seconds is 00:30,
  // the digital-clock look Jessica asked for (2026-12-17).
  {
    const tool = { id: 'timer2', type: 'countdown', name: 'Timer', config: { seconds: 30, placement: { x: 45.52, y: 86.76, width: 9.01, height: 5.19 }, appearance: { textColor: '#ff453a', accentColor: '#ff453a' } } };
    const { container, unmount } = await render(React.createElement(StyledTimer, { tool, remaining: 30, total: 30 }));
    const timer = container.querySelector('[role="timer"]');
    assert(timer, 'the timer number renders');
    assert.equal(timer.textContent, '00:30', '30 seconds remaining reads 00:30');
    await unmount();
  }
  // The timer never shows its tool name (Jessica, 2026-12-17): a
  // timer named "Trivia Timer" shows only the time — no "Trivia
  // Timer" anywhere on it — so it fits the small display box on the
  // dynamite bundle.
  {
    const tool = { id: 'timer3', type: 'countdown', name: 'Trivia Timer', config: { seconds: 20, placement: { x: 45.52, y: 86.76, width: 9.01, height: 5.19 }, appearance: { textColor: '#ff453a', accentColor: '#ff453a' } } };
    const { container, unmount } = await render(React.createElement(StyledTimer, { tool, remaining: 20, total: 20 }));
    const section = container.querySelector('section.styled-timer');
    assert(section, 'the timer renders');
    assert.equal(section.textContent, '00:20', 'the timer shows only the time, no tool name');
    assert.equal(section.textContent.includes('Trivia'), false, 'no "Trivia Timer" text anywhere on the timer');
    assert.equal(section.querySelector('strong'), null, 'no title element renders on the timer');
    const timer = container.querySelector('[role="timer"]');
    assert(timer, 'the timer number renders');
    assert.equal(timer.textContent, '00:20', '20 seconds remaining reads 00:20');
    await unmount();
  }
  // The timer is glued to the dynamite digits spot at runtime
  // (Jessica, 2026-12-17/18): a positioned control cannot move it,
  // and neither can the tool's own saved placement — both are
  // ignored at render. And frame up = timer on the dynamite, always:
  // it renders whenever the frame is up, even with no timer control
  // fired, and vanishes with the frame. This is the position the
  // live overlay pins, so a host can never bump it off the dynamite.
  function compileRuntime() {
    const exports = {};
    const code = ts.transpileModule(fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const stubs = {
      react: React,
      'react/jsx-runtime': require('react/jsx-runtime'),
      './OverlayAsset': { overlayAssetStyle: () => ({}) },
      '../lib/sequences': { runSequence: async () => {}, loadSequenceProgress: () => ({}), saveSequenceProgress: () => {} },
      '../lib/control-connections': { controlConnectionError: () => '' },
      '../lib/board-design': { mediaKind: () => 'image' },
      '../lib/build-controls': load('lib/build-controls.ts'),
      './ChanceTools': { WheelDisplay: Null, DiceDisplay: Null, CoinDisplay: Null, PlinkoDisplay: Null, HigherLowerDisplay: Null, CliffhangerDisplay: Null },
      './CityCrimeSceneOverlay': { default: Null },
      '../lib/coin-cycle': { nextCoinPhase: () => 'show' },
      '../lib/timer-controls': load('lib/timer-controls.ts'),
      '../lib/coin-toss': { coinOutcome: () => 'Heads' },
      './BoardDesigner': { BoardSurface: Null },
      './GameInfoTools': { GameInfoOverlay: Null, DYNAMITE_BOX: { x: 45.52, y: 86.76, width: 9.01, height: 5.19 } },
      '../lib/game-tools': load('lib/game-tools.ts'),
      '../lib/plinko-art': load('lib/plinko-art.ts'),
      '../lib/chance-art': load('lib/chance-art.ts'),
      '../lib/bank': load('lib/bank.ts'),
      '../lib/dj-deck': load('lib/dj-deck.ts'),
      '../lib/sound-board': load('lib/sound-board.ts'),
      './QuestionCards': questionCardsExports,
      '../lib/question-cards': load('lib/question-cards.ts'),
      '../lib/tool-style': load('lib/tool-style.ts'),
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
  const runtimeApi = {};
  function Harness({ project, live }) {
    const runtime = useRuntimeActions(project);
    runtimeApi.fire = control => { try { runtime.fire(control); } catch {} };
    runtimeApi.reset = () => runtime.resetGame();
    return React.createElement(RuntimeActionLayers, { runtime, project, live });
  }
  // The timer renders only while the question-card frame is visible
  // (Jessica, 2026-12-17): it lives on the frame's dynamite box, so
  // a timer-only project shows no timer at all. These position tests
  // therefore include a drawn, framed question card, and the timer
  // renders in its dynamite box on that frame.
  function timerProject(overlayResult) {
    const framed = { backgroundKey: 'frame-key', x: 0, y: 0, width: 100, height: 100, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 };
    return {
      id: 'timer-pos', name: 'Timer position', kind: 'talk', status: 'Draft', updatedAt: 'now',
      assets: [frameAsset], assetPools: [], compositions: [],
      gameTools: [
        cardTool('cards', { questionCard: { ...framed, backgroundColor: '#101827', textColor: '#ffffff', fontSize: 48 }, answerCard: { ...framed, backgroundColor: '#241139', textColor: '#ffffff', fontSize: 48 } }),
        { id: 'timer1', type: 'countdown', name: 'Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 20, placement: { x: 10, y: 10, width: 20, height: 10 } } },
      ],
      controls: [{ id: 'c-show', label: 'Show Timer', detail: 'Show the timer', action: 'timer.show.timer1', toolIds: ['timer1'], overlayResult }],
      cardPreviewStates: { cards: drawState() },
      wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
      gamePlan: {},
    };
  }
  const wrongSpot = { x: 88, y: 55, width: 10, height: 10, entrance: 'fade', exit: 'fade', entranceSeconds: 0.3, exitSeconds: 0.3, layer: 10 };
  // The "never positioned" stamp (lib/build-controls.ts initialResult) —
  // not CompositionPlayer's defaultOverlayResult, which is a different
  // default (a full-overlay composition) and counts as a deliberate spot.
  const stamp = { x: 15, y: 20, width: 70, height: 60, entrance: 'none', exit: 'none', entranceSeconds: 0, exitSeconds: 0, layer: 20 };
  {
    const project = timerProject(wrongSpot);
    const { container, unmount } = await render(React.createElement(Harness, { project, live: false }));
    await React.act(async () => runtimeApi.fire(project.controls[0]));
    const section = container.querySelector('section[aria-label="Timer"]');
    assert(section, 'the timer renders after its control fires');
    assert.equal(section.style.left, '45.52%', 'a positioned control does not move the timer — it stays glued at (874, 937)');
    assert.equal(section.style.top, '86.76%');
    assert.equal(section.style.width, '9.01%');
    assert.equal(section.style.height, '5.19%');
    await React.act(async () => runtimeApi.reset());
    await unmount();
  }
  {
    const project = timerProject(stamp);
    const { container, unmount } = await render(React.createElement(Harness, { project, live: false }));
    await React.act(async () => runtimeApi.fire(project.controls[0]));
    const section = container.querySelector('section[aria-label="Timer"]');
    assert(section, 'the timer renders with a default-stamped control');
    assert.equal(section.style.left, '45.52%', 'the tool’s own saved placement does not move the timer either');
    assert.equal(section.style.top, '86.76%');
    assert.equal(section.style.width, '9.01%');
    assert.equal(section.style.height, '5.19%');
    await React.act(async () => runtimeApi.reset());
    await unmount();
  }
  // Frame up = timer on the dynamite, always: with the frame up and
  // NO timer control fired at all, the timer is already there,
  // showing the host's configured duration.
  {
    const project = timerProject(stamp);
    const { container, unmount } = await render(React.createElement(Harness, { project, live: false }));
    const section = container.querySelector('section[aria-label="Timer"]');
    assert(section, 'with the frame up, the timer is on the dynamite even before any timer control fires');
    assert.equal(section.style.left, '45.52%', 'the always-on timer sits at the glued spot');
    assert.equal(section.style.top, '86.76%');
    assert.equal(section.style.width, '9.01%');
    assert.equal(section.style.height, '5.19%');
    assert.equal(section.textContent, '00:20', 'with no run active, the timer shows the configured duration');
    await unmount();
  }
  // Frame down = no timer: with no card showing, the timer is gone.
  {
    const project = timerProject(stamp);
    project.cardPreviewStates = {};
    const { container, unmount } = await render(React.createElement(Harness, { project, live: false }));
    assert(!container.querySelector('section[aria-label="Timer"]'), 'with no card showing, the frame is down and the timer is gone');
    await unmount();
  }
  console.log('PASS: every drawn card is the one 1084x720 card at (420, 184) on the 1920x1080 frame — WYR image fitted contain, trivia question and answer on the same black card, Pick Five on a black card — frame first, then the card, the frame title and dynamite in front of the card edges, and no card ever without its frame; the timer is glued to the dynamite digits spot (173x56 at (874, 937)), always on when the frame is up and gone with it, and no saved placement or control position can move it.');
})().catch(error => { console.error(error); process.exit(1); });
