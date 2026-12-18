const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');

// Yippee Ki Yay, two failures (Jessica, 2026-12-17 22:00-22:13 CST):
//
// FAILURE 1 — PR #293's background-hide fix did not work live. It
// gated only the published overlay page (app/published/[slug]/overlay/
// page.tsx line 118), but the failure was observed in the Set the
// Stage Overlay preview — the draft overlay built in the builder
// page (app/project/[id]/page.tsx, draftOverlay), which renders the
// backdrop asset and its backdrop text layers unconditionally. A
// freshly drawn question card sat ON TOP of the still-visible
// backdrop video, title and wheel menu. The draft overlay must hide
// the background exactly like the published overlay does, from the
// same inputs — the staging runtime's card states and the staging
// YouTube preview state — so the preview shows exactly what the
// audience will see.
//
// FAILURE 6 — the seeded Trivia card has no frame backgroundKey: it
// renders with the default dark design, not the Yippee frame image.
// seedTriviaQuestionCardCycle mints the card with backgroundKey ''
// and a reused card only gets poolId/enabled/overlay repaired —
// never a missing backgroundKey. The seed must fill a missing
// backgroundKey from the Library frame, on the document AND the
// published snapshot, without ever overwriting a creator-chosen key.

const qc = load('lib/question-cards.ts');
const overlay = load('lib/overlay-background.ts');
const repair = load('lib/sequence-repair.ts');
const { healProjectDocument } = repair;
const { overlayBackgroundHidden } = overlay;
const { freshCardState, cardTransition, cardPhase, withQuestionCardFrameIfMissing, questionCardFrameKey, QUESTION_CARD_FRAME_BOX } = qc;

const NOW = 10000;
const FRAME_URL = '/game-art/yippee-ki-yay-frame-with-scoreboards.jpg';

// ---------- FAILURE 1: the staging preview hides the background ----------
{
  const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  assert(page.includes('import { overlayBackgroundHidden } from "../../../lib/overlay-background";'), 'the builder page imports the shared background-hide rule');
  const start = page.indexOf('const draftOverlay');
  assert(start >= 0, 'the draft overlay is found');
  const draft = page.slice(start, start + 12000);
  assert(draft.includes('overlayBackgroundHidden(project, runtime.cardStates, youtubePreview, runtime.backgroundOnly)'), 'the draft overlay hides the background from the staging runtime card states and the staging clip state — the same inputs the published overlay reads, live');
  assert(draft.includes('bg && !hideBackground && <OverlayAsset asset={bg} background playing'), 'the backdrop asset hides while a card or clip is showing');
  assert(draft.includes('bg && !hideBackground && assetBackdropText(bg)'), 'the backdrop title text hides while a card or clip is showing');
  assert(draft.includes('bg && !hideBackground && assetPromptText(bg)'), 'the backdrop prompt text hides while a card or clip is showing');
  // Background-only mode is untouched: it returns only the backdrop
  // before the hide check, exactly as before.
  assert(draft.includes('if(runtime.backgroundOnly)return <>{bg && <OverlayAsset asset={bg} background playing'), 'background-only mode still shows only the backdrop');
  // The published overlay still gates its background the same way.
  const published = fs.readFileSync('app/published/[slug]/overlay/page.tsx', 'utf8');
  assert(published.includes('overlayBackgroundHidden(project, liveCardStates, youtubeState, runtime.backgroundOnly)'), 'the published overlay still hides its background from the live card states');
  assert(published.includes('backgroundAsset && !hideBackground && <OverlayAsset'), 'the published overlay still gates the backdrop asset on the hide flag');
}

