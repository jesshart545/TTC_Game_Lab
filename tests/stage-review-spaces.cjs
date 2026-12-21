const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');

// Set the Stage — review spaces (Jessica, 2026-11-04). For gameshow
// and talk at workflowStep 1 the page shows ONLY Jewel's conversation
// at the top and, immediately past her, the overlay and dashboard
// reviews sharing ONE spot on a toggle: the overlay review is the
// published overlay's own draft node, the dashboard review's buttons
// fire through the published runtime (including while the Overlay
// side is toggled away), adding/staging/wiring happen through Jewel,
// items drag across the reviews, and the page progress strip does
// not render. Radio joined the review spaces with its own build
// (2026-11-24); multiplayer has its own Game Night stage, and
// kind-unset projects keep BuildSpace.
// Existing projects — including legacy-shaped ones saved by older
// code — must open here with every piece of generated media intact,
// and a save round-trip must not drop fields the surface doesn't
// know about.

// ---------- Source contracts ----------
const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
const panel = fs.readFileSync('components/WorkshopAiPanel.tsx', 'utf8');
const review = fs.readFileSync('components/StageReview.tsx', 'utf8');
const route = fs.readFileSync('app/api/jewel/route.ts', 'utf8');

assert(page.includes('const stageReviewView = workflowStep === 1 && (project.kind === "gameshow" || project.kind === "talk" || project.kind === "radio")'),
  'the stage-review view is scoped to gameshow + talk + radio at workflowStep 1');
assert(page.includes('{workflowStep===1 && stageReviewView && <StageReview'), 'the review surface renders for gameshow/talk/radio at stage 1');
assert(page.includes('{workflowStep===1 && !stageReviewView && <BuildSpace'), 'BuildSpace still serves stage 1 for the kinds outside the review spaces (kind-unset projects)');
assert(page.includes('{!stageReviewView && workflowStep !== 0 && <WorkshopAssetsPanel'), 'the workshop shelf leaves the stage-review page — and it leaves Imagine and Create too (Jessica, 2026-12-12/13: the Library drawer is the assets view on Create)');
assert(!page.includes('workshop-help'), 'the six-article Guide is gone entirely — Jewel carries the guidance in conversation (Jessica, 2026-12-12)');
assert(page.includes('entryGuide={talkCreateView || gameshowCreateView || radioCreateView || stageReviewView ? undefined :'), 'the entry guide leaves the stage-review views (and the radio create view)');
assert(page.includes('{!lightCreateFrame && !stageReviewView && <div className="workshop-flow-heading">'), 'the flow heading leaves the stage-review page — nothing pushes the surface down');
assert(page.includes('bare={lightCreateFrame || stageReviewView}'), 'the stage nav renders bare (stage buttons only) in the review view — no explanatory note stacked above the surface');
assert(page.includes('{!stageReviewView && workflowStep !== 0 && mediaPlayback &&'), 'the video-trim notice leaves the stage-review page — and Imagine and Create too');
assert(page.includes('{!stageReviewView && workflowStep !== 0 && Boolean(project.pendingVideos?.length)'), 'pending-video blocks cannot sit above the review surface — or on Imagine and Create');
assert(page.includes('{!stageReviewView && workflowStep === 1 && backgroundDestinationKey&&'), 'the background-destination editor leaves the stage-review page — and it only ever renders in Set the Stage, never in Create (Jessica, 2026-12-12)');
assert(!page.includes('onEnterJewel={enterJewelFromScene} onAskJewel'), 'the page no longer hands the review surface a deck-shelf ask — deck staging goes through Jewel\'s conversation');
assert(page.includes('stageReview={stageReviewView}'), 'the page passes the review flag to Jewel\'s panel');
assert(page.includes('<StageReview onOpenLibrary={() => setLibraryDrawerOpen(true)} ccssEntitled={ccssEntitled} jewelPanel={jewelPanelElement} onEnterJewel={enterJewelFromScene}'), 'the review surface gets the one Jewel panel and the wand-scene entry');
assert(page.includes('overlay={draftOverlay} onTrigger={trigger}'), 'the review receives the same draft overlay node and trigger the preview uses');

assert(panel.includes('const stripWithheld = talkCreateView || gameshowCreateView || radioCreateView || stageReview;'), 'the progress strip is withheld in the review spaces as in talk create (and now gameshow create and radio create)');
assert(panel.includes('{!stripWithheld && (()=>{const stageState=workflow.stages[workflowStep];'), 'the strip renders only when not withheld');
assert(panel.includes('hidden={workflowStep===1&&!buildAiOpen&&!stageReview}'), 'in the review spaces Jewel\'s panel is never hidden behind Ask Jewel');
assert(panel.includes('workflowStep===1&&!stageReview&&<button type="button" className="outline-btn"'), 'the Back to Set the Stage button belongs to the old Build Space page, not the review');

// The review surface itself: exactly the three things.
assert(review.includes('<JewelWandScene onEnter={onEnterJewel} />') && review.includes('{jewelPanel}'), 'the conversation begins through the wand scene, the stage-0 way');
assert(review.includes('aria-label="Overlay review"') && review.includes('<BuildOverlayPreview>') && review.includes('{overlay}'), 'the overlay review renders the draft overlay node inside the published preview frame');
assert(review.includes('aria-label="Dashboard review"'), 'the dashboard review is present');
assert(review.includes('onTrigger(c)'), 'pressing a dashboard review button fires it through the page runtime');
assert(review.includes('Reset game') && review.includes('onResetGame()'), 'Reset game stays on the dashboard as the approved fixed control');
assert(!review.includes('DashboardActionPicker') && !review.includes('DashboardSequenceEditor'), 'no manual wiring editors on this page — wiring is Jewel\'s job');
assert(!review.includes('sr-inspector') && !review.includes('Selected item settings') && !review.includes('sr-editbtn'), 'no inspector or editor panels on this page — selecting an item opens nothing; editing goes through Jewel');
assert(!review.includes('QuestionCardEditor') && !review.includes('GameToolEditor') && !review.includes('FontPicker') && !review.includes('CountdownDuration') && !review.includes('YouTubePlacementEditor'), 'no in-place editor components are mounted on the staging page (they live on in their own surfaces)');
assert(review.includes('setSelection({ kind: "control", id: c.id });'), 'firing a dashboard button points the overlay review at its result — its drag frame waits on the Overlay side');
assert(review.includes('from "./DashboardRemote"') && review.includes('<RemoteTopBar name={project.name} />'), 'the dashboard review wears the shared remote chrome (components/DashboardRemote), not a review-only copy');
assert(review.includes('className="dash-remote"'), 'the dashboard review is framed as the remote body — the dashboard reads as a remote control for the overlay');
assert(review.includes('stage-review.css'), 'the surface carries its own stylesheet');

