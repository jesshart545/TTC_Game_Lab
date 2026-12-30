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

// ---------- (a) a video triggered to the overlay plays with sound ----------
// Jessica, 2026-12-20: all videos — the opening sequence, the
// Yippee Ki Yay video — play WITH SOUND on the overlay. The Dec 17
// publish showed "Enable audio" — never again: no gate, no button,
// any gesture on the overlay document enables sound at once.
(async () => {
  const videoPlays = [];
  let playCalls = 0;
  dom.window.HTMLMediaElement.prototype.play = function () {
    videoPlays.push(this);
    playCalls += 1;
    // The first autoplay with sound is blocked (no gesture yet);
    // later attempts succeed — the browser lets sound through once
    // the host has gestured on the overlay document.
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
  assert(!document.querySelector('button'), 'no "Enable audio" button anywhere on the overlay');
  // The blocked autoplay fell back to muted so the audience still
  // sees the visuals — and a gesture brings the sound back.
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(video.muted, true, 'a blocked autoplay falls back to muted so the visuals still play');
  const callsBefore = playCalls;
  await React.act(async () => { dom.window.dispatchEvent(new dom.window.Event('pointerdown')); });
  assert.equal(video.muted, false, 'a gesture on the overlay document unmutes the video');
  assert(playCalls > callsBefore, 'the gesture retries play with sound');
  await React.act(async () => { root.unmount(); });
  console.log('PASS: the opening sequence video plays with sound on the overlay, and a gesture restores sound after a blocked autoplay.');

  // The soundboard: a pad press routes its sound to the overlay
  // output. The engine lives on the overlay page; the dashboard
  // only sends the fire instruction through the shared state.
  const audioPlays = [];
  dom.window.HTMLMediaElement.prototype.play = function () { audioPlays.push(this); return Promise.resolve(); };
  const { SoundBoardEngine } = compile('components/SoundBoardPlayer.tsx');
  const clip = { name: 'clip-1.mp3', type: 'audio', storageKey: 'projects/yippee/clip-1.mp3', url: 'https://example.test/expired?X-Amz-Algorithm=AWS4-HMAC-SHA256' };
  const tool = { id: 'sound-1', type: 'sound-board', name: 'Sound Board', enabled: true, inToolbox: true, config: { pads: [{ id: 'pad-1', label: 'Yippee-ki-yay', assetKey: 'projects/yippee/clip-1.mp3' }] } };
  const project = { id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [clip], gameTools: [tool], controls: [] };
  const state = { pads: { 'pad-1': { playing: true, nonce: 1 } }, visible: true, volume: 80, version: 1 };
  const root2 = createRoot(document.getElementById('root'));
  await React.act(async () => { root2.render(React.createElement(SoundBoardEngine, { project, tool, state })); });
  const audio = document.querySelector('audio');
  assert(audio, 'the soundboard engine renders a pad audio element on the overlay');
  assert.equal(audioPlays.length, 1, 'a pad press plays its sound on the overlay');
  assert.equal(audio.muted, false, 'the pad sound is not muted');
  assert.equal(audio.volume, 0.8, 'the pad plays at the host volume from the shared state');
  assert.equal(audio.loop, false, 'a pad never loops');
  assert(!document.querySelector('button'), 'no "Enable audio" button on the soundboard overlay side either');
  // An expired stored URL must not silence the pad: the same-origin
  // asset route fills in when the stored URL fails to load.
  await React.act(async () => { audio.dispatchEvent(new dom.window.Event('error')); });
  assert.equal(audio.getAttribute('src'), '/api/assets/content?key=projects%2Fyippee%2Fclip-1.mp3', 'a failed stored URL swaps to the same-origin asset route');
  await React.act(async () => { root2.unmount(); });
  console.log('PASS: a soundboard pad press sounds on the overlay at the host volume, and an expired URL falls back to the asset route.');
})().catch(error => { console.error(error); process.exitCode = 1; });

// ---------- (b) the routing: the engine is mounted where the sound lives ----------
// The soundboard engine must be on the page that plays the sound —
// the game's audio page (through the shared audio outputs) and the
// staging overlay (the practice room) — reading the shared sound
// state, not the dashboard. The published overlay is silent by
// design (Jessica, 2026-12-29) and mounts no engine at all.
{
  const published = fs.readFileSync('app/published/[slug]/overlay/page.tsx', 'utf8');
  assert(!published.includes('<SoundBoardEngine'), 'the published overlay mounts no soundboard engine — it is silent by design');
  const audioOutputs = fs.readFileSync('components/LiveAudioOutputs.tsx', 'utf8');
  assert(audioOutputs.includes('<SoundBoardEngine'), 'the audio outputs mount the soundboard engine');
  assert(audioOutputs.includes('state={audio.soundStates[t.id]}'), 'the audio outputs engine reads the live sound state the dashboard writes');
  const staging = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  assert(staging.includes('<SoundBoardEngine'), 'the staging overlay mounts the soundboard engine');
  assert(staging.includes('state={runtime.soundStates[t.id]}'), 'the staging overlay engine reads the runtime sound state');
  // The composition player (opening sequence, drop) is mounted on
  // both overlays too — on the published overlay through the
  // RuntimeActionLayers run path, which renders a CompositionPlayer
  // for every fired composition run (the overlay page's own dead
  // activePackage render is gone) — and the video elements never
  // carry a muted gate: OverlayAsset and MediaRun both retry with
  // sound on any overlay gesture, with no visible button.
  assert(published.includes('<RuntimeActionLayers'), 'the published overlay mounts the runtime layers that render compositions');
  assert(staging.includes('<CompositionPlayer'), 'the staging overlay mounts the composition player');
  const overlayAsset = fs.readFileSync('components/OverlayAsset.tsx', 'utf8');
  assert(overlayAsset.includes('window.addEventListener("pointerdown",enable)'), 'the overlay asset enables sound on a gesture');
  assert(!/<button[^>]*>Enable audio/.test(overlayAsset), 'the overlay asset has no Enable audio button');
  const runtimeLayers = fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8');
  assert(runtimeLayers.includes('<CompositionPlayer'), 'the runtime layers mount the composition player for fired composition runs');
  assert(runtimeLayers.includes('window.addEventListener("pointerdown",start)'), 'a fired media run retries with sound on a gesture');
  assert(!/<button[^>]*>Enable audio/.test(runtimeLayers), 'the media run has no Enable audio button');
  const composition = fs.readFileSync('components/CompositionPlayer.tsx', 'utf8');
  assert(composition.includes('window.addEventListener("pointerdown", enableAudio)'), 'the composition player unmutes on a gesture');
  assert(!/<button[^>]*>Enable audio/.test(composition), 'the composition player has no Enable audio button');
  console.log('PASS: the soundboard engine is mounted on the audio page and the staging overlay, the composition player is mounted on both overlays, and no overlay video sits behind an Enable audio button.');
}
