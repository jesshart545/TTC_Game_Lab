// The clip-card timer never auto-starts (Jessica, 2026-12-21): showing
// a clip card leaves the timer sitting still at its full chosen value
// until the host presses Start; hiding the clip card stops it and
// returns it to its chosen value. Regression test for the PR #343 live
// verification failure (browser 93824168): the clip timer ran to 00:00
// on its own from a first observation of 05:00 (06:00 on a clean
// re-show), and the full 10:00 was never shown at the start of a clip
// card. The cause: a run that reached zero stayed running in state
// (nothing expires it in staging), and the clip timer was exempt from
// PR #343's card-hide stop — so the next clip card played its timer
// on sight. The fix resets the clip timer when the clip card is
// prepared, displayed or hidden (runtime.resetClipTimer, wired from
// previewYoutube), and the video rewinds to the full-value frame when
// the state is reset to its chosen value.
const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict'), ts = require('typescript'), path = require('path'), load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react'), { createRoot } = require('react-dom/client');
const dom = new JSDOM('<!doctype html><main id="root"></main>', { url: 'https://example.test' });
global.window = dom.window; global.document = dom.window.document; global.HTMLElement = dom.window.HTMLElement; global.IS_REACT_ACT_ENVIRONMENT = true;
const cache = {};
function compile(file) {
  if (cache[file]) return cache[file];
  const exports = {}; cache[file] = exports;
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports, require: id => id === 'react' ? React : id === 'react/jsx-runtime' ? require(id) : id.endsWith('.css') ? {} : id.startsWith('../lib/') ? load('lib/' + path.basename(id) + '.ts') : id.startsWith('./') ? compile(path.join(path.dirname(file), id + '.tsx')) : require(id),
    crypto: require('node:crypto').webcrypto, Intl, URLSearchParams, setTimeout, clearTimeout, setInterval, clearInterval, console, window: dom.window, document: dom.window.document,
  });
  return exports;
}