// The hide rule itself, driven by the staging states: a draw through
// the question-card cycle hides the background, press 3 brings it
// back, and a clip does the same — Trivia, Pick Five and Would You
// Rather all use the one question card, so one rule covers them.
{
  let p = {
    id: 'preview-hide', gameTools: [{ id: 'pool', type: 'trivia-list', enabled: true, config: { questions: [{ question: 'First question?', answer: 'First answer' }, { question: 'Second question?', answer: 'Second answer' }] } }], controls: [],
  };
  p = qc.createCardSystem(p);
  const card = p.gameTools.find(t => t.type === 'question-card');
  let state = freshCardState();
  assert.equal(overlayBackgroundHidden(p, { [card.id]: state }, null, false, NOW), false, 'staging, no card drawn: the looping background shows in the preview');
  state = cardTransition(p, card, state, 'show', NOW, () => 0);
  assert.equal(cardPhase(p, card, state, NOW), 'question', 'press 1 draws a question onto the card');
  assert.equal(overlayBackgroundHidden(p, { [card.id]: state }, null, false, NOW), true, 'staging, press 1 draws: the preview background hides and the card replaces it');
  state = cardTransition(p, card, state, 'clear', NOW + 1000);
  assert.equal(overlayBackgroundHidden(p, { [card.id]: state }, null, false, NOW + 1000), false, 'staging, press 3 clears the card: the preview reverts to the animated background');
  assert.equal(overlayBackgroundHidden(p, {}, { action: 'play', end: null, position: 0 }, false, NOW), true, 'staging, a clip playing: the preview background hides');
  assert.equal(overlayBackgroundHidden(p, {}, { action: 'stop', end: null, position: 0 }, false, NOW), false, 'staging, the clip stopped: the preview background comes back');
}

// The published overlay's read path carries a drawn card to the
// public (no-key) view, so the published hide flag can become true:
// readCards with privateView=false returns the drawn question (the
// answer withheld until reveal), and its phase is 'question'.
{
  const server = load('lib/card-server.ts');
  const card = qc.createCardSystem({ id: 'one', gameTools: [{ id: 'pool', type: 'trivia-list', enabled: true, config: { questions: [{ question: 'A?', answer: 'A' }, { question: 'B?', answer: 'B' }] } }], controls: [] });
  const toolId = card.gameTools.find(t => t.type === 'question-card').id;
  let row = null;
  async function db(parts, ...values) {
    const q = parts.join('?');
    if (q.includes('CREATE TABLE')) return [];
    if (q.includes('INSERT INTO')) { if (!row) row = { version: 0, data: values[2] }; return []; }
    if (q.includes('SELECT version')) return [{ version: row.version, data: JSON.parse(JSON.stringify(row.data)) }];
    if (q.includes('UPDATE live_cards')) { const [json, version, , id, old] = values; if (old !== row.version) return []; row = { version, data: json }; return [{ data: row.data }]; }
    if (q.includes('SELECT tool_id')) return row ? [{ tool_id: toolId, data: row.data }] : [];
    throw new Error('Unexpected SQL: ' + q);
  }
  (async () => {
    await server.changeCard(db, card, toolId, 'show', 0);
    const states = await server.readCards(db, card, false);
    assert.ok(states[toolId], 'the public read returns the drawn card state');
    assert.equal(cardPhase(card, card.gameTools.find(t => t.id === toolId), states[toolId], Date.now()), 'question', 'the public read carries a showing card, so the published overlay can hide its background');
    assert.equal(overlayBackgroundHidden(card, states, null, false), true, 'the published overlay hides its background on the public read of a drawn card');
    console.log('PASS: the staging preview hides the backdrop (asset + text layers) while a card or clip is showing and brings it back on clear/stop, and the published overlay read path carries a drawn card to the public view.');
  })().catch(e => { console.error(e); process.exitCode = 1; });
}

