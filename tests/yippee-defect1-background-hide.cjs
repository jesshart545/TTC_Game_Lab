const assert = require('node:assert/strict');
const load = require('./load.cjs');

// Defect 1 (Jessica, 2026-12-17 21:20 CST): when a pull is triggered
// the main background is hidden and replaced by the question card —
// the card must not sit as a panel over the still-visible backdrop
// (backdrop video, title, wheel menu all showing around it). When
// the card is hidden (press 3) or a clip ends, the overlay reverts
// to the animated background. These tests fail if the background
// ever shows alongside a drawn card, or stays hidden after a clear.

const qc = load('lib/question-cards.ts');
const overlay = load('lib/overlay-background.ts');
const { createCardSystem, freshCardState, cardTransition, cardPhase, isOverlayCardShowing } = qc;
const { overlayBackgroundHidden, youtubeClipShowing } = overlay;

const NOW = 10000;

// ---------- The Trivia press cycle (the live defect) ----------
let p = {
  id: 'defect1', gameTools: [{ id: 'pool', type: 'trivia-list', enabled: true, config: { questions: [{ question: 'First question?', answer: 'First answer' }, { question: 'Second question?', answer: 'Second answer' }] } }], controls: [],
};
p = createCardSystem(p);
const card = p.gameTools.find(t => t.type === 'question-card');
assert.ok(card && card.inOverlayBuild, 'the question-card tool is staged for the overlay');

let state = freshCardState();
assert.equal(overlayBackgroundHidden(p, { [card.id]: state }, null, false, NOW), false, 'no card drawn: the looping background shows');
state = cardTransition(p, card, state, 'show', NOW, () => 0);
assert.equal(cardPhase(p, card, state, NOW), 'question', 'press 1 draws a question onto the card');
assert.equal(overlayBackgroundHidden(p, { [card.id]: state }, null, false, NOW), true, 'press 1 draws: the background is hidden and the question card replaces it');
state = cardTransition(p, card, state, 'reveal', NOW + 1000);
assert.equal(overlayBackgroundHidden(p, { [card.id]: state }, null, false, NOW + 1000), true, 'press 2 reveals the answer: the background stays hidden');
state = cardTransition(p, card, state, 'clear', NOW + 2000);
assert.equal(cardPhase(p, card, state, NOW + 2000), 'hidden', 'press 3 clears the card');
assert.equal(overlayBackgroundHidden(p, { [card.id]: state }, null, false, NOW + 2000), false, 'press 3 clears the card: the overlay reverts to the animated background');
state = cardTransition(p, card, state, 'show', NOW + 3000, () => 0);
assert.equal(overlayBackgroundHidden(p, { [card.id]: state }, null, false, NOW + 3000), true, 'press 4 draws the next question: the background hides again');

// ---------- Pick Five, Would You Rather, blank card ----------
const p2 = {
  id: 'defect1-pickers', gameTools: [
    { id: 'pickfive', type: 'random-picker', name: 'Pick Five', enabled: true, inOverlayBuild: true, config: {} },
    { id: 'wyr', type: 'random-picker', name: 'Would You Rather', enabled: true, inOverlayBuild: true, config: {} },
    { id: 'blank', type: 'blank-card', name: 'Blank Card', enabled: true, inOverlayBuild: true, config: {} },
    { id: 'score', type: 'scoreboard', name: 'Scoreboard', enabled: true, inOverlayBuild: true, config: {} },
  ], controls: [],
};
const drawn = { ...freshCardState(), cleared: false, question: { id: 'c1', question: 'Picked card', answer: '' }, shownAt: NOW };
assert.equal(isOverlayCardShowing(p2, { pickfive: drawn }, NOW), true, 'a Pick Five draw is a card showing');
assert.equal(overlayBackgroundHidden(p2, { pickfive: drawn }, null, false, NOW), true, 'Pick Five draw: background hidden');
assert.equal(isOverlayCardShowing(p2, { wyr: drawn }, NOW), true, 'a Would You Rather draw is a card showing');
assert.equal(overlayBackgroundHidden(p2, { wyr: drawn }, null, false, NOW), true, 'Would You Rather draw: background hidden');
assert.equal(overlayBackgroundHidden(p2, { pickfive: freshCardState() }, null, false, NOW), false, 'a cleared picker: background shows');
const blankShown = { ...freshCardState(), cleared: false, blankText: 'Host note', shownAt: NOW };
assert.equal(overlayBackgroundHidden(p2, { blank: blankShown }, null, false, NOW), true, 'a blank card showing: background hidden');
assert.equal(overlayBackgroundHidden(p2, { blank: freshCardState() }, null, false, NOW), false, 'a cleared blank card: background shows');

