const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict'), ts = require('typescript'), path = require('path'), load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react'), { createRoot } = require('react-dom/client');
const dom = new JSDOM('<!doctype html><main id="root"></main>', { url: 'https://example.test' });
global.window = dom.window; global.document = dom.window.document; global.HTMLElement = dom.window.HTMLElement; global.IS_REACT_ACT_ENVIRONMENT = true;

// The "Mute background" button (Jessica, 2026-12-20 18:58 CST): one
// dashboard button that mutes the sound of the looping background
// video. Press 1 mutes the background video loop sound; press 2
// turns the sound back on. The video keeps looping visually either
// way — only its sound is muted — and nothing else is muted (the
// Yippee clip, opener clip, timer videos, soundboard and YouTube
// clip card render through their own players, never the background
// video). These tests fail if any part of that stops working.

// ---------- Part A: the reusable builder (pure lib) ----------
const build = load('lib/build-controls.ts');
const connections = load('lib/control-connections.ts');
const { addBackgroundMuteControl, buttonFacts } = build;
const { controlConnectionError } = connections;

const baseProject = {
  id: 'bg-mute-test', kind: 'Host a Gameshow Live', assets: [],
  controls: [{ id: 'existing', label: 'Trivia', action: 'cards.draw.trivia', toolIds: ['trivia'] }],
  gameTools: [{ id: 'trivia', name: 'Trivia', type: 'trivia', enabled: true, inToolbox: true, config: {} }],
  overlay: {},
};
const before = JSON.stringify(baseProject);
const first = addBackgroundMuteControl(baseProject);
assert.equal(JSON.stringify(baseProject), before, 'the builder does not mutate the input project');
assert.equal(first.project.controls.length, 4, 'the builder adds exactly three controls to a project that has one');
const visible = first.project.controls.find(c => c.id === first.controlId);
assert.ok(visible, 'the builder returns the visible button id');
assert.equal(visible.label, 'Mute background', 'the visible button is clearly named Mute background');
assert.equal(visible.action, 'sequence', 'the visible button is a sequence');
assert.equal(visible.sequenceMode, 'per-press', 'press 1 mutes, press 2 unmutes, then it repeats');
assert.equal(visible.chain.length, 2, 'the button has two steps');
const mute = first.project.controls.find(c => c.action === 'overlay.background-mute');
const unmute = first.project.controls.find(c => c.action === 'overlay.background-unmute');
assert.ok(mute && unmute, 'the two hidden step controls exist');
assert.equal(mute.sequenceOnly, true, 'the mute step is hidden from the dashboard');
assert.equal(unmute.sequenceOnly, true, 'the unmute step is hidden from the dashboard');
assert.equal(visible.chain[0].refId, mute.id, 'step 1 is the mute step');
assert.equal(visible.chain[1].refId, unmute.id, 'step 2 is the unmute step');
assert.equal(first.project.controls[0].id, 'existing', 'existing controls are preserved');
assert.equal(controlConnectionError(first.project, mute), null, 'the mute action passes control validation');
assert.equal(controlConnectionError(first.project, unmute), null, 'the unmute action passes control validation');
assert.equal(controlConnectionError(first.project, visible), null, 'the sequence passes control validation');
const muteFacts = buttonFacts(mute, first.project);
assert.ok(muteFacts.does.toLowerCase().includes('mute'), 'the mute step describes itself as muting');
const unmuteFacts = buttonFacts(unmute, first.project);
assert.ok(unmuteFacts.does.toLowerCase().includes('unmute') || unmuteFacts.does.toLowerCase().includes('back on'), 'the unmute step describes itself as turning the sound back on');

// Idempotent: a second call returns the same button and adds nothing.
const second = addBackgroundMuteControl(first.project);
assert.equal(second.controlId, first.controlId, 'a second call returns the same button');
assert.equal(second.project.controls.length, 4, 'a second call adds no duplicate controls');
assert.equal(second.project.controls.filter(c => c.action === 'overlay.background-mute').length, 1, 'only one mute step exists');
assert.equal(second.project.controls.filter(c => c.action === 'overlay.background-unmute').length, 1, 'only one unmute step exists');

