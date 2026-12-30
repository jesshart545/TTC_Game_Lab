const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict'), ts = require('typescript'), path = require('path'), load = require('./load.cjs');
const { JSDOM } = require('jsdom'), dom = new JSDOM('<!doctype html><main id="root"></main><main id="player-root"></main>', { url: 'https://example.test' }); global.window = dom.window; global.document = dom.window.document; global.HTMLElement = dom.window.HTMLElement; global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react'), { createRoot } = require('react-dom/client'); dom.window.HTMLElement.prototype.setPointerCapture = function () {};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const { healProjectDocument } = load('lib/sequence-repair.ts');
const { clipCardRuntime, clipCardNextAction, clipCardCycleCommand, clipCardStepCommand, defaultYoutubeClipCard, YOUTUBE_CLIP_CARD_ID, YOUTUBE_CLIP_CARD_DISPLAY_ACTION, YOUTUBE_CLIP_CARD_PLAY_ACTION, YOUTUBE_CLIP_CARD_HIDE_ACTION } = load('lib/youtube.ts');

// The Clip Card button (Jessica, 2026-12-20 15:56–16:03 CST): the staged
// clip card never reached the overlay — pressing the button replayed
// the Yippee Ki Yay drop video instead. The live chain pointed at
// the drop video's play/stop controls, and the fix is locked at three
// levels: the heal rewrites the button's chain to the canonical
// clip-card steps (display → hide — display plays, so the clip
// starts the moment the card appears), the dashboards derive the
// next step from the LIVE card state (so a press can never disagree
// with what is staged), and the displayed card covers the background
// full screen and stays up until the hide press — unlike the Yippee
// clip and the opening sequence clip, which play on one press and
// hide as soon as they finish. There is no separate play press: the
// 2026-12-20 17:35 deploy re-check found press 2 starting playback
// instead of hiding the card, which is not the spec — press 1 shows
// the card full screen, press 2 hides it.

const plain = v => JSON.parse(JSON.stringify(v));
const DROP_KEY = 'projects/project-1794933069810/036fc087-27d7-4b32-8b49-8fa170901d5e-yippee-ki-yay-three-strikes-drop-psycho-1920x1080.mp4';
const PLAY_DROP_ID = '90f41d27-1270-4529-9c8a-b9c40e319c23';
const STOP_DROP_ID = 'c39bad7b-67d7-42c1-84a3-eb86cc890ded';
const DROP_BUTTON_ID = 'da139e11-0295-4b9d-aedf-7ac34991445f';
const CLIP_CARD_SEQ_ID = '0db0cbaf-c3fe-49aa-9aeb-c7cb402301ab';

