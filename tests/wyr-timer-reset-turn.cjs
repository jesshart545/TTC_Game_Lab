const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');

// Would You Rather timer + Reset Turn (Jessica, 2026-12-21 10:43 CST).
// Two defects, one PR:
//   1. The WYR timer counts but is hidden: the picture frame sat on
//      top of the timer video (z-60 over z-55), so the video counted
//      underneath where nobody could see it, and the frozen 30:00
//      was the frame art's own printed digits. And a hide left the
//      timer running underneath, so the next Start only paused a
//      stale countdown instead of starting fresh.
//   2. No turn reset: stale cards, timers and button positions
//      carried over from one turn to the next and broke the next
//      turn (the Trivia off-by-one is a stale step-3 position).
//      Reset Turn brings the overlay back to the beginning of a
//      turn — and never touches the scoreboards or the game.

const YIPPEE_ID = 'project-1794933069810';
const FRAME_KEY = 'projects/project-1/frame.jpg';
const frameAsset = { storageKey: FRAME_KEY, name: 'frame.jpg', type: 'image/jpeg', url: 'https://example.test/frame.jpg' };
const wyrAsset = { storageKey: 'projects/project-1/wyr-1.png', name: 'wyr-1.png', type: 'image/png', url: 'https://example.test/wyr.png' };
const wyrAsset2 = { storageKey: 'projects/project-1/wyr-2.png', name: 'wyr-2.png', type: 'image/png', url: 'https://example.test/wyr2.png' };
const framedCard = {
  backgroundKey: FRAME_KEY, x: 0, y: 0, width: 100, height: 100,
  marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  fontSize: 48, padding: 28, textColor: '#ffffff', alignment: 'center', vertical: 'center',
  fontFamily: 'Arial, sans-serif', backgroundColor: '#101827', accentColor: '#20e8ff',
};

