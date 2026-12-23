const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');

// Dashboard fixes for Yippee Ki Yay (Jessica, 2026-12-22):
//  1. The "Pick Five Challenge Draw" panel is gone from the dashboard
//     — only Would You Rather keeps a manual picker, because that is
//     the one the host may want to pick from by hand. Pick Five is
//     drawn by the wheel, never picked by hand.
//  2. The Would You Rather picker is broken on the published
//     dashboard — it shows "0 unused images remain" and no "Choose
//     Would You Rather" button, while staging shows 24 and the
//     button. Cause: the published endpoint serves a whitelisted
//     project that leaves out assetPools, so the image pool can
//     never resolve (pickerCards returns []). The fix serves the
//     pools; the live game state was never exhausted.
//  3. Reset Turn / Reset Game move back to the top of the published
//     dashboard, directly under the HOST REMOTE top strip — where
//     they sit on staging and where they belong.
//  4. The "Mute background" button is gone from the dashboard (both
//     surfaces). The mute sequence still exists in the project data
//     and the runtime flag still works — the button is simply not
//     offered to the host any more.
//  5. The "Background only" button is renamed "Clear Board" — the
//     behaviour is exactly the same, only the visible label changes.
//     The rename is a render-time mapping (controlLabel), so the
//     already-published game shows the new name without a data
//     rewrite; new buttons are created with the new label.
//  6. "Clear Board" clears everything from the overlay except the
//     main background — no cards, no wheel, no timer, no scoreboard.
// These tests fail if any part of that stops working.

// ---------- Part A: the reusable lib pieces (pure lib) ----------
const sequences = load('lib/sequences.ts');
const gameTools = load('lib/game-tools.ts');
const build = load('lib/build-controls.ts');
const cardLists = load('lib/card-lists.ts');
const { isBackgroundOnlySequence, isBackgroundMuteSequence } = sequences;
const { controlLabel } = gameTools;
const { addBackgroundOnlyControl, addBackgroundMuteControl } = build;
const { pickerCards } = cardLists;

const YIPPEE = 'project-1794933069810';

// The Clear Board sequence is detected by what its steps do, not by
// its stored label — so the rename works on the live snapshot whose
// stored label is still "Background only".
const built = addBackgroundOnlyControl({
  id: 'clear-board-test', kind: 'Host a Gameshow Live', assets: [], controls: [],
  gameTools: [], overlay: {},
});
const clearBoard = built.project.controls.find(c => c.id === built.controlId);
assert.equal(clearBoard.label, 'Clear Board', 'new Clear Board buttons are created with the new label');
assert.ok(isBackgroundOnlySequence(built.project, clearBoard), 'the Clear Board sequence is recognised by its two steps');
assert.equal(controlLabel(built.project, clearBoard, {}), 'Clear Board', 'controlLabel shows Clear Board for the sequence');
// The stored label in the live snapshot is still "Background only":
// the render-time mapping renames it without a data rewrite.
const storedOld = { ...built.project, controls: built.project.controls.map(c => c.id === clearBoard.id ? { ...c, label: 'Background only' } : c) };
const storedOldButton = storedOld.controls.find(c => c.id === built.controlId);
assert.ok(isBackgroundOnlySequence(storedOld, storedOldButton), 'the old stored label still resolves to the same sequence');
assert.equal(controlLabel(storedOld, storedOldButton, {}), 'Clear Board', 'controlLabel renames the old stored label to Clear Board on render');
// The mute sequence is a different sequence and keeps its own label.
const muteBuilt = addBackgroundMuteControl({
  id: 'mute-contrast-test', kind: 'Host a Gameshow Live', assets: [], controls: [],
  gameTools: [], overlay: {},
});
const muteButton = muteBuilt.project.controls.find(c => c.id === muteBuilt.controlId);
assert.ok(isBackgroundMuteSequence(muteBuilt.project, muteButton), 'the mute sequence is still recognised as the mute sequence');
assert.equal(isBackgroundOnlySequence(muteBuilt.project, muteButton), false, 'the mute sequence is not a Clear Board sequence');
assert.equal(controlLabel(muteBuilt.project, muteButton, {}), 'Mute background', 'the mute sequence keeps its stored label in controlLabel');
const plain = { id: 'plain', label: 'Trivia', action: 'cards.draw.trivia', toolIds: ['trivia'] };
assert.equal(isBackgroundOnlySequence(built.project, plain), false, 'a plain control is not a Clear Board sequence');
assert.equal(controlLabel(built.project, plain, {}), 'Trivia', 'other controls keep their stored label');

