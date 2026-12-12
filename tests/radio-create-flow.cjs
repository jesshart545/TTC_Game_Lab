const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load.cjs');

// Values loaded through the vm test loader live in another realm, so
// structural comparisons go through JSON rather than deepStrictEqual.
const eq = (actual, expected, msg) => assert.equal(JSON.stringify(actual), JSON.stringify(expected), msg);

const root = path.join(__dirname, '..');
const kinds = load('lib/project-kinds.ts');
const { isKindComingSoon, isKindGatedFor, setupPiecesForKind, projectKindInfo, canUseRadioKind, radioPilotEmails } = kinds;
const projectLib = load('lib/project.ts');
const flow = fs.readFileSync(path.join(root, 'app/project/new/flow.tsx'), 'utf8');
const projectTs = fs.readFileSync(path.join(root, 'lib/project.ts'), 'utf8');

// Radio create flow (Jessica, 2026-11-23): the format question comes
// FIRST — radio/DJ live stream or karaoke live — then the title (both
// branches), then, on the radio/DJ branch only, what kind of music show
// it is (that answer is the theme that seeds Jewel). No pieces step.
// The kind stays Coming Soon for everyone except two pilot accounts
// (Jessica, 2026-11-25: ladylovelace0627@gmail.com and
// sycoinc23@gmail.com), entitled by EMAIL so the two of them can finish
// the builder together — this supersedes the 2026-11-23 admin-role
// exemption: another admin's account stays gated like any other.

// 1. The gate: the two pilot emails can create radio; everyone else
// stays gated, whatever their role. The raw Coming Soon flags do not
// move, and no other kind's gate changes.
assert.equal(isKindGatedFor('radio', 'ladylovelace0627@gmail.com'), false, 'Jessica can start a radio project');
assert.equal(isKindGatedFor('radio', 'sycoinc23@gmail.com'), false, 'sycoinc23 can start a radio project on his email alone — no admin role assumed');
assert.equal(isKindGatedFor('radio', 'LadyLovelace0627@Gmail.com'), false, 'the entitlement match is case-insensitive');
assert.equal(isKindGatedFor('radio', 'fellow-admin@example.com'), true, 'a generic admin email stays gated — the admin role no longer exempts');
assert.equal(isKindGatedFor('radio', 'regular-user@example.com'), true, 'a regular user still cannot start a radio project');
assert.equal(isKindGatedFor('radio', null), true, 'an unknown viewer stays gated');
assert.equal(isKindGatedFor('radio', undefined), true, 'no email, no entry');
assert.equal(isKindGatedFor('multiplayer', 'ladylovelace0627@gmail.com'), false, 'multiplayer stays open to a pilot account');
assert.equal(isKindGatedFor('multiplayer', null), false, 'multiplayer is live for all users (PR #222) and stays that way');
assert.equal(isKindGatedFor('gameshow', null), false, 'gameshow stays open');
assert.equal(isKindGatedFor('talk', null), false, 'talk stays open');
assert.equal(isKindGatedFor(undefined, 'sycoinc23@gmail.com'), false, 'unset kind is never gated');
// The entitlement list itself: exactly the two pilot accounts.
eq(radioPilotEmails(), ['ladylovelace0627@gmail.com', 'sycoinc23@gmail.com'], 'the radio pilot list is exactly the two accounts');
assert.equal(canUseRadioKind('ladylovelace0627@gmail.com'), true, 'canUseRadioKind: Jessica is entitled');
assert.equal(canUseRadioKind('SYCOINC23@GMAIL.COM'), true, 'canUseRadioKind: sycoinc23 is entitled, any case');
assert.equal(canUseRadioKind('fellow-admin@example.com'), false, 'canUseRadioKind: another admin is not entitled');
assert.equal(canUseRadioKind(''), false, 'canUseRadioKind: an empty email is not entitled');
assert.equal(canUseRadioKind(null), false, 'canUseRadioKind: null is not entitled');
assert.equal(canUseRadioKind(undefined), false, 'canUseRadioKind: undefined is not entitled');
assert.equal(isKindComingSoon('radio'), true, 'radio is still a Coming Soon kind');
assert.equal(isKindComingSoon('multiplayer'), false, 'multiplayer is no longer a Coming Soon kind (PR #222)');
console.log('PASS: radio is open to the two pilot accounts by email only; every other viewer and kind is gated exactly as before.');

// 2. Card copy: every radio show is a music show (Jessica, 2026-11-23) —
// talk programs belong to Talk Show, so the card never advertises talk.
const radioInfo = projectKindInfo('radio');
assert(radioInfo, 'radio kind card exists');
assert(!/talk radio/i.test(radioInfo.description), 'radio card no longer advertises talk radio');
assert(/music/i.test(radioInfo.description), 'radio card copy is music-only');
console.log('PASS: radio kind card advertises music shows only — no talk radio.');

