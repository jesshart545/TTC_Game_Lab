const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');

const { validatePlacementClaim, validatePublishClaim } = load('lib/ai-edit-validation.ts');
const { evaluateWorkflow } = load('lib/workflow-progress.ts');

function baseProject(overrides = {}) {
  return {
    id: 'p1', name: 'Weeknight Show', slug: 'p1-x', description: '', status: 'Draft', theme: 'cyan',
    updatedAt: 'now', prompt: '', messages: [], controls: [], assets: [], assetPools: [], compositions: [],
    overlay: { title: 'WEEKNIGHT SHOW', subtitle: '', showChat: false, showAlerts: false, showCharacter: false },
    wheel: { enabled: false, title: '', segments: [], spinning: false, visible: false },
    gameTools: [], gamePlan: {},
    ...overrides,
  };
}
const throws = (fn, msg) => assert.throws(fn, /Your reply says/, msg);
const passes = (fn, msg) => assert.doesNotThrow(fn, msg);
const step = (evaluation, stageIndex, stepId) => evaluation.stages[stageIndex].steps.find(s => s.id === stepId);

// Placement claims are judged against the project the reply leaves
// behind (audit item 19): a filed-but-unplaced background is not "on
// the overlay", and a library with nothing placed is not "placed".
{
  const bare = baseProject({ kind: 'gameshow', assets: [{ name: 'Night Sky', role: 'background', inProject: true, inOverlayBuild: false }] });
  throws(() => validatePlacementClaim({ reply: 'Your background is on the overlay now.' }, bare),
    'a filed background is not a placed one');
  throws(() => validatePlacementClaim({ reply: 'Everything is placed and ready.' }, baseProject({ kind: 'gameshow' })),
    'a blanket placement claim fails on an empty project');
  passes(() => validatePlacementClaim({ reply: 'Your background is saved in your library — ask me when you want it on the overlay.' }, bare),
    'saying what is saved, without claiming placement, passes');
  const placed = baseProject({ kind: 'gameshow', assets: [{ name: 'Night Sky', role: 'background', inProject: true, inOverlayBuild: true }] });
  passes(() => validatePlacementClaim({ reply: 'Your background is on the overlay now.' }, placed),
    'a truly placed background may be said to be on the overlay');
  passes(() => validatePlacementClaim({ reply: 'The Night Sky backdrop is on the overlay.' }, placed),
    'naming the placed item passes');
  const buttoned = baseProject({ kind: 'gameshow', controls: [{ id: 'c1', label: 'Show', action: 'tool.t1', detail: '', toolIds: [] }] });
  passes(() => validatePlacementClaim({ reply: 'Your pieces are placed — on the overlay, or as buttons on your dashboard.' }, buttoned),
    'a dashboard button counts as placed, the same as the evaluator counts it');
}
console.log('PASS: placement claims are refused unless the resulting project shows the placement.');

// Publish claims: only a published snapshot (or Published status)
// may be described as published or live.
{
  const draft = baseProject({ kind: 'gameshow' });
  throws(() => validatePublishClaim({ reply: "You're published — your show is live!" }, draft),
    'an unpublished draft is not published or live');
  throws(() => validatePublishClaim({ reply: 'We just published your show.' }, draft),
    'a past-tense publish claim fails without a snapshot');
  throws(() => validatePublishClaim({ reply: 'Your show has gone live.' }, draft),
    'gone live fails without a snapshot');
  passes(() => validatePublishClaim({ reply: "You're ready to publish — run the checks first." }, draft),
    'ready to publish is not a publish claim');
  passes(() => validatePublishClaim({ reply: 'Press Publish in Showtime! when you are ready.' }, draft),
    'pointing at the Publish step is not a publish claim');
  const live = baseProject({ kind: 'gameshow', publishedSnapshot: { at: 'now' } });
  passes(() => validatePublishClaim({ reply: "You're published — your show is live!" }, live),
    'a published snapshot may be described as live');
}
console.log('PASS: publish claims are refused unless the resulting project is published.');

// Check wording matches what the evaluators verify: the talk
// background step verifies a FILED background only — never the sign
// lettered on it — and the placed step counts overlay pieces or
// dashboard buttons.
{
  const talk = evaluateWorkflow(baseProject({ kind: 'talk', gamePlan: { theme: 'Small habits' } }));
  const bg = step(talk, 0, 'background');
  assert(!/sign lettered|title sign/i.test(bg.checkLine), 'the talk background check never mentions the sign it does not verify');
  assert(/designed and saved/i.test(bg.checkLine), 'the talk background check says what the evaluator verifies');
  const show = evaluateWorkflow(baseProject({ kind: 'gameshow' }));
  const placed = step(show, 1, 'placed');
  assert(/overlay/i.test(placed.checkLine) && /dashboard/i.test(placed.checkLine),
    'the placed check names both things the evaluator counts: overlay pieces and dashboard buttons');
}
console.log('PASS: placed and talk-background checks say only what their evaluators verify.');

// The Agnes fallback (validation retry) carries the stage-review
// addendum, like the main draft — Jewel answers a build-stage retry
// with the same review rules, not without them.
{
  const route = fs.readFileSync('app/api/jewel/route.ts', 'utf8');
  const retry = route.slice(route.indexOf('const retryMessage = await jewelChatCompletion'));
  assert(retry.includes('+ stageReview'), 'the retry system prompt includes the stage-review addendum');
  assert(route.includes('validatePlacementClaim({ ...parsed, reply }, resultingProject);'), 'the Jewel route validates placement claims');
  assert(route.includes('validatePublishClaim({ ...parsed, reply }, resultingProject);'), 'the Jewel route validates publish claims');
  const ai = fs.readFileSync('app/api/ai/route.ts', 'utf8');
  assert(ai.includes('validatePlacementClaim({ ...parsed, reply }, resultingProject);'), 'the AI route validates placement claims');
  assert(ai.includes('validatePublishClaim({ ...parsed, reply }, resultingProject);'), 'the AI route validates publish claims');
}
console.log('PASS: the Agnes fallback carries the stage-review addendum, and both routes validate placement and publish claims.');
console.log('jewel-honesty-claims: all assertions passed');