// ---------- Part B: the runtime flag (vm-loaded hook, coin-cycle pattern) ----------
const coins = load('lib/coin-cycle.ts'), chances = load('lib/coin-toss.ts');
function runtimeFor(project) {
  const slots = []; let cursor = 0; const exports = {};
  const react = {
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef: initial => { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; },
    useEffect() {}, useCallback: fn => fn,
  };
  const dependencies = {
    '../lib/timer-controls': load('lib/timer-controls.ts'),
    '../lib/question-cards': load('lib/question-cards.ts'),
    '../lib/coin-cycle': coins, '../lib/coin-toss': chances,
    '../lib/control-connections': connections,
    '../lib/sequences': load('lib/sequences.ts'),
    '../lib/game-tools': load('lib/game-tools.ts'),
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: id => id === 'react' ? react : id === 'react/jsx-runtime' ? require(id) : dependencies[id] || {}, crypto: require('node:crypto').webcrypto, setTimeout, clearTimeout, Date, Math, Uint32Array, AbortController, AbortSignal });
  return () => { cursor = 0; return exports.useRuntimeActions(project); };
}

(async () => {
  const built = addBackgroundMuteControl({
    id: 'bg-mute-runtime', kind: 'Host a Gameshow Live', assets: [], controls: [],
    gameTools: [{ id: 'coin', name: 'Coin', type: 'coin-toss', enabled: true, inToolbox: true, config: { triggerOnly: true } }],
    overlay: {},
  });
  const project = built.project;
  const button = project.controls.find(c => c.id === built.controlId);
  const coin = { id: 'coin-button', label: 'Coin', action: 'coin.cycle.coin', toolIds: ['coin'] };
  project.controls.push(coin);
  const render = runtimeFor(project);
  let state = render();
  assert.equal(state.backgroundMuted, false, 'the background sound starts on');

  // Something is showing on the overlay first (a coin run) — the
  // mute must not touch it.
  state.fire(coin); state = render();
  assert.equal(state.runs.length, 1, 'a coin run is showing before the button is pressed');

  // Press 1: mute the background sound. The run is NOT removed and
  // the video is NOT paused — only the sound flag flips.
  state.fire(button); state = render();
  assert.equal(state.backgroundMuted, true, 'press 1 mutes the background sound');
  assert.equal(state.runs.length, 1, 'press 1 does not delete the shown run — it only mutes the background sound');
  await new Promise(r => setTimeout(r, 0));

  // Press 2: turn the sound back on.
  state.fire(button); state = render();
  assert.equal(state.backgroundMuted, false, 'press 2 unmutes the background sound');
  assert.equal(state.runs.length, 1, 'press 2 leaves the shown run alone');
  await new Promise(r => setTimeout(r, 0));

  // Press 3: it repeats — mutes again.
  state.fire(button); state = render();
  assert.equal(state.backgroundMuted, true, 'press 3 mutes again, like a cycle');
  await new Promise(r => setTimeout(r, 0));

  // Reset game clears the mute, and the next press mutes again —
  // the saved per-press position is dropped with the reset, so the
  // button does not run unmute on an already unmuted overlay.
  state.resetGame(); state = render();
  assert.equal(state.backgroundMuted, false, 'reset game unmutes the background sound');
  state.fire(button); state = render();
  assert.equal(state.backgroundMuted, true, 'the press after a reset mutes — it starts at step 1, not unmute');
  await new Promise(r => setTimeout(r, 0));

  // The direct step controls also work on their own.
  const muteControl = project.controls.find(c => c.action === 'overlay.background-mute');
  const unmuteControl = project.controls.find(c => c.action === 'overlay.background-unmute');
  state.fire(unmuteControl); state = render();
  assert.equal(state.backgroundMuted, false, 'the unmute step turns the sound back on');
  state.fire(muteControl); state = render();
  assert.equal(state.backgroundMuted, true, 'the mute step mutes the sound');

  // The resync guard (the same one-press-late failure PR #335
  // fixed for the wheel): the muted flag does not survive a
  // reload, but the saved per-press position does. Simulate a
  // reload by unmuting through the direct step control — the flag
  // is false while the saved position still points at unmute —
  // then press the button: it must mute (step 1), not run unmute
  // (a silent no-op) on an already unmuted overlay.
  state.fire(unmuteControl); state = render();
  assert.equal(state.backgroundMuted, false, 'the direct unmute leaves the flag off while the saved position still points at unmute');
  state.fire(button); state = render();
  assert.equal(state.backgroundMuted, true, 'the press after the flag cleared mutes — the saved position is dropped and the press starts at step 1');
  await new Promise(r => setTimeout(r, 0));

  console.log('PASS: Mute background mutes the background video loop sound on press 1, unmutes on press 2, repeats, resets, resyncs after the flag clears, and touches nothing else.');
})().catch(e => { console.error(e); process.exit(1); });