// 3. The format question stands alone as its own pictured step —
// radio/DJ live stream or karaoke live — before the title screen.
// The title is asked on both branches, and the music-show question
// exists only on the radio/DJ branch.
assert(flow.includes('screen === "radio-choice"'), 'radio has its own standalone format-choice screen');
const choiceAt = flow.indexOf('screen === "radio-choice"');
const scratchAt = flow.indexOf('{screen === "scratch"');
assert(choiceAt >= 0 && choiceAt < scratchAt, 'the format choice renders before the scratch screen — the question comes first, alone');
const choiceStep = flow.slice(choiceAt, scratchAt);
assert(choiceStep.includes('Is this a radio/DJ live stream, or a karaoke live?'), 'the choice step asks the format question as its heading');
assert(choiceStep.includes('pickRadioBranch("radio-dj")'), 'the radio/DJ choice picks the radio-dj branch');
assert(choiceStep.includes('pickRadioBranch("karaoke")'), 'the karaoke choice picks the karaoke branch');
assert(choiceStep.includes('/redesign/kind-radio.webp'), 'the choice step is pictured, not words alone');
assert(!choiceStep.includes('np-nameinput'), 'no title field stands on the choice step — nothing is asked until a choice is picked');
assert(flow.includes('function pickRadioBranch(branch: RadioBranch)'), 'picking a choice goes through the branch picker');
assert(flow.includes('if (next === "radio")') && flow.includes('setScreen("radio-choice")'), 'choosing the radio kind opens the choice step, not the form');
const radioBranchStart = flow.indexOf(') : kind === "radio" ? (');
assert(radioBranchStart >= 0, 'the scratch screen has a dedicated radio branch');
const radioScreen = flow.slice(radioBranchStart, radioBranchStart + 2000);
assert(!radioScreen.includes('is this a radio/DJ live stream, or a karaoke live?'), 'the format question is not repeated on the title screen — it had its own step');
const titleAt = radioScreen.indexOf('aria-label="Show title"');
const musicAt = radioScreen.indexOf('aria-label="Tell Jewel what you envision for your show"');
assert(titleAt >= 0, 'the title is asked on the title screen');
assert(musicAt > titleAt, 'the music-show question follows the title');
assert(radioScreen.includes('radioBranch === "radio-dj" && ('), 'the music-show question renders only on the radio/DJ branch');
assert(flow.includes('if (kind === "radio" && !radioBranch) return;'), 'creation cannot start until a branch is picked');
assert(flow.includes('disabled={(kind === "radio" && !radioBranch) || (kind === "talk" && !talkBranch)}'), 'the Next button stays disabled until a branch is picked (radio, and talk likewise since the talk branch build)');
console.log('PASS: format question stands alone as its own pictured step, then title on both branches, music-show question on the radio/DJ branch only.');

// 4. No pieces step for radio — a scratch start carries no pieces.
// The pieces themselves are NOT deleted from the library: the kind
// functions still list them (they stay reachable through Jewel and
// the Library). The tiles row itself stands for gameshow and game
// night (Jessica, 2026-12-12: she has not ruled on the row, so it
// stays) — gated to kinds other than radio and talk.
eq(setupPiecesForKind('radio'), [], 'radio offers no setup pieces');
assert.equal(setupPiecesForKind('gameshow').length, 6, 'gameshow still offers the full shared list through Jewel and the Library');
eq(setupPiecesForKind('talk').map(p => p.id), ['question-cards', 'video-clips'], 'talk still offers only its own pieces');
assert(flow.includes('np-pieces'), 'the pieces grid is rendered on the start screen');
assert(flow.includes('setupPiecesForKind(kindInfo.id)'), 'the scratch screen offers pieces tiles for gameshow and game night');
assert(flow.includes('kind !== "radio" && kind !== "talk"'), 'the tiles row is gated away from radio and talk');
assert(flow.includes('scratch.pieces = [];'), 'a radio scratch start carries no pieces');
console.log('PASS: no pieces step for radio; the pieces remain available through Jewel and the Library.');

// 5. The chosen branch is stored on the created project: the scratch
// start carries it, creation stamps it onto the project record, and
// the field survives the project's JSON round trip.
assert(flow.includes('scratch.branch = radioBranch ?? undefined;'), 'the scratch start carries the picked branch');
assert(flow.includes('if (start.branch) project.radioBranch = start.branch;'), 'creation stamps the branch onto the project');
assert(projectTs.includes('export type RadioBranch = "radio-dj" | "karaoke";'), 'the branch type is defined with the project record');
assert(projectTs.includes('radioBranch?: RadioBranch;'), 'the project record carries the branch field');
const created = projectLib.createProject('');
created.kind = 'radio';
created.radioBranch = 'karaoke';
const roundTripped = JSON.parse(JSON.stringify(created));
assert.equal(roundTripped.kind, 'radio', 'kind survives the round trip');
assert.equal(roundTripped.radioBranch, 'karaoke', 'the stored branch survives the round trip');
console.log('PASS: the chosen branch is stored on the created project.');

// 6. Theme seeding: on the radio/DJ branch the music-show answer is the
// theme, seeded into gamePlan.theme at creation exactly like a talk or
// gameshow theme (that is what seeds Jewel). Karaoke carries no theme.
assert(flow.includes('scratch.theme = radioBranch === "radio-dj" ? theme.trim() || undefined : undefined;'), 'the radio/DJ music-show answer becomes the scratch theme');
const radioSeedAt = flow.indexOf('if (start.kind === "radio") {');
assert(radioSeedAt >= 0, 'creation has a radio stamping block');
const radioSeed = flow.slice(radioSeedAt, radioSeedAt + 400);
assert(radioSeed.includes('project.radioBranch = start.branch'), 'the radio block stamps the branch');
assert(radioSeed.includes('project.gamePlan = { ...(project.gamePlan || {}), theme: start.theme }'), 'the radio block seeds gamePlan.theme like the other kinds');
console.log('PASS: the radio/DJ music-show answer seeds the project theme; karaoke carries none.');

console.log('PASS: radio create flow — format first, branch stored, no pieces, two-account pilot gate.');
