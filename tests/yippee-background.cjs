const assert = require('node:assert/strict'), load = require('./load.cjs');
const roundTrip = value => JSON.parse(JSON.stringify(value));
const { seedYippeeBackground, findYippeeBackdropVideo } = load('lib/yippee-background.ts');
const { healProjectDocument } = load('lib/sequence-repair.ts');

const YIPPEE = 'project-1794933069810';
const DROP_FILE = 'yippee-ki-yay-three-strikes-drop-psycho-1920x1080.mp4';

// The three videos in the Yippee Library: the opening-sequence
// countdown clip ("GAME STARTING IN", 13 seconds), the drop clip
// (the three-strikes fall), and the looping backdrop video (the Die
// Hard backdrop, set as the overlay's backdrop, playing on a
// continual loop). Only the third is the base background.
const opener = { name: 'game-starting-countdown.mp4', type: 'video/mp4', url: 'https://example.test/countdown.mp4' };
const drop = { name: DROP_FILE, type: 'video/mp4', url: `https://example.test/${DROP_FILE}` };
const backdrop = { name: 'die-hard-backdrop-loop.mp4', type: 'video/mp4', url: 'https://example.test/backdrop.mp4' };
const yippee = (assets = [opener, drop, backdrop], controls = [], compositions = []) => ({
  id: YIPPEE, name: 'Yippee Ki Yay', assets: roundTrip(assets), gameTools: [], controls: roundTrip(controls), compositions: roundTrip(compositions),
});
const backgroundOf = project => (project.assets || []).find(a => a.role === 'background');

// The backdrop is the video that is neither the countdown nor the
// drop clip — found by exclusion, not by a guessed file name.
assert.equal(findYippeeBackdropVideo(yippee()).name, backdrop.name);
assert.equal(findYippeeBackdropVideo(yippee([opener, drop])), undefined);
assert.equal(findYippeeBackdropVideo(yippee([])), undefined);
// A video with neither a url nor a storageKey has no playable
// address, so it is not the backdrop.
assert.equal(findYippeeBackdropVideo(yippee([{ name: 'loop.mp4', type: 'video/mp4' }])), undefined);
// The opener is excluded by its name markers even without the
// Play countdown control wiring it.
assert.equal(findYippeeBackdropVideo(yippee([{ name: 'countdown-clip.mp4', type: 'video/mp4', url: 'https://example.test/c.mp4' }, backdrop])).name, backdrop.name);
// The opener is excluded by the Play countdown control's wiring
// even when its name says nothing about a countdown.
const wiredOpener = { name: 'clip-1.mp4', type: 'video/mp4', storageKey: 'uploads/clip-1.mp4', url: '' };
const wiredControls = [{ id: 'play-countdown', label: 'Play countdown', action: 'asset.play.uploads/clip-1.mp4' }];
assert.equal(findYippeeBackdropVideo(yippee([wiredOpener, drop, backdrop], wiredControls)).name, backdrop.name);

// No background designated: the heal designates the looping
// backdrop video — role "background", filed and placed — and
// leaves the countdown and the drop clip exactly as they were.
const seeded = seedYippeeBackground(yippee());
const designated = backgroundOf(seeded);
assert(designated, 'heal designates the backdrop video as the background');
assert.equal(designated.name, backdrop.name);
assert.equal(designated.role, 'background');
assert.equal(designated.inProject, true);
assert.equal(designated.inOverlayBuild, true);
assert.equal(seeded.assets.find(a => a.name === opener.name).role, undefined);
assert.equal(seeded.assets.find(a => a.name === DROP_FILE).role, undefined);
// The seed also designates a backdrop that was never placed at
// all — filing and placement are both part of the designation.
const unplaced = seedYippeeBackground(yippee([{ ...opener }, { ...drop }, { name: backdrop.name, type: 'video/mp4', storageKey: 'uploads/backdrop.mp4', url: '' }]));
assert.equal(backgroundOf(unplaced).name, backdrop.name);
assert.equal(backgroundOf(unplaced).inProject, true);
assert.equal(backgroundOf(unplaced).inOverlayBuild, true);
// When two videos could be the backdrop, the one already placed
// on the overlay is the backdrop over an unplaced one.
const other = { name: 'extra-clip.mp4', type: 'video/mp4', url: 'https://example.test/extra.mp4' };
const placedFirst = seedYippeeBackground(yippee([{ ...opener }, { ...drop }, { ...backdrop, inOverlayBuild: true }, other]));
assert.equal(backgroundOf(placedFirst).name, backdrop.name);

// A background already designated (placed) stands untouched —
// the seed returns the same project reference, never a second
// background.
const already = yippee([{ ...opener }, { ...drop }, { ...backdrop, role: 'background', inProject: true, inOverlayBuild: true }]);
assert.equal(seedYippeeBackground(already), already);
// A background-role asset that is not placed yet is placed, not
// re-designated onto a different video.
const unplacedDesignated = yippee([{ ...opener }, { ...drop }, { ...backdrop, role: 'background', inProject: true, inOverlayBuild: false }]);
const placed = seedYippeeBackground(unplacedDesignated);
assert.equal(backgroundOf(placed).name, backdrop.name);
assert.equal(backgroundOf(placed).inOverlayBuild, true);
assert.equal(placed.assets.filter(a => a.role === 'background').length, 1);

// Any other project is left untouched.
const otherProject = { id: 'project-other', name: 'Other', assets: roundTrip([opener, drop, backdrop]), gameTools: [], controls: [], compositions: [] };
assert.equal(seedYippeeBackground(otherProject), otherProject);
// No videos at all: nothing to designate.
const noVideos = yippee([]);
assert.equal(seedYippeeBackground(noVideos), noVideos);

// The heal wires the seed in for the draft AND the published
// snapshot: both get the backdrop designated.
const withSnapshot = yippee();
withSnapshot.publishedSnapshot = yippee();
const healed = healProjectDocument(withSnapshot);
assert.equal(backgroundOf(healed).name, backdrop.name);
assert.equal(backgroundOf(healed.publishedSnapshot).name, backdrop.name);
// The heal is idempotent: a second run changes nothing.
assert.equal(healProjectDocument(healed), healed);