// ---------- Part A: the WYR frame layer (DOM) ----------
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
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientWidth', { get() { return 1920; }, configurable: true });
  Object.defineProperty(dom.window.HTMLElement.prototype, 'clientHeight', { get() { return 1080; }, configurable: true });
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
  async function render(element) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await React.act(async () => root.render(element));
    return { container, root, unmount: async () => { await React.act(async () => root.unmount()); container.remove(); } };
  }
  function cardProject(tools, assets) {
    return {
      id: YIPPEE_ID, name: 'Yippee Ki Yay', kind: 'talk', status: 'Draft', updatedAt: 'now',
      assets, assetPools: [], compositions: [], controls: [], gameTools: tools,
      wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
      gamePlan: {},
    };
  }
  const triviaTool = (overrides = {}) => ({
    id: 'cards', type: 'question-card', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true,
    config: { poolId: 'list1', questionCard: framedCard, answerCard: framedCard, ...overrides },
  });
  const pickerTool = (overrides = {}) => ({
    id: 'pick-five', type: 'random-picker', name: 'Would You Rather', enabled: true, inToolbox: true, inOverlayBuild: true,
    config: { source: 'images', questionCard: framedCard, answerCard: framedCard, ...overrides },
  });
  const drawState = (overrides = {}) => ({
    version: 1, gameId: 'g1', used: ['q1'],
    question: { id: 'q1', question: 'The Rhine River originates in the Alps of which country?', answer: 'Switzerland' },
    shownAt: Date.now(), revealAt: null, cleared: false, selectedDesign: {}, ...overrides,
  });

  // (a) The WYR frame layer sits BELOW the timer layer and ABOVE the
  // text cards. The layer stack on the frame, lowest to highest:
  // text cards 50, WYR frame 51, frame bands and scoreboard marks
  // 52, live timer video 55. At the old z-60 the inset:0 frame
  // wrapper covered the timer video, so the timer counted
  // underneath where nobody could see it.
  {
    const project = cardProject([triviaTool(), pickerTool()], [frameAsset, wyrAsset]);
    const states = {
      cards: drawState(),
      'pick-five': drawState({ question: { id: 'wyr-1', question: 'wyr-1.png', answer: '' }, selectedAssetKey: 'projects/project-1/wyr-1.png' }),
    };
    const { container, unmount } = await render(React.createElement(QuestionCards, { project, states }));
    const triviaCard = container.querySelector('.fitted-card');
    assert(triviaCard, 'the trivia question is still showing underneath');
    const img = container.querySelector('img[alt="wyr-1.png"]');
    assert(img, 'the drawn image renders while the trivia question is showing');
    const frameDiv = img.parentElement;
    assert(frameDiv && frameDiv.style.backgroundImage.includes('frame.jpg'), 'the image sits on the frame behind it');
    const frameZ = parseFloat(frameDiv.style.zIndex);
    const cardZ = parseFloat(triviaCard.style.zIndex);
    assert(frameZ > cardZ, `the drawn image layer (zIndex ${frameZ}) sits above the trivia card (zIndex ${cardZ})`);
    assert(frameZ < 52, `the frame layer (zIndex ${frameZ}) sits below the frame bands and scoreboard marks (zIndex 52), so the marks stay visible on a Would You Rather card`);
    assert(frameZ < 55, `the frame layer (zIndex ${frameZ}) sits below the live timer video (zIndex 55), so the timer shows in its place on top of the frame`);
    await unmount();
  }
  console.log('PASS: (a) the Would You Rather frame layer sits above the text cards and below the scoreboard marks, the frame bands and the live timer video.');

  // ---------- Part B: the card gate and the card-sequence helper (pure lib) ----------
  const { cardPhase, isAnyCardShowing, freshCardState, cardTransition } = load('lib/question-cards.ts');
  const { sequenceDrivesCard, sequenceNextIndex } = load('lib/sequences.ts');
  const wyrTool = pickerTool();
  const triviaLibTool = triviaTool();
  const showingWyr = { ...drawState({ question: { id: 'wyr-1', question: 'wyr-1.png', answer: '' }, selectedAssetKey: 'projects/project-1/wyr-1.png' }) };
  const hiddenWyr = { ...showingWyr, cleared: true };
  const libProject = cardProject([triviaLibTool, wyrTool], [frameAsset, wyrAsset]);
  // (b, gate) The timer's display gate follows the card: a showing
  // Would You Rather card counts as a card showing, a hidden one
  // does not — so the timer leaves with the last card.
  assert.equal(isAnyCardShowing(libProject, { 'pick-five': showingWyr }), true, 'a showing Would You Rather card counts as a card showing');
  assert.equal(isAnyCardShowing(libProject, { 'pick-five': hiddenWyr }), false, 'a hidden Would You Rather card counts as no card showing');
  assert.equal(cardPhase(libProject, wyrTool, hiddenWyr), 'hidden', 'a cleared Would You Rather draw is hidden');
  console.log('PASS: (b, gate) the timer display gate follows the Would You Rather card: showing counts, hidden does not.');

  // The Trivia button is a card-driving sequence; the Mute button
  // is not — so Reset Turn resyncs the first and leaves the second.
  const triviaSteps = [
    { id: 't1', label: 'Trivia 1', action: 'cards.toggle.trivia', toolIds: ['trivia'] },
    { id: 't2', label: 'Trivia 2', action: 'cards.reveal.trivia', toolIds: ['trivia'] },
    { id: 't3', label: 'Trivia 3', action: 'cards.toggle.trivia', toolIds: ['trivia'] },
  ];
  const triviaSeq = {
    id: 'trivia-seq', label: 'Trivia', action: 'sequence', sequenceMode: 'per-press',
    chain: triviaSteps.map(s => ({ kind: 'control', refId: s.id, timing: { mode: 'immediate' } })),
  };
  const muteSteps = [
    { id: 'm1', label: 'Mute', action: 'overlay.background-mute' },
    { id: 'm2', label: 'Unmute', action: 'overlay.background-unmute' },
  ];
  const muteSeq = {
    id: 'mute-seq', label: 'Mute background', action: 'sequence', sequenceMode: 'per-press',
    chain: muteSteps.map(s => ({ kind: 'control', refId: s.id, timing: { mode: 'immediate' } })),
  };
  const seqProject = { ...libProject, controls: [...triviaSteps, ...muteSteps, triviaSeq, muteSeq] };
  assert.equal(sequenceDrivesCard(seqProject, triviaSeq), true, 'a Trivia button drives a card');
  assert.equal(sequenceDrivesCard(seqProject, muteSeq), false, 'the Mute button does not drive a card');
  assert.equal(sequenceDrivesCard(seqProject, triviaSteps[0]), false, 'a single-action button is not a sequence');
  console.log('PASS: (e, helper) a card-driving sequence is recognised, and the Mute sequence is not one.');

  // ---------- Part C: the runtime (VM harness) ----------
  const timerControls = load('lib/timer-controls.ts');
  const coins = load('lib/coin-cycle.ts'), chances = load('lib/coin-toss.ts'), connections = load('lib/control-connections.ts');
  const bankLib = load('lib/bank.ts');
  const sequencesLib = load('lib/sequences.ts');
  const questionCardsLib = load('lib/question-cards.ts');
  function makeStorage(seed = {}) {
    const store = { ...seed };
    return {
      _store: store,
      getItem: k => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; },
    };
  }
  // The sequences module reads browser localStorage for the saved
  // per-press positions — so it is loaded in a context that HAS
  // the fake storage (load.cjs has none, and a load()-loaded copy
  // would silently read and write nothing).
  function loadSequencesWithStorage(storage) {
    const exports = {};
    const code = ts.transpileModule(fs.readFileSync('lib/sequences.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    vm.runInNewContext(code, {
      exports,
      require: id => id.startsWith('.') ? load('lib/' + id.slice(2) + '.ts') : require(id),
      localStorage: storage, Date, Math, Set, JSON,
    });
    return exports;
  }
  function runtime(testProject, storage) {
    const slots = []; let cursor = 0; const exports = {};
    const react = {
      useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
      useRef: initial => { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; },
      useEffect() {}, useCallback: fn => fn,
    };
    const dependencies = {
      '../lib/timer-controls': timerControls, '../lib/question-cards': questionCardsLib,
      '../lib/coin-cycle': coins, '../lib/coin-toss': chances, '../lib/control-connections': connections,
      '../lib/sequences': loadSequencesWithStorage(storage), '../lib/bank': bankLib,
      '../lib/project': load('lib/project.ts'), '../lib/game-tools': load('lib/game-tools.ts'),
      '../lib/yippee-wheel-draw': load('lib/yippee-wheel-draw.ts'),
    };
    vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
      exports,
      require: id => id === 'react' ? react : id === 'react/jsx-runtime' ? require(id) : dependencies[id] || {},
      crypto: require('node:crypto').webcrypto, setTimeout, clearTimeout, Date, Math, Uint32Array, localStorage: storage,
    });
    return () => { cursor = 0; return exports.useRuntimeActions(testProject); };
  }
  const runtimeProject = {
    id: YIPPEE_ID, name: 'Yippee Ki Yay', kind: 'talk', status: 'Draft', updatedAt: 'now',
    assets: [frameAsset, wyrAsset, wyrAsset2],
    assetPools: [{ id: 'wyr-pool', assetKeys: [wyrAsset.storageKey, wyrAsset2.storageKey] }],
    compositions: [], controls: [],
    gameTools: [
      { id: 'list1', type: 'trivia-list', name: 'Trivia pool', enabled: true, config: { questions: [{ question: 'Q1?', answer: 'A1' }, { question: 'Q2?', answer: 'A2' }] } },
      { id: 'trivia', type: 'question-card', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true, config: { poolId: 'list1', questionCard: framedCard, answerCard: framedCard } },
      { id: 'wyr', type: 'random-picker', name: 'Would You Rather', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'images', assetPoolId: 'wyr-pool', questionCard: framedCard, answerCard: framedCard } },
      { id: 'timer1', type: 'countdown', name: 'Pick Five Timer', enabled: true, inToolbox: true, config: { seconds: 30 } },
      { id: 'score1', type: 'scoreboard', name: 'Team Strikes', enabled: true, inToolbox: true, inOverlayBuild: true, config: { scoreMode: 'strikes', entries: [{ id: 'red', name: 'Red Team', score: 0 }, { id: 'blue', name: 'Blue Team', score: 0 }] } },
      { id: 'bank1', type: 'bank', name: 'Bank', enabled: true, inToolbox: true, inOverlayBuild: true, config: { roundSeconds: 60, pressValue: 10 } },
    ],
    wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
    gamePlan: {},
  };
  const runtimeControls = [
    ...triviaSteps.map(s => ({ ...s })),
    ...muteSteps.map(s => ({ ...s })),
    { ...triviaSeq }, { ...muteSeq },
    { id: 'timer-btn', label: 'Timer', action: 'timer.toggle.timer1', toolIds: ['timer1'] },
  ];
  runtimeProject.controls = runtimeControls;
  const timerBtn = runtimeControls.find(c => c.id === 'timer-btn');
  const triviaRuntimeTool = runtimeProject.gameTools.find(t => t.id === 'trivia');

  // (b, runtime) Hiding the last card stops the timer and returns
  // it to its chosen value — so the next Start starts fresh
  // instead of pausing a stale countdown.
  {
    const render = runtime(runtimeProject, makeStorage());
    render().cardCommand('wyr', 'draw');
    assert.notEqual(cardPhase(runtimeProject, runtimeProject.gameTools.find(t => t.id === 'wyr'), render().cardStates['wyr']), 'hidden', 'the Would You Rather card shows after the draw');
    render().fire(timerBtn);
    assert.equal(render().timerVideo.running, true, 'the timer runs while the Would You Rather card is showing');
    render().cardCommand('wyr', 'toggle');
    assert.equal(cardPhase(runtimeProject, runtimeProject.gameTools.find(t => t.id === 'wyr'), render().cardStates['wyr']), 'hidden', 'the Would You Rather card hides');
    assert.equal(render().timerVideo.running, false, 'hiding the last card stops the timer');
    assert.equal(render().timerVideo.visible, false, 'the timer is not visible with no card showing');
    assert.equal(render().timerVideo.remaining, 30, 'the timer goes back to its chosen 30 seconds');
    render().cardCommand('wyr', 'draw');
    render().fire(timerBtn);
    assert.equal(render().timerVideo.running, true, 'the next Start starts the timer fresh');
    assert.equal(render().timerVideo.remaining, 30, 'the fresh start counts from the chosen value');
  }
  console.log('PASS: (b, runtime) hiding the last Would You Rather card stops the timer and returns it to its chosen value, so the next Start starts fresh.');

  // (c) + (d) Reset Turn hides the showing card and clears the
  // overlay — and leaves the scoreboard, the bank and the drawn
  // question history exactly as they are.
  {
    const render = runtime(runtimeProject, makeStorage());
    render().cardCommand('trivia', 'toggle');
    assert.notEqual(cardPhase(runtimeProject, triviaRuntimeTool, render().cardStates['trivia']), 'hidden', 'the Trivia card shows before Reset Turn');
    render().cardCommand('score1', 'score', JSON.stringify({ id: 'red', delta: 2 }));
    render().cardCommand('score1', 'immunity', JSON.stringify({ id: 'red', delta: 1 }));
    render().bankCommand('bank1', 'start', 25);
    render().bankCommand('bank1', 'add');
    render().fire(timerBtn);
    assert(render().runs.length > 0, 'a timer run is showing before Reset Turn');
    const usedBefore = [...render().cardStates['trivia'].used];
    assert(usedBefore.length > 0, 'a question was drawn before Reset Turn');
    render().resetTurn();
    assert.equal(cardPhase(runtimeProject, triviaRuntimeTool, render().cardStates['trivia']), 'hidden', 'Reset Turn hides the showing card');
    assert.equal(render().runs.length, 0, 'Reset Turn clears the overlay runs');
    assert.equal(render().timerVideo.running, false, 'Reset Turn stops the timer');
    assert.equal(render().timerVideo.remaining, 30, 'Reset Turn returns the timer to its chosen value');
    assert.equal(render().backgroundOnly, false, 'Reset Turn leaves the overlay on the backdrop, not background-only');
    assert.equal(render().cardStates['score1'].scores.red, 2, 'Reset Turn leaves the strikes alone');
    assert.equal(render().cardStates['score1'].immunities.red, 1, 'Reset Turn leaves the immunity alone');
    assert.equal(render().bankStates['bank1'].phase, 'running', 'Reset Turn leaves the bank round alone');
    assert.equal(render().bankStates['bank1'].round, 1, 'Reset Turn leaves the bank round number alone');
    assert.deepEqual([...render().cardStates['trivia'].used], usedBefore, 'Reset Turn keeps the drawn-question history, so the no-repeat rule survives a turn');
    // Safe at any time: a second press with nothing showing just
    // confirms the clean state.
    render().resetTurn();
    assert.equal(cardPhase(runtimeProject, triviaRuntimeTool, render().cardStates['trivia']), 'hidden', 'a second Reset Turn with nothing showing stays clean');
    assert.equal(render().cardStates['score1'].scores.red, 2, 'a second Reset Turn still leaves the strikes alone');
  }
  console.log('PASS: (c) Reset Turn hides the showing card and clears the overlay, and (d) it leaves the strikes, the immunity, the bank and the question history untouched.');

  // (e, runtime) Reset Turn drops the saved step of every card
  // button — the next press starts at step 1 — and keeps the
  // positions of buttons that do not drive a card.
  {
    const storage = makeStorage({ 'ttc-sequence-progress': JSON.stringify({ 'trivia-seq': { signature: 'old', next: 2 }, 'mute-seq': { signature: 'old', next: 1 } }) });
    const render = runtime(runtimeProject, storage);
    render().resetTurn();
    const saved = JSON.parse(storage.getItem('ttc-sequence-progress'));
    assert.equal(saved['trivia-seq'], undefined, 'Reset Turn drops the Trivia button position');
    assert.deepEqual(saved['mute-seq'], { signature: 'old', next: 1 }, 'Reset Turn keeps the Mute button position');
    assert.equal(sequenceNextIndex(runtimeProject, runtimeControls.find(c => c.id === 'trivia-seq'), saved), 0, 'the Trivia button starts at press 1 after Reset Turn');
  }
  console.log('PASS: (e, runtime) Reset Turn re-syncs every card button to press 1 and keeps the other buttons where they were.');

  // ---------- Part D: the server timer stop (fake DB) ----------
  // Hiding the last card on the published side stops the timer
  // row too, so the next Start press is a fresh start — and a
  // clip timer in its own spot is untouched.
  {
    const cardLib = load('lib/question-cards.ts');
    const server = load('lib/card-server.ts');
    function makeDb() {
      const cards = {};
      const timers = {};
      async function db(parts, ...values) {
        const q = parts.join('?');
        if (q.includes('CREATE TABLE')) return [];
        if (q.includes('live_timer_states')) {
          if (q.includes('SELECT tool_id,target')) return Object.values(timers).map(r => ({ tool_id: r.tool_id, target: r.target }));
          if (q.includes('UPDATE live_timer_states')) {
            const [now, projectId, toolId] = values;
            const row = timers[toolId];
            if (row) { row.visible = false; row.running = false; row.remaining = row.duration != null ? row.duration : row.remaining; row.at = now; }
            return [];
          }
          throw new Error('Unexpected timer SQL: ' + q);
        }
        if (q.includes('INSERT INTO live_cards')) { if (!cards[values[1]]) cards[values[1]] = { version: 0, data: values[2] }; return []; }
        if (q.includes('SELECT version')) return [{ version: cards[values[1]].version, data: JSON.parse(JSON.stringify(cards[values[1]].data)) }];
        if (q.includes('UPDATE live_cards')) {
          const [json, version, , , old] = values;
          const row = cards[values[3]];
          if (old !== row.version) return [];
          row.version = version; row.data = json;
          return [{ data: row.data }];
        }
        if (q.includes('SELECT tool_id,data')) return Object.entries(cards).map(([tool_id, row]) => ({ tool_id, data: row.data }));
        throw new Error('Unexpected SQL: ' + q);
      }
      return { db, cards, timers };
    }
    const p = cardLib.createCardSystem({ id: YIPPEE_ID, gameTools: [{ id: 'pool', type: 'trivia-list', enabled: true, config: { questions: [{ question: 'A?', answer: 'A' }, { question: 'B?', answer: 'B' }] } }], controls: [] });
    const cardId = p.gameTools.find(t => t.type === 'question-card').id;
    const { db, timers } = makeDb();
    await server.changeCard(db, p, cardId, 'show');
    timers['timer1'] = { tool_id: 'timer1', target: 'question', visible: true, running: true, remaining: 12, duration: 30, at: Date.now() };
    await server.changeCard(db, p, cardId, 'clear');
    assert.equal(timers['timer1'].running, false, 'hiding the last card stops the server timer row');
    assert.equal(timers['timer1'].visible, false, 'the server timer row is not visible after the last card hides');
    assert.equal(timers['timer1'].remaining, 30, 'the server timer row goes back to its chosen value');
    // A clip timer in its own spot is untouched by a question
    // card hiding.
    timers['timer1'] = { tool_id: 'timer1', target: 'clip', visible: true, running: true, remaining: 12, duration: 30, at: Date.now() };
    await server.changeCard(db, p, cardId, 'show');
    await server.changeCard(db, p, cardId, 'clear');
    assert.equal(timers['timer1'].running, true, 'a clip timer keeps running when a question card hides');
    assert.equal(timers['timer1'].remaining, 12, 'a clip timer keeps its remaining time when a question card hides');
  }
  console.log('PASS: (b, server) hiding the last card stops the published timer row and returns it to its chosen value, and a clip timer is untouched.');

  // ---------- Part E: the Reset Turn wiring (source) ----------
  const read = file => fs.readFileSync(file, 'utf8');
  const stageReview = read('components/StageReview.tsx');
  const buildSpace = read('components/BuildSpace.tsx');
  const projectPage = read('app/project/[id]/page.tsx');
  const publishedPage = read('app/published/[slug]/page.tsx');
  const route = read('app/api/live/[slug]/route.ts');
  const overlay = read('app/published/[slug]/overlay/page.tsx');
  const runtimeSrc = read('components/RuntimeActionLayers.tsx');
  // (c, wiring) Reset Turn is on both dashboards, next to Reset
  // game, and calls the turn reset directly — one press, no
  // confirmation dialog.
  assert(stageReview.includes('onResetTurn'), 'the staging review takes a Reset Turn handler');
  assert(stageReview.includes('onClick={onResetTurn}>Reset turn</button>'), 'the staging review has a Reset turn button that resets at once, with no confirmation');
  assert(buildSpace.includes('onResetTurn'), 'the build space takes a Reset Turn handler');
  assert(buildSpace.includes('onClick={onResetTurn}>Reset turn</button>'), 'the build space has a Reset turn button that resets at once, with no confirmation');
  assert.equal((projectPage.match(/onResetTurn=\{resetDraftTurn\}/g) || []).length, 2, 'the staging page wires Reset Turn into both the review and the build space');
  assert(projectPage.includes('function resetDraftTurn(){'), 'the staging page has a Reset Turn handler');
  assert(projectPage.includes('runtime.resetTurn();'), 'the staging Reset Turn calls the runtime turn reset');
  assert(publishedPage.includes('await post({ resetTurn: true });'), 'the published dashboard posts a turn reset');
  assert(publishedPage.includes('onClick={()=>void resetTurn()}>Reset turn</button>'), 'the published dashboard has a Reset turn button that resets at once, with no confirmation');
  assert(publishedPage.includes('async function resetTurn()'), 'the published dashboard has a Reset Turn handler');
  // The published Reset Turn clears the card-button positions
  // locally, and the current trivia question — never the used
  // marks, which are game progress.
  const publishedResetTurn = publishedPage.slice(publishedPage.indexOf('async function resetTurn()'), publishedPage.indexOf('useSupportBridge', publishedPage.indexOf('async function resetTurn()')));
  assert(publishedResetTurn.includes('sequenceDrivesCard(project, c)'), 'the published Reset Turn drops the saved step of every card button');
  assert(publishedResetTurn.includes('setActiveTrivia(null)'), 'the published Reset Turn clears the current trivia question');
  assert(!publishedResetTurn.includes('setUsedTrivia({})'), 'the published Reset Turn never clears the used-trivia marks');
  // (c, wiring) The server clears the card tools and the timer
  // rows, and records its own event type.
  assert(route.includes('if(body.resetTurn){'), 'the live API handles a turn reset');
  assert(route.includes("changeCard(live.db,live.project,tool.id,'clear')"), 'the server turn reset clears the card tools');
  assert(route.includes('DELETE FROM live_timer_states WHERE project_id='), 'the server turn reset deletes the timer rows');
  assert(route.includes("'reset-turn','reset-turn'"), 'the server turn reset records its own event type');
  // A fresh overlay load after a turn reset does not replay
  // turn-scoped state (a stale timer, clip, question, poll or
  // coin), while game progress stays bounded by the full reset.
  assert(route.includes("event_type IN ('reset', 'reset-turn')"), 'the live API computes a turn boundary from resets and turn resets');
  assert(route.includes('AND id > ${turnId}'), 'the turn-scoped replay queries use the turn boundary');
  assert(route.includes("AND event_type = 'trivia' AND payload->>'action' = 'question' AND id > ${resetId}"), 'the used-trivia marks stay bounded by the full reset only');
  // The live overlay handles the turn reset with its turn-scoped
  // reset — never the full resetGame — and clears the clip card.
  assert(overlay.includes('event.type === "reset-turn"'), 'the live overlay handles the turn reset event');
  assert(overlay.includes('resetTurnRef'), 'the live overlay keeps a ref to the turn reset');
  assert(overlay.includes('if (event.type === "reset-turn") { resetTurnRef.current(); setYoutubeState(null);'), 'the live overlay turn reset clears the clip card');
  // (d, wiring) The runtime turn reset never touches the banks,
  // the scoreboards or the game: its body mentions no bank, no
  // scoreboard and no new-game. (Comments are stripped first: the
  // explanatory comment names the scoreboards on purpose.)
  const runtimeResetTurn = runtimeSrc.slice(runtimeSrc.indexOf('const resetTurn=useCallback'), runtimeSrc.indexOf('useEffect(()=>()=>sequence.current?.abort(),[]);', runtimeSrc.indexOf('const resetTurn=useCallback'))).replace(/\/\/[^\n]*/g, '');
  assert(runtimeResetTurn.length > 100, 'the runtime turn reset is present');
  assert(!runtimeResetTurn.includes('bankRef') && !runtimeResetTurn.includes('bankTransition'), 'the runtime turn reset never touches the banks');
  assert(!runtimeResetTurn.includes('infoTypes') && !runtimeResetTurn.includes('scoreboard'), 'the runtime turn reset never touches the scoreboards');
  assert(!runtimeResetTurn.includes("'new-game'"), 'the runtime turn reset never restarts the game');
  assert(runtimeResetTurn.includes('sequenceDrivesCard(p,c)'), 'the runtime turn reset drops the saved step of every card button');
  assert(runtimeResetTurn.includes("cardTransition(p,tool,cardRef.current[tool.id]||freshCardState(),'clear',Date.now())"), 'the runtime turn reset clears the card tools, keeping their history');
  console.log('PASS: (c) Reset Turn is wired on the staging and published dashboards, the live API and the live overlay, with no confirmation; (d) the turn reset never touches the banks, the scoreboards or the game; (e) it drops every card button position.');
})().catch(error => { console.error(error); process.exit(1); });
