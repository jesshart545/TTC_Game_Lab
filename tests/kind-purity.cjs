// Kind purity (Jessica, 2026-12-12): every section's wording AND pictures
// must match that section's style. Gameshow = games only. Talk/Classroom =
// talk and classroom only, no game-show mentions. Radio/DJ/Karaoke = radio,
// DJ, karaoke only. Game Night = off-stream, never "your live stream" or
// livestreaming. Pins all 29 counted violations from the kind-purity audit
// (G1, T1-T8, R1-R5, N1-N15). The 9 edge cases (E1-E9) are NOT pinned here
// — they are debatable and unruled, left for Jessica's call.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');
const read = p => fs.readFileSync(p, 'utf8');
const { evaluateWorkflow } = load('lib/workflow-progress.ts');
// Loaded modules run in the loader's VM realm; normalize before deepEqual.
const plain = (v) => JSON.parse(JSON.stringify(v));

function baseProject(overrides = {}) {
  return {
    id: 'p1', name: 'Friday Night', kind: 'gameshow', status: 'Draft',
    gamePlan: { theme: 'party', winning: 'highest score wins' },
    assets: [], gameTools: [], controls: [], compositions: [],
    overlay: { title: 'FRIDAY NIGHT' }, workflowProgress: {}, ...overrides,
  };
}
const draftSystemOf = (source) => source.slice(source.indexOf('const DRAFT_SYSTEM = `'), source.indexOf('`;', source.indexOf('const DRAFT_SYSTEM = `')) + 2);

// --- G1 + N3: the Question cards tile shows no talk-show picture -----------
{
  const kinds = read('lib/project-kinds.ts');
  const pieces = kinds.slice(kinds.indexOf('export const SETUP_PIECES'), kinds.indexOf('];', kinds.indexOf('export const SETUP_PIECES')));
  assert(!pieces.includes('kind-talkshow.webp'), 'no talk-show picture among the setup-piece tiles');
  assert(pieces.includes('id: "question-cards"') && pieces.includes('glyph: "?"'), 'the Question cards tile is a neutral glyph, not a wrong-kind picture');
  console.log('PASS: G1/N3 — the Question cards tile carries no talk-show picture.');
}

// --- T1: the talk stage carries no quiz heading at all ----------------------
// (The topics are gone from the page, 2026-12-12/13 — no quiz
// heading stands on the talk stage in either branch, so there is
// no heading left to get the audience/class wording wrong. The
// distinction still lives where Jewel offers it: her example asks
// in the panel — the classroom asks offer a quiz, the talk-show
// asks carry none.)
{
  const stage = read('components/TalkshowStage.tsx');
  assert(!stage.includes('Quiz your audience or create follow up questions for your prompt'), 'no talk-show quiz heading stands on the stage');
  assert(!stage.includes('"Quiz your class or create follow up questions for your prompt"'), 'no classroom heading stands on the stage either');
  assert(!stage.includes('Quiz your class — quizzes, tasks and tests from your curriculum'), 'no classroom quiz heading stands on the stage');
  const panel = read('components/WorkshopAiPanel.tsx');
  assert(panel.includes('["Make a quiz","Make a quiz from my curriculum for my class."]'), 'the classroom asks still offer a quiz');
  const talkAsks = panel.slice(panel.indexOf('[["Design my background"'), panel.indexOf(']]', panel.indexOf('[["Design my background"')));
  assert(!/quiz/i.test(talkAsks), 'the talk-show asks carry no quiz ask');
  console.log('PASS: T1 — no quiz heading stands on the talk stage; the classroom asks still offer a quiz, the talk-show asks carry none.');
}

// --- T2: the talk cutscene example is a talk picture, not radio ------------
// (The example lives in the step library underneath now — the stage
// itself, 2026-12-12/13, shows no examples.)
{
  const steps = read('components/TalkshowSteps.tsx');
  assert(!steps.includes('/redesign/kind-radio.webp'), 'no radio picture in the talk step library');
  assert(steps.includes('/redesign/talk-backdrop-example.webp'), 'the cutscene example is a talk-show picture');
  const stage = read('components/TalkshowStage.tsx');
  assert(!stage.includes('/redesign/kind-radio.webp') && !stage.includes('/redesign/talk-backdrop-example.webp'), 'the stage shows no example picture at all');
  console.log('PASS: T2 — the talk cutscene example shows a talk picture.');
}

