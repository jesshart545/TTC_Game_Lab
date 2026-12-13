const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { JSDOM } = require(process.env.TTC_DOM_TEST_MODULE || 'jsdom');
const React = require('react');
const load = require('./load.cjs');

// Game Night builder + Set the Stage (Jessica, 2026-11-15; stage 0
// stripped 2026-12-12/13 to her ruling: the Imagine and Create page
// holds ONLY the title, the idea, and Jewel's conversation). A
// multiplayer project no longer opens the old shared workshop in
// either area. Each area does its ONE job. Stage 0 (Imagine &
// Create) is the two inputs and Jewel — the title and the theme in
// the shared YourShow block, then her conversation — and nothing
// else: no wand-scene doorway, no workbench, no seven-games shelf,
// no library door, no in-page library. Stage 1 (Set the Stage) is
// see it, test it, publish it, share it: Jewel's panel FIRST, then
// the game pictured (the exhibit framing), a real test door,
// publish + the share panel in one place — with NONE of the
// livestream staging. And NO liberty text banner stands in either
// area: creative freedom is SHOWN (Jewel present, able to change
// anything), never written — the statement in words was never
// authorized, and the banner is gone from the Gameshow and Talk
// frames too. NO game-plan form, NO progress machinery, NO
// Gameshow gallery or Creation Tools, and NO dashboard/overlay
// language anywhere. Other kinds keep the old surfaces untouched.

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://example.test' });
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLElement.prototype.scrollIntoView = function () {};
const { createRoot } = require('react-dom/client');

function component(file, dependencies = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX }
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    require: id => {
      if (dependencies[id]) return dependencies[id];
      if (id === 'react' || id === 'react/jsx-runtime') return require(id);
      if (id.endsWith('.css')) return {};
      if (id.includes('/lib/')) return load('lib/' + path.basename(id) + '.ts');
      return { default: () => null };
    },
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    navigator: dom.window.navigator,
    crypto: require('node:crypto').webcrypto,
    requestAnimationFrame: fn => fn(),
    setTimeout,
    clearTimeout,
    console,
    process: { env: {} }
  });
  return exports;
}

// ---------------------------------------------------------------------------
// 1. Page wiring: the two Game Night views exist, the old workshop
//    stands down wholesale inside them, and Jewel's panel there is
//    the strip-free game-night clone. Other kinds' surfaces survive
//    verbatim (their own tests pin them; these pins prove the
//    multiplayer carve-out did not move them).
// ---------------------------------------------------------------------------
const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
assert(page.includes('const gameNightCreateView = project.kind === "multiplayer" && workflowStep === 0;'), 'the page computes the Game Night Imagine & Create view');
assert(page.includes('const gameNightSetView = project.kind === "multiplayer" && workflowStep === 1;'), 'the page computes the Game Night Set the Stage view');
assert(page.includes('{!gameNightViews && <>\n      {!lightCreateFrame && !stageReviewView && <div className="workshop-flow-heading">'), 'the old flow content (heading, entry guide nav, game-plan form, publish machinery) stands down in the Game Night views');
assert(page.includes('{!gameNightViews && <div data-workshop-section='), 'the whole workspace grid (livestream preview, Build Space, assets panel) stands down in the Game Night views');
assert(!page.includes('workshop-help'), 'the six-article Guide is gone entirely — Jewel carries the guidance in conversation (Jessica, 2026-12-12)');
assert(page.includes('const gameNightJewelPanel = cloneElement(jewelPanelElement, { stageReview: true, gameNight: true });'), 'Jewel\'s panel in the Game Night views is her shared panel cloned strip-free with game-night words');
assert(page.includes('<GameNightStage') && page.includes('<GameNightSetStage'), 'both Game Night stages render from the page');
assert(page.includes('jewelPanel={gameNightJewelPanel}'), 'the Game Night stages receive the cloned panel');
assert(page.includes('{workflowStep===1 && !stageReviewView && <BuildSpace'), 'Build Space still stands for the kinds that keep it (kind-unset projects)');
assert(!page.includes('key="game-plan"'), 'the game-plan form is retired for every kind (Jessica, 2026-12-12)');
console.log('PASS: page wiring — Game Night views carved out, old workshop stands down inside them only.');

