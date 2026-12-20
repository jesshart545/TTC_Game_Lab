const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict'), ts = require('typescript'), path = require('path'), load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react'), { createRoot } = require('react-dom/client');
const dom = new JSDOM('<!doctype html><main id="root"></main>', { url: 'https://example.test' });
global.window = dom.window; global.document = dom.window.document; global.HTMLElement = dom.window.HTMLElement; global.IS_REACT_ACT_ENVIRONMENT = true;

const timerControls = load('lib/timer-controls.ts');
const youtube = load('lib/youtube.ts');
const { healProjectDocument } = load('lib/sequence-repair.ts');

// ---------- Part A: the timer target action (pure lib) ----------
// Jessica, 2026-12-20: the Question/Clip toggle re-points the timer
// video at the other card's spot; the clock itself is untouched.
assert.deepEqual(JSON.parse(JSON.stringify(timerControls.timerAction('timer.target.timer-1.question'))), { operation: 'target', toolId: 'timer-1', target: 'question' }, 'the toggle parses as a target action for the question card');
assert.deepEqual(JSON.parse(JSON.stringify(timerControls.timerAction('timer.target.timer-1.clip'))), { operation: 'target', toolId: 'timer-1', target: 'clip' }, 'the toggle parses as a target action for the clip card');
assert.equal(timerControls.timerAction('timer.target.timer-1.elsewhere'), null, 'only Question and Clip are timer spots');
assert.equal(timerControls.timerAction('timer.target.timer-1'), null, 'a target action needs a spot');
{
  const running = { visible: true, running: true, remaining: 12, at: 1000, seconds: 30, target: 'question' };
  const flipped = timerControls.timerTransition(running, 'target', 30, 4000, 'clip');
  assert.equal(flipped.target, 'clip', 'the toggle flips the spot');
  assert.equal(flipped.running, true, 'a running timer keeps running through a toggle flip');
  assert.equal(flipped.remaining, 9, 'the remaining time is unchanged by a toggle flip (3s elapsed)');
  assert.equal(flipped.visible, true, 'a visible timer stays visible through a toggle flip');
  const fresh = timerControls.timerTransition(undefined, 'target', 30, 1000, 'clip');
  assert.equal(fresh.target, 'clip', 'a target set before any start is kept');
  assert.equal(fresh.running, false, 'setting the spot never starts the timer');
  const started = timerControls.timerTransition({ visible: false, running: false, remaining: 20, at: 1000, seconds: 20, target: 'clip' }, 'toggle', 20, 2000);
  assert.equal(started.target, 'clip', 'Start keeps the clip spot — the toggle must not lose the toggle choice');
  assert.equal(started.running, true, 'Start from hidden starts the timer');
  const reset = timerControls.timerTransition({ visible: true, running: true, remaining: 5, at: 1000, seconds: 20, target: 'clip' }, 'reset', 20, 2000);
  assert.equal(reset.target, 'clip', 'a reset keeps the clip spot');
}
// The video paths: one set for the dynamite spot, one for the clip
// card screen, for every picker value. The 30-second fallback stands
// when the host does not change the picker.
for (const seconds of [5, 10, 15, 20, 30]) {
  const ss = String(seconds).padStart(2, '0');
  assert.equal(timerControls.timerVideoSrc('question', seconds), `/game-art/timer-dynamite-${ss}-00.mp4`, `value ${seconds} has a dynamite video`);
  assert.equal(timerControls.timerVideoSrc('clip', seconds), `/game-art/timer-clipcard-${ss}-00.mp4`, `value ${seconds} has a clip-card video`);
}
assert.equal(timerControls.timerVideoSrc('question', 7), '/game-art/timer-dynamite-30-00.mp4', 'a value with no video falls back to the 30-second video');
assert.equal(timerControls.timerVideoSrc('clip', 0), '/game-art/timer-clipcard-30-00.mp4', 'a zero value falls back to the 30-second clip video');
console.log('PASS: the timer target action, the toggle keeping the clock, and the video paths for every value.');