// The Would You Rather pool resolves through assetPools — and only
// through them. A project without pools (what the published endpoint
// used to serve) resolves zero images, which is exactly the "0 unused
// images remain" and missing chooser the published dashboard showed.
const wyrAssets = [
  { name: '#1.png', type: 'image/png', storageKey: 'wyr-1.png', url: 'https://example.test/wyr-1.png' },
  { name: '#2.png', type: 'image/png', storageKey: 'wyr-2.png', url: 'https://example.test/wyr-2.png' },
];
const wyrTool = { id: 'wyr-picker', name: 'W U Rather Draw', type: 'random-picker', enabled: true, inOverlayBuild: true, config: { source: 'images', assetPoolId: 'wyr-pool' } };
const withPools = { id: YIPPEE, assets: wyrAssets, assetPools: [{ id: 'wyr-pool', name: 'Would You Rather', assetKeys: ['wyr-1.png', 'wyr-2.png'] }], gameTools: [wyrTool] };
assert.equal(pickerCards(withPools, wyrTool).length, 2, 'with assetPools the WYR picker resolves its images');
const withoutPools = { id: YIPPEE, assets: wyrAssets, gameTools: [wyrTool] };
assert.equal(pickerCards(withoutPools, wyrTool).length, 0, 'without assetPools the WYR picker resolves nothing — the published bug');

// ---------- Part B: the dashboard surfaces (source structure) ----------
const published = fs.readFileSync('app/published/[slug]/page.tsx', 'utf8');
const review = fs.readFileSync('components/StageReview.tsx', 'utf8');
const publishedRoute = fs.readFileSync('app/api/published/[slug]/route.ts', 'utf8');
const overlay = fs.readFileSync('app/published/[slug]/overlay/page.tsx', 'utf8');
const pickerPanel = fs.readFileSync('components/PickerHostPanel.tsx', 'utf8');

// Reset Turn / Reset Game sit at the top of the published dashboard,
// directly under the HOST REMOTE top strip — above the status screen
// and the control boxes, matching staging.
const topStrip = published.indexOf('<section className="dash-remote"><RemoteTopBar name={project.name}/>');
const resetAt = published.indexOf('<div className="published-reset">');
const statusAt = published.indexOf('<p role="status" className="dash-screen">{status}</p>');
const liveControlsAt = published.indexOf('<h2>Live controls</h2>');
const youtubeModuleAt = published.indexOf('<section className="dash-remote-module"><h2>Private YouTube tool</h2>');
assert.ok(topStrip !== -1 && resetAt !== -1 && statusAt !== -1 && liveControlsAt !== -1, 'the published dashboard has its top strip, reset row, status screen and Live controls');
assert.equal(published.split('<div className="published-reset">').length - 1, 1, 'the published dashboard has exactly one reset row');
assert.ok(topStrip < resetAt && resetAt < statusAt && statusAt < liveControlsAt, 'the reset row sits between the top strip and the status screen — at the top, not the bottom');
assert.ok(resetAt < youtubeModuleAt, 'the reset row sits above the YouTube module, not below it');
assert.ok(published.includes('>Reset turn</button>') && published.includes('>Reset game</button>'), 'both reset buttons survive the move');
assert.ok(review.includes('<RemoteTopBar name={project.name} />') && review.indexOf('className="build-reset-row"') > review.indexOf('<RemoteTopBar name={project.name} />'), 'staging keeps its reset row under the same top strip');