// ---------- FAILURE 6: the seed fills the frame backgroundKey ----------
const frameAsset = { storageKey: 'frame-asset', name: 'yippee-ki-yay-frame-with-scoreboards.jpg', type: 'image/jpeg', url: FRAME_URL };
function yippeeSeedProject(overrides = {}) {
  return {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow',
    assets: [frameAsset],
    gameTools: [
      { id: 'trivia-1', type: 'question-card', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true, config: { poolId: 'pool-1', questionCard: { backgroundKey: '', fontFamily: 'Arial, sans-serif', fontSize: 48, textColor: '#ffffff', backgroundColor: '#101827', x: 17.5, y: 30, width: 65, height: 25 }, answerCard: { backgroundKey: '', fontFamily: 'Arial, sans-serif', fontSize: 48, textColor: '#ffffff', backgroundColor: '#241139', x: 17.5, y: 30, width: 65, height: 25 } } },
      { id: 'pool-1', type: 'trivia-list', name: 'Trivia Question List (200)', enabled: true, config: { questions: [{ question: 'Q1', answer: 'A1' }, { question: 'Q2', answer: 'A2' }] } },
      { id: 'pick5', type: 'random-picker', name: 'Pick Five', enabled: true, inToolbox: true, inOverlayBuild: true, config: { questionCard: { backgroundKey: '', textColor: '#ffffff' }, answerCard: { backgroundKey: '' } } },
      { id: 'wyr', type: 'random-picker', name: 'Would You Rather', enabled: true, inToolbox: true, inOverlayBuild: true, config: { questionCard: { backgroundKey: '', textColor: '#ffffff' }, answerCard: { backgroundKey: '' } } },
    ],
    controls: [],
    ...overrides,
  };
}

// The frame finder: the Library copy by url, and an uploaded copy by
// its own storage key.
assert.equal(questionCardFrameKey(yippeeSeedProject()), 'frame-asset', 'the frame asset is found in project.assets and keyed by storageKey');
assert.equal(questionCardFrameKey({ ...yippeeSeedProject(), assets: [{ storageKey: 'upload-9', name: 'my-frame.jpg', type: 'image/jpeg', url: 'https://example.test/files/yippee-ki-yay-frame-with-scoreboards.jpg?token=1' }] }), 'upload-9', 'an uploaded copy of the frame is found by its url and keeps its own key');
assert.equal(questionCardFrameKey({ ...yippeeSeedProject(), assets: [] }), null, 'no frame asset in the project: no key is invented');

// The missing-only fill: empty designs take the frame and the
// full-overlay box, a creator-chosen key is never overwritten, and
// the input project is not mutated.
{
  const base = yippeeSeedProject();
  const before = JSON.stringify(base);
  const filled = withQuestionCardFrameIfMissing(base, 'frame-asset');
  assert.equal(filled.count, 3, 'the Trivia card and both pickers take the frame');
  assert.equal(JSON.stringify(base), before, 'the input project is not mutated');
  const trivia = filled.project.gameTools.find(t => t.id === 'trivia-1');
  assert.equal(trivia.config.questionCard.backgroundKey, 'frame-asset', 'the Trivia card takes the frame as its background');
  assert.equal(trivia.config.answerCard.backgroundKey, 'frame-asset', 'the answer side keeps the frame through the reveal');
  assert.deepEqual(
    { x: trivia.config.questionCard.x, y: trivia.config.questionCard.y, width: trivia.config.questionCard.width, height: trivia.config.questionCard.height },
    JSON.parse(JSON.stringify(QUESTION_CARD_FRAME_BOX)),
    'the framed card fills the whole overlay',
  );
  assert.equal(trivia.config.questionCard.textColor, '#ffffff', 'the card keeps its own text colour');
  assert.equal(trivia.config.questionCard.fontSize, 48, 'the card keeps its own font size');
  assert.equal(filled.project.gameTools.find(t => t.id === 'pick5').config.questionCard.backgroundKey, 'frame-asset', 'a Pick Five draw takes the frame as its card background');
  assert.equal(filled.project.gameTools.find(t => t.id === 'wyr').config.answerCard.backgroundKey, 'frame-asset', 'a Would You Rather draw takes the frame as its card background');
  const again = withQuestionCardFrameIfMissing(filled.project, 'frame-asset');
  assert.equal(again.count, 0, 'a second fill changes nothing');
  assert.equal(again.project, filled.project, 'a second fill returns the same project reference');
  const chosen = yippeeSeedProject();
  chosen.gameTools.find(t => t.id === 'trivia-1').config.questionCard = { backgroundKey: 'own-key', x: 10, y: 20, width: 50, height: 40, textColor: '#ffffff' };
  const kept = withQuestionCardFrameIfMissing(chosen, 'frame-asset');
  const keptTrivia = kept.project.gameTools.find(t => t.id === 'trivia-1');
  assert.equal(keptTrivia.config.questionCard.backgroundKey, 'own-key', 'a creator-chosen frame is never overwritten');
  assert.equal(keptTrivia.config.questionCard.x, 10, 'a creator-chosen design keeps its own geometry');
  assert.equal(keptTrivia.config.answerCard.backgroundKey, 'frame-asset', 'only the empty side is filled');
  assert.equal(withQuestionCardFrameIfMissing(base, '').count, 0, 'an empty asset key fills nothing');
}