function liveShapedProject() {
  const step = (id, refId, label) => ({ id, kind: 'control', refId, label, timing: { mode: 'immediate', seconds: 0 } });
  return {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [],
    gameTools: [
      { id: 'youtube-1', type: 'youtube', name: 'YouTube', enabled: true, inToolbox: true, inOverlayBuild: true, config: { clipCard: defaultYoutubeClipCard() } },
    ],
    controls: [
      { id: PLAY_DROP_ID, label: 'Play yippee-ki-yay-three-strikes-drop-psycho-1920x1080.mp4', action: 'asset.show.' + DROP_KEY, detail: 'Play yippee-ki-yay-three-strikes-drop-psycho-1920x1080.mp4 — keeps playing until Stop is pressed', toolIds: [], titleOnly: true, sequenceOnly: true, overlayResult: { x: 23, y: 28, exit: 'none', layer: 20, width: 70, height: 60, entrance: 'none', exitSeconds: 0, entranceSeconds: 0 } },
      { id: STOP_DROP_ID, label: 'Stop yippee-ki-yay-three-strikes-drop-psycho-1920x1080.mp4', action: 'result.hide.' + PLAY_DROP_ID, detail: 'Stop playing yippee-ki-yay-three-strikes-drop-psycho-1920x1080.mp4', sequenceOnly: true },
      { id: DROP_BUTTON_ID, label: 'Play Yippee-Ki-Yay Drop', action: 'asset.show.' + DROP_KEY, detail: 'Plays the Yippee-Ki-Yay drop clip once, full-screen; hides automatically when it ends.', toolIds: [], titleOnly: true },
      { id: 'countdown-play', label: 'Play yippee-ki-yay-game-start-countdown.mp4', action: 'asset.show.projects/project-1794933069810/countdown.mp4', sequenceOnly: true },
      { id: 'countdown-stop', label: 'Stop yippee-ki-yay-game-start-countdown.mp4', action: 'result.hide.countdown-play', sequenceOnly: true },
      { id: 'music-play', label: 'Play Upbeat intro music', action: 'asset.show.projects/project-1794933069810/music.wav', sequenceOnly: true },
      { id: 'opener-1', label: 'Play Opener', action: 'sequence', detail: 'Each press runs the next action; repeats after the last.', buttonMode: 'chain', sequenceMode: 'all', toolIds: [], chain: [step('o1', 'countdown-play', 'play: Play countdown'), step('o2', 'countdown-stop', 'stop: Stop countdown'), step('o3', 'music-play', 'play: Play music')] },
      { id: CLIP_CARD_SEQ_ID, label: 'Clip Card', action: 'sequence', detail: 'Each press runs the next action; repeats after the last.', buttonMode: 'chain', sequenceMode: 'per-press', toolIds: [], chain: [step('b72d4cf1-e94f-4b13-bc14-1b8dd924eef0', PLAY_DROP_ID, 'play: Play yippee-ki-yay-three-strikes-drop-psycho-1920x1080.mp4'), step('96e690d9-9fad-45f8-ba61-72752048b85e', STOP_DROP_ID, 'stop: Stop yippee-ki-yay-three-strikes-drop-psycho-1920x1080.mp4')] },
    ],
  };
}

// 1. The heal rewrites the live-shaped wrong chain to the canonical
// Clip Card steps — and touches nothing else.
{
  const healed = healProjectDocument(liveShapedProject());
  const seq = healed.controls.find(c => c.id === CLIP_CARD_SEQ_ID);
  assert(seq, 'the Clip Card sequence survives the heal');
  assert.equal(seq.sequenceMode, 'per-press', 'the Clip Card sequence stays one step per press');
  assert.equal((seq.chain || []).length, 2, 'the Clip Card chain is the locked 2 steps');
  const stepActions = (seq.chain || []).map(s => healed.controls.find(c => c.id === s.refId)?.action);
  assert.deepEqual(plain(stepActions), [YOUTUBE_CLIP_CARD_DISPLAY_ACTION, YOUTUBE_CLIP_CARD_HIDE_ACTION], 'the chain steps are display → hide, in order');
  assert(!(seq.chain || []).some(s => s.refId === PLAY_DROP_ID || s.refId === STOP_DROP_ID), 'no Clip Card step points at the drop video controls any more');
  const stepControls = (seq.chain || []).map(s => healed.controls.find(c => c.id === s.refId));
  assert(stepControls.every(c => c && c.sequenceOnly), 'the Clip Card step controls are hidden from the dashboard remote');
  assert(!healed.controls.some(c => c.id === PLAY_DROP_ID && (c.action || '').startsWith('youtube.clip.')), 'the drop-video play control is not reused as a clip step');
  // The separate Drop button is untouched: one press plays the drop
  // clip once, and it hides by itself when it finishes.
  const drop = healed.controls.find(c => c.id === DROP_BUTTON_ID);
  assert(drop, 'the Drop button survives the heal');
  assert.equal(drop.action, 'asset.show.' + DROP_KEY, 'the Drop button still plays the drop video');
  assert.notEqual(drop.action, 'sequence', 'the Drop button is a single press, not a sequence');
  // Play Opener is untouched: one press runs all of its steps.
  const opener = healed.controls.find(c => c.label === 'Play Opener');
  assert(opener, 'Play Opener survives the heal');
  assert.equal(opener.sequenceMode, 'all', 'Play Opener still runs everything on one press');
  assert.equal((opener.chain || []).length, 3, 'Play Opener keeps its three steps');
  // No Clip Card step anywhere is an asset or composition step.
  assert(!stepActions.some(a => (a || '').startsWith('asset.show.') || (a || '').startsWith('composition.play.')), 'no Clip Card step plays an asset or a composition');
  assert.equal(healProjectDocument(healed), healed, 'healing a healed project returns the same reference');
  const other = healProjectDocument({ ...liveShapedProject(), id: 'project-other' });
  assert.equal(other.controls.find(c => c.id === CLIP_CARD_SEQ_ID)?.chain.length, 2, 'a non-Yippee project keeps its own chain untouched');
  console.log('PASS: the heal rewrites the Clip Card chain from play/stop drop video to display/hide, and leaves the Drop button and Play Opener untouched.');
}

