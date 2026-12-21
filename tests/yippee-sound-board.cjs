const assert = require('node:assert/strict'), load = require('./load.cjs');
const roundTrip = value => JSON.parse(JSON.stringify(value));
const { seedYippeeSoundBoard, YIPPEE_SOUND_BOARD_TOOL_ID, YIPPEE_SOUND_BOARD_PADS } = load('lib/yippee-sound-board.ts');
const { healProjectDocument } = load('lib/sequence-repair.ts');
const { cleanSoundPads } = load('lib/sound-board.ts');
const { hasFinishedSoundBoard, availableAdditionTypes } = load('lib/build-guide.ts');
const { addCreationControl } = load('lib/build-controls.ts');

const YIPPEE = 'project-1794933069810';
const files = ['segment-01.mp3', 'segment-04.mp3', 'segment-07.mp3', 'segment-09.mp3', 'segment-15.mp3', 'segment-22.mp3', 'segment-23.mp3', 'segment-25.mp3', 'segment-30.mp3', 'segment-36.mp3', 'segment-37.mp3', 'segment-41.mp3', 'segment-42.mp3', 'segment-53.mp3', 'segment-70.mp3', 'we-are-in-charge.mp3', 'ho-ho-ho.mp3', 'double_jeapordy.mp3'];
const labels = ['Yippee-ki-yay', 'Stay in your seats', "Let's rock!", 'Nice move, motorhead', 'Scream 1', 'Eat this!', "Don't shoot!", 'Officer down', 'SWAT team to the new terminal', "You're going to hell", 'ETA 90 seconds', "That's McClane!", 'Someone give me some aspirins', 'That hurt', "I've got a machine gun", 'We are in charge', 'Ho-ho-ho', 'Double Jeopardy'];

// The 18 pads Jessica locked (2026-12-17, plus the Double Jeopardy
// clip she added 2026-12-20 as the 18th pad): the 15 iconic lines
// she kept plus the 2 short clips cut from the video she sent
// 2026-12-17 06:10 ("we are in charge" and "and now I've got a
// machine gun ho-ho-ho"), plus "Double Jeopardy" last. The earlier
// 24-pad plan and the proposed 9 sound-effects pads are superseded
// — it is 18 pads, in the manifest's order, with stable ids.
assert.equal(YIPPEE_SOUND_BOARD_PADS.length, 18);
assert.deepEqual(roundTrip(YIPPEE_SOUND_BOARD_PADS.map(p => p.file)), files);
assert.deepEqual(roundTrip(YIPPEE_SOUND_BOARD_PADS.map(p => p.label)), labels);
assert.equal(new Set(YIPPEE_SOUND_BOARD_PADS.map(p => p.id)).size, 18);

const assets = files.map(file => ({ name: file, type: 'audio/mpeg', url: `https://example.test/${file}` }));
const yippee = () => ({ id: YIPPEE, name: 'Yippee Ki Yay', assets: roundTrip(assets), gameTools: [], controls: [], compositions: [] });
const boardOf = project => project.gameTools.find(t => t.type === 'sound-board');
const toggleOf = project => project.controls.find(c => c.action === `audio.toggle.${YIPPEE_SOUND_BOARD_TOOL_ID}`);

// No board: the heal seeds the 18-pad board and mints no
// dashboard toggle (Jessica, 2026-12-19: there is no "Show Sound
// Board" button — the sound is a small area of pad buttons on the
// dashboard). The pads bind to the Library clips by name, so every
// pad resolves to an asset the overlay engine can play — the same
// lookup SoundBoardEngine uses.
const seeded = healProjectDocument(yippee());
const board = boardOf(seeded);
assert(board, 'heal seeds the sound board');
assert.equal(board.id, YIPPEE_SOUND_BOARD_TOOL_ID);
assert.equal(board.name, 'Sound Board');
assert.equal(board.enabled, true);
assert.equal(board.inToolbox, true);
assert.equal(board.inOverlayBuild, true);
assert.equal(board.config.triggerOnly, true);
assert.deepEqual(roundTrip(cleanSoundPads(board.config.pads).map(p => p.label)), labels);
assert.deepEqual(roundTrip(cleanSoundPads(board.config.pads).map(p => p.assetKey)), files);
for (const pad of cleanSoundPads(board.config.pads)) {
  const asset = seeded.assets.find(a => (a.storageKey || a.name) === pad.assetKey);
  assert(asset?.url, `pad ${pad.label} resolves to a playable asset`);
}
const toggle = toggleOf(seeded);
assert(!toggle, 'heal mints no Show Sound Board button');
assert.equal(seeded.controls.filter(c => (c.action || '').startsWith('audio.toggle.')).length, 0, 'no audio toggle controls');

