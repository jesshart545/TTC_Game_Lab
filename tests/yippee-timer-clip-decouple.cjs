// The timer never moves the clip (Jessica, 2026-12-21 13:28 CST):
// "the timer starting or stopping never controls whether or not
// the youtube clip plays or pauses." Regression test for the PR #344
// + #345 live verification failure (browser 1ee649dc, 2026-12-21
// 17:15–17:22 CST): pressing Start/Pause Timer reset the clip video
// to 0:00 and restarted it from the beginning, twice in a row — the
// clip had been playing at ~1:05–1:06, and the player reported
// "Time elapsed 0 seconds" immediately after the press.
//
// The cause: the overlay player's action effect seeks to the clip's
// STORED position on every re-run (action "play"/"resume" branch),
// and the stored position is where the clip STARTED — it never
// tracks live playback. Any re-delivery of the state with a fresh
// `at` (a re-render from the timer press re-rendering the page, a
// poll, a remount) re-ran the effect and dragged the playing clip
// back to its start. Reproduced with the real mounted player before
// the fix: a fresh-`at` re-render at 65s called seekTo(63.003).
// The fix: seek only when the player is genuinely behind where it
// should be (a fresh start, or a stalled player catching up); when
// it is already at or past the target, play from where it is.
const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict'), ts = require('typescript'), path = require('path'), load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><main id="root"></main>', { url: 'https://example.test' });
global.window = dom.window; global.document = dom.window.document; global.HTMLElement = dom.window.HTMLElement; global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react'), { createRoot } = require('react-dom/client');
dom.window.HTMLElement.prototype.setPointerCapture = function () {};
dom.window.HTMLVideoElement.prototype.play = function () { return Promise.resolve(); };
dom.window.HTMLVideoElement.prototype.pause = function () {};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const { defaultYoutubeClipCard } = load('lib/youtube.ts');