// 1b. A chain healed before this change (three steps, with a play
// step) heals to the two steps on the next heal — and the play
// step control is left in place, hidden and unreferenced, exactly
// like the old placeholder steps the seed never deletes.
{
  const stale = liveShapedProject();
  const healedOnce = healProjectDocument(stale);
  const seq = healedOnce.controls.find(c => c.id === CLIP_CARD_SEQ_ID);
  assert.equal((seq.chain || []).length, 2, 'the healed chain has two steps, not three');
  const playControl = healedOnce.controls.find(c => c.action === YOUTUBE_CLIP_CARD_PLAY_ACTION);
  assert(!playControl, 'no play step control is minted by the two-step heal');
  // A project whose chain is still the old three steps (healed by
  // the previous build, before this change) heals to two steps.
  const threeStep = liveShapedProject();
  threeStep.controls.push(
    { id: 'old-display', label: 'Show Clip Card', action: YOUTUBE_CLIP_CARD_DISPLAY_ACTION, detail: '', sequenceOnly: true },
    { id: 'old-play', label: 'Play Clip Card', action: YOUTUBE_CLIP_CARD_PLAY_ACTION, detail: '', sequenceOnly: true },
    { id: 'old-hide', label: 'Hide Clip Card', action: YOUTUBE_CLIP_CARD_HIDE_ACTION, detail: '', sequenceOnly: true },
  );
  const seq3 = threeStep.controls.find(c => c.id === CLIP_CARD_SEQ_ID);
  seq3.chain = [
    { id: 'c1', kind: 'control', refId: 'old-display', label: 'Clip Card · Display staged card', timing: { mode: 'immediate' } },
    { id: 'c2', kind: 'control', refId: 'old-play', label: 'Clip Card · Play card', timing: { mode: 'immediate' } },
    { id: 'c3', kind: 'control', refId: 'old-hide', label: 'Clip Card · Hide card', timing: { mode: 'immediate' } },
  ];
  const migrated = healProjectDocument(threeStep);
  const seq2 = migrated.controls.find(c => c.id === CLIP_CARD_SEQ_ID);
  assert.equal((seq2.chain || []).length, 2, 'the old three-step chain heals to two steps');
  assert.deepEqual(plain((seq2.chain || []).map(x => migrated.controls.find(c => c.id === x.refId)?.action)), [YOUTUBE_CLIP_CARD_DISPLAY_ACTION, YOUTUBE_CLIP_CARD_HIDE_ACTION], 'the migrated chain is display → hide');
  assert.equal(seq2.chain[1].id, 'c3', 'the hide step keeps the old hide step id across the migration');
  const orphan = migrated.controls.find(c => c.id === 'old-play');
  assert(orphan && orphan.sequenceOnly, 'the stale play step control stays, hidden and unreferenced — the seed never deletes controls');
  assert(!(seq2.chain || []).some(x => x.refId === 'old-play'), 'no migrated chain step points at the stale play control');
  console.log('PASS: a stale three-step Clip Card chain heals to display/hide, and the play step control is left hidden and unreferenced.');
}

