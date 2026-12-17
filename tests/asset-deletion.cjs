const assert = require('node:assert/strict');
const load = require('./load.cjs');
const { assetKey, assetOccurrence, resolveAssetIndex, deleteLibraryAsset } = load('lib/asset-deletion.ts');

// The live case: the Library holds two copies of the question-card
// frame image (same file, same storage key) — the first copy is the
// one the question cards use as their background — plus an unrelated
// sound clip. The frame key is in a pool and in the question-card
// tool's backgroundKey.
const FRAME_KEY = 'projects/project-1794933069810/image_9c05f11a.jpg';
function frameCopy(extra = {}) {
  return { name: 'image_9c05f11a.jpg', type: 'image/jpeg', storageKey: FRAME_KEY, url: 'https://example.test/frame.jpg', inProject: true, ...extra };
}
function projectWithCopies() {
  return {
    id: 'project-1794933069810',
    name: 'Yippee Ki Yay',
    assets: [frameCopy({ role: 'background' }), frameCopy(), { name: 'Applause.mp3', type: 'audio/mpeg', storageKey: 'projects/project-1794933069810/applause.mp3' }],
    assetPools: [{ id: 'pool-frames', name: 'Frames', assetKeys: [FRAME_KEY] }, { id: 'pool-sfx', name: 'SFX', assetKeys: ['projects/project-1794933069810/applause.mp3'] }],
    gameTools: [{ id: 'cards', type: 'question-card', name: 'Question Cards', enabled: true, config: { questionCard: { backgroundKey: FRAME_KEY }, answerCard: { backgroundKey: FRAME_KEY } } }],
  };
}
const frameBackgroundKey = project => project.gameTools[0].config.questionCard.backgroundKey;

// Copies of one file are told apart by occurrence, and selection
// resolves to the exact copy — the duplicate is copy 1, not copy 0.
const listed = projectWithCopies().assets;
assert.equal(assetKey(listed[0]), FRAME_KEY);
assert.equal(assetOccurrence(listed, 0), 0);
assert.equal(assetOccurrence(listed, 1), 1);
assert.equal(assetOccurrence(listed, 2), 0);
assert.equal(resolveAssetIndex(listed, FRAME_KEY, 0), 0);
assert.equal(resolveAssetIndex(listed, FRAME_KEY, 1), 1);
assert.equal(resolveAssetIndex(listed, FRAME_KEY, 5), 0, 'a stale occurrence falls back to the first copy while one remains');
assert.equal(resolveAssetIndex(listed, 'no-such-key', 0), -1);
assert.equal(resolveAssetIndex(listed, null), -1);

// Deleting the duplicate (index 1) removes exactly that copy.
let project = projectWithCopies();
let result = deleteLibraryAsset(project, 1);
assert.equal(result.project.assets.length, 2, 'one copy removed, one remains');
assert.strictEqual(result.project.assets[0], project.assets[0], 'the original first copy is the one left standing');
assert.equal(result.project.assets[0].role, 'background', 'the original keeps its role');
assert.equal(result.deleteStorageKey, null, 'the shared file is NOT released while a copy remains');
assert.deepEqual(result.project.assetPools[0].assetKeys, [FRAME_KEY], 'the pool still holds the file while a copy remains');
assert.equal(frameBackgroundKey(result.project), FRAME_KEY, 'the question-card frame still points at the surviving original');
assert.equal(result.deletedKey, FRAME_KEY);

// Deleting the last copy releases the file and clears the pools.
result = deleteLibraryAsset(result.project, 0);
assert.equal(result.project.assets.length, 1);
assert.equal(result.deleteStorageKey, FRAME_KEY, 'the storage file is released only when no copy remains');
assert.deepEqual(result.project.assetPools[0].assetKeys, [], 'the key leaves the pools with the last copy');
assert.deepEqual(result.project.assetPools[1].assetKeys, ['projects/project-1794933069810/applause.mp3'], 'unrelated pools are untouched');

// Deleting a one-of-a-kind asset removes it, its pool key, and
// releases its file.
project = projectWithCopies();
result = deleteLibraryAsset(project, 2);
assert.equal(result.project.assets.length, 2);
assert.equal(result.deleteStorageKey, 'projects/project-1794933069810/applause.mp3');
assert.deepEqual(result.project.assetPools[1].assetKeys, []);
assert.deepEqual(result.project.assetPools[0].assetKeys, [FRAME_KEY], 'the frame pool is untouched by an unrelated delete');
assert.equal(frameBackgroundKey(result.project), FRAME_KEY, 'the frame is unaffected by deleting another asset');

// An asset with no storage key (a bare name) deletes by index too,
// and releases no file.
project = { id: 'p', name: 'P', assets: [{ name: 'notes.txt', type: 'text/plain' }, { name: 'notes.txt', type: 'text/plain' }], assetPools: [{ id: 'pool', name: 'Notes', assetKeys: ['notes.txt'] }] };
result = deleteLibraryAsset(project, 1);
assert.equal(result.project.assets.length, 1);
assert.equal(result.deleteStorageKey, null);
assert.deepEqual(result.project.assetPools[0].assetKeys, ['notes.txt'], 'the name key stays pooled while a copy remains');
result = deleteLibraryAsset(result.project, 0);
assert.equal(result.project.assets.length, 0);
assert.deepEqual(result.project.assetPools[0].assetKeys, []);

// Out-of-range deletes fail instead of removing the wrong copy.
assert.throws(() => deleteLibraryAsset(projectWithCopies(), -1), /no longer in the project/);
assert.throws(() => deleteLibraryAsset(projectWithCopies(), 3), /no longer in the project/);
assert.throws(() => deleteLibraryAsset({ id: 'p', name: 'P', assets: [] }, 0), /no longer in the project/);

console.log('PASS: deleting a Library asset removes exactly the copy picked (by index, not by shared file key); a duplicate delete keeps the original, its pool membership and its question-card frame, and the shared file is released only when the last copy goes.');
