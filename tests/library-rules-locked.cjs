const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');

// Library rules, LOCKED (Jessica, 2026-12-12, restated 2026-12-13):
// the Library must be streamlined, organized, and easily accessed; it
// holds ONLY what actually exists in the game; templates are NEVER in
// the library; no blank potential cards; opening a file in the Library
// under Imagine and Create shows library actions only — never staging
// questions or controls; and the screen after the Jewel chat is the
// library of what was built — not an empty workspace, not a blank
// stage. Each rule below is pinned where the code does it, so a
// regression fails this test instead of shipping quietly. (The
// tool-content half of rule 1 — what counts as a real tool — is
// pinned functionally in tests/tool-content.cjs; this file pins the
// Library surfaces that list those tools, pools, and scenes.)

const drawer = fs.readFileSync('components/ProjectLibraryDrawer.tsx', 'utf8');
const panel = fs.readFileSync('components/WorkshopAssetsPanel.tsx', 'utf8');
const libraryPage = fs.readFileSync('app/assets/page.tsx', 'utf8');
const folders = fs.readFileSync('components/AssetFolders.tsx', 'utf8');
const workshop = fs.readFileSync('components/GameshowWorkshop.tsx', 'utf8');
const poolManager = fs.readFileSync('components/AssetPoolManager.tsx', 'utf8');
const route = fs.readFileSync('app/api/jewel/route.ts', 'utf8');
const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');

// --- Rule 1 + 2: only what actually exists; templates never in the library
for (const [name, source] of [['Library drawer', drawer], ['Workshop assets panel', panel], ['Full Asset Library page', libraryPage], ['AssetFolders', folders]]) {
  assert.ok(!source.includes('TemplateBrowser'), `${name}: no template browser inside the library`);
  assert.ok(!source.includes('Game Templates'), `${name}: no Game Templates section inside the library`);
  assert.ok(!source.includes('workshop-game-templates'), `${name}: no template grid class inside the library`);
}
// The MediaShelf IS a library surface; the TemplateBrowser import that
// lives elsewhere in GameshowWorkshop (the creation flow's template
// picker) must not leak into the shelf itself.
const shelf = workshop.slice(workshop.indexOf('export function MediaShelf'), workshop.indexOf('function MediaStep'));
assert.ok(!shelf.includes('TemplateBrowser') && !shelf.includes('Game Templates'),
  'the MediaShelf shows real media only — no template picker inside it');
assert.ok(drawer.includes('(pool.assetKeys || []).length > 0'), 'the drawer lists only pools holding files');
assert.ok(drawer.includes('(scene.clips || []).length > 0'), 'the drawer lists only scenes holding clips');
assert.ok(drawer.includes('realProjectTools(project)') && drawer.includes('toolHasRealContent(project, tool)'),
  'the drawer lists real tools only');
assert.ok(panel.includes('realProjectTools(project)') && panel.includes('toolHasRealContent(project, tool)'),
  'the workshop panel lists real tools only');
assert.ok(panel.includes('(project.assetPools || []).filter(pool => (project.assets || []).some(asset => pool.assetKeys.includes(asset.storageKey || asset.name)))'),
  'the panel counts only pools holding files');
assert.ok(libraryPage.includes('filter(folder=>folder.assets.length>0)'),
  'the full Asset Library shows no empty project folder');
console.log('PASS: the Library holds only what actually exists — no templates anywhere in it.');

// --- Rule 3: no blank potential cards --------------------------------------
assert.ok(panel.includes('const realScenes = (project.compositions || []).filter(scene => (scene.clips || []).length > 0);'),
  'the workshop panel lists only scenes holding clips, like the drawer');
assert.ok(panel.includes('count={realScenes.length}'), 'the scenes count counts only real scenes');
assert.ok(panel.includes('realScenes.length === 0 ? <p className="empty-note">No scenes yet.</p>'),
  'an empty scenes section says so in one quiet line, never a blank row');
assert.ok(!panel.includes('count={(project.compositions || []).length}'),
  'no unfiltered compositions count remains in the panel');
assert.ok(poolManager.includes('pools.filter(pool=>assets.some(asset=>pool.assetKeys.includes(key(asset))))'),
  'the pool manager tabs only pools holding files');