// The Mute background button is gone from both dashboards: the
// published controls filter drops the mute sequence, and the staging
// review drops it from its visible controls. No mute label is
// rendered anywhere on either surface.
assert.ok(published.includes('!isBackgroundMuteSequence(project,control)'), 'the published controls filter drops the mute sequence');
assert.ok(!published.includes('Mute background') && !published.includes('Unmute background'), 'the published dashboard renders no mute label');
assert.ok(review.includes('!isBackgroundMuteSequence(project, c)'), 'the staging review drops the mute sequence from its visible controls');
assert.ok(!review.includes('isBackgroundMuteSequence(project, c) ? (backgroundMuted'), 'the staging review no longer renders the mute/unmute label branch');
const buildSpace = fs.readFileSync('components/BuildSpace.tsx', 'utf8');
assert.ok(buildSpace.includes('!isBackgroundMuteSequence(project,c)'), 'the builder host-dashboard preview drops the mute sequence too, so the preview matches the dashboard');
// The mute sequence itself is untouched in the data and the runtime:
// the builder still creates it and the flag still flips. Only the
// dashboard button is gone.
assert.ok(fs.readFileSync('lib/build-controls.ts', 'utf8').includes("label: 'Mute background'"), 'the mute control still exists in the project data for any project that has it');

// The published endpoint serves the asset pools, so the WYR picker
// (and DJ deck pools) resolve on the published dashboard.
assert.ok(publishedRoute.includes('assetPools: snapshot.assetPools'), 'the published endpoint serves assetPools with the snapshot');

// The Pick Five panel is suppressed in the shared picker panel, so
// it is gone from both dashboards (and the builder preview) at once.
assert.ok(pickerPanel.includes("tool.name==='Pick Five Challenge Draw'") && pickerPanel.includes('return null'), 'the picker panel suppresses the Pick Five Challenge Draw panel');
// The Would You Rather chooser is still rendered by the same panel.
assert.ok(pickerPanel.includes('WyrChoosePopup'), 'the picker panel still renders the Would You Rather chooser');

// Clear Board clears everything but the background on the published
// overlay: every overlay element renders inside the background-only
// gate, and only the background video renders outside it. The gate
// already existed; these pins hold it against the wheel, the cards,
// the timer video, the scoreboard path, the YouTube player, the DJ
// deck and sound-board engines, the trivia board and question, the
// placed layer assets and the chained asset.
const gateOpen = overlay.indexOf('{!runtime.backgroundOnly && (<>');
const gateClose = overlay.indexOf('</>)}</main>');
const bgAsset = overlay.indexOf('asset={backgroundAsset} background playing');
assert.ok(gateOpen !== -1 && gateClose !== -1 && gateOpen < gateClose, 'the published overlay has its background-only gate');
assert.ok(bgAsset !== -1 && bgAsset < gateOpen, 'the background video renders outside — before — the gate, so it keeps looping');
for (const marker of ['<RuntimeActionLayers', '<YouTubeOverlayPlayer', '<DjDeckEngine', '<SoundBoardEngine', 'runtime-trivia', 'runtime-jeopardy', 'runtime-project-assets', '{chainAsset &&']) {
  const at = overlay.indexOf(marker);
  assert.ok(at !== -1 && gateOpen < at && at < gateClose, `the published overlay renders ${marker} inside the background-only gate, never outside it`);
}

console.log('PASS: Pick Five panel gone, WYR pools served, reset buttons back at the top, mute button gone from the dashboards, Clear Board labelled and gated.');