// The seed, end to end: the seeded Trivia card (minted or reused)
// carries the frame on the document AND the published snapshot.
{
  const healed = healProjectDocument(yippeeSeedProject());
  const trivia = healed.gameTools.find(t => t.id === 'trivia-1');
  assert.equal(trivia.config.questionCard.backgroundKey, 'frame-asset', 'the healed Trivia card renders with the Yippee frame image');
  assert.equal(trivia.config.answerCard.backgroundKey, 'frame-asset', 'the healed Trivia answer side keeps the frame through the reveal');
  assert.deepEqual(
    { x: trivia.config.questionCard.x, y: trivia.config.questionCard.y, width: trivia.config.questionCard.width, height: trivia.config.questionCard.height },
    JSON.parse(JSON.stringify(QUESTION_CARD_FRAME_BOX)),
    'the healed Trivia card fills the whole overlay',
  );
  assert.equal(healed.gameTools.find(t => t.id === 'pick5').config.questionCard.backgroundKey, 'frame-asset', 'the healed Pick Five picker carries the frame');
  assert.equal(healed.gameTools.find(t => t.id === 'wyr').config.questionCard.backgroundKey, 'frame-asset', 'the healed Would You Rather picker carries the frame');
  // Idempotent: a second heal changes nothing.
  assert.equal(healProjectDocument(healed), healed, 'healing a healed project returns the same reference');
  // The published snapshot is healed the same way.
  const withSnapshot = { ...yippeeSeedProject(), publishedSnapshot: yippeeSeedProject() };
  const healedBoth = healProjectDocument(withSnapshot);
  assert.equal(healedBoth.publishedSnapshot.gameTools.find(t => t.id === 'trivia-1').config.questionCard.backgroundKey, 'frame-asset', 'the snapshot Trivia card carries the frame too');
  assert.equal(healedBoth.publishedSnapshot.gameTools.find(t => t.id === 'pick5').config.questionCard.backgroundKey, 'frame-asset', 'the snapshot Pick Five picker carries the frame too');
  // No frame asset in the project: the seed fills nothing and invents
  // no key — the card keeps its empty backgroundKey.
  const noFrame = healProjectDocument({ ...yippeeSeedProject(), assets: [] });
  assert.equal(noFrame.gameTools.find(t => t.id === 'trivia-1').config.questionCard.backgroundKey, '', 'without the frame asset in the project, no key is invented');
  // A project with a pool but no question-card tool at all: the seed
  // mints the card, and the minted card carries the frame.
  const noCard = yippeeSeedProject();
  noCard.gameTools = noCard.gameTools.filter(t => t.type !== 'question-card');
  const minted = healProjectDocument(noCard);
  const mintedCard = minted.gameTools.find(t => t.type === 'question-card');
  assert.ok(mintedCard, 'the seed mints the missing Trivia card');
  assert.equal(mintedCard.config.questionCard.backgroundKey, 'frame-asset', 'the minted Trivia card carries the frame');
  assert.equal(mintedCard.config.answerCard.backgroundKey, 'frame-asset', 'the minted Trivia answer side carries the frame');
  console.log('PASS: the seed fills a missing question-card backgroundKey from the Library frame (document and snapshot), never overwrites a creator-chosen key, invents no key without the frame asset, and is idempotent.');
}
