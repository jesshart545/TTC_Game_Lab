const assert = require('node:assert/strict'), load = require('./load.cjs');
const roundTrip = value => JSON.parse(JSON.stringify(value));
const { additionTypes, availableAdditionTypes, hasFinishedSoundBoard, creationsForType } = load('lib/build-guide.ts');
const { addCreationControl } = load('lib/build-controls.ts');
const { toolDefaults } = load('lib/game-tools.ts');
const { cleanSoundPads, MAX_SOUND_PADS } = load('lib/sound-board.ts');

// A sound board / DJ deck can be created in Set the Stage without Jewel
// (Jessica, 2026-12-17): the only way to make one was asking Jewel, and
// Jewel is down — and a board made from the Imagine and Create shelf
// stays empty, so the Library (real content only) hides it and its pad
// editor is unreachable. Adding both music tools to the Set the Stage
// addition guide gives every creator the same create + connect + edit
// flow the other tools already have: "Create sound board" in the
// Library Tools tab, "Add to dashboard" on the popup, and the board's
// own editor to fill the pads from the project's audio.

const types = additionTypes.map(t => t.id);
for (const type of ['sound-board', 'dj-deck']) {
  assert(types.includes(type), `additionTypes offers ${type} in Set the Stage`);
}
assert.equal(additionTypes.find(t => t.id === 'sound-board').label, 'Sound Board');
assert.equal(additionTypes.find(t => t.id === 'dj-deck').label, 'DJ Deck');

// The "Create a new tool" row in Set the Stage's Library Tools tab is
// the available addition types minus the asset / card / composition /
// YouTube kinds. With no board, both music tools survive that filter,
// so their Create buttons render.
const creatableFor = project => availableAdditionTypes(project)
  .filter(t => !['image', 'video', 'audio', 'composition', 'question-card', 'blank-card', 'youtube'].includes(t.id))
  .map(t => t.id);
const noBoard = { assets: [], gameTools: [], compositions: [], controls: [] };
assert(creatableFor(noBoard).includes('sound-board'), 'Create sound board renders in the Tools tab');
assert(creatableFor(noBoard).includes('dj-deck'), 'Create dj deck renders in the Tools tab');

// A board with pads is a connectable creation; an empty one is not
// (the Library's real-content rule is unchanged — an empty board is
// still blank, it is just creatable and fillable now).
const board = { id: 'board-1', type: 'sound-board', name: 'Sound Board', enabled: true, config: { title: 'Sound Board', pads: [{ id: 'p1', label: 'Yippee-ki-yay', assetKey: 'segment-01.mp3' }] } };
const emptyBoard = { id: 'board-2', type: 'sound-board', name: 'Sound Board', enabled: true, config: { title: 'Sound Board', pads: [] } };
const deck = { id: 'deck-1', type: 'dj-deck', name: 'DJ Deck', enabled: true, config: { title: 'DJ Deck', tracks: ['song-1'], poolIds: [], crossfadeSeconds: 4 } };
const emptyDeck = { id: 'deck-2', type: 'dj-deck', name: 'DJ Deck', enabled: true, config: { title: 'DJ Deck', tracks: [], poolIds: [], crossfadeSeconds: 4 } };
const p = { assets: [{ name: 'segment-01.mp3', type: 'audio/mpeg', url: 'https://example.test/segment-01.mp3' }, { name: 'song-1', type: 'audio/mpeg', url: 'https://example.test/song-1.mp3' }], gameTools: [board, emptyBoard, deck, emptyDeck], compositions: [], controls: [] };
assert.deepEqual(creationsForType(p, 'sound-board').map(c => c.id), ['board-1']);
assert.deepEqual(creationsForType(p, 'dj-deck').map(c => c.id), ['deck-1']);

// The button is per-project and temporary (Jessica, 2026-12-17): once
// a board with pads is in place, Sound Board leaves the add list — no
// second board by accident, and the button does not linger. An empty
// board is not finished, so the button stays while it is being filled.
// The finished board still lists as a creation to edit (pinned above),
// and DJ Deck is untouched by any of it.
assert.equal(hasFinishedSoundBoard(noBoard), false);
assert(availableAdditionTypes(noBoard).map(t => t.id).includes('sound-board'), 'no board: Sound Board is offered');
const onlyEmpty = { assets: [], gameTools: [emptyBoard], compositions: [], controls: [] };
assert.equal(hasFinishedSoundBoard(onlyEmpty), false, 'an empty board is not finished');
assert(availableAdditionTypes(onlyEmpty).map(t => t.id).includes('sound-board'), 'empty board: Create sound board stays');
assert.equal(hasFinishedSoundBoard(p), true, 'a board with pads is finished');
assert(!availableAdditionTypes(p).map(t => t.id).includes('sound-board'), 'finished board: Sound Board leaves the add list');
assert(availableAdditionTypes(p).map(t => t.id).includes('dj-deck'), 'finished board: DJ Deck is unchanged');
assert(!creatableFor(p).includes('sound-board'), 'finished board: Tools tab hides Create sound board');
assert(creatableFor(p).includes('dj-deck'), 'finished board: Tools tab still offers Create dj deck');

// Eighteen pads fit the board: the Yippee Ki Yay board (15 iconic
// lines + We are in charge + Ho-ho-ho + Double Jeopardy) is under
// the 24-pad cap, and every pad keeps its label and asset binding
// through the cleaner the editor and the runtime both read.
const eighteen = Array.from({ length: 18 }, (_, i) => ({ id: `pad-${i + 1}`, label: `Pad ${i + 1}`, assetKey: `clip-${i + 1}.mp3` }));
assert(18 <= MAX_SOUND_PADS, '18 pads fit under the board cap');
assert.equal(cleanSoundPads(eighteen).length, 18);
assert.deepEqual(roundTrip(cleanSoundPads(eighteen).map(x => x.assetKey)), eighteen.map(x => x.assetKey));

// Create + put on the dashboard: wiring a fresh sound-board tool mints
// exactly one Show / remove dashboard button (the Bank's model — the
// sounds play from the overlay either way), places the tool in the
// overlay build, and a second connect adds no duplicate button.
for (const [type, label] of [['sound-board', 'Sound Board'], ['dj-deck', 'DJ Deck']]) {
  const tool = { id: `${type}-new`, type, name: label, enabled: true, config: toolDefaults(type) };
  const base = { assets: [], gameTools: [tool], controls: [] };
  const wired = addCreationControl(base, 'tool', tool.id).project;
  const toggle = wired.controls.find(c => c.action === `audio.toggle.${tool.id}`);
  assert(toggle, `${label} gets its dashboard button`);
  assert.equal(toggle.label, `Show ${label}`);
  assert.equal(toggle.toolIds.length, 1);
  assert.equal(toggle.toolIds[0], tool.id);
  assert.equal(wired.controls.filter(c => c.action === `audio.toggle.${tool.id}`).length, 1);
  const saved = wired.gameTools.find(t => t.id === tool.id);
  assert.equal(saved.inToolbox, true);
  assert.equal(saved.inOverlayBuild, true);
  assert.equal(saved.config.triggerOnly, true);
  const again = addCreationControl(wired, 'tool', tool.id).project;
  assert.equal(again.controls.filter(c => c.action === `audio.toggle.${tool.id}`).length, 1, 'reconnecting adds no duplicate button');
}
console.log('PASS: sound board and DJ deck are creatable in Set the Stage without Jewel; a filled board lists as a creation; wiring mints one Show dashboard button; 18 pads fit the board.');
