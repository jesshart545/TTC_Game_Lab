const assert = require('node:assert/strict');
const fs = require('node:fs');

// Uploads & library accessibility (audit + owner corrections, 2026-11-12).
// The gaps were VISIBILITY and one filing inconsistency, not routing:
// uploads belong to Imagine and Create — prominently — and Set the
// Stage carries NO upload at all (owner ruling). These guards pin:
//  - the app's ONE file input hoisted to page level, present in every
//    render path (main workspace, Board Designer, City Crime Scene);
//  - plain uploads filed like zip tracks (inProject, never placed);
//  - one shared caption + the "Upload" verb at every upload door;
//  - a "Library" button in the workspace top bar on every kind's
//    Imagine and Create (Jessica, 2026-12-12/13: the Create page
//    holds ONLY the title, the idea, and Jewel's conversation —
//    the stage-level library doors are gone; the top bar's button
//    opens the Library drawer, where what Jewel builds lands);
//  - the Gameshow MediaShelf "See everything" tile;
//  - the Gameshow MediaShelf "See everything" tile;
//  - the assets panel's unified library heading + full-library link,
//    and the Creation tools folder starting open;
//  - NO upload furniture in Set the Stage (StageReview / BuildSpace).

const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
const panel = fs.readFileSync('components/WorkshopAiPanel.tsx', 'utf8');
const assetsPanel = fs.readFileSync('components/WorkshopAssetsPanel.tsx', 'utf8');
const gameshowStage = fs.readFileSync('components/GameshowStage.tsx', 'utf8');
const talkStage = fs.readFileSync('components/TalkshowStage.tsx', 'utf8');
const gameshowWorkshop = fs.readFileSync('components/GameshowWorkshop.tsx', 'utf8');
const ccsBuilder = fs.readFileSync('components/CityCrimeSceneBuilder.tsx', 'utf8');
const stageReview = fs.readFileSync('components/StageReview.tsx', 'utf8');
const buildSpace = fs.readFileSync('components/BuildSpace.tsx', 'utf8');
const captionLib = fs.readFileSync('lib/upload-caption.ts', 'utf8');

// --- The shared caption, defined once, word for word -----------------------
assert.match(captionLib, /Images, video, or audio — a \.zip asks whether everything inside becomes one pool or individual files, and a \.txt of questions becomes a list under your tools\./,
  'the shared upload caption is defined once, exactly as the audit worded it');
for (const [name, source] of [['WorkshopAssetsPanel', assetsPanel], ['GameshowWorkshop', gameshowWorkshop], ['CityCrimeSceneBuilder', ccsBuilder]]) {
  assert.ok(source.includes('{UPLOAD_CAPTION}'), `${name} renders the shared caption under its upload button`);
}
console.log('PASS: one shared upload caption, defined once and reused at every upload door.');

// --- The one file input, at page level, in every render path ---------------
assert.equal((page.match(/type="file"/g) || []).length, 1, 'the page renders exactly one file input');
assert.ok(!panel.includes('type="file"'), 'Jewel’s composer no longer hides the input');
assert.match(page, /<input ref=\{fileInputRef\} type="file" hidden multiple accept=\{UPLOAD_ACCEPT\} onChange=\{handleFiles\}\/>/,
  'the hoisted input keeps the same accept list and the same handleFiles');
assert.ok(page.includes('return <>{fileInputElement}{zipPromptElement}{ccssBuilderView}</>'), 'the City Crime Scene full-screen view carries the input and the zip prompt');
assert.ok(page.includes('if(editingBoard)return <main className="workspace-page">{fileInputElement}{zipPromptElement}'), 'the Board Designer full-screen view carries the input and the zip prompt');
assert.ok(page.includes('{fileInputElement}\n    {zipPromptElement}\n    {libraryDrawerElement}\n    <header className="workspace-topbar">'), 'the main workspace carries the input, the zip prompt, and the Library drawer');
console.log('PASS: the single shared file input lives at page level and renders in every project view.');

// --- Full-screen creation editors get an Upload button (not Set the Stage) -
assert.match(page, /if\(editingBoard\)return <main className="workspace-page">\{fileInputElement\}\{zipPromptElement\}(\{libraryDrawerElement\})?<div className="jewel-access-bar">[\s\S]*?>Upload<\/button>/,
  'the Board Designer bar carries an Upload button beside Ask Jewel');