// --- T3: the talk stage carries no upload card ------------------------------
// (The upload box is gone from the page with the topics,
// 2026-12-12/13 — there is no talk upload card left to carry
// trivia wording. The upload copy lives in the assets panel's
// box, outside Imagine and Create.)
{
  const stage = read('components/TalkshowStage.tsx');
  assert(!stage.includes('Upload your media'), 'no upload card stands on the talk stage');
  assert(!stage.includes('A .txt file of your own quiz questions becomes a question list.'), 'no quiz-upload copy stands on the stage');
  assert(!stage.includes('your own trivia questions becomes a question list'), 'no trivia wording in the talk stage');
  console.log('PASS: T3 — the talk stage carries no upload card.');
}

// --- T4: the research sample follows the branch ----------------------------
// (The samples still live in the path library; the stage,
// 2026-12-12/13, picks no sample and labels none — Jewel carries
// the research in conversation.)
{
  const path = read('lib/talkshow-path.ts');
  const stage = read('components/TalkshowStage.tsx');
  assert(path.includes('SAMPLE_RESEARCH_TALK'), 'a talk-show research sample exists');
  assert(path.includes('What makes a talk show opening land with its audience?'), 'the talk sample asks a talk-show question');
  assert(!stage.includes('SAMPLE_RESEARCH_TALK'), 'the stage picks no research sample');
  assert(!stage.includes('"Sample question · a talk show"'), 'the stage labels no sample a talk show');
  assert(!stage.includes('project.talkBranch === "classroom" ? SAMPLE_RESEARCH : SAMPLE_RESEARCH_TALK'), 'the stage carries no branch-aware sample switch');
  console.log('PASS: T4 — the talk-show sample stands in the path library; the stage picks none.');
}

// --- T5: the classroom hint says class, not show ---------------------------
{
  const flow = read('app/project/new/flow.tsx');
  assert(flow.includes('helps you build your class.'), 'the classroom hint says build your class');
  assert(flow.includes('talkBranch === "classroom"'), 'the hint is branch-aware');
  assert(flow.includes('helps you build the show.'), 'talk shows and radio keep build your show');
  console.log('PASS: T5 — the classroom creation hint says class.');
}

// --- N1: the Game Night ask speaks game night, not show --------------------
// The tiles row came off the scratch screen (Jessica, 2026-12-12), so
// the ask carries no pieces-tap sentence at all — but the ask itself
// still speaks its own kind's words: game night for Game Night, show
// for gameshow.
{
  const flow = read('app/project/new/flow.tsx');
  assert(flow.includes('the title of your game'), 'the Game Night ask speaks game night');
  assert(flow.includes('what you envision for your game night'), 'the Game Night ask speaks game night');
  assert(flow.includes('the title of your show'), 'the gameshow ask still speaks show');
  assert(flow.includes('what you envision for your show'), 'the gameshow ask still speaks show');
  assert(!flow.includes('Then tap the pieces'), 'no pieces-tap sentence on any scratch screen');
  console.log('PASS: N1 — the Game Night creation screen asks in game-night words, with no pieces tap.');
}

// --- T6/R1/N2: the shared concept walkthrough is kind-neutral -------------
{
  const jewel = read('app/api/jewel/route.ts');
  const ai = read('app/api/ai/route.ts');
  assert.equal(draftSystemOf(jewel), draftSystemOf(ai), 'the shared concept block stays byte-identical between the routes');
  for (const [file, src] of [['jewel', jewel], ['ai', ai]]) {
    const concept = draftSystemOf(src);
    assert(!concept.includes('how you visualize your game looking'), `${file}: the background prompt never says your game`);
    assert(!concept.includes("let's stage your game"), `${file}: the stage invitation never says your game`);
    assert(!concept.includes('so the game can go live'), `${file}: publishing never says go live in the shared walkthrough`);
    assert(!concept.includes('made into a game'), `${file}: the rundown never frames the idea as a game`);
    assert(!concept.includes("the creator's game, not yours"), `${file}: the idea belongs to the creator, not a game`);
    assert(concept.includes('only gameshow examples of what a show might need'), `${file}: the piece examples are labelled gameshow examples`);
    assert(concept.includes("Okay, let's stage it"), `${file}: the stage invitation is kind-neutral`);
    assert(concept.includes('so it can reach its audience'), `${file}: publishing is kind-neutral`);
    assert(concept.includes("the creator's idea, not yours"), `${file}: the governing principle names the idea, not a game`);
  }
  for (const [name, src] of [['talk', jewel], ['radio', jewel], ['game night', jewel]]) {
    assert(src.includes('KIND WORDING'), `the ${name} addendum carries its kind-wording override`);
  }
  assert(jewel.includes("Say 'your show' or 'your class', never 'your game'"), 'the talk override names show/class, never game');
  assert(jewel.includes("Say 'your show', never 'your game'"), 'the radio override names show, never game');
  assert(jewel.includes("Say 'your game' or 'your game night', never 'your show'"), 'the game-night override names game, never show');
  assert(jewel.includes("publishing means sharing the play link, never going live"), 'the game-night override forbids go live');
  console.log('PASS: T6/R1/N2 — the shared walkthrough is kind-neutral in both routes, with per-kind overrides.');
}