for (const [name, source] of [['Library drawer', drawer], ['Workshop assets panel', panel]]) {
  assert.ok(!source.includes('Create blank card') && !source.includes('Create question and answer cards'),
    `${name}: no "create a blank card" rows`);
  assert.ok(!source.includes('Create cards for your game') && !source.includes('Create cards for your show'),
    `${name}: no "create cards" wall header`);
}
console.log('PASS: no blank potential cards — empty pools, scenes, and tools are counted or quiet, never listed.');

// --- The Library button counts everything actually filed -------------------
// (Jessica, 2026-12-13: the live check found the button saying
// "Library (0)" while five Guess-the-Word tools were filed in it,
// because it counted media only. The button now counts what the
// drawer itself counts — media, real tools except YouTube links,
// pools holding files, scenes with clips — so the button and the
// Library can never disagree.)
{
  const { libraryItemCount } = load('lib/tool-content.ts');
  const { instantiateTemplateTools } = load('lib/game-templates.ts');
  const { createProject } = load('lib/project.ts');
  const buildSpace = fs.readFileSync('components/BuildSpace.tsx', 'utf8');
  const stageReview = fs.readFileSync('components/StageReview.tsx', 'utf8');
  for (const [name, source] of [['workspace page', page], ['BuildSpace', buildSpace], ['StageReview', stageReview]]) {
    assert.ok(source.includes('📚 Library ({libraryItemCount(project)})'), `${name}: the Library button counts everything filed`);
    assert.ok(!source.includes('📚 Library ({project.assets.length})'), `${name}: no media-only Library count remains`);
  }
  const project = createProject('Test');
  const instantiated = instantiateTemplateTools('guess-the-word');
  assert.ok(instantiated, 'the Guess the Word template instantiates');
  project.gameTools = instantiated.gameTools;
  project.assets = [];
  project.assetPools = [];
  project.compositions = [];
  assert.equal(libraryItemCount(project), 5, 'a Guess-the-Word project with five filed tools and no media counts 5, not 0');
  project.assets = [{ name: 'a.png' }, { name: 'b.mp4' }];
  assert.equal(libraryItemCount(project), 7, 'media adds to the count');
  project.assetPools = [{ id: 'empty', assetKeys: [] }];
  assert.equal(libraryItemCount(project), 7, 'an empty pool adds nothing');
  project.assetPools = [{ id: 'full', assetKeys: ['a.png'] }];
  assert.equal(libraryItemCount(project), 8, 'a pool holding files adds one');
  project.compositions = [{ id: 'scene-empty', clips: [] }];
  assert.equal(libraryItemCount(project), 8, 'a scene with no clips adds nothing');
  project.compositions = [{ id: 'scene', clips: [{ id: 'c1' }] }];
  assert.equal(libraryItemCount(project), 9, 'a scene with clips adds one');
  project.gameTools = [...project.gameTools, { id: 'yt', type: 'youtube', name: 'YT', enabled: true, inToolbox: true, inOverlayBuild: false, config: {} }];
  assert.equal(libraryItemCount(project), 9, 'a YouTube link is not a Library item');
  project.gameTools = [...project.gameTools, { id: 'blank', type: 'blank-card', name: 'Blank', enabled: true, inToolbox: true, inOverlayBuild: false, config: {} }];
  assert.equal(libraryItemCount(project), 9, 'a blank tool with no content adds nothing');
}
console.log('PASS: the Library button counts everything actually filed — media, real tools, pools holding files, scenes with clips.');

// --- Rule 4: the file view shows library actions only ----------------------
// The file view under Imagine and Create is the asset details dialog.
// Its content is one shared box (AssetDetailsContent, Jessica
// 2026-12-17 — the Library drawer opens the same box), rendered by the
// workshop panel and by the drawer. Slice the shared box exactly:
// staging controls live elsewhere in the same files (boards, scenes),
// so a whole-file check would lie.
const details = fs.readFileSync('components/AssetDetailsContent.tsx', 'utf8');
assert.ok(panel.includes('{selectedAsset && <AssetDetailsDialog'), 'the asset details dialog exists in the workshop panel');
assert.ok(panel.includes('<AssetDetailsContent'), 'the workshop panel renders the shared asset details box');
assert.ok(drawer.includes('{viewAsset && <AssetDetailsDialog'), 'the asset details dialog exists in the Library drawer');
assert.ok(drawer.includes('<AssetDetailsContent'), 'the Library drawer renders the shared asset details box');
for (const action of ['Download to your device', 'Rename', 'Delete asset', 'AssetPoolAssignment', 'Make a variation']) {
  assert.ok(details.includes(action), `the file view offers the library action: ${action}`);
}
for (const staging of ['Set as background', 'Add as layer', 'Stage it', 'place it on the overlay', 'Add to Overlay Build', 'Add to Preview', 'Assign button', 'toggleAssetInProject', 'pushWorkspaceCreation']) {
  assert.ok(!details.includes(staging), `the file view carries no staging control or question: ${staging}`);
}
assert.ok(!panel.includes('place it on the overlay'),
  'the library upload note no longer points at the overlay — staging belongs in Set the Stage');