(async () => {
// ---------- Part 1: the runtime — a timer press sends no YouTube command ----------
// The timer toggle is action timer.toggle.<toolId>, never a sequence,
// and the runtime's timer branch only calls the dashboard callback
// for a timer.set (to persist the chosen value). The dashboard
// callback is the runtime's only path to YouTube (the youtube.clip.*
// steps go through it), so a toggle that fires no callback sends no
// YouTube command of any kind.
{
  const timerRuntime = load('lib/timer-controls.ts');
  const coins = load('lib/coin-cycle.ts'), chances = load('lib/coin-toss.ts'), connections = load('lib/control-connections.ts');
  const questionCards = load('lib/question-cards.ts');
  function runtime(testProject, onDashboardAction) {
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
    return () => { cursor = 0; return exports.useRuntimeActions(testProject, undefined, onDashboardAction); };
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
  const dashboardCalls = [];
  const render = runtime(project, control => { dashboardCalls.push(control.action); });
  const pressStart = () => render().fire({ id: 'toggle-1', label: 'Start / Pause Timer', action: 'timer.toggle.timer-1' });
  const setValue = seconds => render().fire({ id: `set-${seconds}`, label: `Timer ${seconds} seconds`, action: `timer.set.timer-1.${seconds}` });
  const setClip = () => render().fire({ id: 'target-c', label: 'Timer on Clip card', action: 'timer.target.timer-1.clip' });

  // (b) Pressing Start on the timer sends no YouTube command — and no
  // dashboard callback at all. The timer branch only calls the
  // callback for a timer.set (to persist the chosen value).
  pressStart();
  assert.deepEqual(dashboardCalls, [], 'pressing Start on the timer fires no dashboard callback — so it sends no YouTube command');
  // A second press (pause) sends nothing either.
  pressStart();
  assert.deepEqual(dashboardCalls, [], 'pressing Start again to pause the timer also fires no dashboard callback');

  // (c) The timer still counts down correctly from its full value
  // when Start is pressed: value 10, target Clip, Start → running
  // at the full 10; a second press pauses it at the full value.
  setValue(10); setClip();
  dashboardCalls.length = 0;
  pressStart();
  const running = render().timerVideo;
  assert.equal(running.running, true, 'Start starts the timer');
  assert.equal(running.remaining, 10, 'the timer starts from its full chosen value');
  assert.equal(running.seconds, 10, 'the timer keeps its chosen value');
  assert.equal(running.target, 'clip', 'the timer stays on its Clip target');
  pressStart();
  const paused = render().timerVideo;
  assert.equal(paused.running, false, 'a second press pauses the timer');
  // Paused essentially immediately after starting, so the remaining
  // time is the full value give or take a few milliseconds of real
  // clock between the two presses — it is not reset or restarted.
  assert(paused.remaining > 9 && paused.remaining <= 10, 'pausing keeps (essentially) the full value — it does not reset or restart');
  console.log('PASS: pressing Start on the timer sends no YouTube command, and the timer still counts down from its full value.');
}

// ---------- Part 2: the player — a re-delivered state never drags the clip back ----------
const cache = {};
function compile(file) {
  if (cache[file]) return cache[file];
  const exports = {}; cache[file] = exports;
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports,
    require: id => id === 'react' ? React : id === 'react/jsx-runtime' ? require(id) : id.endsWith('.css') ? {} : id.startsWith('../lib/') ? load('lib/' + path.basename(id) + '.ts') : id.startsWith('./') ? compile(path.join(path.dirname(file), id + '.tsx')) : require(id),
    fetch: async () => ({ ok: true, json: async () => ({}) }),
    crypto: require('node:crypto').webcrypto, Intl, URLSearchParams, setTimeout, clearTimeout, setInterval, clearInterval, console, window: dom.window, document: dom.window.document,
  });
  return exports;
}
const calls = [];
const players = [];
class FakePlayer {
  constructor(element, options) {
    this.options = options; this._state = -1; this.muted = false; this.time = 0;
    this.destroyed = false;
    players.push(this);
    calls.push({ kind: 'create', playerVars: options.playerVars });
    setTimeout(() => { if (!this.destroyed) options.events.onReady(); }, 0);
  }
  playVideo() { if (this.destroyed) return; calls.push({ kind: 'playVideo', time: this.time }); this._state = 1; this.options.events.onStateChange({ data: 1 }); }
  pauseVideo() { if (this.destroyed) return; calls.push({ kind: 'pauseVideo', time: this.time }); this._state = 2; this.options.events.onStateChange({ data: 2 }); }
  stopVideo() { if (this.destroyed) return; calls.push({ kind: 'stopVideo', time: this.time }); this._state = 0; this.options.events.onStateChange({ data: 0 }); }
  mute() { this.muted = true; }
  unMute() { this.muted = false; }
  isMuted() { return this.muted; }
  setVolume() {}
  getCurrentTime() { return this.time; }
  getPlayerState() { return this._state; }
  seekTo(n, allow) { calls.push({ kind: 'seekTo', to: n, time: this.time }); this.time = n; }
  loadVideoById() { calls.push({ kind: 'loadVideoById' }); }
  cueVideoById() { calls.push({ kind: 'cueVideoById' }); }
  destroy() { this.destroyed = true; calls.push({ kind: 'destroy', time: this.time }); }
}
dom.window.YT = { Player: FakePlayer };
const Player = compile('components/YouTubeOverlayPlayer.tsx').default;

const card = { ...defaultYoutubeClipCard(), currentClip: { videoId: 'abcdefghijk', title: 'Test clip', startSeconds: 63, durationSeconds: 10, fit: 'contain', scale: 1, offsetX: 0, offsetY: 0, volume: 80, muted: false } };
const cardState = { action: 'play', backstage: false, card, videoId: 'abcdefghijk', title: 'Test clip', start: 63, end: 73, position: 63, at: Date.now(), volume: 80, playbackId: 'card-p1' };
const timerStopped = { src: '/game-art/timer-clipcard-10-00.mp4', target: 'clip', running: false, remaining: 10, seconds: 10, at: 1000 };
const timerRunning = { src: '/game-art/timer-clipcard-10-00.mp4', target: 'clip', running: true, remaining: 10, seconds: 10, at: 2000 };
const statuses = [];
const root = createRoot(document.getElementById('root'));

// Mount the displayed clip card and let it play to 65s.
await React.act(async () => { root.render(React.createElement(Player, { state: cardState, timerVideo: timerStopped, onStatus: f => statuses.push(f.status + '@' + f.position) })); });
let waited = 0;
while (!statuses.some(s => s.startsWith('playing')) && waited < 10000) { await React.act(async () => { await sleep(100); }); waited += 100; }
assert(statuses.some(s => s.startsWith('playing')), 'the clip plays after mount');
assert.equal(players.length, 1, 'one player is created for the clip');
players[0].time = 65;
await React.act(async () => { await sleep(500); });
assert.equal(players[0].getPlayerState(), 1, 'the clip is playing at 65s');
calls.length = 0;

// (a1) A re-delivered state with a fresh `at` — the shape a timer
// press re-render, a poll, or a remount delivers — must NOT drag
// the playing clip back to its stored start. Before the fix this
// called seekTo(63.003) and the clip restarted from its beginning.
await React.act(async () => { root.render(React.createElement(Player, { state: { ...cardState, at: Date.now() }, timerVideo: timerStopped, onStatus: f => statuses.push(f.status + '@' + f.position) })); });
await React.act(async () => { await sleep(500); });
assert.deepEqual(calls.filter(c => c.kind === 'seekTo'), [], 'a fresh-`at` re-delivery never seeks the playing clip');
assert.equal(players[0].time, 65, 'the clip keeps playing from 65s — it is not reset to its start');
assert.equal(players[0].getPlayerState(), 1, 'the clip is still playing after the re-delivery');
assert.equal(players.length, 1, 'the player is not recreated by the re-delivery');
calls.length = 0;

// (a2) The timer Start press itself — same clip state, only the
// timer video flips to running — must not move the clip: no seek,
// no pause, no stop, no recreate. (A redundant playVideo() on a
// re-run is harmless — playing an already-playing video is a
// no-op — so only the position-moving calls are asserted here.)
await React.act(async () => { root.render(React.createElement(Player, { state: { ...cardState, at: cardState.at }, timerVideo: timerRunning, onStatus: f => statuses.push(f.status + '@' + f.position) })); });
await React.act(async () => { await sleep(500); });
assert.deepEqual(calls.filter(c => ['seekTo', 'pauseVideo', 'stopVideo', 'destroy', 'create'].includes(c.kind)), [], 'pressing Start on the timer never seeks, pauses, stops or recreates the clip player');
assert.equal(players[0].time, 65, 'the clip is still at 65s after the timer starts');
assert.equal(players[0].getPlayerState(), 1, 'the clip is still playing after the timer starts');
calls.length = 0;

// The guard still seeks when the player is genuinely behind: a
// fresh start at 0 with a play state targeting 63 seeks to 63.
await React.act(async () => { root.render(React.createElement(Player, { state: { ...cardState, action: 'pause', at: Date.now() }, timerVideo: timerStopped, onStatus: f => statuses.push(f.status + '@' + f.position) })); });
await React.act(async () => { await sleep(300); });
assert.equal(players[0].getPlayerState(), 2, 'the pause action pauses the clip');
players[0].time = 0;
calls.length = 0;
await React.act(async () => { root.render(React.createElement(Player, { state: { ...cardState, action: 'play', at: Date.now() }, timerVideo: timerStopped, onStatus: f => statuses.push(f.status + '@' + f.position) })); });
await React.act(async () => { await sleep(300); });
assert(calls.some(c => c.kind === 'seekTo' && Math.abs(c.to - 63) < 1), 'a player sitting at 0 still seeks to the clip start when Play is pressed');
assert.equal(players[0].getPlayerState(), 1, 'the clip plays after the genuine seek');
calls.length = 0;

// Resume after a pause lands exactly on the paused frame: paused at
// 65, resume with position 65 — no seek, plays from 65.
await React.act(async () => { root.render(React.createElement(Player, { state: { ...cardState, action: 'pause', position: 65, at: Date.now() }, timerVideo: timerStopped, onStatus: f => statuses.push(f.status + '@' + f.position) })); });
await React.act(async () => { await sleep(300); });
players[0].time = 65;
calls.length = 0;
await React.act(async () => { root.render(React.createElement(Player, { state: { ...cardState, action: 'resume', position: 65, at: Date.now() }, timerVideo: timerStopped, onStatus: f => statuses.push(f.status + '@' + f.position) })); });
await React.act(async () => { await sleep(300); });
assert.deepEqual(calls.filter(c => c.kind === 'seekTo'), [], 'resuming after a pause does not seek — it resumes from the paused frame');
assert.equal(players[0].time, 65, 'the resumed clip plays from 65s');
assert.equal(players[0].getPlayerState(), 1, 'the clip is playing after resume');
console.log('PASS: a re-delivered clip state never drags the playing clip back, the timer press touches nothing on the player, and genuine seeks still work.');

await React.act(async () => { root.unmount(); });
dom.window.close();
})().catch(e => { console.error(e); try { dom.window.close(); } catch {} process.exit(1); });
