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

// The sound board must play its sound clip onto the overlay when one
// of the buttons is pressed (Jessica, 2026-12-21 22:52 CST). The Dec
// 21 investigation found two breaks: in staging the engine lived
// inside the Overlay tab, so it was unmounted the moment the host was
// on the Dashboard tab pressing pads — no audio element in the page at
// all; and on the published overlay the browser blocks the first
// play() (no gesture on the OBS tab) and the attempt was consumed, so
// it never tried again. A third defect rode along: a clip that ended
// on its own never marked its pad stopped, so the next press stopped
// it instead of playing it.
(async () => {
  // jsdom media elements need a writable currentTime for the engine's
  // stop/reset path.
  Object.defineProperty(dom.window.HTMLMediaElement.prototype, 'currentTime', {
    get() { return this._ct || 0; }, set(v) { this._ct = v; }, configurable: true,
  });
  const playCalls = [];
  let playBehavior = () => Promise.resolve();
  dom.window.HTMLMediaElement.prototype.play = function () { playCalls.push(this); return playBehavior(); };
  const pauseCalls = [];
  dom.window.HTMLMediaElement.prototype.pause = function () { pauseCalls.push(this); };
  const { SoundBoardEngine } = compile('components/SoundBoardPlayer.tsx');
  const clip = { name: 'clip-1.mp3', type: 'audio', storageKey: 'projects/yippee/clip-1.mp3', url: 'https://example.test/clip-1.mp3' };
  const tool = { id: 'sound-1', type: 'sound-board', name: 'Sound Board', enabled: true, inToolbox: true, config: { pads: [{ id: 'pad-1', label: 'Yippee-ki-yay', assetKey: 'projects/yippee/clip-1.mp3' }] } };
  const project = { id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [clip], gameTools: [tool], controls: [] };
  const ended = [];
  const root = createRoot(document.getElementById('root'));
  const renderEngine = state => React.act(async () => {
    root.render(React.createElement(SoundBoardEngine, { project, tool, state, onPadEnded: (toolId, padId) => { ended.push([toolId, padId]); } }));
  });

  // (1) A blocked play is retried, not consumed: the first two
  // play() attempts are rejected (no gesture on the overlay tab),
  // the third succeeds — and a pad that already played never replays.
  // Each re-render passes a FRESH state object with the same nonce,
  // the way the published overlay's 500ms poll delivers a new object.
  let rejects = 2;
  playBehavior = () => (rejects-- > 0 ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve());
  const playing = nonce => ({ pads: { 'pad-1': { playing: true, startedAt: 1, nonce } }, visible: true, volume: 80, version: nonce });
  await renderEngine(playing(1));
  assert.equal(playCalls.length, 1, 'the first pad press tries to play its sound');
  await renderEngine(playing(1));
  assert.equal(playCalls.length, 2, 'a blocked play is tried again on the next poll instead of being consumed');
  await renderEngine(playing(1));
  assert.equal(playCalls.length, 3, 'the pad keeps re-trying until it sounds');
  await new Promise(resolve => setTimeout(resolve, 0));
  await renderEngine(playing(1));
  assert.equal(playCalls.length, 3, 'once the sound has started, the pad does not replay on later polls');
  // (2) A clip that ends on its own marks its pad stopped.
  const audio = document.querySelector('audio');
  assert(audio, 'the engine renders the pad audio element');
  await React.act(async () => { audio.dispatchEvent(new dom.window.Event('ended')); });
  assert.deepEqual(ended, [['sound-1', 'pad-1']], 'a clip ending on its own reports the pad ended');
  // (3) Pressing the pad again after its clip ended PLAYS it: the
  // stop the report caused, then a fresh play with a new nonce.
  const stopped = nonce => ({ pads: { 'pad-1': { playing: false, startedAt: 1, nonce } }, visible: true, volume: 80, version: nonce });
  const pausesBefore = pauseCalls.length;
  await renderEngine(stopped(2));
  assert(pauseCalls.length > pausesBefore, 'the stop the ended-report caused pauses the pad');
  playBehavior = () => Promise.resolve();
  const playsBefore = playCalls.length;
  await renderEngine(playing(3));
  assert.equal(playCalls.length, playsBefore + 1, 'pressing the pad again after its clip ended plays it, not stops it');
  await React.act(async () => { root.unmount(); });
  console.log('PASS: a blocked soundboard play is retried until it sounds, a clip ending marks its pad stopped, and pressing the pad again plays it.');
})().catch(error => { console.error(error); process.exitCode = 1; });

