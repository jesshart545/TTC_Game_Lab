const assert = require('node:assert/strict'), load = require('./load.cjs');
const roundTrip = value => JSON.parse(JSON.stringify(value));
const { seedYippeeDropButton, findYippeeDropClip, YIPPEE_DROP_CLIP_FILE, YIPPEE_DROP_BUTTON_LABEL } = load('lib/yippee-drop-button.ts');
const { healProjectDocument } = load('lib/sequence-repair.ts');

const YIPPEE = 'project-1794933069810';
const DROP_FILE = 'yippee-ki-yay-three-strikes-drop-psycho-1920x1080.mp4';

// The drop clip Jessica locked (2026-12-17 02:35 CST): the second
// video in the Library, the three-strikes video — the guy falling
// from the large skyscraper from the Die Hard movie.
assert.equal(YIPPEE_DROP_CLIP_FILE, DROP_FILE);
assert.equal(YIPPEE_DROP_BUTTON_LABEL, 'Play Yippee-Ki-Yay Drop');

const dropAsset = { name: DROP_FILE, type: 'video/mp4', url: `https://example.test/${DROP_FILE}` };
const yippee = (assets = [dropAsset], controls = [], compositions = []) => ({
  id: YIPPEE, name: 'Yippee Ki Yay', assets: roundTrip(assets), gameTools: [], controls: roundTrip(controls), compositions: roundTrip(compositions),
});
const dropOf = project => project.controls.find(c => c.label === YIPPEE_DROP_BUTTON_LABEL);

// The clip is found by its file name, whether the asset carries the
// bare file name or a uuid-prefixed storage key, and a composition
// wrapping it is found by its clip content.
assert.deepEqual(roundTrip(findYippeeDropClip(yippee())), { kind: 'asset', key: DROP_FILE });
const prefixed = { ...dropAsset, storageKey: `a1b2c3d4-e5f6-4789-abcd-ef0123456789-${DROP_FILE}` };
assert.deepEqual(roundTrip(findYippeeDropClip(yippee([prefixed]))), { kind: 'asset', key: prefixed.storageKey });
const renamed = { ...dropAsset, name: 'three-strikes-fall.mp4' };
assert.deepEqual(roundTrip(findYippeeDropClip(yippee([renamed]))), { kind: 'asset', key: 'three-strikes-fall.mp4' });
assert.equal(findYippeeDropClip(yippee([])), null);
assert.equal(findYippeeDropClip(yippee([{ name: 'yippee-ki-yay-three-strikes-drop-psycho-1920x1080.mp3', type: 'audio/mpeg', url: 'https://example.test/yippee-ki-yay-three-strikes-drop-psycho-1920x1080.mp3' }])), null);
// A saved Library video carries its storageKey, not a url (the
// site strips the expiring presigned address on save) — it still
// counts, because the runtime resolves the playable address from
// the key at play time. An asset with neither a url nor a
// storageKey still counts as nothing — there is no playable
// address to resolve.
const keyOnly = { ...dropAsset, url: '', storageKey: DROP_FILE };
assert.deepEqual(roundTrip(findYippeeDropClip(yippee([keyOnly]))), { kind: 'asset', key: DROP_FILE });
assert.equal(findYippeeDropClip(yippee([{ ...dropAsset, url: '' }])), null);
const comp = { id: 'comp-drop', name: 'New Action Package', duration: 13, inProject: true, createdAt: '2026-12-17', clips: [{ id: 'c1', track: 'video', assetName: DROP_FILE, start: 0, duration: 13, volume: 80, fadeIn: 0, fadeOut: 0, playbackRate: 1 }] };
assert.deepEqual(roundTrip(findYippeeDropClip(yippee([], [], [comp]))), { kind: 'composition', id: 'comp-drop' });
// A composition counts whether or not it is marked inProject —
// the five cut scenes were never marked that way (a dashboard
// button is what requires inProject, and the scenes have no
// dashboard buttons), so requiring it hid the clip.
assert.deepEqual(roundTrip(findYippeeDropClip(yippee([], [], [{ ...comp, inProject: false }]))), { kind: 'composition', id: 'comp-drop' });
// Loose content matching: the three-strikes marker as a substring
// in a storage key, and 'drop' together with 'yippee' in a name —
// a renamed or re-uploaded copy still counts.
const keyed = { ...dropAsset, name: 'clip-7.mp4', storageKey: 'uploads/three-strikes-fall-v2.mp4', url: '' };
assert.deepEqual(roundTrip(findYippeeDropClip(yippee([keyed]))), { kind: 'asset', key: keyed.storageKey });
const dropped = { ...dropAsset, name: 'yippee-drop.mp4', storageKey: 'uploads/yippee-drop.mp4', url: '' };
assert.deepEqual(roundTrip(findYippeeDropClip(yippee([dropped]))), { kind: 'asset', key: dropped.storageKey });
const compKeyed = { ...comp, id: 'comp-keyed', inProject: false, clips: [{ id: 'c1', track: 'video', assetName: 'clip-9.mp4', storageKey: 'uploads/three-strikes-drop.mp4', start: 0, duration: 13, volume: 80, fadeIn: 0, fadeOut: 0, playbackRate: 1 }] };
assert.deepEqual(roundTrip(findYippeeDropClip(yippee([], [], [compKeyed]))), { kind: 'composition', id: 'comp-keyed' });
// A video with neither marker is not the drop clip.
assert.equal(findYippeeDropClip(yippee([{ ...dropAsset, name: 'yippee-intro.mp4', storageKey: 'uploads/yippee-intro.mp4', url: '' }])), null);
// The plain video asset wins over a composition wrapping it.
assert.deepEqual(roundTrip(findYippeeDropClip(yippee([dropAsset], [], [comp]))), { kind: 'asset', key: DROP_FILE });