// ---------- Part B: the heal mints the toggle controls ----------
// The Yippee heal mints two hidden timer.target controls for THE
// timer only; other projects get none, so the toggle never appears
// on their dashboards.
function yippeeTimerProject() {
  return {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [],
    gameTools: [
      { id: 'timer-1', type: 'countdown', name: 'Pick Five Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 30 } },
      { id: 'timer-2', type: 'countdown', name: 'Trivia Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 7 } },
    ],
    controls: [
      { id: 'toggle-1', label: 'Start / Pause Timer', action: 'timer.toggle.timer-1', detail: 'Start or pause the timer.', sequenceOnly: false },
    ],
  };
}
{
  const healed = healProjectDocument(yippeeTimerProject());
  const targets = healed.controls.filter(c => (c.action || '').startsWith('timer.target.'));
  assert.equal(targets.length, 2, 'the heal mints exactly two toggle controls');
  assert(targets.some(c => c.action === 'timer.target.timer-1.question'), 'the Question spot control is minted for the timer');
  assert(targets.some(c => c.action === 'timer.target.timer-1.clip'), 'the Clip spot control is minted for the timer');
  assert(targets.every(c => c.sequenceOnly === true), 'the toggle controls are hidden dashboard controls, like the value buttons');
  assert(!targets.some(c => c.action.includes('timer-2')), 'no toggle controls are minted for the other countdown tool');
  const healedAgain = healProjectDocument(healed);
  assert.equal(healedAgain.controls.filter(c => (c.action || '').startsWith('timer.target.')).length, 2, 'the heal never duplicates the toggle controls');
  const other = healProjectDocument({ id: 'other-project', name: 'Other', slug: 'other', kind: 'gameshow', assets: [], gameTools: [{ id: 'timer-9', type: 'countdown', name: 'Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 10 } }], controls: [] });
  assert.equal(other.controls.filter(c => (c.action || '').startsWith('timer.target.')).length, 0, 'other projects never get toggle controls');
}
console.log('PASS: the heal mints the Question/Clip toggle controls for the one timer only.');

// ---------- Part E: the clip-card video sits in its screen ----------
// The clip-card video renders in the little timer screen at the
// bottom-right of the card, and only when the toggle is Clip. The
// video fits exactly in its spot: the box is inside the 1280x720
// card, inside the screen measured from the new art, and the video
// letterboxes (contain) so it never spills or distorts.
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
{
  const box = youtube.YOUTUBE_CLIP_CARD_TIMER_BOX;
  assert(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 720, 'the timer screen is inside the 1280x720 card');
  assert.equal(box.x, 874, 'the timer screen starts at the measured screen left');
  assert.equal(box.y, 648, 'the timer screen starts at the measured screen top');
  assert.equal(box.width, 132, 'the timer screen is the measured screen width');
  assert.equal(box.height, 50, 'the timer screen is the measured screen height');
  const YouTubeClipCardView = compile('components/YouTubeClipCardView.tsx').default;
  const card = {
    permanentCard: { videoFrame: { x: 216, y: 209, width: 848, height: 477 }, sticker: { x: 1, y: 64, width: 32, height: 34, visible: true, zIndex: 20 } },
    currentClip: null,
  };
  const { renderToStaticMarkup } = require('react-dom/server');
  const clipVideo = { src: '/game-art/timer-clipcard-20-00.mp4', target: 'clip', running: false, remaining: 20, seconds: 20, at: 0 };
  const markup = renderToStaticMarkup(React.createElement(YouTubeClipCardView, { card, video: React.createElement('div'), timerVideo: clipVideo }));
  assert(markup.includes('/game-art/timer-clipcard-20-00.mp4'), 'Start with value 20 and toggle Clip plays the clip-card 20 video in the clip card timer box');
  const videoBox = markup.match(/aria-label="Timer video"[^>]*style="([^"]*)"/);
  assert(videoBox, 'the clip-card timer video has its own positioned box');
  const style = videoBox[1];
  const left = Number(/left:([\d.]+)%/.exec(style)[1]), top = Number(/top:([\d.]+)%/.exec(style)[1]);
  const width = Number(/width:([\d.]+)%/.exec(style)[1]), height = Number(/height:([\d.]+)%/.exec(style)[1]);
  assert(Math.abs(left - 874 / 1280 * 100) < 0.01 && Math.abs(top - 648 / 720 * 100) < 0.01, 'the video box sits at the timer screen position');
  assert(Math.abs(width - 132 / 1280 * 100) < 0.01 && Math.abs(height - 50 / 720 * 100) < 0.01, 'the video box is exactly the timer screen size');
  assert(markup.includes('object-fit:contain'), 'the wider clip video letterboxes inside its screen, never spilling or distorting');
  const questionMarkup = renderToStaticMarkup(React.createElement(YouTubeClipCardView, { card, video: React.createElement('div'), timerVideo: { ...clipVideo, target: 'question', src: '/game-art/timer-dynamite-20-00.mp4' } }));
  assert(!questionMarkup.includes('timer-dynamite-20-00.mp4'), 'the dynamite video never renders in the clip card screen — it plays on the question card');
  assert(!questionMarkup.includes('aria-label="Timer video"'), 'the clip card screen stays empty while the toggle is Question');
  // The dynamite spot is locked: 173x56 at X 874, Y 937 in 1920x1080.
  const { DYNAMITE_BOX } = compile('components/GameInfoTools.tsx');
  assert.equal(Math.round(DYNAMITE_BOX.x / 100 * 1920), 874, 'the dynamite spot starts at X 874');
  assert.equal(Math.round(DYNAMITE_BOX.y / 100 * 1080), 937, 'the dynamite spot starts at Y 937');
  assert.equal(Math.round(DYNAMITE_BOX.width / 100 * 1920), 173, 'the dynamite spot is 173 wide');
  assert.equal(Math.round(DYNAMITE_BOX.height / 100 * 1080), 56, 'the dynamite spot is 56 tall');
  console.log('PASS: the clip-card video sits exactly in its screen, and the dynamite spot is locked.');
}

// ---------- Part F: the runtime wires toggle + Start/Pause ----------
// The real runtime hook: a target flip re-points the video, Start
// plays the chosen video in the chosen spot, Pause pauses it, and
// the video is Yippee-only — other projects keep the code countdown.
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
  assert.equal(render().timerVideo.target, 'question', 'the timer video defaults to the question card spot');
  assert.equal(render().timerVideo.src, '/game-art/timer-dynamite-30-00.mp4', 'before any pick the video is the 30-second dynamite fallback');
  assert.equal(render().timerVideo.running, false, 'the video never starts automatically');
  render().fire({ id: 'target-c', label: 'Timer on Clip card', action: 'timer.target.timer-1.clip' });
  assert.equal(render().timerVideo.target, 'clip', 'the toggle flips the video to the clip card');
  assert.equal(render().timerVideo.src, '/game-art/timer-clipcard-30-00.mp4', 'the clip spot plays the clip-card video');
  render().fire({ id: 'set-20', label: 'Timer 20 seconds', action: 'timer.set.timer-1.20' });
  assert.equal(render().timerVideo.src, '/game-art/timer-clipcard-20-00.mp4', 'Start with value 20 and toggle Clip plays the clip-card 20 video');
  assert.equal(render().timerVideo.running, false, 'choosing a value never starts the timer');
  render().fire({ id: 'toggle-1', label: 'Start / Pause Timer', action: 'timer.toggle.timer-1' });
  assert.equal(render().timerVideo.running, true, 'Start plays the video');
  assert.equal(render().timerVideo.src, '/game-art/timer-clipcard-20-00.mp4', 'Start plays the chosen value in the chosen spot');
  render().fire({ id: 'toggle-1', label: 'Start / Pause Timer', action: 'timer.toggle.timer-1' });
  assert.equal(render().timerVideo.running, false, 'Pause pauses the video');
  render().fire({ id: 'toggle-1', label: 'Start / Pause Timer', action: 'timer.toggle.timer-1' });
  assert.equal(render().timerVideo.running, true, 'Start again resumes the video');
  render().fire({ id: 'target-q', label: 'Timer on Question card', action: 'timer.target.timer-1.question' });
  assert.equal(render().timerVideo.src, '/game-art/timer-dynamite-20-00.mp4', 'flipping back to Question moves the running video to the dynamite spot at the same value');
  assert.equal(render().timerVideo.running, true, 'a mid-run flip keeps the timer running');
  // Other projects keep the code countdown: no timer video at all.
  const otherRender = runtime({ ...project, id: 'other-project', controls: project.controls });
  assert.equal(otherRender().timerVideo, null, 'other projects get no timer video');
  console.log('PASS: the runtime wires the toggle and Start/Pause to the videos, Yippee-only.');
}

// ---------- Parts C + D: the toggle and the video element ----------
// One async flow, in order: the toggle (Part C) renders the picker,
// then the video element (Part D) renders the timer video — both
// share the one jsdom root, so they run sequentially, not at once.
(async () => {
  const TimerValuePicker = compile('components/TimerValuePicker.tsx').default;
  const pickerProject = {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [],
    gameTools: [{ id: 'timer-1', type: 'countdown', name: 'Pick Five Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 30 } }],
    controls: [5, 10, 15, 20, 30].map(seconds => ({ id: `set-${seconds}`, label: `Timer ${seconds} seconds`, action: `timer.set.timer-1.${seconds}`, detail: '', sequenceOnly: true }))
      .concat([
        { id: 'target-q', label: 'Timer on Question card', action: 'timer.target.timer-1.question', detail: '', sequenceOnly: true },
        { id: 'target-c', label: 'Timer on Clip card', action: 'timer.target.timer-1.clip', detail: '', sequenceOnly: true },
      ]),
  };
  const fired = [];
  const root = createRoot(document.getElementById('root'));
  await React.act(async () => { root.render(React.createElement(TimerValuePicker, { project: pickerProject, tool: pickerProject.gameTools[0], onTrigger: control => { fired.push(control.action); } })); });
  const button = text => [...document.querySelectorAll('button')].find(b => b.textContent === text);
  assert(button('Question'), 'the toggle shows a Question button');
  assert(button('Clip'), 'the toggle shows a Clip button');
  assert.equal(button('Question').getAttribute('aria-pressed'), 'true', 'the toggle defaults to Question');
  assert.equal(button('Clip').getAttribute('aria-pressed'), 'false', 'Clip starts unpressed');
  await React.act(async () => { button('Clip').click(); });
  assert.equal(button('Clip').getAttribute('aria-pressed'), 'true', 'the toggle switches to Clip');
  assert.equal(button('Question').getAttribute('aria-pressed'), 'false', 'Question unpresses when Clip is chosen');
  assert.deepEqual(fired, ['timer.target.timer-1.clip'], 'switching to Clip fires the clip target control');
  await React.act(async () => { button('Question').click(); });
  assert.equal(button('Question').getAttribute('aria-pressed'), 'true', 'the toggle switches back to Question');
  assert.deepEqual(fired, ['timer.target.timer-1.clip', 'timer.target.timer-1.question'], 'switching back fires the question target control');
  await React.act(async () => { root.unmount(); });
  // No target controls, no toggle: other projects never see it.
  const noToggleProject = { ...pickerProject, controls: pickerProject.controls.filter(c => !c.action.startsWith('timer.target.')) };
  const root2 = createRoot(document.getElementById('root'));
  await React.act(async () => { root2.render(React.createElement(TimerValuePicker, { project: noToggleProject, tool: noToggleProject.gameTools[0], onTrigger: () => {} })); });
  assert(![...document.querySelectorAll('button')].some(b => b.textContent === 'Question' || b.textContent === 'Clip'), 'the toggle never renders without its controls');
  await React.act(async () => { root2.unmount(); });
  console.log('PASS: the toggle defaults to Question, switches to Clip, and fires the matching control.');

  // Part D: Start plays the video, Pause pauses it, Start again
  // resumes it from the paused frame; a fresh start rewinds.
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
  const root3 = createRoot(document.getElementById('root'));
  const props = { src: '/game-art/timer-dynamite-30-00.mp4', target: 'question', running: false, remaining: 30, seconds: 30, at: 1000, fit: 'fill' };
  await React.act(async () => { root3.render(React.createElement(TimerVideo, props)); });
  const video = document.querySelector('video');
  assert(video, 'the timer video renders');
  assert.equal(video.getAttribute('src'), '/game-art/timer-dynamite-30-00.mp4', 'Start with value 30 and toggle Question plays the dynamite 30 video');
  assert.equal(video.muted, true, 'the trackless timer video is muted');
  assert(!calls.includes('play'), 'the timer never starts automatically — it waits for Start');
  Object.defineProperty(video, 'duration', { value: 31, configurable: true });
  const zeroCount = () => currentTimeSets.filter(v => v === 0).length;
  // Start: plays from the full value.
  await React.act(async () => { root3.render(React.createElement(TimerVideo, { ...props, running: true, at: 2000 })); });
  assert(calls.includes('play'), 'Start plays the video');
  assert.equal(zeroCount(), 1, 'a fresh start rewinds to the full value');
  // Pause: pauses, and the position is kept.
  video._ct = 18;
  await React.act(async () => { root3.render(React.createElement(TimerVideo, { ...props, running: false, remaining: 12, at: 20000 })); });
  assert.equal(calls[calls.length - 1], 'pause', 'Pause pauses the video');
  // Start again: resumes from the paused frame, not from zero.
  const setsBefore = currentTimeSets.length;
  await React.act(async () => { root3.render(React.createElement(TimerVideo, { ...props, running: true, remaining: 12, at: 21000 })); });
  assert.equal(calls[calls.length - 1], 'play', 'Start again resumes the video');
  assert.equal(currentTimeSets.length, setsBefore, 'a resume does not rewind the video');
  // A restart after zero rewinds.
  await React.act(async () => { root3.render(React.createElement(TimerVideo, { ...props, running: true, remaining: 30, at: 40000 })); });
  assert.equal(zeroCount(), 2, 'a restart after zero rewinds to the full value');
  // A toggle flip mid-run moves the video to the other spot at the
  // same remaining time: the new video seeks to the countdown
  // position that matches the remaining time.
  const clipProps = { src: '/game-art/timer-clipcard-30-00.mp4', target: 'clip', running: true, remaining: 12, seconds: 30, at: 50000, fit: 'contain' };
  await React.act(async () => { root3.render(React.createElement(TimerVideo, clipProps)); });
  const clipVideo = document.querySelector('video');
  assert.equal(clipVideo.getAttribute('src'), '/game-art/timer-clipcard-30-00.mp4', 'the toggle flip moves the video to the clip-card copy');
  assert(currentTimeSets.includes(18), 'the flipped video seeks to the remaining time (30 - 12 = 18s in)');
  await React.act(async () => { root3.unmount(); });
  console.log('PASS: the video plays on Start, pauses, resumes from the paused frame, and rewinds on a fresh start.');
})().catch(error => { console.error(error); process.exitCode = 1; });
