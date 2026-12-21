const assert = require('node:assert/strict'), load = require('./load.cjs');
const roundTrip = value => JSON.parse(JSON.stringify(value));
const { seedYippeeSoundBoard, YIPPEE_SOUND_BOARD_TOOL_ID, YIPPEE_SOUND_BOARD_PADS } = load('lib/yippee-sound-board.ts');
const { healProjectDocument } = load('lib/sequence-repair.ts');
const { cleanSoundPads } = load('lib/sound-board.ts');
const { assetIsPublished, assetIsReferenced, originalFileName } = load('lib/published-assets.ts');

const YIPPEE = 'project-1794933069810';
const files = ['segment-01.mp3', 'segment-04.mp3', 'segment-07.mp3', 'segment-09.mp3', 'segment-15.mp3', 'segment-22.mp3', 'segment-23.mp3', 'segment-25.mp3', 'segment-30.mp3', 'segment-36.mp3', 'segment-37.mp3', 'segment-41.mp3', 'segment-42.mp3', 'segment-53.mp3', 'segment-70.mp3', 'we-are-in-charge.mp3', 'ho-ho-ho.mp3', 'double_jeapordy.mp3'];
const labels = ['Yippee-ki-yay', 'Stay in your seats', "Let's rock!", 'Nice move, motorhead', 'Scream 1', 'Eat this!', "Don't shoot!", 'Officer down', 'SWAT team to the new terminal', "You're going to hell", 'ETA 90 seconds', "That's McClane!", 'Someone give me some aspirins', 'That hurt', "I've got a machine gun", 'We are in charge', 'Ho-ho-ho', 'Double Jeopardy'];
assert.deepEqual(roundTrip(YIPPEE_SOUND_BOARD_PADS.map(p => p.file)), files);
assert.deepEqual(roundTrip(YIPPEE_SOUND_BOARD_PADS.map(p => p.label)), labels);
const uuid = i => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`;
const keyOf = file => `projects/${YIPPEE}/${uuid(files.indexOf(file))}-${file}`;

// The Library clips as the draft holds them: cloud-stored under a
// uuid-prefixed key, named for the clip file, with a playable url.
const clipAssets = () => files.map(file => ({ name: file, type: 'audio/mpeg', storageKey: keyOf(file), url: `https://example.test/${file}`, inProject: true, inOverlayBuild: false }));
const boardWithKeys = assetKeys => ({
  id: YIPPEE_SOUND_BOARD_TOOL_ID, type: 'sound-board', name: 'Sound Board', enabled: true, inToolbox: true, inOverlayBuild: true,
  config: { title: 'Sound Board', triggerOnly: true, pads: files.map((file, i) => ({ id: `yippee-pad-${String(i + 1).padStart(2, '0')}`, label: labels[i], assetKey: assetKeys[i] })) },
});
const toggle = { id: 'toggle-1', label: 'Show Sound Board', action: `audio.toggle.${YIPPEE_SOUND_BOARD_TOOL_ID}`, detail: 'Press once to show; press the same button again to remove.', toolIds: [YIPPEE_SOUND_BOARD_TOOL_ID] };
// The "Missing sound" lookup, exactly as SoundBoardHostPanel and
// SoundBoardEngine resolve a pad (components/SoundBoardHostPanel,
// components/SoundBoardPlayer).
const soundName = (project, assetKey) => project.assets.find(a => (a.storageKey || a.name) === assetKey)?.name || 'Missing sound';
const boardOf = project => project.gameTools.find(t => t.id === YIPPEE_SOUND_BOARD_TOOL_ID);

// The live failure (2026-12-17 22:00-22:13 CST), reproduced: the
// draft holds the real mp3 files and a board bound to their storage
// keys, but the published snapshot was built before the clips
// landed — it carries no mp3 asset, and an earlier heal of that
// stale snapshot had degraded every pad key to a bare file name, so
// the published dashboard read "Missing sound" for all 17 pads and
// the overlay played nothing.
const draft = () => ({ id: YIPPEE, name: 'Yippee Ki Yay', assets: clipAssets(), gameTools: [boardWithKeys(files.map(keyOf))], controls: [roundTrip(toggle)], compositions: [] });
const staleSnapshot = () => ({ id: YIPPEE, name: 'Yippee Ki Yay', assets: [{ name: 'Backdrop', type: 'image/png', storageKey: `projects/${YIPPEE}/backdrop.png`, url: 'https://example.test/backdrop.png', inProject: true }], gameTools: [boardWithKeys(files)], controls: [roundTrip(toggle)], compositions: [] });

const project = draft();
project.publishedSnapshot = staleSnapshot();
const healed = healProjectDocument(project);
const snapshot = healed.publishedSnapshot;
assert(snapshot, 'snapshot survives the heal');
// The snapshot carries the clips: the audio is reachable from the
// published snapshot alone, with no re-publish.
assert.equal(snapshot.assets.filter(a => a.type === 'audio/mpeg').length, 18, 'snapshot carries all 18 clips');
for (const file of files) {
  const asset = snapshot.assets.find(a => (a.storageKey || a.name) === keyOf(file));
  assert(asset?.url, `snapshot clip ${file} resolves to a playable url`);
}
// Every pad re-binds to its storage key and resolves to a real
// clip name — no pad reads "Missing sound" on the published
// dashboard, and the overlay engine finds an audio element.
assert.deepEqual(roundTrip(cleanSoundPads(boardOf(snapshot).config.pads).map(p => p.assetKey)), files.map(keyOf));
for (const pad of cleanSoundPads(boardOf(snapshot).config.pads)) {
  assert.notEqual(soundName(snapshot, pad.assetKey), 'Missing sound', `pad ${pad.label} resolves`);
  const asset = snapshot.assets.find(a => (a.storageKey || a.name) === pad.assetKey);
  assert(asset?.url, `pad ${pad.label} resolves to a playable asset`);
}
// The draft is untouched by the repair, and the heal is
// idempotent: a second heal changes nothing, so no save-back is
// triggered on every load.
assert.deepEqual(roundTrip(cleanSoundPads(boardOf(healed).config.pads).map(p => p.assetKey)), files.map(keyOf));
assert.equal(healProjectDocument(healed), healed, 'second heal returns the same reference');