// No clip: the heal mints nothing — a button for a clip that is
// not in the document would dangle.
assert.equal(healProjectDocument(yippee([])).controls.filter(c => c.label === YIPPEE_DROP_BUTTON_LABEL).length, 0);
// A project that is not Yippee is left untouched.
const other = healProjectDocument({ ...yippee(), id: 'project-other' });
assert.equal(other.controls.filter(c => c.label === YIPPEE_DROP_BUTTON_LABEL).length, 0);
assert.equal(seedYippeeDropButton({ ...yippee(), id: 'project-other' }).controls.length, 0);

// The heal mints the one Drop button, wired to the clip: a plain
// asset.show control, title only, with no overlayResult — so the
// run renders at inset: 0, full screen — and no separate Stop
// button: one press plays the clip once and MediaRun's onEnded
// removes it when it ends.
const seeded = healProjectDocument(yippee());
const button = dropOf(seeded);
assert(button, 'heal mints the Drop button');
assert.equal(button.action, `asset.show.${DROP_FILE}`);
assert.equal(button.titleOnly, true);
assert.equal(button.overlayResult, undefined);
assert.deepEqual(roundTrip(button.toolIds), []);
assert.equal(button.compositionId, undefined);
assert.equal(seeded.controls.filter(c => c.action === button.action).length, 1);
// Idempotent: a second heal changes nothing and never duplicates it.
const healedAgain = healProjectDocument(seeded);
assert.equal(healedAgain, seeded);
assert.equal(healedAgain.controls.filter(c => c.action === button.action).length, 1);

// A clip saved with a storageKey and no url still gets its
// button from the heal — that is the shape a saved Library video
// is in (the presigned url is stripped on save).
const keyOnlySeeded = healProjectDocument(yippee([keyOnly]));
const keyOnlyButton = dropOf(keyOnlySeeded);
assert(keyOnlyButton, 'heal mints the Drop button for a storageKey-only clip');
assert.equal(keyOnlyButton.action, `asset.show.${DROP_FILE}`);

// A control already wired to the clip stands — whatever its label
// — and is never duplicated.
const renamedButton = { ...roundTrip(button), label: 'Drop' };
const withRenamed = healProjectDocument(yippee([dropAsset], [renamedButton]));
assert.equal(withRenamed.controls.filter(c => c.action === button.action).length, 1);
assert.equal(withRenamed.controls.find(c => c.action === button.action).label, 'Drop');
// A wired control missing titleOnly gets the flag repaired.
const noFlag = { ...roundTrip(button) };
delete noFlag.titleOnly;
const flagged = seedYippeeDropButton(yippee([dropAsset], [noFlag]));
assert.equal(flagged.controls.find(c => c.action === button.action).titleOnly, true);
assert.equal(flagged.controls.find(c => c.action === button.action).id, noFlag.id);