// --- T7/R2: the fallback route appends the same kind addenda --------------
{
  const jewel = read('app/api/jewel/route.ts');
  const ai = read('app/api/ai/route.ts');
  assert(ai.includes('const talk = talkAddendum(body.project);'), 'the fallback composes the talk addendum');
  assert(ai.includes('const radio = radioAddendum(body.project);'), 'the fallback composes the radio addendum');
  assert(ai.includes('JEWEL_GAMENIGHT_ADDENDUM'), 'the fallback composes the Game Night addendum');
  assert(ai.includes('draftSystemBase + templateNote + gameNightNote + talk +'), 'the fallback appends the kind addenda to its draft system');
  const blockOf = (source, marker) => {
    const s = source.indexOf(marker);
    const e = source.indexOf('`;', s) + 2;
    return source.slice(s, e);
  };
  for (const marker of ['const JEWEL_GAMENIGHT_ADDENDUM', 'const JEWEL_RADIO_ADDENDUM', 'const JEWEL_TALKSHOW_ADDENDUM']) {
    assert.equal(blockOf(jewel, marker), blockOf(ai, marker), `${marker} is byte-identical between the routes`);
  }
  const fnOf = (source, marker) => {
    const s = source.indexOf(marker);
    return source.slice(s, source.indexOf('\n}\n', s) + 3).trim();
  };
  assert.equal(fnOf(jewel, 'function radioAddendum'), fnOf(ai, 'function radioAddendum'), 'radioAddendum is byte-identical between the routes');
  assert.equal(fnOf(jewel, 'function talkAddendum'), fnOf(ai, 'function talkAddendum'), 'talkAddendum is byte-identical between the routes');
  console.log('PASS: T7/R2 — the fallback AI route appends the same kind addenda as the main Jewel route.');
}

// --- T8/R3: the staging reset speaks show for talk/radio, game for gameshow
{
  const review = read('components/StageReview.tsx');
  assert(review.includes('Reset show') && review.includes('Yes, reset show'), 'talk/radio reset says show');
  assert(review.includes('Reset the whole show to its opening?'), 'talk/radio reset confirms the show');
  assert(review.includes('Keep going'), 'talk/radio reset offers keep going, not keep playing');
  assert(!review.includes('wheel categories back'), 'no wheel-categories line renders for any kind — a reset never asks about the wheel');
  assert(review.includes('Reset game') && review.includes('Yes, reset game') && review.includes('Keep playing'), 'gameshow keeps its game wording');
  assert(review.includes('project.kind === "talk" || project.kind === "radio"'), 'the reset wording is kind-aware');
  console.log('PASS: T8/R3 — the staging reset says show for talk/radio and game for gameshow, with no wheel line at all.');
}

// --- N4/N5: the stage nav names Publish & Share for Game Night ------------
{
  const nav = read('components/ProjectWorkflowNav.tsx');
  assert(nav.includes('"Publish & Share"'), 'the nav knows the Publish & Share stage name');
  assert(nav.includes('isMultiplayer'), 'the nav is kind-aware');
  assert(nav.includes('Publish & Share is where you publish and share the play link.'), 'the Game Night note speaks publishing and sharing by link');
  assert(nav.includes('? "Imagine and Create is for creating your games.'), 'the Game Night note is chosen by the multiplayer flag');
  assert(nav.includes(': "Imagine and Create is for creating materials.'), 'the livestream note is kept for the live kinds only');
  console.log('PASS: N4/N5 — the stage nav reads Publish & Share for Game Night, with a sharing note.');
}