// ---------- Part C: the picker panel, rendered for real ----------
// The suppression is a render decision, so it is tested by rendering:
// Would You Rather renders its panel with the chooser, Pick Five
// renders nothing, and any other picker is untouched.
(async () => {
  const { JSDOM } = require('jsdom');
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const dom = new JSDOM('<!doctype html><main id="root"></main>', { url: 'https://example.test' });
  global.window = dom.window; global.document = dom.window.document; global.HTMLElement = dom.window.HTMLElement; global.IS_REACT_ACT_ENVIRONMENT = true;
  const cache = {};
  function compile(file) {
    if (cache[file]) return cache[file];
    const exp = {}; cache[file] = exp;
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    vm.runInNewContext(code, {
      exports: exp,
      require: id => {
        if (id === 'react') return React;
        if (id === 'react/jsx-runtime') return require(id);
        if (id === '../lib/card-lists') return load('lib/card-lists.ts');
        if (id === '../lib/question-cards') return load('lib/question-cards.ts');
        if (id === '../lib/project') return { YIPPEE_KI_YAY_PROJECT_ID: YIPPEE };
        if (id === '../lib/asset-store') return { displayAssetUrl: asset => asset.url };
        if (id === './WyrChoosePopup') return compile('components/WyrChoosePopup.tsx');
        throw new Error('unexpected require in picker test: ' + id);
      },
      crypto: require('node:crypto').webcrypto, Date, Math, Set, Uint32Array,
    });
    return exp;
  }
  const PickerHostPanel = compile('components/PickerHostPanel.tsx').default;
  const rootEl = document.getElementById('root');
  const root = createRoot(rootEl);
  const noop = async () => {};
  const yippeeProject = {
    id: YIPPEE, assets: wyrAssets,
    assetPools: [{ id: 'wyr-pool', name: 'Would You Rather', assetKeys: ['wyr-1.png', 'wyr-2.png'] }],
    controls: [],
    gameTools: [
      wyrTool,
      { id: 'pick5-list', type: 'card-list', enabled: true, config: { cards: [{ id: 'p1', text: 'Pick one' }, { id: 'p2', text: 'Pick two' }] } },
    ],
  };
  const pickFiveTool = { id: 'pick5-picker', name: 'Pick Five Challenge Draw', type: 'random-picker', enabled: true, inOverlayBuild: true, config: { source: 'cards', listId: 'pick5-list' } };

  // Would You Rather renders its panel, the unused count from its
  // pool, and the chooser button.
  await React.act(async () => { root.render(React.createElement(PickerHostPanel, { project: yippeeProject, tool: wyrTool, state: undefined, onCommand: noop })); });
  assert.ok(rootEl.querySelector('section'), 'the Would You Rather picker renders its panel');
  assert.ok(rootEl.textContent.includes('2 unused images remain'), 'the Would You Rather picker shows the unused count from its pool');
  assert.ok([...rootEl.querySelectorAll('button')].some(b => b.textContent === 'Choose Would You Rather'), 'the Would You Rather picker offers the Choose button');

  // Pick Five renders nothing — even though its pool has cards.
  await React.act(async () => { root.render(React.createElement(PickerHostPanel, { project: yippeeProject, tool: pickFiveTool, state: undefined, onCommand: noop })); });
  assert.equal(rootEl.querySelector('section'), null, 'the Pick Five Challenge Draw panel renders nothing');
  assert.equal(rootEl.textContent.trim(), '', 'the Pick Five panel leaves no text behind');

  // Any other picker is untouched.
  const otherProject = {
    id: 'other-project', assets: [], controls: [],
    gameTools: [
      { id: 'list-1', type: 'card-list', enabled: true, config: { cards: [{ id: 'a', text: 'First' }, { id: 'b', text: 'Second' }] } },
    ],
  };
  const genericTool = { id: 'generic-picker', name: 'Trivia Draw', type: 'random-picker', enabled: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list-1' } };
  await React.act(async () => { root.render(React.createElement(PickerHostPanel, { project: otherProject, tool: genericTool, state: undefined, onCommand: noop })); });
  assert.ok(rootEl.querySelector('section'), 'any other picker still renders its panel');
  assert.ok(rootEl.textContent.includes('2 unused cards remain'), 'any other picker still shows its unused count');

  await React.act(async () => { root.unmount(); });
  console.log('PASS: the picker panel renders Would You Rather with its chooser, renders nothing for Pick Five Challenge Draw, and leaves every other picker alone.');
})().catch(e => { console.error(e); process.exit(1); });
