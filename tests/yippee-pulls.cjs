const assert = require('node:assert/strict'), fs = require('node:fs'), load = require('./load.cjs');
const { healProjectDocument } = load('lib/sequence-repair.ts');
const { sequenceControls, runSequence, loadSequenceProgress, saveSequenceProgress } = load('lib/sequences.ts');
const { cardTransition, freshCardState, cardPhase, questionPool } = load('lib/question-cards.ts');
const { controlConnectionError } = load('lib/control-connections.ts');
const { resolvePublishHostKey, hostKeyHash, isHostKeyFormat } = load('lib/live-host-key.ts');

// The Yippee Ki Yay draft as the live failures left it (2026-12-17):
// a 200-question pool, the question card, Pick Five / Would You Rather
// random pickers on card lists, the wheel — and NO Trivia cycle, only
// the manual Show / Reveal / Clear buttons and dangling cycle steps
// whose single-action buttons Jewel deleted.
function yippeeDraft() {
  const questions = Array.from({ length: 200 }, (_, i) => ({ question: 'Q' + (i + 1), answer: 'A' + (i + 1) }));
  return {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [], gameTools: [
      { id: 'pool-1', type: 'trivia-list', name: 'Trivia Question List (200)', enabled: true, config: { questions } },
      { id: 'card-1', type: 'question-card', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true, config: { poolId: 'pool-1' } },
      { id: 'pick5-list', type: 'card-list', name: 'Pick Five list', enabled: true, config: { cards: [{ id: 'p1', text: 'One' }, { id: 'p2', text: 'Two' }, { id: 'p3', text: 'Three' }] } },
      { id: 'pick5', type: 'random-picker', name: 'Pick Five', enabled: true, inToolbox: true, inOverlayBuild: true, config: { listId: 'pick5-list' } },
      { id: 'wyr-list', type: 'card-list', name: 'Would You Rather list', enabled: true, config: { cards: [{ id: 'w1', text: 'Fly' }, { id: 'w2', text: 'Be invisible' }] } },
      { id: 'wyr', type: 'random-picker', name: 'Would You Rather', enabled: true, inToolbox: true, inOverlayBuild: true, config: { listId: 'wyr-list' } },
      { id: 'wheel-1', type: 'wheel', name: 'Game Wheel', enabled: true, inToolbox: true, inOverlayBuild: true, config: { segments: ['Trivia', 'Movie', 'Pick 5', 'T.V. Themes', 'W U Rather', 'Music'] } },
    ], controls: [
      { id: 'btn-show', label: 'Show Question', action: 'cards.show.card-1', detail: '', toolIds: ['card-1'] },
      { id: 'btn-reveal', label: 'Reveal Answer', action: 'cards.reveal.card-1', detail: '', toolIds: ['card-1'] },
      { id: 'btn-clear', label: 'Clear card', action: 'cards.clear.card-1', detail: '', toolIds: ['card-1'] },
      { id: 'seq-pick5', label: 'Pick Five', action: 'sequence', detail: 'Each press runs the next action; repeats after the last.', buttonMode: 'chain', sequenceMode: 'per-press', chain: [
        { id: 's-p1', kind: 'control', refId: 'gone-4', label: 'show: Draw random card: Pick Five', timing: { mode: 'immediate' } },
        { id: 's-p2', kind: 'control', refId: 'gone-5', label: 'hide: Draw random card: Pick Five', timing: { mode: 'immediate' } }] },
      { id: 'seq-wyr', label: 'Would You Rather', action: 'sequence', detail: 'Each press runs the next action; repeats after the last.', buttonMode: 'chain', sequenceMode: 'per-press', chain: [
        { id: 's-w1', kind: 'control', refId: 'gone-6', label: 'show: Draw random card: Would You Rather', timing: { mode: 'immediate' } },
        { id: 's-w2', kind: 'control', refId: 'gone-7', label: 'hide: Draw random card: Would You Rather', timing: { mode: 'immediate' } }] },
      { id: 'seq-wheel', label: 'Wheel', action: 'sequence', detail: 'Each press runs the next action; repeats after the last.', buttonMode: 'chain', sequenceMode: 'per-press', chain: [
        { id: 's-wh1', kind: 'control', refId: 'gone-8', label: 'show: Spin Game Wheel', timing: { mode: 'immediate' } },
        { id: 's-wh2', kind: 'control', refId: 'gone-9', label: 'spin: Spin Game Wheel', timing: { mode: 'immediate' } },
        { id: 's-wh3', kind: 'control', refId: 'gone-10', label: 'hide: Hide Game Wheel', timing: { mode: 'immediate' } }] },
    ]
  };
}