// The drawer is a library file view too: every tile action is a library
// action except in Set the Stage, where placing IS the work. Showtime!
// used to carry a per-asset "Stage it" button that did not even carry
// the asset — it only jumped areas. It is gone; Showtime! views files
// like Imagine and Create does.
assert.ok(!drawer.includes('Stage it'), 'the Library drawer carries no "Stage it" button in any area');
assert.ok(!drawer.includes('area === 2'), 'no Showtime!-only staging branch remains in the drawer');
assert.ok(drawer.includes('onClick={() => openViewAsset(asset)}>View</button>'), 'every library tile offers View — and names which copy of a file to open (openViewAsset records the occurrence from the tile\'s index), so the duplicate opens as itself, not as the first copy');
assert.ok(drawer.includes('Set as background') && drawer.includes('Add as layer'),
  'Set the Stage keeps its place buttons — placing belongs there, and only there');
console.log('PASS: opening a file in the Library shows library actions only — never staging questions or controls.');

// --- Rule 5: the screen after the Jewel chat is the library ----------------
// The instruction lives in Jewel's route prompt, the navigate validates
// for every stage, and the project page opens the drawer for it —
// three halves of one lock, pinned here together. (Whether Jewel
// actually issues it at the end of a real chat is live behavior, not
// unit-testable: it is caught by a live check with a real project
// after the chat, and by tests/jewel-storage-and-finding.cjs, which
// pins the same mechanism for "where is my X".)
assert.ok(route.includes('so the next screen they see is the library showing only the things you just built together, not an empty workspace and not a blank stage'),
  'Jewel is instructed: after the chat, the next screen is the library of what was built');
assert.ok(route.includes('open their Library with') && route.includes('stepId": "library"'),
  'Jewel opens that library with a navigate stepId "library"');
assert.ok(page.includes('if (stepId === "library") { setLibraryDrawerOpen(true); return; }'),
  'the project page opens the Library drawer for a "library" navigate');
assert.ok(page.includes('<ProjectLibraryDrawer project={project} area={workflowStep as 0 | 1 | 2}'),
  'the drawer opens over the creator\'s current area');
const { validateNavigate } = load('lib/workflow-progress.ts');
function baseProject(overrides = {}) {
  return {
    id: 'p1', name: 'New Project', slug: 'p1-x', description: '', status: 'Draft', theme: 'cyan',
    updatedAt: 'now', prompt: '', messages: [], controls: [], assets: [], assetPools: [], compositions: [],
    overlay: { title: '', subtitle: '', showChat: false, showAlerts: false, showCharacter: false },
    wheel: { enabled: false, title: '', segments: [], spinning: false, visible: false },
    gameTools: [], gamePlan: {},
    ...overrides,
  };
}
// The Library opens as a drawer over the creator's current area, so the
// navigate names stage 0 — and stage 0 only. LOCK (Jessica, 2026-12-13,
// Word Smith): Jewel NEVER moves the creator out of Imagine and Create;
// any directive naming stage 1 or 2 is stripped to null server-side.
assert.deepEqual(JSON.parse(JSON.stringify(validateNavigate(baseProject({ kind: 'gameshow' }), { stage: 0, stepId: 'library' }))), { stage: 0, stepId: 'library' },
  'navigate to the Library validates from Imagine and Create');
assert.equal(validateNavigate(baseProject({ kind: 'gameshow' }), { stage: 1, stepId: 'library' }), null,
  'a Library navigate naming Set the Stage is stripped — Jewel never moves the creator out of Imagine and Create');
assert.equal(validateNavigate(baseProject({ kind: 'gameshow' }), { stage: 2, stepId: 'library' }), null,
  'a Library navigate naming Showtime! is stripped for the same reason');
assert.equal(validateNavigate(baseProject({ kind: 'gameshow' }), { stage: 0, stepId: 'no-such-step' }), null,
  'an invented stepId still strips the whole directive');
console.log('PASS: the screen after the Jewel chat is the library of what was built.');

console.log('library-rules-locked: all assertions passed');