// ---------- Part C: the background video element honors forceMuted ----------
(async () => {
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
  dom.window.HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
  dom.window.HTMLMediaElement.prototype.pause = function () {};
  const OverlayAsset = compile('components/OverlayAsset.tsx').default;
  const asset = { name: 'yippee-ki-yay-backdrop-flat-electric-nobox-1920x1080.mp4', type: 'video/mp4', storageKey: 'projects/yippee/backdrop.mp4', url: 'https://example.test/backdrop.mp4', edits: { sound: true, loop: true } };
  const root = createRoot(document.getElementById('root'));
  // Sound on: the video plays unmuted.
  await React.act(async () => { root.render(React.createElement(OverlayAsset, { asset, background: true, playing: true, forceMuted: false })); });
  let video = document.querySelector('video');
  assert(video, 'the background video renders on the overlay');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(video.muted, false, 'with forceMuted off, the background video plays with sound');
  assert.equal(video.loop, true, 'the background video keeps looping');
  // Muted: the video stays playing, only its sound is off.
  await React.act(async () => { root.render(React.createElement(OverlayAsset, { asset, background: true, playing: true, forceMuted: true })); });
  video = document.querySelector('video');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(video.muted, true, 'with forceMuted on, the background video is muted');
  assert.equal(video.loop, true, 'the muted background video keeps looping — it is never paused or stopped');
  // A gesture on the overlay must NOT unmute a host-muted
  // background: the mute is the host's choice, not an autoplay
  // fallback waiting for activation.
  await React.act(async () => { dom.window.dispatchEvent(new dom.window.Event('pointerdown')); });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(video.muted, true, 'a gesture does not unmute a host-muted background');
  // Unmuted: the sound comes back.
  await React.act(async () => { root.render(React.createElement(OverlayAsset, { asset, background: true, playing: true, forceMuted: false })); });
  video = document.querySelector('video');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(video.muted, false, 'with forceMuted off again, the background video sound is back');
  await React.act(async () => { root.unmount(); });
  console.log('PASS: the background video element mutes only its sound when forceMuted is on, keeps looping, ignores gestures while host-muted, and unmutes when forceMuted is off.');

  // The background's sound lives on the audio page now (Jessica,
  // 2026-12-29): the published overlay is silent by design and
  // force-mutes its background outright, while the audio outputs
  // pass the runtime flag — so the dashboard's background mute
  // still governs the sound the audience hears. The staging
  // preview keeps passing the flag to its own background video.
  const published = fs.readFileSync('app/published/[slug]/overlay/page.tsx', 'utf8');
  assert.ok(published.includes('asset={backgroundAsset} background playing forceMuted/>'), 'the published overlay force-mutes its background video — the overlay is silent by design');
  const audioOutputs = fs.readFileSync('components/LiveAudioOutputs.tsx', 'utf8');
  assert.ok(audioOutputs.includes('forceMuted={runtime.backgroundMuted}'), 'the audio outputs pass the muted flag to the background, so the host mute still governs the sound');
  const staging = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  const stagingMuted = (staging.match(/forceMuted=\{runtime\.backgroundMuted\}/g) || []).length;
  assert.equal(stagingMuted, 2, 'the staging preview passes the muted flag to the background video in both branches (background-only and normal)');
  console.log('PASS: the published overlay is silent, the audio page carries the background sound under the host mute flag, and the staging preview passes the flag as before.');
})().catch(e => { console.error(e); process.exit(1); });