// Drag and drop lives here: drag boxes persist through the placement
// model; dashboard drags reorder through the shared helper.
assert(review.includes('movePlacement') && review.includes('resizePlacement') && review.includes('normalizePlacement'), 'overlay drags go through the placement model');
assert(review.includes('edits: { ...a.edits, placement }'), 'an asset drag persists to edits.placement');
assert(review.includes('config: { ...') && review.includes('placement }'), 'a tool drag persists to config.placement');
assert(review.includes('overlayResult: { ...(control.overlayResult || defaultOverlayResult), ...placement }'), 'a control-result drag persists to overlayResult');
assert(review.includes('reorderVisibleControls'), 'dashboard drag-reorder writes through the shared helper');
assert(review.includes('Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6'), 'a movement threshold keeps drag and click-to-fire apart');
assert(review.includes('suppressClick'), 'a completed drag never also fires the button');

// Card tools: the drag must write the placement the card renderer
// actually reads. FittedCard positions a card from its DESIGN
// geometry (config.questionCard / config.answerCard), never from
// config.placement or a control's overlayResult — a drag that wrote
// only those two moved the generic preview in-session and snapped
// back on reload (and the "card" vanished with the preview). The
// review now frames a card control at its design placement, writes
// the design on commit, and the appearance preview renders the real
// FittedCard for card tools.
assert(review.includes('cardDesignPlacement') && review.includes('withCardDesignPlacement') && review.includes('isCardTool'), 'the review drags card tools by their design placement and writes the design on commit');
const runtimeLayers = fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8');
assert(runtimeLayers.includes('isCardTool(tool)') && runtimeLayers.includes('<FittedCard'), 'the appearance preview renders the real fitted card for card tools, not the generic overlayResult run');

// Ghost copy after a drag (live-found, 2026-11-04): a fired
// control's run and the selected control's appearance preview both
// rendered the item; the preview followed a drag commit to the new
// position while the run stayed where it was fired — two copies,
// one stranded at the original position until reload. Two halves
// fix it: the preview stands down while the control's own run is
// live (the run IS the appearance), and draft runs render at
// their control's CURRENT overlayResult, so the one remaining
// copy sits at the committed position. The published overlay
// keeps the fire-time snapshot exactly.
assert(review.includes('liveControlIds'), 'the review surface knows which controls have a live run');
assert(review.includes('!liveControlIds?.includes(control.id)'), 'the appearance preview stands down while the selected control\'s own run is live');
assert(page.includes('liveControlIds={runtime.runs.map(r => r.control.id)}'), 'the page hands the review the live run ids from the same runtime that renders the overlay');
assert(runtimeLayers.includes('const shown=(run:Run):Run=>{ if(live)return run;'), 'draft runs resolve to their control\'s current record; live (published) runs keep the fire-time snapshot');
assert(runtimeLayers.includes('const displayRuns=runtime.runs.map(shown);'), 'tool, message, composition and asset runs all render through the current-control resolution in draft mode');

// ONE spot, on a toggle, FIRST on the page — the review area is
// the most prominent thing, and Jewel's conversation sits BELOW
// it (Jessica's clarification, 2026-11-04). The talk deck shelf
// is GONE from this page: staging deck moments happens through
// Jewel's conversation (her route context below keeps the deck),
// never through page furniture.
assert(review.indexOf('stage-review-spot') >= 0 && review.indexOf('stage-review-spot') < review.indexOf('stage-review-jewel'), 'the review spot comes first; Jewel\'s conversation sits below it');
assert(review.includes('ask Jewel below'), 'the dashboard header points down to Jewel, who sits below the review');
assert(!review.includes('ask Jewel above'), 'no copy still sends the creator up to Jewel — she moved below the review');
assert(review.includes('role="tablist"') && review.includes('setReviewSide("overlay")') && review.includes('setReviewSide("dashboard")'), 'one toggle switches the two reviews in the same spot');
assert(review.includes('reviewSide === "overlay" ? ('), 'only one review side renders at a time');
assert(review.includes('body.dataset.stageReview'), 'the surface flags the page while mounted so the global Ask Jewel launcher leaves');
assert(!review.includes('sr-deck') && !review.includes('Your deck') && !review.includes('Ask Jewel to stage this') && !review.includes('deckMomentStaged(project, slide)'), 'the talk deck shelf is removed from the staging page');
assert(!review.includes('sr-hint') && !review.includes('stage-review-main'), 'no trailing hint, no stacked second column — the spot is the spot');
const reviewCss = fs.readFileSync('components/stage-review.css', 'utf8');
assert(!reviewCss.includes('.sr-inspector') && !reviewCss.includes('.sr-editbtn'), 'the stylesheet carries no inspector or edit-button furniture either');
assert(reviewCss.includes('body[data-stage-review="true"] .ttc-support-root'), 'the stylesheet hides the global Ask Jewel launcher while this page is mounted');
assert(reviewCss.includes('.sr-review-toggle') && reviewCss.includes('.stage-review-spot'), 'the toggle and the one review spot carry their own styling');

// Jewel's stage-1 instruction: place, wire, move, rename, remove —
// and the talk deck rules, including never connecting the sign.
assert(route.includes('JEWEL_STAGE_REVIEW_ADDENDUM'), 'the route carries the stage-review instruction');
assert(route.includes('body.workspaceStage === "build" && (body.project?.kind === "gameshow" || body.project?.kind === "talk" || body.project?.kind === "radio")'), 'the instruction is scoped to gameshow/talk/radio at the build stage');
assert(route.includes('deckMoments'), 'Jewel\'s talk context lists the deck moments with staged flags');
assert(route.includes('NEVER connect the sign or backdrop asset as a button'), 'Jewel is told never to connect the sign/backdrop (it would strip the background)');
console.log('PASS: source contracts — review surface scope, one toggled review spot first with Jewel below, strip withheld, drag persistence paths, deck shelf removed, Jewel stage-1 instruction.');