// The generic "Create sound board" path still mints its toggle —
// but the Yippee heal strips it: wiring the seeded board through
// addCreationControl, then healing, leaves no toggle behind.
const fresh = yippee();
fresh.gameTools = [roundTrip(board)];
fresh.controls = [];
const wired = addCreationControl(fresh, 'tool', YIPPEE_SOUND_BOARD_TOOL_ID).project;
assert(toggleOf(wired), 'the generic path still mints its toggle');
assert(!toggleOf(healProjectDocument(wired)), 'the Yippee heal strips it');

// A leftover "Show Sound Board" button on a finished board comes
// out: the heal removes the toggle even when the board itself
// stands untouched.
const withToggle = yippee();
withToggle.gameTools = [roundTrip(board)];
withToggle.controls = [{ id: 'c-toggle', label: 'Show Sound Board', action: `audio.toggle.${YIPPEE_SOUND_BOARD_TOOL_ID}`, detail: 'Press once to show; press the same button again to remove.', toolIds: [YIPPEE_SOUND_BOARD_TOOL_ID] }];
const stripped = healProjectDocument(withToggle);
assert(!toggleOf(stripped), 'heal removes the Show Sound Board button');
assert.deepEqual(roundTrip(boardOf(stripped)), roundTrip(board), 'the board itself stands');
assert.equal(healProjectDocument(stripped), stripped, 'a second heal changes nothing');

// The seed is idempotent: healing a finished board changes nothing,
// so no save-back is triggered on every load.
assert.equal(healProjectDocument(seeded), seeded, 'second heal returns the same reference');

// Converge: a seeded board missing pads is topped back up to 18,
// keeping the pads it already has in place.
const partial = roundTrip(seeded);
partial.gameTools.find(t => t.id === YIPPEE_SOUND_BOARD_TOOL_ID).config.pads =
  cleanSoundPads(board.config.pads).slice(0, 14);
const topped = healProjectDocument(partial);
assert.equal(cleanSoundPads(boardOf(topped).config.pads).length, 18);
assert.deepEqual(roundTrip(cleanSoundPads(boardOf(topped).config.pads).map(p => p.label)), labels);

// An empty board (e.g. made via "Create sound board") is adopted
// and filled, not duplicated — one board, 18 pads.
const emptyBoard = { id: 'board-empty', type: 'sound-board', name: 'Sound Board', enabled: true, config: { title: 'Sound Board', pads: [] } };
const withEmpty = yippee();
withEmpty.gameTools = [emptyBoard];
const filled = healProjectDocument(withEmpty);
assert.equal(filled.gameTools.filter(t => t.type === 'sound-board').length, 1);
assert.equal(cleanSoundPads(boardOf(filled).config.pads).length, 18);
assert(!filled.controls.some(c => (c.action || '').startsWith('audio.toggle.')), 'adopted board gets no toggle');

// A finished board whose pads are the locked 18 is never
// duplicated, and its pads are never touched — the creator's board
// stands, even when it carries its own id (the Dec 17 built board).
// (The heal still seeds the unrelated Background-only buttons, so
// the check is on the board itself, not the whole document
// reference.)
const other = { id: 'board-other', type: 'sound-board', name: 'My board', enabled: true, inToolbox: true, inOverlayBuild: true, config: { title: 'My board', triggerOnly: true, pads: labels.map((label, i) => ({ id: `other-pad-${i + 1}`, label, assetKey: files[i] })) } };
const withOther = yippee();
withOther.gameTools = [other];
const otherHealed = healProjectDocument(withOther);
assert.equal(otherHealed.gameTools.filter(t => t.type === 'sound-board').length, 1);
assert.deepEqual(roundTrip(boardOf(otherHealed)), roundTrip(other));
assert(!otherHealed.controls.some(c => c.action.startsWith('audio.toggle.')), 'no sound-board toggle added');