// ---------- Part D: the seed (Yippee Ki Yay, idempotent, gated) ----------
{
  const { healProjectDocument } = load('lib/sequence-repair.ts');
  const yippee = {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [],
    gameTools: [{ id: 'wheel-1', type: 'wheel', name: 'Game Wheel', enabled: true, inToolbox: true, inOverlayBuild: true, config: { segments: ['Trivia', 'Pick 5'] } }],
    controls: [],
  };
  const healed = healProjectDocument(yippee);
  const button = healed.controls.find(c => c.label === 'Mute background');
  assert.ok(button, 'the heal seeds the Mute background button for Yippee Ki Yay');
  assert.equal(button.action, 'sequence', 'the seeded button is a sequence');
  assert.equal(button.sequenceMode, 'per-press', 'the seeded button is per-press');
  assert.equal(button.chain.length, 2, 'the seeded button has two steps');
  const muteStep = healed.controls.find(c => c.action === 'overlay.background-mute');
  const unmuteStep = healed.controls.find(c => c.action === 'overlay.background-unmute');
  assert.ok(muteStep && unmuteStep, 'the heal seeds the two hidden step controls');
  assert.equal(muteStep.sequenceOnly, true, 'the mute step is hidden from the dashboard');
  assert.equal(button.chain[0].refId, muteStep.id, 'step 1 is the mute step');
  assert.equal(button.chain[1].refId, unmuteStep.id, 'step 2 is the unmute step');
  // Idempotent: healing again adds nothing.
  const healedAgain = healProjectDocument(healed);
  assert.equal(healedAgain.controls.filter(c => c.label === 'Mute background').length, 1, 'healing again adds no duplicate button');
  assert.equal(healedAgain.controls.filter(c => c.action === 'overlay.background-mute').length, 1, 'healing again adds no duplicate mute step');
  // Gated: any other project is left untouched.
  const other = healProjectDocument({ ...yippee, id: 'some-other-project', controls: [] });
  assert.equal(other.controls.filter(c => c.label === 'Mute background').length, 0, 'the seed never adds the button to another project');
  console.log('PASS: the heal seeds the Mute background button for Yippee Ki Yay only, and healing again adds nothing.');
}

// ---------- Part E: the label (next step decides it) ----------
{
  const { sequenceNextIndex, isBackgroundMuteSequence, runSequence, loadSequenceProgress } = load('lib/sequences.ts');
  const project = first.project;
  const button = project.controls.find(c => c.id === first.controlId);
  assert.equal(isBackgroundMuteSequence(project, button), true, 'the mute button is identified as a mute sequence');
  assert.equal(isBackgroundMuteSequence(project, mute), false, 'a single mute step is not the sequence');
  const other = { id: 'x', label: 'Background only', action: 'sequence', sequenceMode: 'per-press', chain: [{ id: 'a', kind: 'control', refId: 'h', label: 'Hide', timing: { mode: 'immediate' } }, { id: 'b', kind: 'control', refId: 'r', label: 'Restore', timing: { mode: 'immediate' } }] };
  const otherProject = { ...project, controls: [...project.controls, { id: 'h', label: 'Hide', action: 'overlay.background-only', sequenceOnly: true }, { id: 'r', label: 'Restore', action: 'overlay.background-only.restore', sequenceOnly: true }, other] };
  assert.equal(isBackgroundMuteSequence(otherProject, other), false, 'the Background only button is not a mute sequence');
  // The label follows the next step: 0 means the next press mutes.
  const progress = {};
  assert.equal(sequenceNextIndex(project, button, progress), 0, 'with no saved position the next press is step 1 (mute)');
  (async () => {
    const signal = new AbortController().signal;
    await runSequence(project, button, async () => {}, signal, progress);
    assert.equal(sequenceNextIndex(project, button, progress), 1, 'after one press the next press is step 2 (unmute)');
    await runSequence(project, button, async () => {}, signal, progress);
    assert.equal(sequenceNextIndex(project, button, progress), 0, 'after two presses the cycle is back at step 1 (mute)');
    console.log('PASS: the next step decides the button label — mute while the next press mutes, unmute while the next press unmutes.');
  })().catch(e => { console.error(e); process.exit(1); });
}