// ---------- lib/stage-review behavior ----------
const { reorderVisibleControls, deckMomentStaged, deckSlideCreation } = load('lib/stage-review.ts');
{
  const a = { id: 'a' }, b = { id: 'b', sequenceOnly: true }, c = { id: 'c' }, d = { id: 'd' };
  const controls = [a, b, c, d];
  const out = reorderVisibleControls(controls, ['d', 'a', 'c']);
  assert.deepEqual(out.map(x => x.id), ['d', 'b', 'a', 'c'], 'visible buttons reorder; the sequenceOnly step keeps its slot');
  assert.equal(out[1], b, 'hidden controls keep their object identity — nothing rebuilt or stripped');
  assert.equal(out.length, 4, 'no control is created or dropped by a reorder');
}
{
  const project = {
    assets: [
      { name: 'Backdrop.png', storageKey: 'bg1', role: 'background', inProject: true },
      { name: 'Clip.mp4', storageKey: 'clip1', role: 'media', inProject: true },
    ],
    controls: [{ id: 'c1', action: 'asset.show.clip1' }],
    gameTools: [{ id: 'quiz1', type: 'question-card' }],
    compositions: [],
  };
  assert.equal(deckMomentStaged(project, { id: 's1', kind: 'backdrop', label: 'Backdrop', refKey: 'bg1' }), true, 'the current background backdrop is staged by definition');
  assert.equal(deckMomentStaged(project, { id: 's2', kind: 'sign', label: 'Sign', refKey: 'other' }), false, 'a sign that is not the background and has no control is not staged');
  assert.equal(deckMomentStaged(project, { id: 's3', kind: 'media', label: 'Clip', refKey: 'clip1' }), true, 'a media moment with a clicker is staged');
  assert.equal(deckMomentStaged(project, { id: 's4', kind: 'quiz', label: 'Quiz', refKey: 'quiz1' }), false, 'a quiz moment without a clicker is not staged');
  assert.equal(deckSlideCreation({ id: 's5', kind: 'sign', label: 'Sign', refKey: 'x' }), null, 'sign moments never map to a clicker creation');
  const quizCreation = deckSlideCreation({ id: 's6', kind: 'quiz', label: 'Q', refKey: 'quiz1' });
  assert(quizCreation && quizCreation.kind === 'tool' && quizCreation.id === 'quiz1' && quizCreation.name === 'Q', 'quiz moments map to their tool');
}
console.log('PASS: lib behavior — reorder preserves hidden controls; deck staged definition holds.');

// ---------- lib/question-cards: the card placement the renderer reads ----------
const { cardDesignPlacement, withCardDesignPlacement, isCardTool } = load('lib/question-cards.ts');
{
  const bare = { id: 'q1', type: 'question-card', config: {} };
  assert.deepEqual({ ...cardDesignPlacement(bare) }, { x: 17.5, y: 30, width: 65, height: 25 }, 'a card with no saved design sits at the renderer\'s own defaults');
  const designed = {
    id: 'q2', type: 'question-card',
    config: {
      placement: { x: 1, y: 2, width: 30, height: 30 },
      questionCard: { x: 10, y: 12, width: 50, height: 22, fontFamily: 'Georgia, serif', marginLeft: 5, marginTop: 6 },
      answerCard: { x: 10, y: 12, width: 50, height: 22, backgroundColor: '#123456' },
    },
  };
  assert.deepEqual({ ...cardDesignPlacement(designed) }, { x: 10, y: 12, width: 50, height: 22 }, 'the design placement wins over config.placement — it is what FittedCard reads');
  const moved = withCardDesignPlacement(designed, { x: 40, y: 44, width: 55, height: 26 });
  assert.deepEqual({ ...cardDesignPlacement(moved) }, { x: 40, y: 44, width: 55, height: 26 }, 'a drag commit lands in the design the renderer reads');
  assert.equal(moved.config.answerCard.x, 40, 'the answer design moves with the question design — one card, two faces');
  assert.equal(moved.config.questionCard.fontFamily, 'Georgia, serif', 'other design fields are preserved untouched');
  assert.equal(moved.config.answerCard.backgroundColor, '#123456', 'the answer design keeps its own look');
  assert.equal(moved.config.questionCard.marginLeft, 0, 'edge margins are zeroed so the dragged placement lands exactly (the card editor\'s own drag does the same)');
  assert.equal(isCardTool(designed), true, 'question-card is a card tool');
  assert.equal(isCardTool({ type: 'blank-card' }), true, 'blank-card is a card tool');
  assert.equal(isCardTool({ type: 'wheel' }), false, 'other tools keep the placement path they already had');
}
console.log('PASS: lib behavior — card design placement is the drag source and target for card tools.');

// ---------- jsdom: a LEGACY project through the new surface ----------
const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');

function freshDom() {
  const dom = new JSDOM('<!doctype html><html><body><main id="root"></main></body></html>', { url: 'https://example.test' });
  global.window = dom.window;
  global.document = dom.window.document;
  global.HTMLElement = dom.window.HTMLElement;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.HTMLElement.prototype.setPointerCapture = function () {};
  dom.window.HTMLElement.prototype.scrollIntoView = function () {};
  return dom;
}
function compile(file, deps = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    require: id => id === 'react' ? React
      : id === 'react/jsx-runtime' ? require(id)
      : deps[id]
      || (id.startsWith('../lib/') ? load('lib/' + path.basename(id) + '.ts')
        : id === './CompositionPlayer' ? { defaultOverlayResult: { x: 15, y: 20, width: 70, height: 60, layer: 20 } }
        : id === './RuntimeActionLayers' ? { ControlAppearancePreview: () => null }
        : id === './YouTubeHostPanel' ? { default: () => null, YouTubeLiveControls: () => null }
        : id === './BuildOverlayPreview' ? { default: ({ children }) => React.createElement('div', { className: 'bop' }, children) }
        : id === './JewelWandScene' ? { default: ({ onEnter }) => React.createElement('button', { className: 'wand-stub', onClick: onEnter }, 'wand') }
        : id.endsWith('.css') ? {}
        : { default: () => null }),
    crypto: require('node:crypto').webcrypto,
    window: global.window,
    console,
  });
  return exports;
}

// ---------- The remote chrome: glyphs are information ----------
const DashboardRemote = compile('components/DashboardRemote.tsx');
{
  const { controlGlyph } = DashboardRemote;
  const glyphProject = {
    assets: [
      { name: 'Clip.mp4', storageKey: 'clip', url: 'https://example.test/clip.mp4', type: 'video/mp4' },
      { name: 'Pic.png', storageKey: 'pic', url: 'https://example.test/pic.png', type: 'image/png' },
      { name: 'Song.mp3', storageKey: 'song', url: 'https://example.test/song.mp3', type: 'audio/mpeg' },
    ],
    gameTools: [{ id: 'yt', type: 'youtube', name: 'YouTube' }, { id: 'wheel', type: 'wheel', name: 'Wheel' }],
  };
  const glyph = action => controlGlyph(glyphProject, { action, toolIds: [] });
  assert.equal(glyph('sequence'), '▶▶', 'a sequence carries the run glyph');
  assert.equal(glyph('result.hide.winner'), '✕', 'a hide carries ✕');
  assert.equal(glyph('background.show.pic'), '▣', 'a background carries the frame glyph');
  assert.equal(glyph('composition.play.comp1'), '▶', 'a composition plays');
  assert.equal(glyph('asset.show.clip'), '▶', 'a video plays');
  assert.equal(glyph('asset.show.song'), '▶', 'an audio clip plays');
  assert.equal(glyph('asset.show.pic'), '▣', 'a picture carries the frame glyph');
  assert.equal(glyph('cards.toggle.q1'), '▤', 'a card toggle carries the card glyph');
  assert.equal(controlGlyph(glyphProject, { action: 'tool.yt', toolIds: ['yt'] }), '▶', 'the YouTube tool plays');
  assert.equal(glyph('alert.show'), '', 'no obvious glyph, no forced icon');
  assert.equal(glyph('effect.trigger'), '', 'the legacy effect control carries no invented glyph');
}
console.log('PASS: remote glyphs — obvious meanings only, always beside the label.');