// A card tool that is not staged for the overlay never hides the
// background, even with a drawn state behind it.
const p3 = { id: 'defect1-unstaged', gameTools: [{ id: 'pickfive', type: 'random-picker', name: 'Pick Five', enabled: true, inOverlayBuild: false, config: {} }], controls: [] };
assert.equal(overlayBackgroundHidden(p3, { pickfive: drawn }, null, false, NOW), false, 'an unstaged picker draw does not hide the background');

// ---------- The scoreboard must NOT hide the background ----------
// After a Reset the scoreboard is always showing (its marks sit on
// the background itself), so counting it would hide the background
// forever after any Reset.
const scoreTool = p2.gameTools.find(t => t.id === 'score');
const scoreShown = cardTransition(p2, scoreTool, freshCardState(), 'new-game', NOW);
assert.equal(cardPhase(p2, scoreTool, scoreShown, NOW), 'question', 'the scoreboard is showing after a Reset');
assert.equal(overlayBackgroundHidden(p2, { score: scoreShown }, null, false, NOW), false, 'scoreboard alone showing: the background stays up');
assert.equal(overlayBackgroundHidden(p2, { score: scoreShown, pickfive: drawn }, null, false, NOW), true, 'scoreboard plus a drawn card: the card still hides the background');

// ---------- The video clip card ----------
assert.equal(youtubeClipShowing(null), false, 'no clip: nothing showing');
assert.equal(youtubeClipShowing({ action: 'play', end: null, position: 0 }), true, 'a playing clip is showing');
assert.equal(youtubeClipShowing({ action: 'resume', end: null, position: 12 }), true, 'a resumed clip is showing');
assert.equal(youtubeClipShowing({ action: 'pause', end: null, position: 12 }), true, 'a paused clip still has its frame up');
assert.equal(youtubeClipShowing({ action: 'stop', end: null, position: 0 }), false, 'a stopped clip is not showing');
assert.equal(youtubeClipShowing({ action: 'play', end: 60, position: 59 }), true, 'a clip before its end is showing');
assert.equal(youtubeClipShowing({ action: 'play', end: 60, position: 60 }), false, 'a clip at its end is not showing');
assert.equal(overlayBackgroundHidden(p, {}, { action: 'play', end: null, position: 0 }, false, NOW), true, 'a clip playing with no card: background hidden');
assert.equal(overlayBackgroundHidden(p, {}, null, false, NOW), false, 'clip ended and no card: background comes back');

// ---------- Background-only mode always shows the background ----------
// In background-only mode the card is never rendered, so the
// background must show even while a card state is live behind it.
assert.equal(overlayBackgroundHidden(p, { [card.id]: { ...freshCardState(), cleared: false, question: { id: 'q1', question: 'Q?', answer: 'A' }, shownAt: NOW } }, null, true, NOW), false, 'background-only with a card live behind it: background shows');
assert.equal(overlayBackgroundHidden(p, {}, { action: 'play', end: null, position: 0 }, true, NOW), false, 'background-only with a clip live behind it: background shows');

console.log('yippee-defect1-background-hide: all assertions passed');