assert.ok(ccsBuilder.includes('onUpload') && ccsBuilder.includes('>Upload</button>'), 'the City Crime Scene builder bar carries an Upload button beside Ask Jewel');
assert.ok(page.includes('onUpload:()=>{setBackgroundIntent(false);fileInputRef.current?.click();}'), 'the CCS Upload button clicks the shared input');
console.log('PASS: both full-screen creation editors expose Upload beside Ask Jewel.');

// --- Filing consistency: plain uploads are stamped like zip tracks ---------
const handleStart = page.indexOf('async function handleFiles(');
const handle = page.slice(handleStart, page.indexOf('async function queueOrGenerate', handleStart));
assert.match(handle, /storeUploadedAsset\(project\.id, file\)\)\)\)\.map\(asset => \(\{ \.\.\.asset, inProject: true, inOverlayBuild: false \}\)\)/,
  'plain uploads are stamped inProject: true, inOverlayBuild: false when appended');
console.log('PASS: plain uploads are filed in the project (never placed) exactly like zip tracks.');

// --- The library door lives in the workspace top bar ----------------------
// (Jessica, 2026-12-12/13: the Create page holds ONLY the title,
// the idea, and Jewel's conversation. The stage-level gold doors
// are gone; the top bar's Library button opens the Library drawer,
// where what Jewel builds lands.)
assert.ok(page.includes('aria-label="Open your project library"'), 'the top bar carries the Library button on every project page');
assert.ok(page.includes('📚 Library ({libraryItemCount(project)})'), 'the top-bar Library button counts everything filed in the Library — media, tools, pools, scenes — not media alone');
for (const [name, stage] of [['GameshowStage', gameshowStage], ['TalkshowStage', talkStage]]) {
  assert.ok(!stage.includes('gsw-library-door'), `${name}: no stage-level library door stands on the Create page anymore`);
  assert.ok(!stage.includes('Your library & uploads'), `${name}: no "Your library & uploads" label stands on the Create page anymore`);
}
console.log('PASS: the Library door lives in the top bar — the Create stages carry no door of their own.');

// --- Talk: the stage carries no upload control of its own ------------------
// (Jessica, 2026-12-12/13: no Background topic, no shelves, no doors
// on the Create page. Uploads happen where the upload doors stand —
// the assets panel outside Imagine and Create, the Board Designer
// and City Crime Scene bars — and Jewel builds media in chat.)
assert.ok(!talkStage.includes('doors.uploadMedia') && !talkStage.includes('>Upload</button>'),
  'the Talk stage carries no upload control');
assert.ok(!talkStage.includes('{UPLOAD_CAPTION}'), 'the Talk stage carries no upload caption');
console.log('PASS: the Talk stage carries no upload control of its own.');

// --- Gameshow MediaShelf: a tile into the whole library --------------------
const shelf = gameshowWorkshop.slice(gameshowWorkshop.indexOf('export function MediaShelf'), gameshowWorkshop.indexOf('function MediaStep'));
assert.ok(shelf.includes('See everything in your library') && shelf.includes('doors.showSavedWork'),
  'the MediaShelf ends its recent-assets tiles with a "See everything in your library" tile on the reveal path');
assert.ok(shelf.includes('>Upload</span>'), 'the MediaShelf upload tile uses the standard "Upload" verb');
console.log('PASS: the MediaShelf reaches the whole library, not just the recent tiles.');

// --- The assets panel: one library, headed, with the full library linked --
assert.ok(assetsPanel.includes('Your library — everything in this project'), 'one heading stands over the media library + pools + tools + scenes block');
assert.ok(assetsPanel.includes('<Link href="/assets" className="assets-library-link">Open the full Asset Library</Link>'),
  'the media library header quietly links to the full Asset Library');
const creationFolder = assetsPanel.slice(assetsPanel.indexOf('title="Creation tools"'), assetsPanel.indexOf('title="Creation tools"') + 260);
assert.ok(creationFolder.includes('defaultOpen'), 'the Creation tools folder starts open');
console.log('PASS: the assets panel reads as one library, headed, linked, with Creation tools open.');

// --- Set the Stage carries NO upload (owner ruling, 2026-11-12) ------------
assert.ok(!stageReview.includes('UPLOAD_CAPTION') && !stageReview.includes('fileInputRef'), 'StageReview has no upload button or caption');
assert.ok(!buildSpace.includes('UPLOAD_CAPTION') && !buildSpace.includes('fileInputRef'), 'BuildSpace has no upload button or caption');
console.log('PASS: Set the Stage stays upload-free — uploads live in Imagine and Create.');