// A project saved by OLD code: no workflowProgress, no talkDeck,
// default-era controls (including TRIGGER EFFECT, whose action the
// current runtime only flashes for), an unknown legacy field on the
// project and on a control, media in older shapes.
function legacyProject() {
  return {
    id: 'legacy-1', name: 'Legacy Show', kind: 'gameshow', status: 'Draft', updatedAt: 'long ago',
    legacyEra: { oldFlag: true, note: 'from the default-seeded era' },
    overlay: {},
    assets: [
      { name: 'Stage.png', storageKey: 'projects/legacy/stage.png', url: 'https://example.test/stage.png', type: 'image/png', role: 'background', inProject: true },
      { name: 'Winner.gif', storageKey: 'projects/legacy/winner.gif', url: 'https://example.test/winner.gif', type: 'image/gif', role: 'media', inProject: true, edits: { placement: { x: 10, y: 12, width: 30, height: 30 } } },
      { name: 'Theme.mp3', storageKey: 'projects/legacy/theme.mp3', url: 'https://example.test/theme.mp3', type: 'audio/mpeg', role: 'media', inProject: false },
    ],
    assetPools: [],
    compositions: [{ id: 'comp1', name: 'Winner Package', inProject: true, clips: [] }],
    gameTools: [
      { id: 'wheel1', type: 'wheel', name: 'Prize Wheel', enabled: true, inToolbox: true, inOverlayBuild: false, config: { segments: ['A', 'B'] } },
      { id: 'yt1', type: 'youtube', name: 'YouTube', enabled: true, inToolbox: false, inOverlayBuild: false, config: {} },
    ],
    controls: [
      { id: 'c-winner', label: 'SHOW WINNER', detail: 'Show winner result', action: 'asset.show.projects/legacy/winner.gif' },
      { id: 'c-alert', label: 'TEST ALERT', detail: 'Show test alert', action: 'alert.show' },
      { id: 'c-effect', label: 'TRIGGER EFFECT', detail: 'Trigger effect', action: 'effect.trigger', legacyButton: 'kept' },
      { id: 'c-comp', label: 'WINNER PACKAGE', detail: 'Play composition', action: 'composition.play.comp1', compositionId: 'comp1' },
      { id: 'c-hidden', label: 'HIDDEN STEP', detail: 'Sequence step', action: 'asset.show.projects/legacy/winner.gif', sequenceOnly: true },
    ],
    wheel: { segments: [], spinning: false, visible: false },
    gamePlan: {},
  };
}

