const assert = require('node:assert/strict'), load = require('./load.cjs');
const roundTrip = value => JSON.parse(JSON.stringify(value));
const { healProjectDocument } = load('lib/sequence-repair.ts');
const { addCreationControl } = load('lib/build-controls.ts');

const YIPPEE = 'project-1794933069810';
const YT_ID = 'yt-1';

const youtubeTool = () => ({ id: YT_ID, type: 'youtube', name: 'YouTube search', enabled: true, inToolbox: true, inOverlayBuild: false, config: { triggerOnly: true } });
const searchButton = (label = 'Open YouTube search') => ({ id: 'open-yt', label, action: `tool.${YT_ID}`, detail: 'Open YouTube search in the host dashboard.', toolIds: [YT_ID] });
const clipCardButton = () => ({ id: 'clip', label: 'Clip Card', action: 'sequence', sequenceMode: 'all', chain: [], toolIds: [] });
const dropButton = () => ({ id: 'drop', label: 'Play Yippee-Ki-Yay Drop', action: 'asset.show.drop.mp4', titleOnly: true, toolIds: [] });
const playOpenerButton = () => ({ id: 'opener', label: 'Play Opener', action: 'sequence', sequenceMode: 'all', titleOnly: true, chain: [], toolIds: [] });
const yippee = (gameTools = [youtubeTool()], controls = [searchButton()]) => ({
  id: YIPPEE, name: 'Yippee Ki Yay', assets: [], gameTools: roundTrip(gameTools), controls: roundTrip(controls), compositions: [],
});

// The heal removes the "YouTube" button — the one whose only job
// is opening YouTube search (Jessica, 2026-12-19 19:07–19:09 CST):
// "we dont need a button to pull up the youtube search if we can
// just scroll down to the youtube search." The search panel is
// already on the dashboard further down, rendered from the enabled
// youtube tool — so the button comes out and the tool stays.
const healed = healProjectDocument(yippee());
assert.equal(healed.controls.some(c => c.action === `tool.${YT_ID}`), false);
assert.equal(healed.controls.some(c => c.id === 'open-yt'), false);
const tool = healed.gameTools.find(t => t.id === YT_ID);
assert(tool, 'the youtube tool itself stays');
assert.equal(tool.enabled, true);
assert.equal(tool.inToolbox, true);
// Idempotent: a second heal changes nothing.
assert.equal(healProjectDocument(healed), healed);

// Every label variant of the button comes out — the match is by
// ACTION (what the button does), not by its label. (Other seeds
// may add their own controls to the project, so assert on the
// youtube action specifically, not on the control count.)
for (const label of ['Open YouTube', 'Open YouTube Clip', 'Open YouTube clip']) {
  assert.equal(healProjectDocument(yippee([youtubeTool()], [searchButton(label)])).controls.some(c => c.action === `tool.${YT_ID}`), false);
}

// The other buttons stay: Clip Card, Drop, Play Opener. The Clip
// Card button is a sequence control and the Drop button is
// asset.show — neither is a `tool.<youtubeId>` control.
const withOthers = healProjectDocument(yippee([youtubeTool()], [searchButton(), clipCardButton(), dropButton(), playOpenerButton()]));
assert.equal(withOthers.controls.some(c => c.id === 'clip' && c.label === 'Clip Card'), true);
assert.equal(withOthers.controls.some(c => c.id === 'drop' && c.label === 'Play Yippee-Ki-Yay Drop'), true);
assert.equal(withOthers.controls.some(c => c.id === 'opener' && c.label === 'Play Opener'), true);
assert.equal(withOthers.controls.some(c => c.action === `tool.${YT_ID}`), false);

// A hidden (sequenceOnly) `tool.<youtubeId>` control is an internal
// step target, never a dashboard button — it stays.
const hidden = { ...searchButton(), id: 'hidden-yt', sequenceOnly: true };
assert.equal(healProjectDocument(yippee([youtubeTool()], [hidden])).controls.some(c => c.id === 'hidden-yt'), true);

// A `tool.<id>` control pointing at a NON-youtube tool stays.
const otherTool = { id: 'bank-1', type: 'bank', name: 'Bank', enabled: true, config: {} };
const otherButton = { id: 'open-bank', label: 'Show Bank', action: 'tool.bank-1', toolIds: ['bank-1'] };
const withBank = healProjectDocument(yippee([youtubeTool(), otherTool], [searchButton(), otherButton]));
assert.equal(withBank.controls.some(c => c.id === 'open-bank'), true);
assert.equal(withBank.controls.some(c => c.action === `tool.${YT_ID}`), false);

// A project that is not Yippee is left untouched.
const other = healProjectDocument({ ...yippee(), id: 'project-other' });
assert.equal(other.controls.some(c => c.id === 'open-yt'), true);

// The published snapshot loses the button too.
const withSnapshot = healProjectDocument({ ...yippee(), publishedSnapshot: yippee() });
assert.equal(withSnapshot.publishedSnapshot.controls.some(c => c.action === `tool.${YT_ID}`), false);
assert.equal(withSnapshot.publishedSnapshot.gameTools.some(t => t.id === YT_ID), true);

// Wiring a youtube tool mints NO button: the tool lands in the
// toolbox (so the search panel renders on the dashboard) and the
// returned controlId is the tool id — there is no button to select.
const wired = addCreationControl({ assets: [], gameTools: [{ id: YT_ID, type: 'youtube', name: 'YouTube search', enabled: true, inToolbox: false, inOverlayBuild: false, config: {} }], controls: [] }, 'tool', YT_ID);
assert.equal(wired.project.controls.length, 0);
assert.equal(wired.controlId, YT_ID);
const wiredTool = wired.project.gameTools.find(t => t.id === YT_ID);
assert.equal(wiredTool.inToolbox, true);
assert.equal(wiredTool.inOverlayBuild, false);
assert.equal(wiredTool.config.triggerOnly, true);

// Re-wiring a project that still has the button removes it.
const rewired = addCreationControl(yippee(), 'tool', YT_ID);
assert.equal(rewired.project.controls.some(c => c.action === `tool.${YT_ID}`), false);
assert.equal(rewired.project.gameTools.find(t => t.id === YT_ID).inToolbox, true);

console.log('PASS: YouTube search button removed from the Yippee dashboard; search panel (tool) stays; Clip Card, Drop and Play Opener untouched; wiring mints no button.');