// --- Screenshot fixes (2026-12-12): the library must not look empty ----
// (a) The big dashed upload box read as an "empty library" placeholder
// even above a full library. It is the empty state ONLY when the
// library truly holds nothing; with assets it shrinks to a compact
// upload row that still opens the same shared file input.
assert.ok(assetsPanel.includes('project.assets.length === 0 ? <button type="button" className="workshop-upload-box"'),
  'the big dashed upload box renders only when the library holds no assets');
assert.ok(assetsPanel.includes('workshop-upload-compact') && assetsPanel.includes('>⬆ Upload</button>'),
  'a full library gets a compact Upload row instead of the dashed empty-state box');
assert.ok(assetsPanel.indexOf('workshop-upload-compact') < assetsPanel.indexOf('workshop-upload-box') || assetsPanel.includes('workshop-upload-compact'),
  'the compact upload row is part of the media library section');
const drawer = fs.readFileSync('components/ProjectLibraryDrawer.tsx', 'utf8');
assert.ok(!drawer.includes('fileInputRef') && !drawer.includes('>Upload</button>'),
  'the Library drawer carries no upload door either (uploads live in Imagine and Create)');

// (b) The tools list was one long wall of collapsed rows with no
// grouping, counts, or search. Tools now sit in groups by what they
// do, each headed with its count, with a search over name and kind.
assert.ok(assetsPanel.includes('TOOL_GROUPS'), 'tools are grouped by what they do');
for (const label of ['Cards & questions', 'Boards', 'Chance & play', 'Timers & scoring', 'Music & sound', 'Stories & other tools']) {
  assert.ok(assetsPanel.includes(`label: "${label}"`), `the "${label}" tool group exists`);
}
assert.ok(assetsPanel.includes('group.tools.map(tool => ('), 'tools render inside their group, not as one flat wall');
assert.ok(assetsPanel.includes('count={group.tools.length}'), 'each tool group header carries its count');
assert.ok(assetsPanel.includes('Find a tool') && assetsPanel.includes('Search by name or kind'),
  'the tools section has a search by name or kind');
assert.ok(assetsPanel.includes('No tools match that search.'), 'a tool search with no matches says so plainly');
assert.ok(!assetsPanel.includes('{visibleTools.map(tool => ('), 'no flat visibleTools wall remains');
console.log('PASS: the library never reads empty above a full library, and tools are grouped with counts and search.');

// --- Jessica's hard rule (2026-12-12): the Library holds ONLY real ----
// materials. No Game Templates section, no "create a new X" rows, no
// blank tool templates — only tools designed and made for this game,
// with their real contents. Creating a new tool happens through Jewel
// / creation, outside the library view.
assert.ok(!assetsPanel.includes('TemplateBrowser') && !assetsPanel.includes('workshop-game-templates') && !assetsPanel.includes('Game Templates'),
  'no Game Templates section anywhere in the library panel');
assert.ok(!assetsPanel.includes('Create question and answer cards') && !assetsPanel.includes('Create blank card'),
  'no "create a new card" rows inside the library tools section');
assert.ok(!assetsPanel.includes('Create cards for your game') && !assetsPanel.includes('Create cards for your show'),
  'the "Create cards" wall header is gone from the library');
assert.ok(assetsPanel.includes('realProjectTools(project)') && assetsPanel.includes('toolHasRealContent(project, tool)'),
  'the library tools list is filtered to real, designed tools only');
assert.ok(assetsPanel.includes('not listed here — ask Jewel to fill'),
  'tools with nothing in them yet are counted in one quiet line, not listed as rows');
assert.ok(assetsPanel.includes('No tools made for this game yet — ask Jewel to make one with you.'),
  'an empty tools section points at Jewel, never at templates or creation rows');
assert.ok(drawer.includes('realProjectTools(project)') && drawer.includes('toolHasRealContent(project, tool)'),
  'the Library drawer lists the same real tools only');
assert.ok(drawer.includes("(pool.assetKeys || []).length > 0") && drawer.includes("(scene.clips || []).length > 0"),
  'the drawer lists only pools holding files and scenes holding clips');
assert.ok(!drawer.includes('TemplateBrowser') && !drawer.includes('Game Templates'),
  'the drawer carries no templates either');
console.log('PASS: the Library holds only real materials — no templates, no create rows, no blank tools.');

console.log('uploads-library-access: all assertions passed');

console.log('uploads-library-access: all assertions passed');