// A HIDDEN sequenceOnly step-target wired to the clip does NOT
// block minting — it is not a dashboard button, and letting it
// block would leave the host with no button at all. The seed
// mints a visible button alongside it, and a second heal does
// not duplicate it.
const hiddenStep = { id: 'step-drop', label: 'Play drop', action: `asset.show.${DROP_FILE}`, detail: '', sequenceOnly: true, toolIds: [] };
const hiddenSeeded = seedYippeeDropButton(yippee([dropAsset], [hiddenStep]));
const visibleButton = hiddenSeeded.controls.find(c => c.label === YIPPEE_DROP_BUTTON_LABEL);
assert(visibleButton, 'seed mints a visible Drop button despite a hidden step-target');
assert.equal(visibleButton.action, `asset.show.${DROP_FILE}`);
assert.equal(visibleButton.sequenceOnly, undefined);
assert.equal(hiddenSeeded.controls.filter(c => c.action === `asset.show.${DROP_FILE}`).length, 2);
assert.equal(seedYippeeDropButton(hiddenSeeded), hiddenSeeded);

// A stale control carrying the drop label but an old action (the
// clip was re-uploaded under a new storage key) is re-pointed at
// the clip instead of minting a second button — same id, so
// dashboard references survive.
const stale = { id: 'old-drop', label: YIPPEE_DROP_BUTTON_LABEL, action: 'asset.show.old-key.mp4', detail: 'old', titleOnly: false, toolIds: [] };
const repointed = seedYippeeDropButton(yippee([dropAsset], [stale]));
assert.equal(repointed.controls.length, 1);
assert.equal(repointed.controls[0].id, 'old-drop');
assert.equal(repointed.controls[0].action, `asset.show.${DROP_FILE}`);
assert.equal(repointed.controls[0].titleOnly, true);

// The replacement (Jessica, 2026-12-20): the new drop clip is
// uploaded under a new name while the old clip is still in the
// Library, and the button must follow the NEWEST matching asset —
// the first match would keep pointing at the superseded clip.
// A button wired to the old clip is re-pointed at the new one.
const NEW_DROP_FILE = 'yippee-ki-yay-drop-merged-1920x1080.mp4';
const newDropAsset = { name: NEW_DROP_FILE, type: 'video/mp4', storageKey: `projects/${YIPPEE}/a1b2c3d4-e5f6-4789-abcd-ef0123456789-${NEW_DROP_FILE}`, url: `https://example.test/${NEW_DROP_FILE}` };
assert.deepEqual(roundTrip(findYippeeDropClip(yippee([dropAsset, newDropAsset]))), { kind: 'asset', key: newDropAsset.storageKey });
const oldButton = { id: 'drop-btn', label: YIPPEE_DROP_BUTTON_LABEL, action: `asset.show.${DROP_FILE}`, detail: YIPPEE_DROP_BUTTON_LABEL, titleOnly: true, toolIds: [] };
const replaced = seedYippeeDropButton(yippee([dropAsset, newDropAsset], [oldButton]));
assert.equal(replaced.controls.length, 1, 'one drop button, not two');
assert.equal(replaced.controls[0].id, 'drop-btn', 'the same button is re-pointed, not re-minted');
assert.equal(replaced.controls[0].action, `asset.show.${newDropAsset.storageKey}`, 'the button now plays the new clip');
// The new file must match by content ('drop' together with
// 'yippee'): a hash-named upload would not be found at all.
assert.equal(findYippeeDropClip(yippee([{ name: '0a8307a66a508e5a4d7e31b94563ab153def5932e777f44998379ea746497c0b.mp4', type: 'video/mp4', url: 'https://example.test/0a8307a66a508e5a4d7e31b94563ab153def5932e777f44998379ea746497c0b.mp4' }])), null, 'a hash-named file is not the drop clip — the upload must be named so the matcher finds it');

// A composition-wrapped clip gets a composition.play control with
// the composition id and an explicit full-screen placement — a
// composition defaults to 70x60, so without it the clip would not
// fill the overlay.
const compSeeded = healProjectDocument(yippee([], [], [comp]));
const compButton = dropOf(compSeeded);
assert(compButton, 'heal mints the Drop button for a composition clip');
assert.equal(compButton.action, 'composition.play.comp-drop');
assert.equal(compButton.compositionId, 'comp-drop');
assert.deepEqual(roundTrip(compButton.overlayResult), { x: 0, y: 0, width: 100, height: 100, entrance: 'fade', exit: 'fade', entranceSeconds: .3, exitSeconds: .3, layer: 20 });
assert.equal(compButton.titleOnly, true);
assert.equal(healProjectDocument(compSeeded), compSeeded);