// ---------------------------------------------------------------------------
// 2. The panel's game-night words: stage-1 help/asks/placeholder
//    speak game night only when the flag is set.
// ---------------------------------------------------------------------------
const panel = fs.readFileSync('components/WorkshopAiPanel.tsx', 'utf8');
assert(panel.includes('gameNight?: boolean;'), 'the panel accepts the game-night flag');
assert(panel.includes('gameNight?"Describe the change in your own words. I can add questions, cards and words to your game'), 'the stage-1 help line has a game-night wording with no overlay/dashboard language');
assert(panel.includes('["Publish my game","Publish my game and give me its play link and QR code so I can share it with my friends."]'), 'the stage-1 example asks include publishing the game');
console.log('PASS: Jewel\'s panel speaks game night in the Game Night views.');

// ---------------------------------------------------------------------------
// 2b. No liberty text banner in either Game Night view: the
//     statement in words was never authorized — creative freedom
//     is shown (Jewel present, pictured examples, pieces that open
//     into editing), never written.
// ---------------------------------------------------------------------------
for (const viewFile of ['components/GameNightStage.tsx', 'components/GameNightSetStage.tsx']) {
  const viewSource = fs.readFileSync(viewFile, 'utf8');
  assert(!viewSource.includes('CREATIVE_LIBERTY_TEXT'), `${viewFile} never renders the liberty text banner`);
  assert(!viewSource.includes('Your creative liberty'), `${viewFile} carries no liberty banner heading`);
}
console.log('PASS: neither Game Night view carries the liberty text banner.');

// ---------------------------------------------------------------------------
// 2c. The banner is gone from the Gameshow and Talk frames entirely
//     (Jessica, 2026-12-12/13: the Imagine and Create page holds
//     ONLY the title, the idea, and Jewel's conversation — the ruling
//     settles the banner's authorization question: the banner goes).
//     The banner JSX survives only in the legacy workshops, which
//     the page never mounts for a multiplayer project: the page
//     mounts the Gameshow frame only for gameshow projects and the
//     Talk frame only for talk projects.
// ---------------------------------------------------------------------------
assert(page.includes('{workflowStep === 0 && project.kind === "gameshow" && (\n        <GameshowStage'), 'the page mounts the Gameshow stage only for gameshow projects');
assert(page.includes('{workflowStep === 0 && project.kind === "talk" && (\n        <TalkshowStage'), 'the page mounts the Talk stage only for talk projects');
for (const frameFile of ['components/GameshowStage.tsx', 'components/TalkshowStage.tsx']) {
  const frameSource = fs.readFileSync(frameFile, 'utf8');
  assert(!frameSource.includes('className="gsw-liberty"'), `${frameFile} carries no liberty banner block anymore`);
  assert(!frameSource.includes('Your creative liberty'), `${frameFile} carries no liberty banner heading anymore`);
}
assert(!fs.readFileSync('components/GameshowStage.tsx', 'utf8').includes('CREATIVE_LIBERTY_TEXT'), 'the Gameshow frame renders no liberty text anymore');
assert(!fs.readFileSync('components/TalkshowStage.tsx', 'utf8').includes('TALK_CREATIVITY_BANNER'), 'the Talk frame renders no liberty text anymore');
for (const workshopFile of ['components/GameshowWorkshop.tsx', 'components/TalkshowWorkshop.tsx']) {
  const workshopSource = fs.readFileSync(workshopFile, 'utf8');
  assert(workshopSource.includes('Your creative liberty'), `${workshopFile} still carries the banner on its own legacy surface`);
}
console.log('PASS: the liberty banner is gone from both Imagine and Create frames; only the legacy workshops still carry it, never mounted for multiplayer.');

// ---------------------------------------------------------------------------
// 3. Rendered stage 0 — a template project (Perfect Match, the
//    owner's own walkthrough project shape). The area's one job is
//    now the two inputs and Jewel: the shared YourShow block (title
//    + theme) first, then her conversation — and nothing else. No
//    workbench, no seven-games shelf, no library door, no in-page
//    library, no wand-scene doorway, no exhibit pitch, no liberty
//    text. Customizing the game happens by talking to Jewel; what
//    she builds lands in the Library drawer (top bar).
// ---------------------------------------------------------------------------
const { createProject } = load('lib/project.ts');
const { GAME_NIGHT_TEMPLATES, getGameNightTemplate, applyGameNightTemplate } = load('lib/game-night-templates.ts');
const { pickGame } = load('lib/game-room.ts');

function projectFromTemplate(template) {
  const project = createProject('');
  applyGameNightTemplate(project, template);
  return project;
}

const GameViewModule = component('components/GameNightGameView.tsx');
const YourShowModule = component('components/YourShow.tsx');
const GameNightStage = component('components/GameNightStage.tsx', {
  './YourShow': YourShowModule,
}).default;
const GameNightSetStage = component('components/GameNightSetStage.tsx', {
  './GameNightGameView': GameViewModule,
  './GameNightShare': { default: () => React.createElement('div', null, 'GAME-NIGHT-SHARE') },
  './JewelAvatar': { default: () => React.createElement('span', null, 'JEWEL') }
}).default;