// --- N6-N13: Game Night step 2 is its own Publish & Share view ------------
{
  const page = read('app/project/[id]/page.tsx');
  assert(page.includes('gameNightPublishView'), 'Game Night step 2 is a game-night view');
  assert(page.includes('gameNightViews = gameNightCreateView || gameNightSetView || gameNightPublishView'), 'step 2 joins the game-night views');
  assert(page.includes('<GameNightPublish'), 'step 2 renders the Publish & Share view');
  const shared = page.slice(page.indexOf('{!gameNightViews && <>'), page.indexOf('{gameNightViews && <>'));
  assert(shared.includes('Your published experience'), 'the livestream publish-links block lives in the shared path only');
  assert(shared.includes('Connect your overlay to TikTok LIVE Studio'), 'the TikTok setup section lives in the shared path only');
  assert(shared.includes('Rehearse a full round in Build Space first.'), 'the rehearsal line lives in the shared path only');
  assert(shared.includes('Showtime!'), 'the Showtime! heading lives in the shared path only');
  const publish = read('components/GameNightPublish.tsx');
  assert(publish.includes('Publish &amp; share'), 'the step-2 view is headed Publish & share');
  assert(publish.includes('<GameNightShare'), 'the step-2 view shares by play link + QR through GameNightShare');
  assert(publish.includes('Publish your game'), 'the step-2 view publishes the game');
  // User-facing strings only: the file's own header comment names the
  // things this view replaces, so strip comments before the check.
  const publishRendered = publish.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const word of ['overlay', 'dashboard', 'rehearsal', 'TikTok', 'Showtime', 'go live', 'LIVE Studio', 'streaming software']) {
    assert(!publishRendered.includes(word), `the step-2 view never says ${word}`);
  }
  const panel = read('components/WorkshopAiPanel.tsx');
  assert(panel.includes('Publish my game and share the play link.'), 'Jewel’s step-2 placeholder for Game Night speaks publishing and sharing');
  console.log('PASS: N6-N13 — Game Night step 2 is its own Publish & Share view; the livestream publish flow never renders for it.');
}

// --- N14: the workflow model’s third stage is Publish & Share for Game Night
{
  const night = evaluateWorkflow(baseProject({ kind: 'multiplayer' }));
  assert.equal(night.stages[2].label, 'Publish & Share', 'Game Night’s third stage is Publish & Share');
  assert.deepEqual(plain(night.stages[2].steps.map(s => s.label)), ['Run the final checks', 'Publish your game', 'Share the play link']);
  assert(!night.stages[2].steps.some(s => s.label.includes('show') || s.checkLine.includes('live') || s.checkLine.includes('overlay') || s.checkLine.includes('dashboard')), 'no show/live/overlay/dashboard wording in Game Night’s step-2 steps');
  const show = evaluateWorkflow(baseProject({ kind: 'gameshow' }));
  assert.equal(show.stages[2].label, 'Showtime!', 'gameshow keeps Showtime!');
  assert.deepEqual(plain(show.stages[2].steps.map(s => s.label)), ['Run the final checks', 'Publish your show', 'Run your show live']);
  console.log('PASS: N14 — the workflow model gives Game Night Publish your game / Share the play link; gameshow keeps its own.');
}

// --- R4/R5/N15: radio and Game Night get their own create steps -----------
{
  const radio = evaluateWorkflow(baseProject({ kind: 'radio', name: 'Late Night FM', gamePlan: { theme: 'jazz' } }));
  assert.deepEqual(plain(radio.stages[0].steps.map(s => s.id)), ['theme', 'background', 'music', 'music-tools', 'toolbox']);
  assert(!radio.stages[0].steps.some(s => s.checkLine.includes('way to win')), 'no way to win anywhere in radio’s steps');
  assert(!radio.stages[0].steps.some(s => s.id === 'scenes'), 'radio has no scenes & effects step');
  assert(radio.stages[0].steps.find(s => s.id === 'music').checkLine.includes('playlist is taking shape'), 'radio’s music step speaks the playlist taking shape');
  assert(radio.stages[0].steps.find(s => s.id === 'theme').complete, 'a named, themed radio show completes its plan step without a way to win');
  const night = evaluateWorkflow(baseProject({ kind: 'multiplayer' }));
  assert.deepEqual(plain(night.stages[0].steps.map(s => s.id)), ['theme', 'games', 'toolbox']);
  assert(!night.stages[0].steps.some(s => s.id === 'scenes'), 'Game Night has no scenes & effects step');
  assert(!night.stages[0].steps.some(s => s.checkLine.includes('way to win')), 'no way to win anywhere in Game Night’s steps');
  const show = evaluateWorkflow(baseProject({ kind: 'gameshow' }));
  assert.deepEqual(plain(show.stages[0].steps.map(s => s.id)), ['plan', 'media', 'trivia-cards', 'board', 'tools', 'scenes', 'toolbox']);
  assert(show.stages[0].steps.find(s => s.id === 'plan').checkLine.includes('a way to win'), 'gameshow keeps its way to win');
  console.log('PASS: R4/R5/N15 — radio and Game Night have their own create steps, no way to win, no scenes & effects; gameshow is untouched.');
}

console.log('PASS: kind purity — all 29 counted violations fixed (G1, T1-T8, R1-R5, N1-N15).');