// 2. The next press is derived from the LIVE card state, and the
// command it sends is the YouTube display/hide command.
{
  const card = { ...defaultYoutubeClipCard(), currentClip: { videoId: 'abcdefghijk', title: 'Test clip', startSeconds: 0, durationSeconds: 30, fit: 'contain', scale: 1, offsetX: 0, offsetY: 0, volume: 80, muted: false } };
  const base = { card, videoId: 'abcdefghijk', title: 'Test clip', start: 0, end: 30, position: 0, at: Date.now(), volume: 80, playbackId: 'card-p1' };
  const staged = { ...base, action: 'pause', backstage: true };
  const displayed = { ...base, action: 'pause', backstage: false };
  const playing = { ...base, action: 'resume', backstage: false };
  const held = { ...base, action: 'pause', backstage: false, position: 30 };
  assert.equal(clipCardRuntime(staged), 'staged', 'a backstage card is staged');
  assert.equal(clipCardRuntime(displayed), 'displayed', 'a displayed paused card is displayed');
  assert.equal(clipCardRuntime(playing), 'playing', 'a resumed card is playing');
  assert.equal(clipCardRuntime(held), 'held', 'a card past its configured duration is held, still up');
  assert.equal(clipCardRuntime(null), 'empty', 'no state is empty');
  assert.equal(clipCardNextAction('staged'), 'display', 'staged → display');
  assert.equal(clipCardNextAction('displayed'), 'hide', 'displayed → hide — there is no separate play press');
  assert.equal(clipCardNextAction('playing'), 'hide', 'playing → hide');
  assert.equal(clipCardNextAction('held'), 'hide', 'held → hide');
  assert.equal(clipCardNextAction('empty'), null, 'empty → no next step');
  assert.deepEqual(plain(clipCardCycleCommand(staged)), { action: 'display', cardId: YOUTUBE_CLIP_CARD_ID, region: 'US' }, 'the staged card is displayed — and the display plays it');
  assert.deepEqual(plain(clipCardCycleCommand(displayed)), { action: 'hide', cardId: YOUTUBE_CLIP_CARD_ID, region: 'US' }, 'the displayed card is hidden on the next press — no play step');
  assert.deepEqual(plain(clipCardCycleCommand(playing)), { action: 'hide', cardId: YOUTUBE_CLIP_CARD_ID, region: 'US' }, 'the playing card is hidden');
  assert.deepEqual(plain(clipCardCycleCommand(held)), { action: 'hide', cardId: YOUTUBE_CLIP_CARD_ID, region: 'US' }, 'the held card is hidden too — it never hides on its own');
  assert.equal(clipCardCycleCommand(null), null, 'nothing staged means no command — the host stages a clip first');
  assert.equal(clipCardCycleCommand({ ...base, action: 'stop' }), null, 'a stopped card is empty');
  assert.deepEqual(plain(clipCardStepCommand(YOUTUBE_CLIP_CARD_DISPLAY_ACTION)), { action: 'display', cardId: YOUTUBE_CLIP_CARD_ID, region: 'US' }, 'the display step sends display');
  assert.deepEqual(plain(clipCardStepCommand(YOUTUBE_CLIP_CARD_PLAY_ACTION)), { action: 'resume' }, 'a stale play step still resumes — kept so an old chain never errors');
  assert.deepEqual(plain(clipCardStepCommand(YOUTUBE_CLIP_CARD_HIDE_ACTION)), { action: 'hide', cardId: YOUTUBE_CLIP_CARD_ID, region: 'US' }, 'the hide step sends hide');
  assert.equal(clipCardStepCommand('asset.show.x'), null, 'an unknown step action sends nothing');
  console.log('PASS: the Clip Card cycle is display → hide from the live card state, and empty has no command.');
}

// 3 and 6 (async: the runtime fire and the overlay render) run below,
// after the synchronous checks.

