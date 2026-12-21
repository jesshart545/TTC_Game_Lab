const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');

// The three clip-category lists for Yippee Ki Yay (Jessica, 2026-12-17):
// Movies (100 titles), TV Theme Songs (100 shows) and Name That Artist
// (100 songs), all 2000-2024, supplied by Jessica herself. Before this
// work the three clip categories had NO draw at all — the live project
// held Trivia (200), Pick Five (298) and Would You Rather (25 images)
// but no pool and no draw control for Movie Clip, TV Theme Songs or
// Name That Artist, so the host had nothing to draw from when the
// wheel landed on 3, 4 or 6 (confirmed live 2026-12-17 23:38 CST).
// Each list is drawn at random and shown ONLY on the dashboard for
// the host — never on the overlay — so the host knows which clip to
// search for on YouTube.

const { YIPPEE_MOVIE_TITLES, YIPPEE_TV_THEME_SONGS, YIPPEE_NAME_THAT_ARTIST_SONGS } = load('lib/yippee-clip-lists.ts');
const { cardTransition, freshCardState, cardPhase, isOverlayCardShowing, isQuestionCardFrameVisible } = load('lib/question-cards.ts');
const { pickerCards } = load('lib/card-lists.ts');
const { healProjectDocument } = load('lib/sequence-repair.ts');

// ---------- Part A: the lists themselves ----------
for (const [name, list] of [['Movies', YIPPEE_MOVIE_TITLES], ['TV Theme Songs', YIPPEE_TV_THEME_SONGS], ['Name That Artist', YIPPEE_NAME_THAT_ARTIST_SONGS]]) {
  assert.equal(list.length, 100, `${name} has exactly 100 titles`);
  assert(list.every((t) => typeof t === 'string' && t.trim().length > 0), `${name} has no blank titles`);
  assert.equal(new Set(list).size, 100, `${name} has no duplicate titles`);
}
assert(YIPPEE_MOVIE_TITLES.includes('Gladiator (2000)'), 'movies include Gladiator (2000)');
assert(YIPPEE_MOVIE_TITLES.includes('Deadpool & Wolverine (2024)'), 'movies include Deadpool & Wolverine (2024)');
assert(YIPPEE_TV_THEME_SONGS.includes('Gilmore Girls (2000)'), 'tv themes include Gilmore Girls (2000)');
assert(YIPPEE_TV_THEME_SONGS.includes('NCIS (2003)'), 'tv themes include NCIS (2003)');
assert(YIPPEE_NAME_THAT_ARTIST_SONGS.includes("Say My Name – Destiny's Child (2000)"), 'artist songs include Say My Name (2000)');
assert(YIPPEE_NAME_THAT_ARTIST_SONGS.includes('Lose Yourself – Eminem (2002)'), 'artist songs include Lose Yourself (2002)');