// ---------- The runtime: show / Start / hide for the clip timer ----------
{
  const timerRuntime = load('lib/timer-controls.ts');
  const coins = load('lib/coin-cycle.ts'), chances = load('lib/coin-toss.ts'), connections = load('lib/control-connections.ts');
  const questionCards = load('lib/question-cards.ts');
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
    return () => { cursor = 0; return exports.useRuntimeActions(testProject); };
  }
  const project = {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [],
    gameTools: [{ id: 'timer-1', type: 'countdown', name: 'Pick Five Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 30 } }],
    controls: [
      { id: 'toggle-1', label: 'Start / Pause Timer', action: 'timer.toggle.timer-1', detail: '', sequenceOnly: false },
      ...[5, 10, 15, 20, 30].map(seconds => ({ id: `set-${seconds}`, label: `Timer ${seconds} seconds`, action: `timer.set.timer-1.${seconds}`, detail: '', sequenceOnly: true })),
      { id: 'target-q', label: 'Timer on Question card', action: 'timer.target.timer-1.question', detail: '', sequenceOnly: true },
      { id: 'target-c', label: 'Timer on Clip card', action: 'timer.target.timer-1.clip', detail: '', sequenceOnly: true },
    ],
  };
  const render = runtime(project);
  const clip = () => render().timerVideo;
  const showClipCard = () => render().resetClipTimer();
  const hideClipCard = () => render().resetClipTimer();
  const pressStart = () => render().fire({ id: 'toggle-1', label: 'Start / Pause Timer', action: 'timer.toggle.timer-1' });
  const setValue = seconds => render().fire({ id: `set-${seconds}`, label: `Timer ${seconds} seconds`, action: `timer.set.timer-1.${seconds}` });
  const setClip = () => render().fire({ id: 'target-c', label: 'Timer on Clip card', action: 'timer.target.timer-1.clip' });
  const setQuestion = () => render().fire({ id: 'target-q', label: 'Timer on Question card', action: 'timer.target.timer-1.question' });

  // (a) Showing a clip card does NOT start the clip timer. The timer
  // was left running by an earlier run (the stale state the live
  // verification hit: a run that reached zero stays running in
  // staging, because nothing expires it there).
  setValue(10);
  pressStart();
  assert.equal(clip().running, true, 'the earlier run left the timer running (stale state)');
  setClip();
  assert.equal(clip().running, true, 'the stale running flag survives the target flip');
  assert.equal(clip().target, 'clip', 'the timer is on the clip card');
  showClipCard();
  assert.equal(clip().running, false, 'showing the clip card stops the timer — it never starts on its own');
  assert.equal(clip().remaining, 10, 'showing the clip card returns the timer to its full chosen value');
  assert.equal(clip().seconds, 10, 'the chosen value is kept');
  assert.equal(clip().src, '/game-art/timer-clipcard-10-00.mp4', 'the clip spot plays the clip-card 10 video');
  // (b) Pressing Start starts the clip timer from its full value.
  pressStart();
  assert.equal(clip().running, true, 'Start starts the clip timer');
  assert.equal(clip().remaining, 10, 'Start starts from the full chosen value, not a partway value');
  // (c) Hiding the clip card stops the timer and returns it to its
  // chosen value, so a re-show starts clean.
  hideClipCard();
  assert.equal(clip().running, false, 'hiding the clip card stops the timer');
  assert.equal(clip().remaining, 10, 'hiding the clip card returns the timer to its chosen value');
  showClipCard();
  assert.equal(clip().running, false, 'a re-show still does not start the timer');
  assert.equal(clip().remaining, 10, 'a re-show still shows the full chosen value');

  // The reset touches only a clip-target timer: a question timer
  // running on the question card is untouched by a clip card.
  setQuestion();
  setValue(30);
  pressStart();
  assert.equal(clip().running, true, 'the question timer is running');
  render().resetClipTimer();
  assert.equal(clip().running, true, 'resetting the clip timer never touches a question timer');
  assert.equal(clip().target, 'question', 'the question spot is kept');

  // The exact CHECK 3 -> CHECK 4 sequence from the failed live
  // verification: question timers at 5 and 10 seconds, then the clip
  // card at 10 seconds — the clip timer must sit still at 10:00.
  const fresh = runtime(project);
  const tv = () => fresh().timerVideo;
  fresh().fire({ id: 'set-5', label: 'Timer 5 seconds', action: 'timer.set.timer-1.5' });
  fresh().fire({ id: 'toggle-1', label: 'Start / Pause Timer', action: 'timer.toggle.timer-1' });
  fresh().fire({ id: 'set-10', label: 'Timer 10 seconds', action: 'timer.set.timer-1.10' });
  fresh().fire({ id: 'toggle-1', label: 'Start / Pause Timer', action: 'timer.toggle.timer-1' });
  fresh().fire({ id: 'set-10', label: 'Timer 10 seconds', action: 'timer.set.timer-1.10' });
  fresh().fire({ id: 'target-c', label: 'Timer on Clip card', action: 'timer.target.timer-1.clip' });
  assert.equal(tv().running, false, 'after the CHECK 3 sequence the timer is paused for the clip card');
  fresh().resetClipTimer();
  assert.equal(tv().running, false, 'showing the clip card after CHECK 3 does not start the timer');
  assert.equal(tv().remaining, 10, 'the clip card shows the full 10:00, not a partway value');
  console.log('PASS: showing a clip card never starts the timer, Start starts it from the full value, hiding stops it and returns it.');
}

// ---------- The video: a reset rewinds to the full value ----------
// A reset timer shows its full value on the card: when the state is
// reset to the chosen value, the video rewinds to the full-value
// frame instead of holding a stale partway frame from an earlier run.
// A mid-run pause keeps its frame, so Start resumes from there.
(async () => {
  const TimerVideo = compile('components/TimerVideo.tsx').default;
  const calls = [];
  const currentTimeSets = [];
  Object.defineProperty(dom.window.HTMLVideoElement.prototype, 'currentTime', {
    configurable: true,
    get() { return this._ct || 0; },
    set(v) { this._ct = v; currentTimeSets.push(v); },
  });
  dom.window.HTMLVideoElement.prototype.play = function () { calls.push('play'); return Promise.resolve(); };
  dom.window.HTMLVideoElement.prototype.pause = function () { calls.push('pause'); };
  const root = createRoot(document.getElementById('root'));
  const props = { src: '/game-art/timer-clipcard-10-00.mp4', target: 'clip', running: true, remaining: 10, seconds: 10, at: 1000, fit: 'contain' };
  await React.act(async () => { root.render(React.createElement(TimerVideo, props)); });
  const video = document.querySelector('video');
  assert(video, 'the clip timer video renders');
  assert(calls.includes('play'), 'Start plays the clip timer video');
  Object.defineProperty(video, 'duration', { value: 10, configurable: true });
  // The video played partway (the live failure: first observed 06:00
  // on a 10-second timer), then the card hid and the timer reset.
  video._ct = 4;
  const playsBefore = calls.filter(c => c === 'play').length;
  await React.act(async () => { root.render(React.createElement(TimerVideo, { ...props, running: false, remaining: 10, at: 2000 })); });
  assert.equal(video._ct, 0, 'a reset timer rewinds to the full-value frame (10:00), not a stale partway frame');
  assert(currentTimeSets.includes(0), 'the rewind seeks the video to zero');
  assert.equal(calls[calls.length - 1], 'pause', 'the reset pauses the video');
  assert.equal(calls.filter(c => c === 'play').length, playsBefore, 'the reset never starts the video');
  // A mid-run pause keeps its frame: Start resumes from there.
  video._ct = 4;
  const setsBefore = currentTimeSets.length;
  await React.act(async () => { root.render(React.createElement(TimerVideo, { ...props, running: false, remaining: 6, at: 3000 })); });
  assert.equal(video._ct, 4, 'a mid-run pause keeps the paused frame for resume');
  assert.equal(currentTimeSets.length, setsBefore, 'a mid-run pause does not rewind the video');
  assert.equal(calls[calls.length - 1], 'pause', 'a mid-run pause pauses the video');
  await React.act(async () => { root.unmount(); });
  console.log('PASS: a reset timer rewinds to its full value, a mid-run pause keeps its frame.');
})().catch(error => { console.error(error); process.exitCode = 1; });