// 4. The dashboards route the Clip Card button through the live-state
// cycle and the step actions through the YouTube command — never
// through a control event that could replay the drop video.
{
  const staging = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  assert(staging.includes("clipCardCycleCommand(youtubePreview"), 'the staging dashboard derives the Clip Card press from the live draft card state');
  assert(staging.includes("clipCardStepCommand(control.action)"), 'the staging dashboard translates a fired Clip Card step into its YouTube command');
  assert(staging.includes("project.id === YIPPEE_KI_YAY_PROJECT_ID && control.action === 'sequence' && !control.sequenceOnly && (control.label || '').trim().toLowerCase() === 'clip card'"), 'the staging Clip Card intercept matches the Yippee Clip Card sequence');
  const published = fs.readFileSync('app/published/[slug]/page.tsx', 'utf8');
  assert(published.includes("clipCardNextCommand()"), 'the published dashboard fetches the live Clip Card state before pressing');
  assert(published.includes("await post({ youtube: command })"), 'the published Clip Card press posts a YouTube command, not a control event');
  assert(published.includes("clipCardStepCommand(control.action)"), 'the published dashboard translates a fired Clip Card step into its YouTube command');
  assert(published.includes("/youtube?mode=status"), 'the published dashboard reads the live YouTube state from the status endpoint');
  // Display plays: the clip starts the moment the card appears, in
  // the draft preview and on the live route — there is no separate
  // play press.
  const route = fs.readFileSync('app/api/live/[slug]/route.ts', 'utf8');
  assert(route.includes('=== "display" ? "play" : "pause"'), 'the live route plays the clip the moment the card is displayed');
  assert(staging.includes('=== "display" ? "play" : "pause"'), 'the draft preview plays the clip the moment the card is displayed');
  console.log('PASS: both dashboards run the Clip Card button from the live card state and post YouTube commands, never control events; display plays.');
}

// 5. One press plays the Yippee clip and the opening sequence clip,
// and each hides as soon as it finishes — no second press to hide.
// The Drop button is a single asset.show control; the drop asset
// itself does not loop; the MediaRun removes its run when the video
// ends; Play Opener runs all its steps on one press.
{
  const healed = healProjectDocument(liveShapedProject());
  const drop = healed.controls.find(c => c.id === DROP_BUTTON_ID);
  assert.equal(drop.action.startsWith('asset.show.'), true, 'the Drop button plays the clip with one press');
  assert(!healed.controls.some(c => c.action === 'result.hide.' + DROP_BUTTON_ID), 'nothing hides the Drop button — it hides when the clip finishes');
  const runtime = fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8');
  assert(runtime.includes('<MediaRun asset={run.asset} onEnd={()=>runtime.remove(run.id)} silent={silent}/>'), 'a finished video run removes itself from the overlay');
  assert(runtime.includes('onEnded={onEnd}'), 'the media run reports when its video ends');
  console.log('PASS: the Yippee clip and the opener are one-press-to-play with auto-hide on finish; the Clip Card is the only button with a hide press.');
}