const doors = {
  openListEditor: () => {}, openBoardDesigner: () => {}, openMediaEditor: () => {},
  upload: () => {}, deleteAsset: () => {}
};
const panelStub = React.createElement('div', null, 'JEWEL-PANEL');

async function render(element) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  await React.act(async () => root.render(element));
  return host;
}

(async () => {
  const pmTemplate = getGameNightTemplate('game-night-perfect-match');
  const pm = projectFromTemplate(pmTemplate);
  assert.equal(pickGame(pm).gameType, 'perfect-match', 'the fixture resolves to Perfect Match through the real pickGame');
  const promptTool = pm.gameTools.find(t => t.type === 'card-list' && t.name.toLowerCase().includes('prompt'));
  const firstPrompt = promptTool.config.cards[0].text;
  const answerTool = pm.gameTools.find(t => t.type === 'card-list' && t.name.toLowerCase().includes('answer'));
  const firstAnswer = answerTool.config.cards[0].text;

  const stage0 = await render(React.createElement(GameNightStage, {
    project: pm, jewelPanel: panelStub, onEnterJewel: () => {}, onAskJewel: () => {}, doors, onSaveProject: () => {}
  }));
  const text0 = stage0.textContent;
  const inputs0 = [...stage0.querySelectorAll('input')];
  assert.equal(inputs0.length, 2, 'stage 0 carries exactly the two inputs — title and theme, nothing else to type in');
  assert(text0.includes('Title of your show'), 'stage 0 shows the title input, labelled');
  assert(text0.includes('Theme, vibe, or subject'), 'stage 0 shows the idea/theme input, labelled');
  assert(text0.includes('JEWEL-PANEL'), 'stage 0 carries Jewel\u2019s conversation');
  assert(text0.indexOf('Title of your show') < text0.indexOf('JEWEL-PANEL'), 'the two inputs stand first, then her conversation');
  assert(!text0.includes('Perfect Match'), 'stage 0 names no game — the game itself is not pictured here anymore');
  assert(!text0.includes(firstPrompt), 'stage 0 shows no prompt card — the pieces live in the library, reached through Jewel');
  assert(!text0.includes(firstAnswer), 'stage 0 shows no answer card either');
  assert(!text0.includes('in the card editor'), 'no editor doors stand on stage 0 — editing goes through Jewel');
  assert(!text0.includes('Your library & uploads'), 'stage 0 carries no gold library door — the top bar opens the library');
  assert(!text0.includes('Your library — everything in this project'), 'no in-page library stands on stage 0');
  assert(!text0.includes('WAND-SCENE'), 'no wand-scene doorway stands on stage 0 — her panel stands open');
  assert(!text0.includes(pmTemplate.description), 'no exhibit pitch in stage 0 — the game\'s description is Set the Stage material');
  assert(!text0.includes('this site exists to accommodate your creativity'), 'no liberty statement in words anywhere in stage 0 — creative freedom is shown, not written');
  for (const banned of ['Dashboard', 'dashboard', 'overlay', 'Overlay', 'Your progress', 'Go there', 'Your game plan', 'template gallery', 'Creation Tools', 'Your creative liberty', 'Preview', 'preview', 'Exhibit', 'exhibit']) {
    assert(!text0.includes(banned), `stage 0 never says "${banned}"`);
  }
  assert(!stage0.querySelector('form'), 'stage 0 has no form');
  assert(!stage0.querySelector('textarea'), 'stage 0 has no text area — the two inputs are the only fields');
  assert(!stage0.querySelector('.jewel-progress'), 'no progress machinery stands on the page');
  console.log('PASS: stage 0 renders its one job — the two inputs, then Jewel\u2019s conversation, nothing else.');

  // A from-scratch project: the same two inputs and Jewel — no
  // pictured shelf of the seven games anymore.
  const empty = createProject('');
  empty.kind = 'multiplayer';
  const shelf = await render(React.createElement(GameNightStage, {
    project: empty, jewelPanel: panelStub, onEnterJewel: () => {}, onAskJewel: () => {}, doors, onSaveProject: () => {}
  }));
  const shelfText = shelf.textContent;
  const shelfInputs = [...shelf.querySelectorAll('input')];
  assert.equal(shelfInputs.length, 2, 'an empty project still carries exactly the two inputs');
  assert(shelfText.includes('Title of your show') && shelfText.includes('Theme, vibe, or subject'), 'an empty project shows the title + idea inputs');
  assert(shelfText.includes('JEWEL-PANEL'), 'an empty project still carries Jewel\u2019s conversation');
  assert(!shelfText.includes('Games you can build'), 'an empty project shows no pictured game shelf anymore');
  for (const template of GAME_NIGHT_TEMPLATES) assert(!shelfText.includes(template.name), `the shelf no longer names ${template.name}`);
  assert(!shelf.querySelector('form') && !shelf.querySelector('textarea'), 'no form on the empty stage either');
  assert(!shelfText.includes('Your library — everything in this project'), 'the library does not stand on the empty stage either');
  assert(!shelfText.includes('WAND-SCENE'), 'no wand-scene doorway on the empty stage either');
  assert(!shelfText.includes('this site exists to accommodate your creativity'), 'no liberty statement in words on the empty stage either');
  console.log('PASS: stage 0 with no game yet shows the two inputs and Jewel — no shelf, not a form.');

  // -------------------------------------------------------------------------
  // 4. Rendered Set the Stage — Jewel first, then the game pictured
  //    (exhibit framing), honest test door, publish + share in one
  //    place, no livestream staging, no liberty text.
  // -------------------------------------------------------------------------
  const setUnpublished = await render(React.createElement(GameNightSetStage, {
    project: pm, jewelPanel: panelStub, doors, onPublish: () => {}, publishing: false, publishOutcome: null
  }));
  const setText = setUnpublished.textContent;
  assert(setText.includes('Perfect Match'), 'Set the Stage shows the game itself');
  assert(setText.includes(firstPrompt), 'Set the Stage shows the game\'s pieces, in the exhibit framing');
  assert(setText.includes(pmTemplate.description), 'the exhibit framing carries the game\'s description — seeing the game is this area\'s job');
  assert(setText.indexOf(firstPrompt) < setText.indexOf(`Open “${promptTool.name}” in the card editor`), 'the exhibit framing: the editor door trails quietly below the pieces here');
  assert(setText.includes('Test your game'), 'Set the Stage carries the test door');
  assert(setText.includes('Testing opens once your game is published'), 'an unpublished game gets the honest line — publishing first, no fake test');
  assert(setText.includes('Everything checks out'), 'readiness speaks in plain words');
  assert(setText.includes('Publish your game'), 'the real Publish action stands in the open');
  assert(!setText.includes('GAME-NIGHT-SHARE'), 'no share panel before publishing');
  for (const banned of ['Dashboard', 'dashboard', 'overlay', 'Overlay', 'Rehearse', 'background picker', 'Choose your starting background', 'Your creative liberty']) {
    assert(!setText.includes(banned), `Set the Stage never says "${banned}"`);
  }
  assert(!setText.includes('this site exists to accommodate your creativity'), 'no liberty statement in words in Set the Stage either');
  assert(setText.indexOf('JEWEL-PANEL') < setText.indexOf('Perfect Match'), 'Jewel stands FIRST in Set the Stage — before the game, not hidden below it');
  assert(setText.indexOf('Perfect Match') < setText.indexOf('Test your game'), 'the game stands before the test door');
  assert(setText.indexOf('Test your game') < setText.indexOf('Publish & share'), 'the test door stands before publish & share');
  console.log('PASS: Set the Stage (unpublished) — Jewel first, then game, honest test line, publish; no staging, no liberty text.');

  const pmPublished = { ...pm, publishedSnapshot: { ...pm } };
  const setPublished = await render(React.createElement(GameNightSetStage, {
    project: pmPublished, jewelPanel: panelStub, doors, onPublish: () => {}, publishing: false, publishOutcome: null
  }));
  const pubText = setPublished.textContent;
  const testButton = [...setPublished.querySelectorAll('button')].find(b => b.textContent.includes('Test your game'));
  assert(testButton, 'a published game gets the real Test door button');
  assert(pubText.includes('GAME-NIGHT-SHARE'), 'once published, the share panel (play link + QR) stands front and center');
  assert(pubText.includes('Publish latest changes'), 're-publishing stays the same single action');
  assert(pubText.indexOf('JEWEL-PANEL') < pubText.indexOf('GAME-NIGHT-SHARE'), 'Jewel stands before the share panel here too — she is never at the bottom');
  console.log('PASS: Set the Stage (published) — real test door and the share panel in the open.');

  console.log('ALL GAME NIGHT BUILDER CHECKS PASSED');
})().catch(error => { console.error(error); process.exit(1); });