function fakeStorage() {
  const data = {};
  return { data, getItem(k) { return k in data ? data[k] : null; }, setItem(k, v) { data[k] = String(v); } };
}

// Execute a fired step the way the draft runtime does: card steps run
// the real card transition against live card state; a wheel spin
// records a landing; a hide step records the hide.
function makeExecutor(project, states) {
  const spins = [];
  return {
    spins,
    async execute(control) {
      const m = control.action.match(/^cards\.(toggle|show|reveal|clear|draw)\.(.+)$/);
      if (m) {
        const tool = project.gameTools.find(t => t.id === m[2]);
        states[m[2]] = cardTransition(project, tool, states[m[2]] || freshCardState(), m[1], Date.now());
        return;
      }
      if (control.action === 'tool.wheel-1') {
        const tool = project.gameTools.find(t => t.id === 'wheel-1');
        spins.push(tool.config.segments[spins.length % tool.config.segments.length]);
        return;
      }
      if (control.action.startsWith('result.hide.')) { spins.push('hide'); return; }
      throw new Error('Unexpected step action: ' + control.action);
    }
  };
}

(async () => {
  // 1. The heal seeds the canonical Trivia cycle and repairs the
  // Pick Five / Would You Rather / Wheel cycles to their locked
  // press patterns — in the draft AND (via healProjectDocument) the
  // published snapshot the live server reads.
  const healed = healProjectDocument(yippeeDraft());
  const trivia = healed.controls.find(c => c.action === 'sequence' && c.label === 'Trivia');
  assert(trivia, 'the heal seeds the one Trivia cycle');
  assert.equal(trivia.sequenceMode, 'per-press');
  assert.deepEqual([...sequenceControls(healed, trivia).map(s => s.control.action)], ['cards.show.card-1', 'cards.reveal.card-1', 'cards.clear.card-1']);
  assert.equal(controlConnectionError(healed, trivia), null);
  const pick5 = healed.controls.find(c => c.id === 'seq-pick5');
  assert.deepEqual([...sequenceControls(healed, pick5).map(s => s.control.action)], ['cards.toggle.pick5', 'cards.toggle.pick5']);
  const wyr = healed.controls.find(c => c.id === 'seq-wyr');
  assert.deepEqual([...sequenceControls(healed, wyr).map(s => s.control.action)], ['cards.toggle.wyr', 'cards.toggle.wyr']);
  const wheel = healed.controls.find(c => c.id === 'seq-wheel');
  const wheelSteps = sequenceControls(healed, wheel);
  assert.equal(wheelSteps[0].control.action, 'tool.wheel-1');
  assert.equal(wheelSteps[1].control.action, 'tool.wheel-1');
  assert.equal(wheelSteps[2].control.action, 'result.hide.' + wheelSteps[0].control.id);
  assert.equal(controlConnectionError(healed, wheel), null);
  assert.equal(controlConnectionError(healed, pick5), null);
  assert.equal(controlConnectionError(healed, wyr), null);

  // 2. Trivia follows the locked 3-press cycle through the real
  // card engine, with a save round-trip (re-heal) between presses:
  // press 1 draws (question, no answer), press 2 wipes the question
  // and reveals the answer on the same card, press 3 hides the card
  // and wipes the answer, leaving a blank card for the next pull —
  // and press 4 draws a fresh question onto it.
  let project = healed;
  const states = {};
  const triviaRun = makeExecutor(project, states);
  const card = () => project.gameTools.find(t => t.id === 'card-1');
  let progress = {};
  const pressTrivia = async () => {
    const control = project.controls.find(c => c.id === trivia.id);
    await runSequence(project, control, triviaRun.execute, new AbortController().signal, progress);
    project = healProjectDocument(project); // the save round-trip
  };
  await pressTrivia();
  assert.equal(cardPhase(project, card(), states['card-1']), 'question', 'press 1: the question shows');
  assert.equal(states['card-1'].revealAt, null, 'press 1: no answer yet');
  assert.equal(states['card-1'].used.length, 1, 'press 1: one question consumed');
  assert.equal(questionPool(project, card()).length - states['card-1'].used.length, 199, 'press 1: 199 unused remain');
  const firstQuestion = states['card-1'].question.question;
  await pressTrivia();
  assert.equal(cardPhase(project, card(), states['card-1']), 'answer', 'press 2: the answer reveals on the same card');
  assert.equal(states['card-1'].question.question, firstQuestion, 'press 2: the same question, not a new draw');
  assert.equal(states['card-1'].used.length, 1, 'press 2: no question consumed');
  await pressTrivia();
  assert.equal(cardPhase(project, card(), states['card-1']), 'hidden', 'press 3: the card is hidden');
  assert.equal(states['card-1'].used.length, 1, 'press 3: no question consumed');
  await pressTrivia();
  assert.equal(cardPhase(project, card(), states['card-1']), 'question', 'press 4: a fresh question draws onto the blank card');
  assert.equal(states['card-1'].used.length, 2, 'press 4: the second question is consumed');
  assert.notEqual(states['card-1'].question.question, firstQuestion, 'press 4: a different question');

  // 3. The cycle survives a remount: progress saved after press 1
  // and loaded into a fresh progress object still reveals on press
  // 2 and hides on press 3 — a reload between presses no longer
  // restarts the cycle at its draw step (the live failure: every
  // press re-ran show, a no-op error while a question was pending
  // and a fresh draw once the answer was showing).
  {
    const p2 = healProjectDocument(yippeeDraft());
    const s2 = {};
    const run2 = makeExecutor(p2, s2);
    const t2 = p2.controls.find(c => c.action === 'sequence' && c.label === 'Trivia');
    const storage = fakeStorage();
    let prog2 = loadSequenceProgress(storage);
    await runSequence(p2, t2, run2.execute, new AbortController().signal, prog2);
    assert.equal(cardPhase(p2, p2.gameTools.find(t => t.id === 'card-1'), s2['card-1']), 'question');
    saveSequenceProgress(prog2, storage);
    prog2 = loadSequenceProgress(storage); // a fresh mount
    await runSequence(p2, t2, run2.execute, new AbortController().signal, prog2);
    assert.equal(cardPhase(p2, p2.gameTools.find(t => t.id === 'card-1'), s2['card-1']), 'answer', 'press 2 after a remount reveals');
    saveSequenceProgress(prog2, storage);
    prog2 = loadSequenceProgress(storage);
    await runSequence(p2, t2, run2.execute, new AbortController().signal, prog2);
    assert.equal(cardPhase(p2, p2.gameTools.find(t => t.id === 'card-1'), s2['card-1']), 'hidden', 'press 3 after a remount hides');
  }

  // 4. The progress signature is the step ACTIONS, not the raw
  // chain: rewriting step ids and labels between presses (what a
  // heal rewrite looks like) still advances the cycle.
  {
    const p3 = healProjectDocument(yippeeDraft());
    const s3 = {};
    const run3 = makeExecutor(p3, s3);
    const t3 = p3.controls.find(c => c.action === 'sequence' && c.label === 'Trivia');
    const prog3 = {};
    await runSequence(p3, t3, run3.execute, new AbortController().signal, prog3);
    const relabelled = {
      ...p3,
      controls: p3.controls.map(c => c.id === t3.id
        ? { ...c, chain: (c.chain || []).map((s, i) => ({ ...s, id: 'rewritten-step-' + i, label: 'Rewritten step ' + (i + 1) })) }
        : c)
    };
    await runSequence(relabelled, relabelled.controls.find(c => c.id === t3.id), run3.execute, new AbortController().signal, prog3);
    assert.equal(cardPhase(relabelled, relabelled.gameTools.find(t => t.id === 'card-1'), s3['card-1']), 'answer', 'a step rewrite between presses still advances to reveal');
  }

  // 5. Pick Five lands draw, then hide — and draws again on the
  // next cycle — through the real card engine.
  {
    const p5 = healProjectDocument(yippeeDraft());
    const s5 = {};
    const run5 = makeExecutor(p5, s5);
    const c5 = p5.controls.find(c => c.id === 'seq-pick5');
    const prog5 = {};
    const picker = p5.gameTools.find(t => t.id === 'pick5');
    await runSequence(p5, c5, run5.execute, new AbortController().signal, prog5);
    assert(s5['pick5'].question, 'Pick Five press 1 draws a card');
    assert.equal(s5['pick5'].cleared, false, 'Pick Five press 1 shows it');
    await runSequence(p5, c5, run5.execute, new AbortController().signal, prog5);
    assert.equal(s5['pick5'].cleared, true, 'Pick Five press 2 hides it');
    assert.equal(cardPhase(p5, picker, s5['pick5']), 'hidden');
    await runSequence(p5, c5, run5.execute, new AbortController().signal, prog5);
    assert.equal(s5['pick5'].cleared, false, 'Pick Five press 3 draws the next card');
    assert.equal(s5['pick5'].used.length, 2, 'Pick Five press 3 consumes a second card');
  }

  // 6. Would You Rather lands draw, then hide.
  {
    const pw = healProjectDocument(yippeeDraft());
    const sw = {};
    const runw = makeExecutor(pw, sw);
    const cw = pw.controls.find(c => c.id === 'seq-wyr');
    const progw = {};
    const picker = pw.gameTools.find(t => t.id === 'wyr');
    await runSequence(pw, cw, runw.execute, new AbortController().signal, progw);
    assert(sw['wyr'].question, 'Would You Rather press 1 draws');
    assert.equal(sw['wyr'].cleared, false);
    await runSequence(pw, cw, runw.execute, new AbortController().signal, progw);
    assert.equal(sw['wyr'].cleared, true, 'Would You Rather press 2 hides');
    assert.equal(cardPhase(pw, picker, sw['wyr']), 'hidden');
  }

  // 7. The wheel lands show+spin, then spin, then hide — in order,
  // with a remount between press 1 and press 2.
  {
    const pwh = healProjectDocument(yippeeDraft());
    const swh = {};
    const runwh = makeExecutor(pwh, swh);
    const cwh = pwh.controls.find(c => c.id === 'seq-wheel');
    const storage = fakeStorage();
    let progwh = loadSequenceProgress(storage);
    await runSequence(pwh, cwh, runwh.execute, new AbortController().signal, progwh);
    assert.equal(runwh.spins.length, 1, 'Wheel press 1 shows and spins to a landing');
    saveSequenceProgress(progwh, storage);
    progwh = loadSequenceProgress(storage); // a fresh mount
    await runSequence(pwh, cwh, runwh.execute, new AbortController().signal, progwh);
    assert.equal(runwh.spins.length, 2, 'Wheel press 2 spins again');
    await runSequence(pwh, cwh, runwh.execute, new AbortController().signal, progwh);
    assert.deepEqual(runwh.spins.slice(2), ['hide'], 'Wheel press 3 hides the wheel');
  }

  // 8. The host key: a republish never rotates an existing key.
  {
    const first = resolvePublishHostKey('', '');
    assert(isHostKeyFormat(first.hostKey), 'first publish mints a key');
    assert.equal(first.retained, false);
    assert.equal(hostKeyHash(first.hostKey), first.hash, 'the stored hash matches the minted key');
    const match = resolvePublishHostKey(first.hash, first.hostKey);
    assert.equal(match.hostKey, first.hostKey, 'a republish that supplies the current key keeps it');
    assert.equal(match.hash, first.hash);
    const stale = resolvePublishHostKey(first.hash, '0'.repeat(64));
    assert.equal(stale.hostKey, undefined, 'a stale supplied key is not returned');
    assert.equal(stale.retained, true, 'a stale supplied key keeps the stored hash');
    assert.equal(stale.hash, first.hash, 'the stored hash is unchanged by a stale republish');
    const empty = resolvePublishHostKey(first.hash, '');
    assert.equal(empty.retained, true, 'a key-less republish keeps the stored hash');
    assert.equal(empty.hash, first.hash);
    const otherStale = resolvePublishHostKey(first.hash, 'a'.repeat(64));
    assert.equal(otherStale.retained, true, 'any non-matching supplied key keeps the stored hash');
    assert.equal(otherStale.hash, first.hash);
  }

  // 9. Storage helpers: corrupt or missing stored progress loads as
  // empty, and a round-trip preserves the position.
  {
    const storage = fakeStorage();
    assert.deepEqual(JSON.parse(JSON.stringify(loadSequenceProgress(storage))), {});
    storage.setItem('ttc-sequence-progress', 'not json{');
    assert.deepEqual(JSON.parse(JSON.stringify(loadSequenceProgress(storage))), {}, 'corrupt stored progress loads empty');
    saveSequenceProgress({ 'ctl-1': { signature: '["p","c",["a"]]', next: 2 } }, storage);
    assert.deepEqual(JSON.parse(JSON.stringify(loadSequenceProgress(storage))), { 'ctl-1': { signature: '["p","c",["a"]]', next: 2 } });
  }

  // 10. The wiring is in place (server paths are not runnable in this
  // harness, so the assertions pin the code that must hold).
  {
    const projectsRoute = fs.readFileSync('app/api/projects/route.ts', 'utf8');
    assert(projectsRoute.includes('resolvePublishHostKey'), 'the publish route decides the host key through resolvePublishHostKey');
    assert(!projectsRoute.includes('randomBytes'), 'the publish route never mints a key inline on republish');
    assert(projectsRoute.includes('hostKeyRetained'), 'the publish route reports a retained key so the builder knows the key was kept');
    const hostKeyRoute = fs.readFileSync('app/api/projects/[id]/host-key/route.ts', 'utf8');
    assert(hostKeyRoute.includes('requireCreator'), 'the host-key route requires a signed-in creator');
    assert(hostKeyRoute.includes('owner_id'), 'the host-key route checks project ownership');
    assert(hostKeyRoute.includes('publishedSnapshot'), 'the host-key route only serves a key for a published project');
    const hostKeyGet = hostKeyRoute.slice(hostKeyRoute.indexOf('export async function GET'), hostKeyRoute.indexOf('export async function POST'));
    assert(hostKeyGet.includes('export async function GET'), 'the host-key route has a GET that returns the current key to the owner');
    assert(hostKeyGet.includes('decryptHostKey'), 'the GET recovers the current key from the encrypted stored copy');
    assert(!hostKeyGet.includes('mintHostKey'), 'the GET never mints — recovering the link can never rotate it');
    const hostKeyPost = hostKeyRoute.slice(hostKeyRoute.indexOf('export async function POST'));
    assert(hostKeyPost.indexOf('reset') < hostKeyPost.indexOf('mintHostKey'), 'the POST checks the explicit reset confirmation before it mints anything');
    assert(hostKeyPost.includes('encryptHostKey'), 'the reset stores an encrypted copy so the new link stays recoverable');
    const builder = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
    assert(builder.includes('fetchCurrentHostKey'), 'the builder recovers the current key when it holds none');
    assert(!builder.includes('reissueHostKey'), 'the builder no longer reissues on its own — recovery replaced silent reissue');
    assert(builder.includes('Reset dashboard link'), 'the builder labels the one explicit reset action plainly');
    assert(!builder.includes('saved.hostKey || await reissueHostKey()'), 'publish never reissues when the server retained the key (Jessica, 2026-12-22: the dashboard link must always carry the current key when updates go through, so the host link never goes stale)');
    assert(builder.includes('if (saved.hostKey) {'), 'publish only stores the key the server returned');
    assert(builder.includes('ensureHostKey'), 'the dashboard link actions confirm the key before opening or copying');
    assert(builder.includes('onClick={() => void openDashboard()}'), 'Open dashboard confirms the key instead of linking a possibly key-less URL');
    const dashboard = fs.readFileSync('app/published/[slug]/page.tsx', 'utf8');
    assert(dashboard.includes('loadSequenceProgress'), 'the published dashboard loads durable per-press progress');
    assert(dashboard.includes('saveSequenceProgress'), 'the published dashboard saves per-press progress after each press');
    assert(dashboard.includes('localStorage.removeItem(`ttc-live-host-${slug}`)'), 'the published dashboard drops a rejected host key');
    assert(!dashboard.includes('window.localStorage.setItem(`ttc-live-host-${slug}`, queryKey)'), 'the dashboard never stores an unproven link key up front');
    const cards = fs.readFileSync('components/useLiveCards.ts', 'utf8');
    assert(cards.includes('localStorage.setItem(`ttc-live-host-${slug}`,hostKey)'), 'a proven host key is stored after the server accepts it');
    assert(cards.includes('localStorage.removeItem(`ttc-live-host-${slug}`)'), 'a rejected host key is dropped from storage');
    const runtime = fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8');
    assert(runtime.includes('loadSequenceProgress'), 'the draft runtime loads durable per-press progress');
    assert(runtime.includes('saveSequenceProgress'), 'the draft runtime saves per-press progress after each press');
  }

  console.log('PASS: the Trivia 3-press cycle (draw, reveal, hide) lands through the real card engine and survives remounts and step rewrites; Pick Five and Would You Rather land draw then hide; the Wheel lands show+spin, spin, hide; republishing never rotates the host key, the builder recovers the current key when it holds none, and only an explicit owner reset mints a new one, so a dashboard opened from the builder works.');
})().catch(e => { console.error(e); process.exitCode = 1; });