// ---- Async: the runtime fire and the overlay render --------------------
(async () => {
// 3. A fired Clip Card step reaches the dashboard callback — it is a
// dashboard command, not a runtime run — so it can never put a wrong
// video on the overlay.
{
  const slots = []; let cursor = 0; const exports = {};
  const react = {
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef: initial => { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; },
    useEffect() {}, useCallback: fn => fn,
  };
  const dependencies = {
    '../lib/timer-controls': load('lib/timer-controls.ts'), '../lib/question-cards': load('lib/question-cards.ts'),
    '../lib/coin-cycle': load('lib/coin-cycle.ts'), '../lib/coin-toss': load('lib/coin-toss.ts'),
    '../lib/control-connections': load('lib/control-connections.ts'),
    '../lib/yippee-wheel-draw': load('lib/yippee-wheel-draw.ts'), '../lib/project': load('lib/project.ts'),
    '../lib/bank': load('lib/bank.ts'), '../lib/dj-deck': load('lib/dj-deck.ts'), '../lib/sound-board': load('lib/sound-board.ts'),
    '../lib/sequences': load('lib/sequences.ts'), '../lib/board-design': load('lib/board-design.ts'),
    '../lib/game-tools': load('lib/game-tools.ts'), '../lib/plinko-art': load('lib/plinko-art.ts'),
    '../lib/chance-art': load('lib/chance-art.ts'), '../lib/tool-style': load('lib/tool-style.ts'),
    '../lib/build-controls': load('lib/build-controls.ts'),
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports, require: id => id === 'react' ? react : id === 'react/jsx-runtime' ? require(id) : dependencies[id] || {},
    crypto: require('node:crypto').webcrypto, setTimeout, clearTimeout, Date, Math, Uint32Array, AbortController,
  });
  const received = [];
  const project = healProjectDocument(liveShapedProject());
  const render = () => { cursor = 0; return exports.useRuntimeActions(project, undefined, control => { received.push(control); }, undefined, undefined); };
  const seq = project.controls.find(c => c.id === CLIP_CARD_SEQ_ID);
  const settled = render().fire(seq);
  assert(settled && typeof settled.then === 'function', 'firing the Clip Card sequence returns its outcome');
  assert.equal((await settled).ok, true, 'the Clip Card sequence fires without error');
  assert.deepEqual(received.map(c => c.action), [YOUTUBE_CLIP_CARD_DISPLAY_ACTION], 'press 1 reaches the dashboard callback as the display step — not the drop video');
  assert.equal(render().runs.length, 0, 'the step adds no runtime run: nothing plays on the overlay from fire() itself');
  // Press 2 is the hide step — two presses, no play step in between.
  const settled2 = render().fire(seq);
  assert(settled2 && typeof settled2.then === 'function', 'press 2 returns its outcome');
  assert.equal((await settled2).ok, true, 'press 2 succeeds');
  assert.deepEqual(received.map(c => c.action), [YOUTUBE_CLIP_CARD_DISPLAY_ACTION, YOUTUBE_CLIP_CARD_HIDE_ACTION], 'press 2 reaches the dashboard callback as the hide step');
  assert.equal(render().runs.length, 0, 'the hide step adds no runtime run either');
  console.log('PASS: firing the Clip Card sequence routes display then hide to the dashboard callback and adds no run.');
}

// 6. The displayed Clip Card covers the background full screen and
// stays up until the hide press — it never hides on its own, even
// when the clip finishes.
const cache = {};
function compile(file) { if (cache[file]) return cache[file]; const exports = {}; cache[file] = exports; vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports, require: id => id === 'react' ? React : id === 'react/jsx-runtime' ? require(id) : id.endsWith('.css') ? {} : id.startsWith('../lib/') ? load('lib/' + path.basename(id) + '.ts') : id === './YouTubeOverlayPlayer' ? { default: () => React.createElement('div', { 'data-private-player': true }) } : compile(path.join(path.dirname(file), id + '.tsx')), fetch: async () => ({ ok: true, json: async () => ({}) }), crypto: require('node:crypto').webcrypto, Intl, URLSearchParams, setTimeout, clearTimeout, setInterval, clearInterval, console, window: dom.window, document: dom.window.document }); return exports; }
const players = [];
class FakePlayer {
  constructor(element, options) { this.options = options; this._state = -1; this.muted = false; players.push(this); setTimeout(() => options.events.onReady(), 0); }
  playVideo() { this._state = 1; this.options.events.onStateChange({ data: 1 }); }
  pauseVideo() { this._state = 2; this.options.events.onStateChange({ data: 2 }); }
  stopVideo() { this._state = 0; this.options.events.onStateChange({ data: 0 }); }
  mute() { this.muted = true; } unMute() { this.muted = false; } isMuted() { return this.muted; } setVolume() {} getCurrentTime() { return 0; } getPlayerState() { return this._state; } seekTo() {} loadVideoById() {} cueVideoById() {} destroy() {}
}
dom.window.YT = { Player: FakePlayer };
const Player = compile('components/YouTubeOverlayPlayer.tsx').default;
const statuses = [];
const card = { ...defaultYoutubeClipCard(), currentClip: { videoId: 'abcdefghijk', title: 'Test clip', startSeconds: 0, durationSeconds: 30, fit: 'contain', scale: 1, offsetX: 0, offsetY: 0, volume: 80, muted: false } };
const cardState = { action: 'play', backstage: false, card, videoId: 'abcdefghijk', title: 'Test clip', start: 0, end: 30, position: 0, at: Date.now(), volume: 80, playbackId: 'card-p1' };
const playerRoot = createRoot(document.getElementById('player-root'));
const cardSection = () => document.querySelector('[aria-label="YouTube Clip Card"]');
await React.act(async () => { playerRoot.render(React.createElement(Player, { state: cardState, onStatus: feedback => statuses.push(feedback.status) })); });
let waited = 0; while (!statuses.includes('playing') && !statuses.includes('playing-muted') && waited < 10000) { await React.act(async () => { await sleep(100); }); waited += 100; }
assert(cardSection(), 'the displayed card renders on the overlay');
assert.equal(cardSection().style.position, 'absolute', 'the card section is positioned over the overlay');
assert(['inset', 'top'].some(k => { const v = cardSection().style.getPropertyValue(k); return v === '0px' || v === '0'; }), 'the card section reaches every edge of the overlay — full screen');
assert(/0,\s*0,\s*0/.test(cardSection().style.background) || cardSection().style.background === '#000' || cardSection().style.background === 'black', 'the card section is opaque black behind the card, so the original background is hidden behind it');
assert.equal(cardSection().style.visibility, 'visible', 'the displayed card is visible');
assert(cardSection().querySelector('img[src*="yippee-ki-yay-youtube-frame.png"]'), 'the frame shows with the displayed card');
assert(cardSection().querySelector('img[src*="die-hard-gift-bow-sticker.png"]'), 'the bow sticker shows with the displayed card');
// The clip finishes: a card never ends — it pauses and holds, still
// full screen, until the host hides it with the button.
await React.act(async () => { players[0].options.events.onStateChange({ data: 0 }); });
assert(cardSection(), 'the card is still on the overlay after its clip finishes');
assert.equal(cardSection().style.visibility, 'visible', 'the finished card stays visible — it never hides on its own');
assert.equal(cardSection().style.display, 'block', 'the finished card is not hidden');
assert(!statuses.includes('ended'), 'the finished card reports paused, never ended');
// The hide press: backstage again, the card is invisible and the
// background shows again.
await React.act(async () => { playerRoot.render(React.createElement(Player, { state: { ...cardState, backstage: true }, onStatus: feedback => statuses.push(feedback.status) })); });
assert(cardSection(), 'the hidden card stays mounted backstage');
assert.equal(cardSection().style.visibility, 'hidden', 'the hidden card is invisible — the background shows again');
// No card at all means no card on the overlay.
await React.act(async () => { playerRoot.render(React.createElement(Player, { state: null })); });
assert(!cardSection(), 'no clip card state means no card on the overlay');
await React.act(async () => playerRoot.unmount());
console.log('PASS: the displayed Clip Card covers the background full screen, stays up when its clip finishes, and hides only on the hide press.');