// No "Show Sound Board" button (Jessica, 2026-12-19): the toggle
// the draft and the stale snapshot both carried comes out of both
// documents on the heal — the sound is a small area of pad buttons
// on the dashboard, not a button.
assert(!healed.controls.some(c => (c.action || '').startsWith('audio.toggle.')), 'draft keeps no Show Sound Board button');
assert(!snapshot.controls.some(c => (c.action || '').startsWith('audio.toggle.')), 'snapshot keeps no Show Sound Board button');

// The heal never degrades a good binding: seeding a board whose
// pads already hold storage keys, against a document that carries
// no assets at all (the stale snapshot before the sync), keeps
// those keys — it never rewrites them to bare file names.
const bare = { id: YIPPEE, name: 'Yippee Ki Yay', assets: [], gameTools: [boardWithKeys(files.map(keyOf))], controls: [], compositions: [] };
assert.deepEqual(roundTrip(cleanSoundPads(boardOf(seedYippeeSoundBoard(bare)).config.pads).map(p => p.assetKey)), files.map(keyOf), 'storage-key pads survive a heal with no assets');

// A clip whose Library display name differs from its file name
// still binds: uploads keep the original file name after a uuid
// prefix in the storage key.
assert.equal(originalFileName(`projects/${YIPPEE}/${uuid(0)}-segment-01.mp3`), 'segment-01.mp3');
assert.equal(originalFileName('projects/x/plain.mp3'), 'plain.mp3');
assert.equal(originalFileName(undefined), '');
const renamed = () => ({ id: YIPPEE, name: 'Yippee Ki Yay', assets: files.map((file, i) => ({ name: `clip-${i + 1}.mp3`, type: 'audio/mpeg', storageKey: keyOf(file), url: `https://example.test/${file}`, inProject: true })), gameTools: [], controls: [], compositions: [] });
const renamedHealed = healProjectDocument(renamed());
assert.deepEqual(roundTrip(cleanSoundPads(boardOf(renamedHealed).config.pads).map(p => p.assetKey)), files.map(keyOf), 'renamed clips bind by storage key');
const renamedProject = renamed();
renamedProject.gameTools = [boardWithKeys(files.map(keyOf))];
renamedProject.publishedSnapshot = staleSnapshot();
const renamedSnap = healProjectDocument(renamedProject).publishedSnapshot;
assert.equal(renamedSnap.assets.filter(a => a.type === 'audio/mpeg').length, 18, 'renamed clips sync into the snapshot');
assert.deepEqual(roundTrip(cleanSoundPads(boardOf(renamedSnap).config.pads).map(p => p.assetKey)), files.map(keyOf));

// The sync is targeted, not a whole-library copy: a draft asset no
// snapshot tool references stays out of the snapshot.
const withExtra = draft();
withExtra.assets = [...withExtra.assets, { name: 'unused-sfx.mp3', type: 'audio/mpeg', storageKey: `projects/${YIPPEE}/unused-sfx.mp3`, url: 'https://example.test/unused-sfx.mp3', inProject: true }];
withExtra.publishedSnapshot = staleSnapshot();
assert(!healProjectDocument(withExtra).publishedSnapshot.assets.some(a => a.name === 'unused-sfx.mp3'), 'unreferenced draft asset stays out of the snapshot');

// The published route's asset filter (app/api/published/[slug])
// serves a clip referenced by any of its identities: storage key,
// display name, or original file name — and still drops an
// unreferenced, unfiled asset.
const served = JSON.stringify({ gameTools: [boardWithKeys(files)], compositions: [], controls: [] });
assert.equal(assetIsPublished(served, { name: 'Backdrop', storageKey: `projects/${YIPPEE}/backdrop.png`, inProject: true }), true, 'filed asset served');
assert.equal(assetIsPublished(served, { name: 'segment-01.mp3', storageKey: keyOf('segment-01.mp3'), url: 'https://example.test/segment-01.mp3' }), true, 'clip referenced by storage key served');
assert.equal(assetIsPublished(served, { name: 'segment-01.mp3', url: 'https://example.test/segment-01.mp3' }), true, 'clip referenced by name served');
assert.equal(assetIsPublished(served, { name: 'clip-1.mp3', storageKey: keyOf('segment-01.mp3'), url: 'https://example.test/segment-01.mp3' }), true, 'renamed clip referenced by original file name served');
assert.equal(assetIsPublished(served, { name: 'unrelated.mp3', storageKey: `projects/${YIPPEE}/unrelated.mp3`, url: 'https://example.test/unrelated.mp3' }), false, 'unreferenced unfiled asset dropped');
assert.equal(assetIsReferenced(served, { name: 'segment-01.mp3', storageKey: keyOf('segment-01.mp3') }), true);
assert.equal(assetIsReferenced(served, { name: 'unrelated.mp3', storageKey: `projects/${YIPPEE}/unrelated.mp3` }), false);

console.log('PASS: published snapshot carries the 18 sound-board clips and every pad resolves to a playable asset; no pad reads "Missing sound"; heal is idempotent.');
