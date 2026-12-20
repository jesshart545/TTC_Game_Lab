const assert = require('node:assert/strict'), fs = require('node:fs'), load = require('./load.cjs');
const roundTrip = value => JSON.parse(JSON.stringify(value));
const { cardTransition, cardPhase, freshCardState } = load('lib/question-cards.ts');

// Choose a Would You Rather picture (Jessica, 2026-12-20): a dashboard
// button opens a pop-up with the WYR picture library; the host picks a
// specific one to use instead of the random draw. Picking one STAGES it
// (the 'stage' card action) — it replaces the random draw and waits
// backstage until the Would You Rather button shows it. The random draw
// stays the default: unless the host presses the chooser button before
// the Would You Rather button, the wheel's random draw stands.
const YIPPEE = 'project-1794933069810';
const IMAGES = ['wyr-01.png', 'wyr-02.png', 'wyr-03.png'];
const assets = IMAGES.map(name => ({ name, storageKey: name, type: 'image/png', url: `https://example.test/${name}` }));
const project = {
  id: YIPPEE, name: 'Yippee Ki Yay', assets: roundTrip(assets),
  assetPools: [{ id: 'pool-wyr', name: 'Would You Rather', assetKeys: [...IMAGES] }],
  gameTools: [],
};
const wyr = { id: 'wyr-1', type: 'random-picker', name: 'Would You Rather', enabled: true, inOverlayBuild: true, config: { source: 'images', assetPoolId: 'pool-wyr' } };
const fresh = () => freshCardState();
const stage = (state, id) => roundTrip(cardTransition(project, wyr, state, 'stage', 1000, undefined, id));
const toggle = (state, random) => roundTrip(cardTransition(project, wyr, state, 'toggle', 1000, random));
const draw = (state, random) => roundTrip(cardTransition(project, wyr, state, 'draw', 1000, random));

// 1. Staging a specific image does NOT show it: it stays backstage
// (cleared) with the choice marked, and used[] untouched.
const staged = stage(fresh(), 'wyr-01.png');
assert.equal(staged.cleared, true, 'a staged choice stays hidden until the Would You Rather button shows it');
assert.equal(staged.question.id, 'wyr-01.png');
assert.equal(staged.selectedAssetKey, 'wyr-01.png');
assert.equal(staged.stagedChoice, true);
assert.deepEqual(staged.used, [], 'a staged choice does not count against the no-repeat rule');
assert.equal(staged.frameDrawn, undefined, 'a staged choice sets no frame flag while hidden');
assert.equal(cardPhase(project, wyr, staged), 'hidden', 'the staged choice renders nothing on the overlay');

// 2. Staging requires a cleared state — the host removes the current
// image first, exactly like a manual pick.
const showing = toggle(fresh(), () => 0);
assert.equal(showing.cleared, false);
assert.throws(() => stage(showing, 'wyr-02.png'), /Remove the current item before showing another/);

// 3. Staging an unknown entry throws.
assert.throws(() => stage(fresh(), 'no-such-image.png'), /Choose an entry from this picker first/);

// 4. The Would You Rather button shows the staged choice instead of a
// fresh random draw. The random function would pick the LAST image
// (0.99 of 3); the button must still show the staged FIRST one.
const shown = toggle(staged, () => 0.99);
assert.equal(shown.cleared, false);
assert.equal(shown.question.id, 'wyr-01.png', 'the button shows the staged choice, not a random draw');
assert.equal(shown.selectedAssetKey, 'wyr-01.png');
assert.equal(shown.stagedChoice, false, 'the staged choice is consumed once shown');
assert.equal(shown.frameDrawn, true, 'the shown choice carries the frame like a draw');
assert.equal(cardPhase(project, wyr, shown), 'question');

// 5. After the staged choice is shown and hidden, the next press draws
// a fresh random one again — the choice does not stick.
const hidden = toggle(shown, () => 0.99);
assert.equal(hidden.cleared, true);
const redrawn = toggle(hidden, () => 0.99);
assert.equal(redrawn.question.id, 'wyr-03.png', 'the round after a staged choice draws randomly again');
assert.equal(redrawn.cleared, false);

// 6. With no staged choice, the button draws randomly exactly as before.
const randomDrawn = toggle(fresh(), () => 0);
assert.equal(randomDrawn.question.id, 'wyr-01.png');
assert.equal(randomDrawn.cleared, false);

// 7. A staged choice stays available for later random draws: staging
// never appends to used[], so a later random draw can still pick it.
const stagedSecond = stage(fresh(), 'wyr-02.png');
assert.deepEqual(stagedSecond.used, []);
const laterDraw = draw(stagedSecond, () => 0.5);
assert.equal(laterDraw.question.id, 'wyr-02.png', 'the staged image stays in the pool for random draws');
assert.deepEqual(laterDraw.used, ['wyr-02.png']);

// 8. A fresh draw replaces a pending staged choice (and clears the mark),
// so the toggle after it draws randomly instead of re-showing the old pick.
const replaced = draw(stage(fresh(), 'wyr-01.png'), () => 0.99);
assert.equal(replaced.question.id, 'wyr-03.png');
assert.equal(replaced.stagedChoice, false);

// 9. The published dashboard can run the stage action: the live-cards
// API allowlist must include it, or the chooser's pick would be
// rejected with "Invalid card action" on the host dashboard.
const route = fs.readFileSync('app/api/live/[slug]/cards/route.ts', 'utf8');
assert.match(route, /'stage'/, 'the live-cards route must allow the stage action');