// ---------- (b) the routing: the engine stays mounted, and the
// ended report has a path on both overlays ----------
// Staging: the engine must NOT live inside the draft overlay preview
// (the Overlay tab unmounts it the moment the host is on the
// Dashboard tab pressing pads). It lives at the staging page level,
// always mounted while Set the Stage is open, reading the runtime
// sound state — and it reports a pad ending back through the runtime
// command, so the next press plays instead of stopping.
{
  const staging = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  const draftOverlay = staging.slice(staging.indexOf('const draftOverlay'), staging.indexOf('const jewelPanelElement'));
  assert(!draftOverlay.includes('SoundBoardEngine'), 'the staging draft overlay preview no longer carries the soundboard engine (it unmounted with the Overlay tab)');
  assert(staging.includes('staging-sound-engine-'), 'the staging page mounts the soundboard engine in its own always-present layer');
  assert(staging.includes('workflowStep===1 && <>{project.gameTools.filter(t=>t.enabled&&t.type==="sound-board")'), 'the always-mounted staging engine lives on Set the Stage, outside the Overlay/Dashboard tab switch');
  assert(staging.includes('state={runtime.soundStates[t.id]}'), 'the always-mounted staging engine reads the runtime sound state the dashboard writes');
  assert(staging.includes('onPadEnded={(toolId, padId) => { try { runtime.soundCommand(toolId, "stop-pad", padId); }'), 'the staging engine reports a pad ending through the runtime command');
  assert(!fs.readFileSync('components/StageReview.tsx', 'utf8').includes('SoundBoardEngine'), 'StageReview itself carries no engine — the sound comes from the overlay side, never from the dashboard');
  // Published: the overlay is silent by design (Jessica, 2026-12-29)
  // — it mounts no engine and sends no report. The sound, and the
  // pad-ending report with it, live in the shared audio outputs the
  // game's audio page renders.
  const published = fs.readFileSync('app/published/[slug]/overlay/page.tsx', 'utf8');
  assert(!published.includes('SoundBoardEngine'), 'the published overlay mounts no soundboard engine — it is silent');
  assert(!published.includes('reportPadEnded') && !published.includes('action: "pad-ended"'), 'the published overlay sends no pad-ended report — it plays no pads');
  const audioOutputs = fs.readFileSync('components/LiveAudioOutputs.tsx', 'utf8');
  assert(audioOutputs.includes('onPadEnded'), 'the audio outputs mount the engine with its pad-ending report');
  assert(audioOutputs.includes('action: "pad-ended"'), 'the audio outputs report the ending as pad-ended, not as a host command');
  // The engine: a blocked play does not spend its nonce, a failed URL
  // swap re-runs the effect, and a clip ending fires the report.
  const engine = fs.readFileSync('components/SoundBoardPlayer.tsx', 'utf8');
  assert(engine.includes('onEnded='), 'the engine has an onEnded handler on its pad audio elements');
  assert(engine.includes('lastNonce.current[pad.id] = nonce; setBlocked(false);'), 'a play attempt is spent only once the sound actually starts');
  assert(engine.includes('}, [shown, pads, srcByPad]);'), 'a failed URL swapping to the fallback route re-runs the play effect');
  // The server: pad-ended is public but can only ever STOP a playing
  // pad — it maps to the stop-pad transition, it is checked before
  // the host-key gate, and it never starts a sound or changes volume.
  const route = fs.readFileSync('app/api/live/[slug]/audio/route.ts', 'utf8');
  assert(route.includes('body.action === "pad-ended"'), 'the audio route accepts a pad-ended report');
  assert(route.indexOf('body.action === "pad-ended"') < route.indexOf('if (!await validLiveHost'), 'pad-ended is handled before the host-key gate, so the keyless audio page can report it');
  assert(route.includes('changeAudio(live.db, live.project, body.toolId, "stop-pad", undefined, body.arg)'), 'pad-ended maps to the stop-pad transition — it can only stop a playing pad');
  assert(!/pad-ended[^]*start|pad-ended[^]*play-pad/.test(route.split('body.action === "pad-ended"')[1].split('if (!await validLiveHost')[0]), 'the pad-ended branch starts nothing');
  console.log('PASS: the soundboard engine stays mounted on the staging page, the audio page reports pad endings, the published overlay is silent, and pad-ended can only ever stop a playing pad.');
}
