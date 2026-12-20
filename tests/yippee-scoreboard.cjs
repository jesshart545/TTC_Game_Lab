const assert = require('node:assert/strict'), load = require('./load.cjs');
const roundTrip = value => JSON.parse(JSON.stringify(value));
const { seedYippeeScoreboard, YIPPEE_SCOREBOARD_TOOL_ID, YIPPEE_SCOREBOARD_TEAMS, YIPPEE_SCOREBOARD_TEAM_IDS } = load('lib/yippee-scoreboard.ts');
const { healProjectDocument } = load('lib/sequence-repair.ts');

const YIPPEE = 'project-1794933069810';
const TEAMS = ['Team 1', 'Team 2', 'Team 3', 'Team 4'];
const TEAM_IDS = ['yippee-team-1', 'yippee-team-2', 'yippee-team-3', 'yippee-team-4'];
const yippee = () => ({ id: YIPPEE, name: 'Yippee Ki Yay', gameTools: [], controls: [], compositions: [] });
const boardOf = project => project.gameTools.find(t => t.type === 'scoreboard');

// The canonical board: four teams, in the frame's order — Team 1
// top-left, Team 2 top-right, Team 3 bottom-left, Team 4
// bottom-right — starting at 0 strikes and 0 immunities.
assert.deepEqual(roundTrip(YIPPEE_SCOREBOARD_TEAMS), ['Team 1', 'Team 2', 'Team 3', 'Team 4']);
assert.deepEqual(roundTrip(YIPPEE_SCOREBOARD_TEAM_IDS), ['yippee-team-1', 'yippee-team-2', 'yippee-team-3', 'yippee-team-4']);

// No board: the heal seeds the canonical scoreboard — one area for
// the host to control scoring, and the four scoreboards on the
// question card mirror it (the host panel and the overlay read the
// same card state).
const seeded = healProjectDocument(yippee());
const board = boardOf(seeded);
assert(board, 'heal seeds the scoreboard');
assert.equal(board.id, YIPPEE_SCOREBOARD_TOOL_ID);
assert.equal(board.type, 'scoreboard');
assert.equal(board.name, 'Scoreboard');
assert.equal(board.enabled, true);
assert.equal(board.inToolbox, true);
assert.equal(board.inOverlayBuild, true);
assert.equal(board.config.scoreMode, 'strikes');
assert.equal(board.config.triggerOnly, true);
assert.deepEqual(roundTrip(board.config.entries.map(e => e.name)), TEAMS);
assert.deepEqual(roundTrip(board.config.entries.map(e => e.id)), TEAM_IDS);
assert.deepEqual(roundTrip(board.config.entries.map(e => e.score)), [0, 0, 0, 0]);
assert.deepEqual(roundTrip(board.config.entries.map(e => e.immunities)), [0, 0, 0, 0]);

// The seed is idempotent: healing a seeded board changes nothing,
// so no save-back is triggered on every load.
assert.equal(healProjectDocument(seeded), seeded, 'second heal returns the same reference');

// A correct board is never touched — the creator's board stands,
// even when it carries its own id. (The heal still seeds the
// unrelated Background-only buttons, so the check is on the board
// itself, not the whole document reference.)
const other = { id: 'board-other', type: 'scoreboard', name: 'Scoreboard', enabled: true, inToolbox: true, inOverlayBuild: true, config: { scoreMode: 'strikes', triggerOnly: true, entries: ['Team 1', 'Team 2', 'Team 3', 'Team 4'].map((name, i) => ({ id: `other-team-${i + 1}`, name, score: 0, immunities: 0 })) } };
const withOther = yippee();
withOther.gameTools = [other];
const otherHealed = healProjectDocument(withOther);
assert.equal(otherHealed.gameTools.filter(t => t.type === 'scoreboard').length, 1);
assert.deepEqual(roundTrip(boardOf(otherHealed)), roundTrip(other));