// A finished board whose pads are NOT the locked 18 is a wrong
// board: the heal removes it (and its toggle) and seeds the
// canonical 18-pad board in its place — the draft can never stay
// stuck on wrong pads (2026-12-19: the draft's board carried
// generic sound-effect pads — Cuckoo, Meow, Horse Gallop).
const wrongLabels = ['Yippee-Ki-Yay', 'Yippee-Ki-Yay', 'Aaaaah', 'Ahh Yeah', 'Aww', 'Bam', 'Cuckoo', 'Deep Cuckoo', 'Deep Voice Cuckoo', 'Hark', 'Hee Haw', 'Horse Gallop', 'In Your Face', 'Laughter', 'Meow', 'Music', 'Noice'];
const wrongFiles = ['Yippee Ki Yay Sound Effect.mp3', 'Yippee Ki Yay_7s.mp3', 'Whoop.mp3', 'Applause 2.mp3', 'Sad trombone.mp3', 'Drum roll.mp3', 'Cricket.mp3', 'Cowboy.mp3', 'Cuckoo.mp3', 'Meow.mp3', 'Horse Gallop.mp3', 'Laughter.mp3', 'Music.mp3', 'Noice.mp3', 'Aaaaah.mp3', 'Ahh Yeah.mp3', 'Aww.mp3'];
const wrong = { id: 'board-wrong', type: 'sound-board', name: 'Sound Board', enabled: true, inToolbox: true, inOverlayBuild: true, config: { title: 'Sound Board', triggerOnly: true, pads: wrongLabels.map((label, i) => ({ id: `wrong-pad-${i + 1}`, label, assetKey: wrongFiles[i] })) } };
const withWrong = yippee();
withWrong.gameTools = [wrong];
withWrong.controls = [{ id: 'c-wrong', label: 'Show Sound Board', action: 'audio.toggle.board-wrong', detail: 'Press once to show; press the same button again to remove.', toolIds: ['board-wrong'] }];
const wrongHealed = healProjectDocument(withWrong);
assert.equal(wrongHealed.gameTools.filter(t => t.type === 'sound-board').length, 1);
const replaced = boardOf(wrongHealed);
assert.equal(replaced.id, YIPPEE_SOUND_BOARD_TOOL_ID);
assert.deepEqual(roundTrip(cleanSoundPads(replaced.config.pads).map(p => p.label)), labels);
assert.deepEqual(roundTrip(cleanSoundPads(replaced.config.pads).map(p => p.assetKey)), files);
assert(!wrongHealed.controls.some(c => (c.action || '').startsWith('audio.toggle.')), 'no toggle remains after the wrong board is replaced');

// Any other project is left untouched — no auto-wiring.
const otherProject = yippee();
otherProject.id = 'project-someone-else';
assert.equal(healProjectDocument(otherProject), otherProject);

// The published snapshot is healed too, so the board reaches the
// live game at publish time — the PR #286 failure (a repair living
// only in the builder's in-memory project never reaches the live
// game) does not repeat for the board.
const withSnapshot = yippee();
withSnapshot.publishedSnapshot = yippee();
const snapHealed = healProjectDocument(withSnapshot);
assert(boardOf(snapHealed.publishedSnapshot), 'snapshot gets the board');
assert.equal(cleanSoundPads(boardOf(snapHealed.publishedSnapshot).config.pads).length, 18);
assert(!snapHealed.publishedSnapshot.controls.some(c => (c.action || '').startsWith('audio.toggle.')), 'snapshot gets no toggle');

// The seeded board counts as finished, so the temporary "Create
// sound board" button (PR #276) leaves the add list once the board
// is in place — and the board lists as a creation to edit.
assert.equal(hasFinishedSoundBoard(seeded), true);
assert(!availableAdditionTypes(seeded).map(t => t.id).includes('sound-board'), 'finished board: Create sound board leaves the add list');

// Pads bind by storageKey too: a clip stored under a key resolves
// to that key, the same lookup the overlay engine uses.
const keyed = yippee();
keyed.assets = files.map((file, i) => ({ name: file, storageKey: `snd-${String(i + 1).padStart(2, '0')}`, type: 'audio/mpeg', url: `https://example.test/${file}` }));
const keyedHealed = healProjectDocument(keyed);
assert.deepEqual(roundTrip(cleanSoundPads(boardOf(keyedHealed).config.pads).map(p => p.assetKey)), keyed.assets.map(a => a.storageKey));

// No overlay text about the board: there is no toggle to show
// the board's face (visible starts false and nothing flips it),
// and the seeded tool carries no surprise wording anywhere in its
// name, title or labels.
const haystack = JSON.stringify([board.name, board.config.title, ...cleanSoundPads(board.config.pads).map(p => p.label)]).toLowerCase();
assert(!haystack.includes('surprise') && !haystack.includes('smoothent'), 'no surprise wording');
console.log('PASS: Yippee Ki Yay sound board seeded with 18 pads; no Show Sound Board button — the heal mints none and strips any leftover; idempotent; snapshot healed; Create sound board leaves the add list once in place; wrong finished board replaced by the canonical board.');