(async () => {
  const dom = freshDom();
  const StageReview = compile('components/StageReview.tsx', { './DashboardRemote': DashboardRemote }).default;
  const project = legacyProject();
  const changes = [];
  const fired = [];
  const container = document.getElementById('root');
  const root = createRoot(container);
  const noop = () => {};
  // The harness plays the page's role: every save is fed back as the
  // new project prop, exactly as persist() does on the real page.
  const renderWith = p => root.render(React.createElement(StageReview, {
    jewelPanel: React.createElement('div', { className: 'jewel-stub' }, 'Jewel conversation'),
    onEnterJewel: noop,
    sequenceRunning: false, sequenceError: '', onStopSequence: noop, onResetGame: noop,
    cardStates: {}, onSelect: noop, focusControl: null,
    project: p, onChange: next => changes.push(next),
    overlay: React.createElement('div', { className: 'draft-overlay-stub' }, 'overlay'),
    onTrigger: control => fired.push(control),
    onWorkshop: noop,
    youtubeOpen: false, onOpenYoutube: noop, onCloseYoutube: noop,
    onYoutubeCommand: async () => null, youtubeState: null, youtubeFeedback: null,
    dashboardExtras: () => null, feedback: '',
  }));
  await React.act(async () => renderWith(project));

  // ONE review spot first, on its toggle, with Jewel's
  // conversation BELOW it: the Overlay side shows first; the
  // Dashboard side is one flip away, in the same spot — never both
  // at once, never stacked down the page.
  assert(container.querySelector('.wand-stub'), 'the wand doorway renders');
  assert(container.querySelector('.jewel-stub'), 'Jewel\'s conversation renders on the page');
  const spotEl = container.querySelector('.stage-review-spot');
  const jewelEl = container.querySelector('.stage-review-jewel');
  assert(spotEl && jewelEl && (spotEl.compareDocumentPosition(jewelEl) & 4), 'in the rendered page the review spot precedes Jewel\'s conversation — the review is the first, most prominent thing; Jewel sits below');
  const toggleButtons = [...container.querySelectorAll('.sr-review-toggle button')];
  assert.deepEqual(toggleButtons.map(b => b.textContent), ['Overlay', 'Dashboard'], 'the toggle offers exactly the two reviews');
  // The Overlay preview shows exactly what the audience will see:
  // no drag handles in the default preview, even with a placed
  // asset on the stage (Jessica, 2026-12-17).
  assert(!container.querySelector('.sr-dragbox') && !container.textContent.includes('drag to move'), 'the default Overlay preview carries no drag handles — a placed asset shows clean, exactly as the audience will see it');
  assert(container.querySelector('[aria-label="Overlay review"]'), 'the overlay review renders first in the spot');
  assert(!container.querySelector('[aria-label="Dashboard review"]'), 'the dashboard review does not render until toggled to — one spot, one side at a time');
  assert.equal(document.body.dataset.stageReview, 'true', 'the global Ask Jewel launcher is flagged off while this page is mounted');
  assert(!container.querySelector('.sr-deck') && !container.querySelector('.build-space') && !container.querySelector('.workshop-assets'), 'no deck shelf, no Build Space workbench, no workshop shelf');
  await React.act(async () => toggleButtons[1].click());
  assert(container.querySelector('[aria-label="Dashboard review"]'), 'the dashboard review renders in the same spot after the flip');
  assert(!container.querySelector('[aria-label="Overlay review"]'), 'the overlay review leaves the spot while the dashboard shows — dashboard presses below land on the shared runtime with the Overlay side toggled away');

  // Every legacy control stays on the dashboard — including TRIGGER
  // EFFECT — and the hidden sequence step stays hidden, as published.
  const labels = [...container.querySelectorAll('.sr-buttonwrap > button:first-child')].map(b => b.textContent);
  for (const label of ['SHOW WINNER', 'TEST ALERT', 'TRIGGER EFFECT', 'WINNER PACKAGE'])
    assert(labels.some(t => t.includes(label)), `legacy control ${label} is present on the dashboard review`);
  assert(!labels.some(t => t.includes('HIDDEN STEP')), 'sequenceOnly steps stay off the dashboard, exactly as published');

  // The dashboard review is framed as the remote it is (Jessica,
  // 2026-11-04): the shared remote body wraps the controls, its
  // top strip names the show, the zones are captioned, and every
  // legacy control sits inside the remote — the same chrome the
  // published host dashboard wears, so the rehearsal is the real
  // remote, not a picture of one.
  const remoteEl = container.querySelector('[aria-label="Dashboard review"] .dash-remote');
  assert(remoteEl, 'the dashboard review is framed as a remote control');
  assert(remoteEl.querySelector('.dash-remote-top')?.textContent.includes('Legacy Show'), 'the remote\'s top strip names the show it powers');
  assert([...remoteEl.querySelectorAll('.dash-zone-label')].some(el => el.textContent === 'Show controls'), 'the show controls are captioned as their own zone of the remote');
  assert([...remoteEl.querySelectorAll('.dash-zone-label')].some(el => el.textContent === 'Tool panels'), 'the tool panels are captioned as their own zone of the remote');
  assert.equal(remoteEl.querySelectorAll('.sr-buttonwrap > button:first-child').length, labels.length, 'every dashboard control sits inside the remote');
  const winnerKey = [...remoteEl.querySelectorAll('.sr-buttonwrap > button:first-child')].find(b => b.textContent.includes('SHOW WINNER'));
  assert.equal(winnerKey.querySelector('.dash-glyph')?.textContent, '▣', 'the picture key carries its frame glyph beside the label');
  assert(winnerKey.querySelector('.dash-key-text')?.textContent.includes('SHOW WINNER'), 'the label stays full text beside the glyph — never icon-only');
  const effectKey = [...remoteEl.querySelectorAll('.sr-buttonwrap > button:first-child')].find(b => b.textContent.includes('TRIGGER EFFECT'));
  assert(!effectKey.querySelector('.dash-glyph'), 'a control with no obvious glyph carries none — icons are information, not decoration');

  // A press fires — even the legacy no-handler control is handed to
  // the same runtime path, exactly as it behaves today.
  const effectButton = [...container.querySelectorAll('.sr-buttonwrap > button:first-child')].find(b => b.textContent.includes('TRIGGER EFFECT'));
  await React.act(async () => effectButton.click());
  assert(fired.some(c => c.id === 'c-effect'), 'TRIGGER EFFECT stays present and fires through the runtime like any control — not deleted, not "fixed"');
  // Firing a dashboard button points the review at its result: the
  // spot flips to the Overlay side, so the result is seen at once
  // (a draw used to sit live in state while the tester was still
  // looking at the Dashboard side — Jessica, 2026-12-17).
  assert(container.querySelector('[aria-label="Overlay review"]'), 'firing a dashboard button flips the review to the Overlay side, where its result shows');
  assert(!container.querySelector('[aria-label="Dashboard review"]'), 'the dashboard review leaves the spot when the flip happens');
  // The fired control is selected, and still no handle: the
  // preview is clean even for the selected control — its drag
  // frame waits in Arrange mode, never on the preview.
  assert(!container.querySelector('.sr-dragbox') && !container.textContent.includes('drag to move'), 'firing a dashboard button shows its result clean — the selected control carries no drag handle in the preview');
  const dashboardToggle = [...container.querySelectorAll('.sr-review-toggle button')].find(b => b.textContent === 'Dashboard');
  await React.act(async () => dashboardToggle.click());
  assert(container.querySelector('[aria-label="Dashboard review"]'), 'the dashboard review returns on its toggle');
  const winnerButton = [...container.querySelectorAll('.sr-buttonwrap > button:first-child')].find(b => b.textContent.includes('SHOW WINNER'));
  await React.act(async () => winnerButton.click());
  assert(fired.some(c => c.id === 'c-winner'), 'a wired legacy control fires');
  assert(container.querySelector('[aria-label="Overlay review"]'), 'firing flips to the Overlay side again');
  await React.act(async () => dashboardToggle.click());
  assert(container.querySelector('[aria-label="Dashboard review"]'), 'the dashboard review returns for the drag test');

  // Dashboard drag-to-reorder: stub the buttons' geometry, press the
  // first button, carry it past the third, release. The drag must
  // reorder (through onChange) and must NOT fire the button.
  const wraps = [...container.querySelectorAll('.sr-buttonwrap > button:first-child')];
  wraps.forEach((el, i) => { el.getBoundingClientRect = () => ({ left: 0, right: 300, top: i * 50, bottom: i * 50 + 40, width: 300, height: 40 }); });
  const firedBeforeDrag = fired.length, changesBeforeDrag = changes.length;
  const pointer = (type, y) => new dom.window.MouseEvent(type, { bubbles: true, clientX: 100, clientY: y });
  await React.act(async () => {
    wraps[0].dispatchEvent(pointer('pointerdown', 10));
    wraps[0].dispatchEvent(pointer('pointermove', 130));
    wraps[0].dispatchEvent(pointer('pointerup', 130));
    wraps[0].dispatchEvent(pointer('click', 130));
  });
  assert.equal(fired.length, firedBeforeDrag, 'a completed drag does not also fire the button');
  assert(changes.length > changesBeforeDrag, 'the drag saves a new order');
  const reordered = changes[changes.length - 1];
  assert.deepEqual(reordered.controls.map(c => c.id), ['c-alert', 'c-effect', 'c-winner', 'c-comp', 'c-hidden'],
    'the dragged button lands in its new slot; the hidden sequence step keeps its place at the end');
  await React.act(async () => renderWith(reordered));

  // Flip back to the Overlay side for the drag round-trip. The
  // preview is clean by default, so the round-trip enters Arrange
  // mode first — the staging editor — where the drag frames live.
  const overlayToggle = [...container.querySelectorAll('.sr-review-toggle button')].find(b => b.textContent === 'Overlay');
  await React.act(async () => overlayToggle.click());
  assert(container.querySelector('[aria-label="Overlay review"]'), 'the overlay review returns to the same spot');
  assert(!container.querySelector('.sr-dragbox'), 'the preview is still clean after the flip back — no drag frames until Arrange mode');
  const arrangeButton = [...container.querySelectorAll('.sr-review-head button')].find(b => b.textContent === 'Arrange positions');
  assert(arrangeButton, 'the Overlay review offers Arrange positions');
  await React.act(async () => arrangeButton.click());
  assert.equal(arrangeButton.textContent, 'Done arranging', 'entering Arrange mode offers the way back to the clean preview');
  assert([...container.querySelectorAll('.sr-dragbox-move')].some(b => (b.getAttribute('aria-label') || '').includes('Winner.gif')), 'the placed legacy asset is draggable in Arrange mode');

  // Selecting the placed asset (a press that does not move) opens
  // NOTHING — no inspector, no editor panel; editing is Jewel's.
  const dragLayer = container.querySelector('.sr-draglayer');
  dragLayer.getBoundingClientRect = () => ({ left: 0, right: 960, top: 0, bottom: 540, width: 960, height: 540 });
  const assetBox = [...container.querySelectorAll('.sr-dragbox-move')].find(b => (b.getAttribute('aria-label') || '').includes('Winner.gif'));
  await React.act(async () => {
    assetBox.dispatchEvent(pointer('pointerdown', 100));
    assetBox.dispatchEvent(pointer('pointerup', 100));
  });
  assert(!container.querySelector('.sr-inspector') && !container.textContent.includes('Selected item settings'), 'selecting an item opens no page furniture');

  // Save round-trip through a real drag of the placed asset: press,
  // carry it +10% / +10% of the canvas, release — the commit writes
  // edits.placement through the same save the page persists.
  const changesBeforeAssetDrag = changes.length;
  const dragPointer = (type, x, y) => new dom.window.MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
  await React.act(async () => {
    assetBox.dispatchEvent(dragPointer('pointerdown', 100, 100));
    assetBox.dispatchEvent(dragPointer('pointermove', 196, 154));
    assetBox.dispatchEvent(dragPointer('pointerup', 196, 154));
  });
  assert(changes.length > changesBeforeAssetDrag, 'the asset drag saves');
  const saved = changes[changes.length - 1];
  const savedAsset = saved.assets.find(a => a.storageKey === 'projects/legacy/winner.gif');
  assert(Math.abs(savedAsset.edits.placement.x - 20) < 0.01 && Math.abs(savedAsset.edits.placement.y - 22) < 0.01,
    `the drag moved the asset's placement from (10, 12) to (20, 22) — got (${savedAsset.edits.placement.x}, ${savedAsset.edits.placement.y})`);
  assert.equal(savedAsset.url, 'https://example.test/winner.gif', 'the dragged asset keeps its media');
  assert.deepEqual(saved.assets.map(a => a.storageKey), project.assets.map(a => a.storageKey), 'every asset survives the round-trip');
  assert.deepEqual(saved.gameTools.map(t => t.id), project.gameTools.map(t => t.id), 'every tool survives the round-trip');
  assert.deepEqual(saved.compositions.map(c => c.id), ['comp1'], 'the composition survives the round-trip');
  assert.deepEqual(saved.controls.map(c => c.id), reordered.controls.map(c => c.id), 'every control survives, including the hidden step');
  assert.deepEqual(saved.legacyEra, project.legacyEra, 'unknown legacy fields pass through untouched');
  assert.equal(saved.controls.find(c => c.id === 'c-effect').legacyButton, 'kept', 'unknown fields on a control pass through untouched');
  assert(!('talkDeck' in saved) && !('workflowProgress' in saved), 'the surface invents no fields the legacy project never had');
  await React.act(async () => root.unmount());
  assert.equal(document.body.dataset.stageReview, undefined, 'the launcher flag clears when the surface unmounts');
  console.log('PASS: legacy gameshow project — all controls (incl. TRIGGER EFFECT) present and firing, placed media draggable, save round-trip preserves every asset/tool/composition/control and unknown fields.');

  // Talk: NO deck shelf on this page. The deck lives in Jewel's
  // conversation context (the route contracts above), not in page
  // furniture — the talk staging page is Jewel plus the one toggled
  // review spot, exactly like gameshow.
  const dom2 = freshDom();
  const talkProject = {
    ...legacyProject(), id: 'talk-legacy', kind: 'talk', name: 'Legacy Talk',
    talkDeck: [
      { id: 'd1', kind: 'backdrop', label: 'Opening backdrop', refKey: 'projects/legacy/stage.png' },
      { id: 'd2', kind: 'media', label: 'Winner clip', refKey: 'projects/legacy/winner.gif' },
      { id: 'd3', kind: 'quiz', label: 'Warm-up quiz', refKey: 'quiz-missing' },
    ],
  };
  const root2 = createRoot(container);
  await React.act(async () => root2.render(React.createElement(StageReview, {
    jewelPanel: React.createElement('div', { className: 'jewel-stub' }, 'Jewel conversation'),
    onEnterJewel: noop,
    sequenceRunning: false, sequenceError: '', onStopSequence: noop, onResetGame: noop,
    cardStates: {}, onSelect: noop, focusControl: null,
    project: talkProject, onChange: noop,
    overlay: React.createElement('div', null, 'overlay'),
    onTrigger: noop, onWorkshop: noop,
    youtubeOpen: false, onOpenYoutube: noop, onCloseYoutube: noop,
    onYoutubeCommand: async () => null, youtubeState: null, youtubeFeedback: null,
    dashboardExtras: () => null, feedback: '',
  })));
  assert(!container.querySelector('.sr-deck') && !container.querySelector('.sr-slide'), 'no deck shelf renders for a talk project at Set the Stage');
  assert(!container.textContent.includes('Your deck'), 'the deck is not page furniture here');
  assert(container.querySelector('.jewel-stub') && container.querySelector('[aria-label="Overlay review"]'), 'the talk staging page is Jewel plus the toggled review spot');
  assert.deepEqual([...container.querySelectorAll('.sr-review-toggle button')].map(b => b.textContent), ['Overlay', 'Dashboard'], 'the talk review spot carries the same toggle');
  assert.equal(container.ownerDocument.body.dataset.stageReview, 'true', 'the launcher stays flagged off on the talk staging page');
  await React.act(async () => root2.unmount());
  console.log('PASS: talk at Set the Stage — no deck shelf; Jewel and the toggled review spot only.');

  // Ghost guard, behaviorally: the appearance preview is stubbed
  // with a marker so this harness can see StageReview's choice to
  // render it. With no live run, selecting the quiz control shows
  // the preview (where the item lands). While the control's own
  // run is live — its id in liveControlIds, as the page passes
  // from the runtime — the preview stands down: exactly one copy
  // of the item (the run) is on the overlay. When the run ends,
  // the preview returns for the still-selected control.
  freshDom();
  const container3 = document.getElementById('root');
  const StageReviewGhost = compile('components/StageReview.tsx', {
    './DashboardRemote': DashboardRemote,
    './RuntimeActionLayers': { ControlAppearancePreview: ({ control }) => React.createElement('div', { className: 'preview-stub', 'data-preview-for': control.id }, 'appearance preview') },
  }).default;
  const quizProject = {
    ...legacyProject(), id: 'ghost-1', name: 'Ghost Check',
    gameTools: [{ id: 't1', type: 'trivia-list', name: 'Quiz — Small Habits', enabled: true, inToolbox: true, inOverlayBuild: false, config: { questions: [{ question: 'Which small habit?', answer: 'Making your bed' }] } }],
    controls: [{ id: 'c-quiz', label: 'Quiz — Small Habits', detail: 'Show the quiz', action: 'tool.t1', toolIds: ['t1'], overlayResult: { x: 15, y: 12, width: 70, height: 30, layer: 10, entrance: 'fade', exit: 'fade', entranceSeconds: 0.3, exitSeconds: 0.3 } }],
  };
  const root3 = createRoot(container3);
  const renderGhost = liveIds => root3.render(React.createElement(StageReviewGhost, {
    jewelPanel: React.createElement('div', { className: 'jewel-stub' }, 'Jewel conversation'),
    onEnterJewel: noop,
    sequenceRunning: false, sequenceError: '', onStopSequence: noop, onResetGame: noop,
    cardStates: {}, liveControlIds: liveIds, onSelect: noop, focusControl: null,
    project: quizProject, onChange: noop,
    overlay: React.createElement('div', null, 'overlay'),
    onTrigger: noop, onWorkshop: noop,
    youtubeOpen: false, onOpenYoutube: noop, onCloseYoutube: noop,
    onYoutubeCommand: async () => null, youtubeState: null, youtubeFeedback: null,
    dashboardExtras: () => null, feedback: '',
  }));
  await React.act(async () => renderGhost([]));
  const dashTab3 = [...container3.querySelectorAll('.sr-review-toggle button')].find(b => b.textContent === 'Dashboard');
  await React.act(async () => dashTab3.click());
  const quizButton = [...container3.querySelectorAll('.sr-buttonwrap > button:first-child')].find(b => b.textContent.includes('Quiz — Small Habits'));
  assert(quizButton, 'the quiz control is on the dashboard review');
  await React.act(async () => quizButton.click());
  const overlayTab3 = [...container3.querySelectorAll('.sr-review-toggle button')].find(b => b.textContent === 'Overlay');
  await React.act(async () => overlayTab3.click());
  assert(container3.querySelector('.preview-stub[data-preview-for="c-quiz"]'), 'with no live run, the selected control\'s appearance preview shows where it lands');
  await React.act(async () => renderGhost(['c-quiz']));
  assert(!container3.querySelector('.preview-stub'), 'while the control\'s own run is live, the preview stands down — the run is the only copy on the overlay');
  await React.act(async () => renderGhost([]));
  assert(container3.querySelector('.preview-stub[data-preview-for="c-quiz"]'), 'when the run ends, the preview returns for the still-selected control');
  await React.act(async () => root3.unmount());
  console.log('PASS: ghost guard — the appearance preview stands down while the selected control\'s own run is live, and returns when it ends.');

  // Press-3 ghost guard (2026-11-12): a question-card cycle control
  // NEVER gets an appearance preview — the runtime card layer owns
  // the card in every phase. The preview's card branch renders the
  // card design with the pool's first question, and a
  // mis-parenthesized stand-down condition once let it in exactly
  // when the card state cleared: press 3 cleared the state, the real
  // card left, and the preview's pool question kept standing on the
  // overlay until a reload reset the selection. Cleared, question
  // up, answer up — no preview stub in any phase.
  freshDom();
  const container4 = document.getElementById('root');
  const StageReviewCards = compile('components/StageReview.tsx', {
    './DashboardRemote': DashboardRemote,
    './RuntimeActionLayers': { ControlAppearancePreview: ({ control }) => React.createElement('div', { className: 'preview-stub', 'data-preview-for': control.id }, 'appearance preview') },
  }).default;
  const cardProject = {
    ...legacyProject(), id: 'cards-1', name: 'Card Cycle Check',
    gameTools: [
      { id: 'tl1', type: 'trivia-list', name: 'Pool', enabled: true, inToolbox: true, inOverlayBuild: false, config: { questions: [{ question: 'Q1?', answer: 'A1' }] } },
      { id: 'qc1', type: 'question-card', name: 'Question Cards', enabled: true, inToolbox: true, inOverlayBuild: true, config: { poolId: 'tl1' } },
    ],
    controls: [{ id: 'c-qc', label: 'Question Cards', detail: 'Press to draw a random unused question, press again to reveal the answer, and press once more to clear the card.', action: 'cards.toggle.qc1', toolIds: ['qc1'], overlayResult: { x: 15, y: 12, width: 70, height: 30, layer: 10, entrance: 'fade', exit: 'fade', entranceSeconds: 0.3, exitSeconds: 0.3 } }],
  };
  const root4 = createRoot(container4);
  const baseCardState = { version: 1, gameId: 'g1', used: ['q1?'], question: { id: 'q1?', question: 'Q1?', answer: 'A1' }, shownAt: 1000, revealAt: null, cleared: true };
  const renderCards = states => root4.render(React.createElement(StageReviewCards, {
    jewelPanel: React.createElement('div', { className: 'jewel-stub' }, 'Jewel conversation'),
    onEnterJewel: noop,
    sequenceRunning: false, sequenceError: '', onStopSequence: noop, onResetGame: noop,
    cardStates: states, liveControlIds: [], onSelect: noop, focusControl: null,
    project: cardProject, onChange: noop,
    overlay: React.createElement('div', null, 'overlay'),
    onTrigger: noop, onWorkshop: noop,
    youtubeOpen: false, onOpenYoutube: noop, onCloseYoutube: noop,
    onYoutubeCommand: async () => null, youtubeState: null, youtubeFeedback: null,
    dashboardExtras: () => null, feedback: '',
  }));
  await React.act(async () => renderCards({ qc1: baseCardState }));
  const dashTab4 = [...container4.querySelectorAll('.sr-review-toggle button')].find(b => b.textContent === 'Dashboard');
  await React.act(async () => dashTab4.click());
  const cycleButton = [...container4.querySelectorAll('.sr-buttonwrap > button:first-child')].find(b => b.textContent.includes('Question Cards'));
  assert(cycleButton, 'the cycle control is on the dashboard review');
  await React.act(async () => cycleButton.click());
  const overlayTab4 = [...container4.querySelectorAll('.sr-review-toggle button')].find(b => b.textContent === 'Overlay');
  await React.act(async () => overlayTab4.click());
  assert(!container4.querySelector('.preview-stub'), 'cleared card state — no appearance preview resurrects a pool question on the overlay');
  await React.act(async () => renderCards({ qc1: { ...baseCardState, cleared: false } }));
  assert(!container4.querySelector('.preview-stub'), 'question showing — the runtime card is the only copy; no appearance preview');
  await React.act(async () => renderCards({ qc1: { ...baseCardState, cleared: false, revealAt: 500 } }));
  assert(!container4.querySelector('.preview-stub'), 'answer showing — still no appearance preview');
  await React.act(async () => root4.unmount());
  console.log('PASS: press-3 ghost guard — a card cycle control never gets an appearance preview, cleared or live.');

  // DEFECT 2 (Jessica, 2026-12-17, verified live): two drag
  // handles sat on the Overlay preview — "W U Rather Draw · drag
  // to move" (the selected control's frame) and "Pick Five Timer ·
  // drag to move" (a countdown tool's always-on frame) — over the
  // title, on a surface labelled "Exactly what your audience will
  // see". The preview must show exactly what the audience will
  // see, so neither frame renders there; the control's frame renders
  // in Arrange mode, and dragging still commits there. The timer's
  // frame is gone entirely (Jessica, 2026-12-17/18): the timer is
  // glued to the dynamite box and cannot be dragged anywhere, so
  // it has no drag handle in Arrange mode either.
  const dom5 = freshDom();
  const container5 = document.getElementById('root');
  const StageReviewDefect2 = compile('components/StageReview.tsx', {
    './DashboardRemote': DashboardRemote,
    // The review evaluates the appearance-preview branch that asks
    // StandingToolFace whether the tool already stands on the
    // overlay — a countdown does not.
    './StandingToolFace': { standsOnOverlay: () => false },
  }).default;
  const defect2Project = {
    ...legacyProject(), id: 'defect2-1', name: 'Defect 2 Check',
    gameTools: [
      { id: 'timer1', type: 'countdown', name: 'Pick Five Timer', enabled: true, inToolbox: false, inOverlayBuild: true, config: {} },
    ],
    controls: [{ id: 'c-wur', label: 'W U Rather Draw', detail: 'Draw a Would You Rather card', action: 'asset.show.projects/legacy/winner.gif', overlayResult: { x: 15, y: 12, width: 70, height: 30, layer: 10, entrance: 'fade', exit: 'fade', entranceSeconds: 0.3, exitSeconds: 0.3 } }],
  };
  const changes5 = [];
  const root5 = createRoot(container5);
  const renderDefect2 = p => root5.render(React.createElement(StageReviewDefect2, {
    jewelPanel: React.createElement('div', { className: 'jewel-stub' }, 'Jewel conversation'),
    onEnterJewel: noop,
    sequenceRunning: false, sequenceError: '', onStopSequence: noop, onResetGame: noop,
    cardStates: {}, onSelect: noop, focusControl: null,
    project: p, onChange: next => changes5.push(next),
    overlay: React.createElement('div', null, 'overlay'),
    onTrigger: noop, onWorkshop: noop,
    youtubeOpen: false, onOpenYoutube: noop, onCloseYoutube: noop,
    onYoutubeCommand: async () => null, youtubeState: null, youtubeFeedback: null,
    dashboardExtras: () => null, feedback: '',
  }));
  await React.act(async () => renderDefect2(defect2Project));
  // The countdown tool's frame was always-on, so it showed before
  // anything was even selected.
  assert(!container5.querySelector('.sr-dragbox') && !container5.textContent.includes('drag to move'), 'the default preview shows no countdown drag handle — the timer sits clean on the overlay');
  const dashTab5 = [...container5.querySelectorAll('.sr-review-toggle button')].find(b => b.textContent === 'Dashboard');
  await React.act(async () => dashTab5.click());
  const wurButton = [...container5.querySelectorAll('.sr-buttonwrap > button:first-child')].find(b => b.textContent.includes('W U Rather Draw'));
  assert(wurButton, 'the Would You Rather draw control is on the dashboard review');
  await React.act(async () => wurButton.click());
  assert(container5.querySelector('[aria-label="Overlay review"]'), 'firing flips to the Overlay side');
  assert(!container5.querySelector('.sr-dragbox') && !container5.textContent.includes('drag to move'), 'the fired control shows clean — no "W U Rather Draw · drag to move" handle on the preview');
  const arrange5 = [...container5.querySelectorAll('.sr-review-head button')].find(b => b.textContent === 'Arrange positions');
  assert(arrange5, 'the Overlay review offers Arrange positions');
  await React.act(async () => arrange5.click());
  assert(!container5.querySelector('[aria-label="Move Pick Five Timer"]') && !container5.textContent.includes('Pick Five Timer · drag to move'), 'Arrange mode shows no countdown timer drag handle — the timer is glued to the dynamite');
  assert(container5.textContent.includes('W U Rather Draw · drag to move'), 'Arrange mode shows the selected control drag handle');
  assert(container5.querySelectorAll('.sr-dragbox-resize').length >= 1, 'Arrange mode shows the resize corner for the control handle');
  // Dragging still works in the staging editor: carry the control
  // +5% / +5% of the canvas and the commit lands in its
  // overlayResult.
  const dragLayer5 = container5.querySelector('.sr-draglayer');
  dragLayer5.getBoundingClientRect = () => ({ left: 0, right: 960, top: 0, bottom: 540, width: 960, height: 540 });
  const controlBox = [...container5.querySelectorAll('.sr-dragbox-move')].find(b => (b.getAttribute('aria-label') || '').includes('W U Rather Draw'));
  assert(controlBox, 'the control drag handle is present in Arrange mode');
  const changesBeforeControlDrag = changes5.length;
  const dragPointer5 = (type, x, y) => new dom5.window.MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
  await React.act(async () => {
    controlBox.dispatchEvent(dragPointer5('pointerdown', 100, 100));
    controlBox.dispatchEvent(dragPointer5('pointermove', 148, 127));
    controlBox.dispatchEvent(dragPointer5('pointerup', 148, 127));
  });
  assert(changes5.length > changesBeforeControlDrag, 'the control drag saves in Arrange mode');
  const savedControl = changes5[changes5.length - 1].controls.find(c => c.id === 'c-wur');
  assert(Math.abs(savedControl.overlayResult.x - 20) < 0.01 && Math.abs(savedControl.overlayResult.y - 17) < 0.01,
    `the control drag moved its overlay result from (15, 12) to (20, 17) — got (${savedControl.overlayResult.x}, ${savedControl.overlayResult.y})`);
  // And leaving Arrange mode returns the preview to clean.
  const done5 = [...container5.querySelectorAll('.sr-review-head button')].find(b => b.textContent === 'Done arranging');
  await React.act(async () => done5.click());
  assert(!container5.querySelector('.sr-dragbox') && !container5.textContent.includes('drag to move'), 'leaving Arrange mode takes the handles off the preview again');
  await React.act(async () => root5.unmount());
  console.log('PASS: defect 2 — no drag handles on the Overlay preview (selected control or countdown tool); the control handle appears in Arrange mode and its drag still commits, and the timer has no drag handle anywhere — it is glued to the dynamite.');
  console.log('PASS: stage review spaces — Jewel plus one toggled review spot, and legacy survival.');
})().catch(error => { console.error(error); process.exitCode = 1; });