// 7. A displayed card hides the background; a backstage card does
// not — the original background is hidden behind the card, and it
// comes back when the card hides. (The 2026-12-20 17:35 re-check
// read the frame art's own baked-in title, helicopter, skyline and
// flames as "the background still visible" — that imagery is in
// the frame art PNG itself, not the looping backdrop: the backdrop
// is not rendered while a card is displayed, and the opaque card
// section covers the whole overlay.)
{
  const { overlayBackgroundHidden } = load('lib/overlay-background.ts');
  const emptyProject = { gameTools: [] };
  assert.equal(overlayBackgroundHidden(emptyProject, {}, { ...cardState, action: 'play', backstage: false }, false), true, 'a displayed playing card hides the background');
  assert.equal(overlayBackgroundHidden(emptyProject, {}, { ...cardState, action: 'pause', backstage: false }, false), true, 'a displayed paused card hides the background too');
  assert.equal(overlayBackgroundHidden(emptyProject, {}, { ...cardState, action: 'pause', backstage: true }, false), false, 'a backstage card leaves the background up');
  assert.equal(overlayBackgroundHidden(emptyProject, {}, null, false), false, 'no card leaves the background up');
  console.log('PASS: a displayed Clip Card hides the background; a backstage card leaves it up.');
}
dom.window.close();
})().catch(e => { console.error(e); try { dom.window.close(); } catch {} process.exit(1); });
