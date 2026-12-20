// Yippee Ki Yay reset + opener (Jessica, 2026-12-20):
// (1) a published Reset leaves NOTHING showing — the stuck Pick Five card
//     is cleared by the published dashboard's Reset, which deletes every
//     stored card row and every stored timer row server-side;
// (2) a fresh published overlay load replays the last-fired composition,
//     so Play Opener pressed before the overlay opens still plays;
// (3) a fired composition comes back with sound the moment the browser
//     allows it, without needing a gesture on the overlay document.
const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict'), ts = require('typescript'), path = require('path'), load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react'), { createRoot } = require('react-dom/client');
const read = p => fs.readFileSync(p, 'utf8');

// ---------- (a) the fresh-load replay includes the last composition ----------
const route = read('app/api/live/[slug]/route.ts');
assert(route.includes('compositionControlIds'), 'init replay computes the composition controls');
assert(route.includes('control.compositionId'), 'init replay only replays controls that fire a composition');
assert(route.includes('latestComposition'), 'init replay fetches the latest fired composition since the last reset');
assert(route.includes('control_id=ANY(${compositionControlIds})'), 'init replay reads the latest composition control event');
assert(route.includes('...latestComposition'), 'init replay includes the composition in the events the overlay fires');
assert(route.includes("event_type='control' AND id > ${resetId}"), 'the replayed composition is bounded by the latest reset');

// ---------- (b) the overlay page carries no dead composition player ----------
// Compositions render through the RuntimeActionLayers run path (fire() adds
// a composition run); the overlay page's own activePackage state was never
// set anywhere, so its CompositionPlayer render was dead code.
const overlay = read('app/published/[slug]/overlay/page.tsx');
assert(!overlay.includes('activePackage'), 'published overlay has no dead composition package state');
assert(!overlay.includes('CompositionPlayer'), 'published overlay renders no composition player of its own');
const runtime = read('components/RuntimeActionLayers.tsx');
assert(runtime.includes('run.compositionId'), 'fired compositions render as runs');
assert(runtime.includes('<CompositionPlayer'), 'the run path renders compositions through CompositionPlayer');

// ---------- (c) a fired composition regains sound without an overlay gesture ----------
const dom = new JSDOM('<!doctype html><main id="root"></main>', { url: 'https://example.test' });
global.window = dom.window; global.document = dom.window.document; global.HTMLElement = dom.window.HTMLElement; global.IS_REACT_ACT_ENVIRONMENT = true;
try { dom.window.navigator.userActivation = { isActive: false, hasBeenActive: false }; }
catch { Object.defineProperty(dom.window.navigator, 'userActivation', { value: { isActive: false, hasBeenActive: false }, configurable: true }); }
const cache = {};
function compile(file) {
  if (cache[file]) return cache[file];
  const exports = {}; cache[file] = exports;
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports, require: id => id === 'react' ? React : id === 'react/jsx-runtime' ? require(id) : id.endsWith('.css') ? {} : id.startsWith('../lib/') ? load('lib/' + path.basename(id) + '.ts') : id.startsWith('./') ? compile(path.join(path.dirname(file), id + '.tsx')) : require(id),
    crypto: require('node:crypto').webcrypto, Intl, URLSearchParams, setTimeout, clearTimeout, setInterval, clearInterval, console, window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  });
  return exports;
}
(async () => {
  let playCalls = 0;
  dom.window.HTMLMediaElement.prototype.play = function () {
    playCalls += 1;
    // The first autoplay with sound is blocked (no gesture yet);
    // later attempts succeed — the browser lets sound through once
    // the overlay document has live user activation.
    return playCalls === 1 ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve();
  };
  dom.window.HTMLMediaElement.prototype.pause = function () {};
  const CompositionPlayer = compile('components/CompositionPlayer.tsx').default;
  const opener = { name: 'opener.mp4', type: 'video', storageKey: 'projects/yippee/opener.mp4', url: 'https://example.test/opener.mp4' };
  const composition = {
    id: 'comp-1', name: 'Game Start', duration: 30,
    clips: [{ id: 'clip-1', track: 'video', start: 0, duration: 30, volume: 1, url: 'https://example.test/opener.mp4', storageKey: 'projects/yippee/opener.mp4', assetName: 'opener.mp4' }],
  };
  const root = createRoot(document.getElementById('root'));
  await React.act(async () => {
    root.render(React.createElement(CompositionPlayer, { composition, assets: [opener], startedAt: Date.now(), onEnd: () => {} }));
  });
  const video = document.querySelector('video');
  assert(video, 'the opening sequence video renders on the overlay');
  assert(playCalls >= 1, 'the video tries to play with sound first — never muted by default');
  // The blocked autoplay fell back to muted so the audience still
  // sees the visuals — and with no activation it stays muted.
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(video.muted, true, 'a blocked autoplay falls back to muted so the visuals still play');
  // No gesture on the overlay document at all — but the document now
  // has live user activation (the host gestured a moment ago, or the
  // browser source allows autoplay with sound): the muted clip comes
  // back with sound on the next tick.
  dom.window.navigator.userActivation.isActive = true;
  const callsBefore = playCalls;
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(video.muted, false, 'live user activation restores sound on a muted composition clip without an overlay gesture');
  assert(playCalls > callsBefore, 'the restore retries play with sound');
  await React.act(async () => { root.unmount(); });
  console.log('PASS: the published overlay replays the last-fired composition, and a fired composition regains sound without an overlay gesture.');
})().catch(error => { console.error(error); process.exit(1); });