// ---------- Part B: the dashboard-only draw ----------
function clipProject() {
  return {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [],
    gameTools: [
      { id: 'list-movies', type: 'card-list', name: 'Movies (100)', enabled: true, inToolbox: true, config: { cards: YIPPEE_MOVIE_TITLES.map((text, i) => ({ id: `movies-${String(i + 1).padStart(3, '0')}`, text, design: {} })) } },
      { id: 'picker-movies', type: 'random-picker', name: 'Movie Clip', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list-movies', dashboardOnly: true } },
      // A normal picker, for the regression guard below.
      { id: 'list-wyr', type: 'card-list', name: 'WYR (2)', enabled: true, inToolbox: true, config: { cards: [{ id: 'wyr-1', text: 'WYR one', design: {} }, { id: 'wyr-2', text: 'WYR two', design: {} }] } },
      { id: 'picker-wyr', type: 'random-picker', name: 'Would You Rather', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list-wyr' } },
    ],
    controls: [],
  };
}
const project = clipProject();
const moviePicker = project.gameTools.find((t) => t.id === 'picker-movies');
assert.equal(pickerCards(project, moviePicker).length, 100, 'the movie picker reads all 100 titles from its list');

// A private draw picks a real title, marks it used, and leaves the
// card cleared with no frame drawn — so the phase stays hidden and
// the overlay never sees it.
let state = freshCardState();
state = cardTransition(project, moviePicker, state, 'draw-private', Date.now(), () => 0);
assert.equal(state.question.question, 'Gladiator (2000)', 'a private draw with random 0 picks the first title');
assert.equal(JSON.stringify(state.used), JSON.stringify(['movies-001']), 'a private draw marks the title used');
assert.equal(state.cleared, true, 'a private draw leaves the card cleared');
assert.equal(state.frameDrawn, undefined, 'a private draw never sets frameDrawn');
assert.equal(cardPhase(project, moviePicker, state), 'hidden', 'a privately drawn title is hidden from the overlay');
assert.equal(isOverlayCardShowing(project, { 'picker-movies': state }), false, 'a privately drawn title never counts as a card showing on the overlay');
assert.equal(isQuestionCardFrameVisible(project, { 'picker-movies': state }), false, 'a privately drawn title never shows the frame');

// A second private draw is always allowed — nothing is showing to
// remove first — and picks another unused title.
state = cardTransition(project, moviePicker, state, 'draw-private', Date.now(), () => 0);
assert.equal(state.question.question, 'Remember the Titans (2000)', 'a second private draw picks the next unused title');
assert.equal(JSON.stringify(state.used), JSON.stringify(['movies-001', 'movies-002']), 'the second private draw marks its title used too');
assert.equal(state.cleared, true, 'a second private draw still leaves the card cleared');

// No repeats: drawing all 100 with a cycling random covers every
// title exactly once, and the 101st draw throws.
{
  let s = freshCardState();
  const seen = new Set();
  for (let i = 0; i < 100; i++) {
    const r = (i % 100) / 100;
    s = cardTransition(project, moviePicker, s, 'draw-private', Date.now(), () => r);
    seen.add(s.question.id);
  }
  assert.equal(seen.size, 100, 'one hundred private draws cover all one hundred titles');
  assert.equal(s.used.length, 100, 'all one hundred titles are marked used');
  assert.throws(() => cardTransition(project, moviePicker, s, 'draw-private', Date.now(), () => 0), /No unused/, 'the 101st private draw throws when the pool is exhausted');
}

// A fresh game resets the history: a new-game state draws again.
{
  const fresh = cardTransition(project, moviePicker, state, 'new-game', Date.now(), () => 0);
  assert.equal(JSON.stringify(fresh.used), JSON.stringify([]), 'a new game clears the used history');
  const redrawn = cardTransition(project, moviePicker, fresh, 'draw-private', Date.now(), () => 0);
  assert.equal(redrawn.question.question, 'Gladiator (2000)', 'after a new game the first title is drawable again');
}

// An empty list throws instead of drawing a blank.
{
  const empty = clipProject();
  empty.gameTools.find((t) => t.id === 'list-movies').config.cards = [];
  assert.throws(() => cardTransition(empty, empty.gameTools.find((t) => t.id === 'picker-movies'), freshCardState(), 'draw-private', Date.now(), () => 0), /saved card list/, 'a private draw from an empty list throws');
}

// A manual pick on a dashboard-only picker stays private too.
{
  const picked = cardTransition(project, moviePicker, freshCardState(), 'manual', Date.now(), () => 0, 'movies-042');
  assert.equal(picked.question.question, YIPPEE_MOVIE_TITLES[41], 'a manual pick on a dashboard-only picker picks the chosen title');
  assert.equal(picked.cleared, true, 'a manual pick on a dashboard-only picker leaves the card cleared');
  assert.equal(picked.frameDrawn, undefined, 'a manual pick on a dashboard-only picker never sets frameDrawn');
  assert.equal(cardPhase(project, moviePicker, picked), 'hidden', 'a manual pick on a dashboard-only picker is hidden from the overlay');
}

// Regression guard: a normal picker draw is unchanged — it shows.
{
  const wyrPicker = project.gameTools.find((t) => t.id === 'picker-wyr');
  const shown = cardTransition(project, wyrPicker, freshCardState(), 'draw', Date.now(), () => 0);
  assert.equal(shown.cleared, false, 'a normal picker draw still shows the card');
  assert.equal(shown.frameDrawn, true, 'a normal picker draw still sets frameDrawn');
  assert.equal(cardPhase(project, wyrPicker, shown), 'question', 'a normal picker draw still phases as a question');
}

// ---------- Part C: the heal seeds the three lists ----------
function yippeeProject() {
  return {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow',
    assets: [{ name: 'yippee-ki-yay-frame-with-scoreboards.jpg', storageKey: 'frame-asset', url: 'https://example.test/frame.jpg', type: 'image/jpeg' }],
    gameTools: [
      { id: 'wheel-1', type: 'wheel', name: 'Game Wheel', enabled: true, inToolbox: true, inOverlayBuild: true, config: { segments: ['TRIVIA', 'PICK FIVE', 'TV THEME SONGS', 'MOVIE CLIP', 'WOULD YOU RATHER', 'NAME THAT ARTIST'] } },
    ],
    controls: [],
  };
}
{
  const before = yippeeProject();
  const healed = healProjectDocument(before);
  assert.notEqual(healed, before, 'the heal files the three lists into a Yippee project that lacks them');
  const lists = healed.gameTools.filter((t) => t.type === 'card-list');
  assert.equal(lists.length, 3, 'exactly three card lists are seeded');
  const pickers = healed.gameTools.filter((t) => t.type === 'random-picker');
  assert.equal(pickers.length, 3, 'exactly three pickers are seeded');
  const byName = new Map(healed.gameTools.map((t) => [t.name, t]));
  for (const [listName, pickerName, titles] of [
    ['Movies (100)', 'Movie Clip', YIPPEE_MOVIE_TITLES],
    ['TV Theme Songs (100)', 'TV Theme Songs', YIPPEE_TV_THEME_SONGS],
    ['Name That Artist (100)', 'Name That Artist', YIPPEE_NAME_THAT_ARTIST_SONGS],
  ]) {
    const list = byName.get(listName);
    assert(list, `${listName} list is seeded`);
    assert.equal(list.config.cards.length, 100, `${listName} holds all 100 titles`);
    assert.equal(JSON.stringify(list.config.cards.map((c) => c.text)), JSON.stringify(titles), `${listName} holds Jessica's titles verbatim`);
    assert.equal(new Set(list.config.cards.map((c) => c.id)).size, 100, `${listName} card ids are unique`);
    const picker = byName.get(pickerName);
    assert(picker, `${pickerName} picker is seeded`);
    assert.equal(picker.config.listId, list.id, `${pickerName} picker points at its own list`);
    assert.equal(picker.config.source, 'cards', `${pickerName} picker draws from cards`);
    assert.equal(picker.config.dashboardOnly, true, `${pickerName} picker is dashboard-only`);
    assert.equal(picker.enabled, true, `${pickerName} picker is enabled`);
    assert.equal(picker.inOverlayBuild, true, `${pickerName} picker renders its dashboard panel`);
    assert.equal(picker.config.questionCard.backgroundKey, 'frame-asset', `${pickerName} picker is framed like every other picker`);
  }
  // The wheel is untouched: same six slots, same order, one wheel.
  const wheels = healed.gameTools.filter((t) => t.type === 'wheel');
  assert.equal(wheels.length, 1, 'the heal adds no wheel');
  assert.equal(JSON.stringify(wheels[0].config.segments), JSON.stringify(['TRIVIA', 'PICK FIVE', 'TV THEME SONGS', 'MOVIE CLIP', 'WOULD YOU RATHER', 'NAME THAT ARTIST']), 'the six wheel slots stay exactly as they are');
  // No sequence controls are minted for the lists: the draw control
  // is each picker's own dashboard panel, so nothing is added to
  // the host's remote. (The heal does mint the pre-existing
  // Background-only control — that belongs to another seed, not to
  // these lists; there is no Show Sound Board control anymore.)
  const listControl = healed.controls.find((c) => ['movie clip', 'tv theme songs', 'name that artist'].includes((c.label || '').toLowerCase()) || (c.toolIds || []).some((id) => pickers.some((p) => p.id === id)));
  assert.equal(listControl, undefined, 'the seed mints no dashboard buttons for the lists');
  // Idempotent: a second heal changes nothing.
  assert.equal(healProjectDocument(healed), healed, 'a second heal returns the same project reference');
  // A drifted list is repaired back to Jessica's locked titles.
  const drifted = JSON.parse(JSON.stringify(healed));
  drifted.gameTools.find((t) => t.name === 'Movies (100)').config.cards[0].text = 'Not a movie (2099)';
  const repaired = healProjectDocument(drifted);
  assert.equal(repaired.gameTools.find((t) => t.name === 'Movies (100)').config.cards[0].text, 'Gladiator (2000)', 'a drifted movie title is repaired back to Jessica’s list');
  assert.equal(healProjectDocument(repaired), repaired, 'the repaired project heals clean a second time');
  // The published snapshot is seeded too.
  const withSnapshot = { ...yippeeProject(), publishedSnapshot: yippeeProject() };
  const healedSnap = healProjectDocument(withSnapshot);
  assert.equal(healedSnap.publishedSnapshot.gameTools.filter((t) => t.type === 'card-list').length, 3, 'the published snapshot gets the three lists too');
  assert.equal(healedSnap.publishedSnapshot.gameTools.filter((t) => t.type === 'random-picker').length, 3, 'the published snapshot gets the three pickers too');
}
// A non-Yippee project is untouched.
{
  const other = { id: 'project-other', name: 'Something else', slug: 'other', kind: 'gameshow', assets: [], gameTools: [], controls: [] };
  assert.equal(healProjectDocument(other), other, 'a non-Yippee project is not seeded');
}

// ---------- Part E: a dashboard-only picker never stands on the overlay ----------
// Jessica, 2026-12-20: none of the lists should ever be visible to
// the audience, ever. The draw privacy in Part B keeps a drawn title
// off the overlay, but the standing layer rendered the picker's
// whole pool — all 100 titles — on both overlays from page load, so
// the players could see every answer before the first draw. Both
// overlay paths must refuse a dashboard-only picker outright: the
// draft overlay through standsOnOverlay, and the published overlay
// through its own activeTools map (it never calls standsOnOverlay).
// The guard sits before the standing branch emits its wrapper div,
// so no empty dark panel is left standing in the picker's place.
const standingSrc = fs.readFileSync('components/StandingToolFace.tsx', 'utf8');
assert(standingSrc.includes('if (tool.type === "random-picker") return tool.config?.dashboardOnly !== true && tool.config?.source !== "images" && tool.config?.triggerOnly !== true;'), 'standsOnOverlay refuses a dashboard-only random-picker — the draft overlay never stands it');
const publishedOverlaySrc = fs.readFileSync('app/published/[slug]/overlay/page.tsx', 'utf8');
assert(publishedOverlaySrc.includes('if(activeTool.type==="random-picker"&&(activeTool.config?.dashboardOnly===true||activeTool.config?.source==="images"||activeTool.config?.triggerOnly===true))return null;'), 'the published overlay returns null for a dashboard-only random-picker before its standing branch');
// An image-source picker never stands either (Jessica, 2026-12-20):
// the "W U Rather Draw" pill — an image-source picker has no text
// pool, so its standing face is only its bare title label on the
// overlay from page load. Both overlay paths refuse it outright,
// same as a dashboard-only picker.
assert(standingSrc.includes('tool.config?.source !== "images"'), 'standsOnOverlay refuses an image-source random-picker — the draft overlay never stands its bare title');
assert(publishedOverlaySrc.includes('activeTool.config?.source==="images"'), 'the published overlay returns null for an image-source random-picker before its standing branch');
// And the seeded Yippee pickers are exactly the dashboard-only kind
// this guard covers.
for (const pickerName of ['Movie Clip', 'TV Theme Songs', 'Name That Artist']) {
  const seeded = healProjectDocument(yippeeProject()).gameTools.find((t) => t.name === pickerName);
  assert.equal(seeded.config.dashboardOnly, true, `the seeded ${pickerName} picker is dashboard-only, so neither overlay stands it`);
}

// ---------- Part D: the dashboard panel ----------
function compileWyrChoosePopup() {
  const exports = {};
  const vm = require('node:vm');
  const ts = require('typescript');
  const code = ts.transpileModule(fs.readFileSync('components/WyrChoosePopup.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    require: (id) => {
      if (id === 'react') return React;
      if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
      if (id === '../lib/card-lists') return load('lib/card-lists.ts');
      if (id === '../lib/question-cards') return load('lib/question-cards.ts');
      // The chooser shows thumbnails through the same-origin asset
      // route (displayAssetUrl); the fixture assets carry plain urls,
      // so the stub returns the stored url exactly as the real helper
      // does for a non-projects/ key.
      if (id === '../lib/asset-store') return { displayAssetUrl: (asset) => asset.url };
      throw new Error('unstubbed import in WyrChoosePopup harness: ' + id);
    },
    console, setTimeout, clearTimeout, Date, Math,
  });
  return exports.default;
}
let wyrChoosePopup = null;
function compilePickerHostPanel() {
  const exports = {};
  const vm = require('node:vm');
  const ts = require('typescript');
  const code = ts.transpileModule(fs.readFileSync('components/PickerHostPanel.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    require: (id) => {
      if (id === 'react') return React;
      if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
      if (id === '../lib/card-lists') return load('lib/card-lists.ts');
      if (id === '../lib/question-cards') return load('lib/question-cards.ts');
      if (id === '../lib/project') return { YIPPEE_KI_YAY_PROJECT_ID: 'project-1794933069810' };
      if (id === './WyrChoosePopup') { if (!wyrChoosePopup) wyrChoosePopup = compileWyrChoosePopup(); return { default: wyrChoosePopup }; }
      throw new Error('unstubbed import in PickerHostPanel harness: ' + id);
    },
    crypto: require('node:crypto').webcrypto,
    console, setTimeout, clearTimeout, Date, Math,
  });
  return exports.default;
}
(async () => {
  const dom = new JSDOM('<!doctype html><html><body><main id="root"></main></body></html>', { url: 'https://example.test' });
  global.window = dom.window;
  global.document = dom.window.document;
  global.HTMLElement = dom.window.HTMLElement;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const PickerHostPanel = compilePickerHostPanel();
  async function render(element) {
    let container = document.getElementById('root');
    if (!container) {
      container = document.createElement('main');
      container.id = 'root';
      document.body.appendChild(container);
    }
    container.innerHTML = '';
    const root = createRoot(container);
    await React.act(async () => root.render(element));
    return { container, unmount: async () => { await React.act(async () => root.unmount()); container.remove(); } };
  }
  const drawn = cardTransition(project, moviePicker, freshCardState(), 'draw-private', Date.now(), () => 0);
  const { container, unmount } = await render(React.createElement(PickerHostPanel, { project, tool: moviePicker, state: drawn, onCommand: async () => {} }));
  const buttons = Array.from(container.querySelectorAll('button')).map((b) => b.textContent);
  assert(buttons.includes('Draw random title'), 'a dashboard-only picker shows a Draw random title button');
  assert(container.textContent.includes('Private current pick (dashboard only)'), 'a dashboard-only picker shows its private pick on the dashboard');
  assert(container.textContent.includes('Gladiator (2000)'), 'the private pick shows the drawn title');
  assert(container.textContent.includes('99 unused titles remain'), 'a dashboard-only picker counts remaining titles');
  await unmount();

  const wyrPicker = project.gameTools.find((t) => t.id === 'picker-wyr');
  const { container: c2, unmount: u2 } = await render(React.createElement(PickerHostPanel, { project, tool: wyrPicker, state: freshCardState(), onCommand: async () => {} }));
  const buttons2 = Array.from(c2.querySelectorAll('button')).map((b) => b.textContent);
  assert(buttons2.includes('Draw random card'), 'a normal picker still shows its Draw random card button');
  await u2();

  // The Would You Rather chooser (Jessica, 2026-12-20): a Yippee
  // image picker gets a "Choose Would You Rather" button that opens
  // a pop-up with the picture library, instead of the text-only
  // manual list. Picking a picture stages it (the 'stage' action)
  // and closes the pop-up.
  const imageProject = {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow',
    assets: [
      { name: 'wyr-a.png', storageKey: 'wyr-a.png', type: 'image/png', url: 'https://example.test/wyr-a.png' },
      { name: 'wyr-b.png', storageKey: 'wyr-b.png', type: 'image/png', url: 'https://example.test/wyr-b.png' },
    ],
    assetPools: [{ id: 'pool-wyr-images', name: 'WYR images', assetKeys: ['wyr-a.png', 'wyr-b.png'] }],
    gameTools: [{ id: 'picker-wyr-images', type: 'random-picker', name: 'Would You Rather', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'images', assetPoolId: 'pool-wyr-images' } }],
    controls: [],
  };
  const imagePicker = imageProject.gameTools[0];
  const stagedCalls = [];
  const { container: c3, unmount: u3 } = await render(React.createElement(PickerHostPanel, { project: imageProject, tool: imagePicker, state: freshCardState(), onCommand: async (id, action, text) => { stagedCalls.push([id, action, text]); } }));
  const buttons3 = Array.from(c3.querySelectorAll('button')).map((b) => b.textContent);
  assert(buttons3.includes('Choose Would You Rather'), 'a Yippee image picker shows a Choose Would You Rather button');
  assert(!buttons3.some((b) => b.includes('Pick one yourself')), 'a Yippee image picker replaces the text-only manual list with the chooser');
  const chooserButton = Array.from(c3.querySelectorAll('button')).find((b) => b.textContent === 'Choose Would You Rather');
  await React.act(async () => { chooserButton.click(); });
  assert(c3.querySelector('[role="dialog"]'), 'pressing the chooser button opens the pop-up');
  assert(c3.textContent.includes('wyr-a.png') && c3.textContent.includes('wyr-b.png'), 'the pop-up shows the WYR picture library');
  const pickButton = Array.from(c3.querySelectorAll('button')).find((b) => b.textContent.includes('wyr-a.png'));
  await React.act(async () => { pickButton.click(); });
  assert.deepEqual(stagedCalls, [['picker-wyr-images', 'stage', 'wyr-a.png']], 'picking a picture stages it as the current WYR');
  assert(!c3.querySelector('[role="dialog"]'), 'picking a picture closes the pop-up');
  await u3();
  console.log('clip-list-draws: all assertions passed');
})().catch((error) => { console.error(error); process.exit(1); });