// A disabled board is enabled and placed in the overlay build, not
// duplicated — one board.
const disabled = { id: 'board-disabled', type: 'scoreboard', name: 'Scoreboard', enabled: false, config: { scoreMode: 'strikes', entries: ['Team 1', 'Team 2', 'Team 3', 'Team 4'].map((name, i) => ({ id: `d-team-${i + 1}`, name, score: 0, immunities: 0 })) } };
const withDisabled = yippee();
withDisabled.gameTools = [disabled];
const enabledHealed = healProjectDocument(withDisabled);
assert.equal(enabledHealed.gameTools.filter(t => t.type === 'scoreboard').length, 1);
assert.equal(boardOf(enabledHealed).id, 'board-disabled');
assert.equal(boardOf(enabledHealed).enabled, true);
assert.equal(boardOf(enabledHealed).inOverlayBuild, true);

// Wrong entries are repaired to the four teams in order, keeping
// each entry's id by position so live state keyed by it survives.
const wrongEntries = { id: 'board-wrong-names', type: 'scoreboard', name: 'Scoreboard', enabled: true, inToolbox: true, inOverlayBuild: true, config: { scoreMode: 'strikes', triggerOnly: true, entries: [{ id: 'e-1', name: 'Red', score: 0, immunities: 0 }, { id: 'e-2', name: 'Blue', score: 0, immunities: 0 }] } };
const withWrongEntries = yippee();
withWrongEntries.gameTools = [wrongEntries];
const repairedEntries = healProjectDocument(withWrongEntries);
assert.equal(repairedEntries.gameTools.filter(t => t.type === 'scoreboard').length, 1);
assert.deepEqual(roundTrip(boardOf(repairedEntries).config.entries.map(e => e.name)), ['Team 1', 'Team 2', 'Team 3', 'Team 4']);
assert.deepEqual(roundTrip(boardOf(repairedEntries).config.entries.map(e => e.id)), ['e-1', 'e-2', 'yippee-team-3', 'yippee-team-4']);

// A points board is converted to strikes — the frame has strike
// squares and immunity plates, so only strikes can drive its
// marks — keeping its id.
const points = { id: 'board-points', type: 'scoreboard', name: 'Scoreboard', enabled: true, inToolbox: true, inOverlayBuild: true, config: { scoreMode: 'points', triggerOnly: true, entries: ['Team 1', 'Team 2', 'Team 3', 'Team 4'].map((name, i) => ({ id: `p-team-${i + 1}`, name, score: 0, immunities: 0 })) } };
const withPoints = yippee();
withPoints.gameTools = [points];
const converted = healProjectDocument(withPoints);
assert.equal(converted.gameTools.filter(t => t.type === 'scoreboard').length, 1);
assert.equal(boardOf(converted).id, 'board-points');
assert.equal(boardOf(converted).config.scoreMode, 'strikes');

// One frame, one board: an extra scoreboard is removed.
const withExtra = yippee();
withExtra.gameTools = [roundTrip(other), { id: 'board-extra', type: 'scoreboard', name: 'Scoreboard', enabled: true, config: { scoreMode: 'strikes', entries: [] } }];
const deduped = healProjectDocument(withExtra);
assert.equal(deduped.gameTools.filter(t => t.type === 'scoreboard').length, 1);
assert.equal(boardOf(deduped).id, 'board-other');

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
assert.equal(boardOf(snapHealed.publishedSnapshot).config.scoreMode, 'strikes');
assert.deepEqual(roundTrip(boardOf(snapHealed.publishedSnapshot).config.entries.map(e => e.name)), ['Team 1', 'Team 2', 'Team 3', 'Team 4']);

// The seed itself is the unit under test too: a non-Yippee project
// passes through untouched.
assert.equal(seedYippeeScoreboard({ ...yippee(), id: 'project-someone-else' }).gameTools.length, 0);
console.log('PASS: Yippee Ki Yay scoreboard seeded with four teams; correct board stands; disabled, wrong-entry and points boards repaired; extras removed; snapshot healed.');
