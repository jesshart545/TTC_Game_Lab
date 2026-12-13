const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');

const guards = load('lib/jewel-guards.ts');
const { JEWEL_OPENING_SCRIPT, jewelOpeningMessage, opensWithScript, isFirstBuildTurn,
  hasReadyToApplyClaim, rewriteReadyToApply, wantsStaging, clampCreateAreaNavigate } = guards;
const { GAME_TEMPLATES, getGameTemplate, instantiateTemplateTools } = load('lib/game-templates.ts');
const { GAME_NIGHT_TEMPLATES, getGameNightTemplate, applyGameNightTemplate } = load('lib/game-night-templates.ts');
const { fileGeneratedAsset } = load('lib/asset-filing.ts');
const { createProject } = load('lib/project.ts');

const route = fs.readFileSync('app/api/jewel/route.ts', 'utf8');
const flow = fs.readFileSync('app/project/new/flow.tsx', 'utf8');
const gnSource = fs.readFileSync('lib/game-night-templates.ts', 'utf8');

// Jewel's locked build-chat rules + every template producing its game
// (Jessica, 2026-12-13, voice call — the Word Smith failure: a brand
// new user, three or four asks for the letter board, no background
// ever built, and a move to staging that confused him from the jump).
// A note in a spec file is not a lock: each rule below exists as code
// that does it AND a test here that fails if the behavior breaks.
// "RULES MUST LIVE ON THE SITE ITSELF" — a rule that only exists in
// memory doesn't count and doesn't reach the site.

const SCRIPT = "Hi, I'm Jewel. I will be your partner in your game build. Here's what I understand from the idea that you provided. Is this correct? Or is there something I should change?";

// ---------------------------------------------------------------------------
// 1. The opening script — verbatim, first message of every build chat
// ---------------------------------------------------------------------------
{
  assert.equal(JEWEL_OPENING_SCRIPT, SCRIPT, 'the opening script is Jessica’s words, verbatim');
  const seeded = jewelOpeningMessage('you picked the "Guess the Word" template: a word game. And you want it to be spooky.');
  assert(seeded.startsWith("Hi, I'm Jewel. I will be your partner in your game build. Here's what I understand from the idea that you provided:"), 'the seeded greeting opens with the script');
  assert(seeded.includes('spooky'), 'the understanding — template synopsis + their idea — is stated where the script points at it');
  assert(seeded.endsWith('Is this correct? Or is there something I should change?'), 'the seeded greeting ends with the script’s question');
  const bare = jewelOpeningMessage('');
  assert(bare.includes("You haven't told me your idea yet"), 'with no idea yet the greeting asks for it instead of inventing one');
  assert(!opensWithScript('Hello there'), 'a reply that does not open with the script is caught');
  assert(isFirstBuildTurn([]), 'an empty history is a first turn');
  assert(isFirstBuildTurn([{ role: 'user', text: 'hi' }]), 'a first user message with no assistant reply yet is still a first turn');
  assert(!isFirstBuildTurn([{ role: 'assistant', text: seeded }]), 'a seeded greeting counts as the opening — the script is first because it was seeded, not prepended');
  assert(route.includes(SCRIPT), 'the prompt carries the verbatim opening script');
  assert(route.includes('JEWEL_FIRST_BUILD_ADDENDUM'), 'the first-build rules ride with the prompt');
  assert(flow.includes('jewelOpeningMessage('), 'the creation flow seeds every build chat with the opening script');
  assert(!flow.includes('Tell me what you want to create, or start with the trivia generator'), 'the old generic greeting is gone');
  assert(gnSource.includes('jewelOpeningMessage('), 'game-night templates seed the same opening script');
  const gnProject = createProject('');
  applyGameNightTemplate(gnProject, getGameNightTemplate('game-night-bingo'));
  assert(gnProject.messages[0].text.startsWith("Hi, I'm Jewel."), 'a game-night project opens with the script');
}
console.log('PASS: the opening script is verbatim and is the first message of every build chat.');

// ---------------------------------------------------------------------------
// 1b. The opening script's build noun follows the kind (Jessica,
//     2026-12-13 — the live check caught "your game build" opening a
//     talk show). Gameshow and game night keep "game"; a talk show
//     says "show", a classroom says "class", a radio show says "show".
//     The sentences stay verbatim; only that one word changes.
// ---------------------------------------------------------------------------
{
  const talk = jewelOpeningMessage('your talk show — cooking', 'show');
  assert(talk.startsWith("Hi, I'm Jewel. I will be your partner in your show build. Here's what I understand from the idea that you provided:"), 'a talk show opens with "your show build", never "your game build"');
  assert(!talk.includes('your game build'), 'a talk show opening carries no game wording');
  const classroom = jewelOpeningMessage('your class — math', 'class');
  assert(classroom.startsWith("Hi, I'm Jewel. I will be your partner in your class build."), 'a classroom opens with "your class build"');
  const radio = jewelOpeningMessage('your radio show — top 40', 'show');
  assert(radio.startsWith("Hi, I'm Jewel. I will be your partner in your show build."), 'a radio show opens with "your show build"');
  const gameshow = jewelOpeningMessage('spooky');
  assert(gameshow.startsWith("Hi, I'm Jewel. I will be your partner in your game build."), 'a gameshow still opens with the verbatim "your game build"');
  assert(opensWithScript(talk), 'the script check accepts the talk-show opening');
  assert(opensWithScript(classroom), 'the script check accepts the classroom opening');
  assert(opensWithScript(radio), 'the script check accepts the radio opening');
  assert(opensWithScript(gameshow), 'the script check still accepts the gameshow opening');
  assert(!opensWithScript('Hello there'), 'the script check still rejects a reply that is not the script');
  assert(flow.includes(': "", start.talkBranch === "classroom" ? "class" : "show")'), 'the talk flow passes the kind noun (class/show) to the opening');
  assert(flow.includes(': "", "show")'), 'the radio flow passes "show" to the opening');
}
console.log('PASS: the opening script follows the kind — show for talk and radio, class for classroom, game for gameshow.');

// ---------------------------------------------------------------------------
// 2. The prompt rules — no-"no" = go, guide them, talk like a person,
//    background first, do what is requested, words match the page,
//    library only, never move to staging
// ---------------------------------------------------------------------------
{
  assert(route.includes('their not saying no IS your go-ahead'), 'no-"no" = go: a new user who does not say no has said go');
  assert(!route.includes("wait for the creator's yes before you make it"), 'nothing stalls waiting for the literal word "yes"');
  assert(route.includes('GUIDE A FIRST-TIME USER AT EVERY STEP'), 'Jewel guides a first-time user at each step');
  assert(route.includes('Talk to them the way a person would talk to a friend'), 'Jewel talks like a person, not a computer');
  assert(route.includes('BACKGROUND FIRST — HOLD THE LINE'), 'background first, and Jewel holds the line when the creator drifts');
  assert(route.includes('guide them back kindly'), 'drifting to another piece before the background brings a kind guide back');
  assert(route.includes('DO WHAT IS REQUESTED'), 'a requested piece is delivered, working, to the required standard');
  assert(route.includes('EVERYTHING GOES IN THE LIBRARY — NEVER STAGING'), 'everything built in Imagine and Create files in the Library only');
  assert(route.includes('never say a change is "ready for you to apply"'), 'Jewel never says a change is waiting to be applied — the page already applied it');
  assert(!route.includes('No edit has run at this API stage'), 'the false "no edit has run" line is gone');
  assert(route.includes('GUESS THE WORD PLAYS LIKE WHEEL OF FORTUNE'), 'the Guess-the-Word playbook names the real loop: spin, call, reveal');
  assert(route.includes('clampCreateAreaNavigate('), 'the staging guard is wired into the route');
  assert(route.includes('hasReadyToApplyClaim(reply)'), 'the ready-to-apply check is wired into the route');
  assert(!route.includes('JEWEL_OPENING_SCRIPT'), 'the route never prepends the script to a reply — the seeded greeting is the opening, and replies pass through verbatim');
}
console.log('PASS: the prompt rules — no-no means go, guide them, talk like a person, background first, deliver the piece, words match the page, library only.');

// ---------------------------------------------------------------------------
// 3. The staging guard + the words-match-the-page guard (mechanical)
// ---------------------------------------------------------------------------
{
  assert.equal(hasReadyToApplyClaim('That draft is ready for you to apply'), true, '"ready for you to apply" is caught');
  assert.equal(hasReadyToApplyClaim('the wheel change is ready to apply'), true, '"ready to apply" is caught');
  assert.equal(hasReadyToApplyClaim('I changed the wheel to your new segments.'), false, 'a truthful past-tense report passes');
  assert.equal(hasReadyToApplyClaim('Your board is ready to play.'), false, '"ready to play" is not an apply claim');
  assert.equal(rewriteReadyToApply('That draft is ready for you to apply'), "That draft is I've applied it", 'the rewrite states what actually happened');
  assert.equal(wantsStaging("let's stage it"), true, '"let’s stage it" is an explicit ask');
  assert.equal(wantsStaging('take me to staging'), true, '"take me to staging" is an explicit ask');
  assert.equal(wantsStaging('can we set the stage now?'), true, '"set the stage" is an explicit ask');
  assert.equal(wantsStaging('what should I do next?'), false, '"what’s next" is not a staging ask');
  assert.equal(wantsStaging('show me my library'), false, 'asking for the library is not a staging ask');
  assert.equal(wantsStaging('where is my background?'), false, 'asking where a piece is is not a staging ask');
  assert.equal(clampCreateAreaNavigate({ stage: 1, stepId: 'review' }, 'workshop', 'keep building the wheel'), null, 'in the create area, an unasked move to Set the Stage is dropped');
  assert.equal(clampCreateAreaNavigate({ stage: 2 }, 'workshop', 'keep building'), null, 'an unasked move to Showtime! is dropped too');
  assert.deepEqual(clampCreateAreaNavigate({ stage: 1 }, 'workshop', "let's stage it"), { stage: 1 }, 'when the creator asks to stage, the move goes through');
  assert.deepEqual(clampCreateAreaNavigate({ stage: 0, stepId: 'library' }, 'workshop', 'keep building'), { stage: 0, stepId: 'library' }, 'opening the Library never counts as staging');
  assert.deepEqual(clampCreateAreaNavigate({ stage: 1 }, 'build', 'keep going'), { stage: 1 }, 'once in Set the Stage, navigation there is theirs to use');
  assert.equal(clampCreateAreaNavigate(null, 'workshop', 'hi'), null, 'no directive stays no directive');
}
console.log('PASS: the staging guard drops unasked moves to staging, and "ready to apply" claims are caught and rewritten.');

// ---------------------------------------------------------------------------
// 4. The registry — all 14 templates file their tools, place nothing
// ---------------------------------------------------------------------------
{
  assert.equal(GAME_TEMPLATES.length, 7, 'seven gameshow templates');
  assert.equal(GAME_NIGHT_TEMPLATES.length, 7, 'seven game-night templates');
  assert.equal(GAME_TEMPLATES.map((t) => t.id).join(','), 'trivia-night,million-quiz,guess-the-word,word-association,guess-the-logo,picture-reveal,escape-room', 'gameshow registry order');
  assert.equal(GAME_NIGHT_TEMPLATES.map((t) => t.id).join(','), 'game-night-bingo,game-night-quiz-board,game-night-survey-showdown,game-night-perfect-match,game-night-word-chain,game-night-draw-guess,game-night-property-tycoon', 'game-night registry order');
  const ccs = getGameTemplate('city-crime-scene');
  assert.equal(ccs.restricted, true, 'City Crime Scene stays restricted');
  assert(!GAME_TEMPLATES.some((t) => t.id === 'city-crime-scene'), 'City Crime Scene is not in the template list');
  assert(!flow.includes('project.controls = draft.controls'), 'picking a template never pre-wires dashboard buttons at creation');
  for (const template of [...GAME_TEMPLATES, ...GAME_NIGHT_TEMPLATES, ccs]) {
    const draft = template.buildDraft();
    assert(draft.gameTools.length > 0, `${template.id}: mints tools`);
    assert(new Set(draft.gameTools.map((t) => t.id)).size === draft.gameTools.length, `${template.id}: tool ids are unique`);
    assert(draft.gameTools.every((t) => t.enabled === true), `${template.id}: every tool is enabled`);
    assert(draft.gameTools.every((t) => t.inOverlayBuild === false), `${template.id}: every tool files in the library only — nothing on the overlay`);
    for (const tool of draft.gameTools) {
      if (tool.type === 'question-card') {
        const pool = draft.gameTools.find((t) => t.id === tool.config.poolId);
        assert(pool && pool.type === 'trivia-list', `${template.id}: the question card points at a real pool in the same draft`);
      }
    }
    for (const control of draft.controls || []) {
      for (const id of control.toolIds || []) {
        assert(draft.gameTools.some((t) => t.id === id), `${template.id}: control ${control.id} points at a real tool`);
      }
    }
  }
  for (const template of GAME_TEMPLATES) {
    const added = instantiateTemplateTools(template.id);
    assert.equal(added.controls.length, 0, `${template.id}: no pre-built dashboard buttons when added to a project`);
    assert(added.gameTools.every((t) => t.inOverlayBuild === false), `${template.id}: instantiated tools land filed only`);
  }
}
console.log('PASS: all 14 templates (+ restricted City Crime Scene) file their tools in the library only — nothing pre-placed on the overlay or dashboard.');

// ---------------------------------------------------------------------------
// 5. Each template produces its game the way the real game works
// ---------------------------------------------------------------------------
const toolsOf = (id) => getGameTemplate(id).buildDraft().gameTools;
const findTool = (tools, type, name) => tools.find((t) => t.type === type && (!name || t.name === name));

// Trivia Night — Jeopardy: 4 categories, 5 clues each, values 200–1000.
{
  const tools = toolsOf('trivia-night');
  const board = findTool(tools, 'trivia-board');
  assert.equal(board.config.categories.length, 4, 'trivia: four categories');
  for (const category of board.config.categories) {
    assert.equal(category.questions.map((q) => q.value).join(','), '200,400,600,800,1000', `trivia ${category.name}: the real show's values, harder as they climb`);
    assert(category.questions.every((q) => q.question && q.answer), `trivia ${category.name}: every clue has a question and an answer`);
  }
  const pool = findTool(tools, 'trivia-list');
  assert.equal(pool.config.questions.length, 20, 'trivia: the pool holds all 20 clues');
  for (const category of board.config.categories) {
    for (const q of category.questions) {
      assert(pool.config.questions.some((p) => p.question === q.question && p.answer === q.answer), `trivia: board clue "${q.question}" is in the pool`);
    }
  }
  const scores = findTool(tools, 'scoreboard');
  assert.equal(scores.config.entries.length, 4, 'trivia: four teams');
  assert(scores.config.entries.every((e) => e.score === 0), 'trivia: every team starts at zero');
}
console.log('PASS: Trivia Night plays like Jeopardy — 4 categories, 5 clues each, 200 to 1000.');

// Million Quiz — the real 15-rung ladder, safe havens, four choices each.
{
  const tools = toolsOf('million-quiz');
  const board = findTool(tools, 'trivia-board');
  const rungs = board.config.categories[0].questions;
  assert.equal(rungs.map((q) => q.value).join(','), '100,200,300,500,1,000,2,000,4,000,8,000,16,000,32,000,64,000,125,000,250,000,500,000,1,000,000', 'million: the real 15-rung ladder');
  assert.equal(rungs.filter((q) => q.safeHaven).map((q) => q.value).join(','), '1,000,32,000', 'million: safe havens at 1,000 and 32,000 only');
  const pool = findTool(tools, 'trivia-list');
  assert.equal(pool.config.questions.length, 15, 'million: fifteen questions, one per rung');
  for (const q of pool.config.questions) {
    assert.equal(q.options.length, 4, `million "${q.question}": four choices, like the show`);
    assert(q.correctIndex >= 0 && q.correctIndex < 4, 'million: the right choice is one of the four');
    assert.equal(q.answer, q.options[q.correctIndex], 'million: the answer is the right choice');
  }
  const lifelines = findTool(tools, 'game-tool-list');
  assert.equal(lifelines.config.entries.map((e) => e.name).join(','), '50:50,Phone a Friend,Ask the Audience', 'million: the three classic lifelines');
  assert(lifelines.config.entries.every((e) => e.meaning.includes('once per game')), 'million: each lifeline is once per game');
  const winnings = findTool(tools, 'scoreboard');
  assert.equal(winnings.config.entries.length, 1, 'million: one contestant’s winnings');
}
console.log('PASS: Million Quiz plays like the show — 15 rungs, safe havens, four choices, three lifelines once each.');

// Guess the Word — Wheel of Fortune: spin the wheel, call a consonant,
// reveal the letters, Bankrupt wipes the round, vowels cost 250.
{
  const tools = toolsOf('guess-the-word');
  const board = findTool(tools, 'blank-board');
  assert.equal(board.config.areas.length, board.config.sampleWord.length, 'word: one board area per letter of the sample word');
  assert.equal(board.config.sampleWord, 'STREAMER', 'word: the sample word is STREAMER');
  assert(board.config.areas.every((a) => a.label === '_'), 'word: every letter starts hidden');
  const wheel = findTool(tools, 'wheel');
  assert(wheel, 'word: the template has a word wheel — the game cannot play without it');
  assert.equal(wheel.config.segments.length, 20, 'word: a 20-wedge wheel');
  assert.equal(wheel.config.segments.filter((s) => s === 'Bankrupt').length, 2, 'word: 2 Bankrupt wedges');
  assert.equal(wheel.config.segments.filter((s) => s === 'Wild').length, 3, 'word: 3 Wild wedges');
  assert(wheel.config.segments.includes('Bonus'), 'word: a Bonus wedge');
  assert(wheel.config.segments.includes('Lose a Turn'), 'word: a Lose a Turn wedge');
  assert(wheel.config.segments.includes('Free Play'), 'word: a Free Play wedge');
  assert(wheel.config.segments.filter((s) => /^\d+$/.test(s)).length >= 10, 'word: money wedges to earn per letter');
  assert(!wheel.config.segments.join(' ').includes('$'), 'word: no dollar signs on the wheel');
  const pool = tools.find((t) => t.name === 'Word Pool');
  assert(pool && pool.type === 'card-list', 'word: a word pool to draw the next word from');
  const categories = new Set(pool.config.cards.map((c) => c.text.split(' — ')[0]));
  assert.equal(categories.size, 6, 'word: the pool covers 6 categories');
  assert.equal(pool.config.cards.length, 30, 'word: 30 words in the pool');
  for (const category of categories) {
    assert.equal(pool.config.cards.filter((c) => c.text.startsWith(`${category} — `)).length, 5, `word: 5 words in ${category}`);
  }
  const card = findTool(tools, 'blank-card');
  assert.equal(card.config.text.split(' ').length, 8, 'word: the reveal card shows 8 blanks for STREAMER');
  const scores = findTool(tools, 'scoreboard');
  assert.equal(scores.config.entries.length, 4, 'word: four players score');
}
console.log('PASS: Guess the Word plays like Wheel of Fortune — wheel, board, word pool, scores.');

// Word Association — prompt word, associations round by round, score matches.
{
  const tools = toolsOf('word-association');
  const card = findTool(tools, 'blank-card');
  assert.equal(card.config.text, 'OCEAN', 'association: the first prompt word is on the card');
  const rounds = tools.find((t) => t.name === 'Round Bank');
  assert.equal(rounds.config.cards.length, 5, 'association: five rounds banked');
  for (const round of rounds.config.cards) {
    assert(round.text.includes('Prompt:') && round.text.includes('Associations:'), 'association: every round names its prompt and its associations');
  }
  assert(findTool(tools, 'scoreboard').config.entries.length === 4, 'association: four players score');
}
console.log('PASS: Word Association — prompt word, five rounds of associations, scores.');

// Guess the Logo — staged zoom reveals: close-up, zoom out, full reveal.
{
  const tools = toolsOf('guess-the-logo');
  const rounds = tools.find((t) => t.name === 'Logo Rounds');
  assert.equal(rounds.config.cards.length, 5, 'logo: five rounds banked');
  for (const round of rounds.config.cards) {
    assert(round.text.includes('Stage 1') && round.text.includes('Stage 2') && round.text.includes('Stage 3'), 'logo: every round reveals in three zoom stages');
    assert(round.text.includes('Answer:'), 'logo: every round carries its answer for the host');
  }
  const card = findTool(tools, 'blank-card');
  assert(card.config.text.includes('Stage 1'), 'logo: the card opens on the first round’s close-up stage');
  assert(findTool(tools, 'scoreboard').config.entries.length === 4, 'logo: four players score');
}
console.log('PASS: Guess the Logo — five rounds, three zoom stages each, scores.');

// Picture Reveal — 12 tiles over the picture, coming off one by one.
{
  const tools = toolsOf('picture-reveal');
  const board = findTool(tools, 'blank-board');
  assert.equal(board.config.areas.length, 12, 'reveal: a 12-tile grid');
  assert(new Set(board.config.areas.map((a) => a.id)).size === 12, 'reveal: every tile has its own id');
  assert.equal(new Set(board.config.areas.map((a) => a.x)).size, 4, 'reveal: four tiles across');
  assert.equal(new Set(board.config.areas.map((a) => a.y)).size, 3, 'reveal: three tiles down');
  const tiles = findTool(tools, 'blank-card');
  assert(tiles.config.text.includes('Tiles removed'), 'reveal: a card tracks removed tiles');
  assert(findTool(tools, 'scoreboard').config.entries.length === 4, 'reveal: four players score');
}
console.log('PASS: Picture Reveal — 12-tile grid, tile tracker, scores.');

// Escape Room — five puzzles with solutions and lock codes, 60-minute clock.
{
  const tools = toolsOf('escape-room');
  const pool = findTool(tools, 'trivia-list');
  assert.equal(pool.config.questions.length, 5, 'escape: five puzzles');
  for (const q of pool.config.questions) {
    assert(q.question && q.answer, 'escape: every puzzle has a question and a solution');
    assert(/lock code:/i.test(q.answer), 'escape: every solution carries its lock code');
  }
  const timer = findTool(tools, 'countdown');
  assert.equal(timer.config.seconds, 3600, 'escape: a 60-minute countdown');
  const lock = findTool(tools, 'blank-card');
  assert(lock.config.text.includes('LOCK 1'), 'escape: a combination-lock card');
  const progress = findTool(tools, 'scoreboard');
  assert.equal(progress.config.entries.length, 1, 'escape: one team’s puzzles-solved count');
}
console.log('PASS: Escape Room — five puzzles with lock codes, 60-minute timer, lock card, progress.');

// Game Night — the seven engine games, each with playable-sized starter
// content in the exact shape the game-room engine reads.
{
  const drafts = Object.fromEntries(GAME_NIGHT_TEMPLATES.map((t) => [t.id, t.buildDraft()]));
  const bingo = drafts['game-night-bingo'].gameTools.find((t) => t.name === 'Bingo Call List');
  assert(bingo.config.cards.length >= 5, 'bingo: a call list of at least 5 items');
  const quiz = drafts['game-night-quiz-board'].gameTools.find((t) => t.type === 'trivia-board');
  assert(quiz.config.categories.length >= 2, 'quiz board: at least 2 categories');
  assert(quiz.config.categories.reduce((n, c) => n + c.questions.length, 0) >= 6, 'quiz board: at least 6 questions');
  const survey = drafts['game-night-survey-showdown'].gameTools.find((t) => t.type === 'trivia-board');
  assert(survey.config.categories.length >= 3, 'survey: at least 3 survey questions');
  for (const category of survey.config.categories) {
    assert(category.questions.length >= 3, 'survey: at least 3 answers per question');
    assert.equal(category.questions.reduce((n, q) => n + Number(q.value), 0), 100, 'survey: each question’s answers add up to 100, like the show');
  }
  const prompts = drafts['game-night-perfect-match'].gameTools.find((t) => t.name === 'Prompt Cards');
  const answers = drafts['game-night-perfect-match'].gameTools.find((t) => t.name === 'Answer Cards');
  assert(prompts.config.cards.length >= 10, 'perfect match: at least 10 prompt cards');
  assert(answers.config.cards.length >= 30, 'perfect match: at least 30 answer cards');
  const starters = drafts['game-night-word-chain'].gameTools.find((t) => t.name === 'Word Starters');
  assert(starters.config.cards.length >= 10, 'word chain: at least 10 starter words');
  const draw = drafts['game-night-draw-guess'].gameTools.find((t) => t.name === 'Draw Words');
  assert(draw.config.cards.length >= 12, 'draw & guess: at least 12 words to draw');
  const properties = drafts['game-night-property-tycoon'].gameTools.find((t) => t.name === 'Properties');
  assert(properties.config.cards.length >= 12, 'property tycoon: at least 12 properties in board order');
  for (const template of GAME_NIGHT_TEMPLATES) {
    const draft = template.buildDraft();
    assert(draft.gameTools.every((t) => t.inOverlayBuild === false), `${template.id}: filed only — a game night has no overlay`);
    assert.equal(draft.controls.length, 0, `${template.id}: no dashboard controls — a game night has no host`);
  }
}
console.log('PASS: Game Night — all seven games carry playable-sized starter content in the engine’s own shape.');

// ---------------------------------------------------------------------------
// 6. Filing — a generated background lands in the Library, never staged
// ---------------------------------------------------------------------------
{
  const empty = { id: 'p1', assets: [] };
  const first = fileGeneratedAsset(empty, { name: 'Neon stage', type: 'image/png', url: 'https://x/y.png' });
  assert.equal(first.inProject, true, 'a generated background is filed in the project');
  assert.equal(first.inOverlayBuild, false, 'a generated background is NOT placed on the overlay');
  assert.equal(first.role, 'background', 'the first image takes the background role on the shelf');
  const withBackdrop = { id: 'p1', assets: [{ name: 'Set', type: 'image/png', inProject: true, role: 'background' }] };
  const second = fileGeneratedAsset(withBackdrop, { name: 'Guest chair', type: 'image/png', url: 'https://x/z.png' });
  assert.equal(second.inOverlayBuild, false, 'a second generated image is not placed either');
  assert.equal(second.role, 'layer', 'with a background filed, a new image files as a layer');
  const video = fileGeneratedAsset(empty, { name: 'Intro', type: 'video/mp4', url: 'https://x/v.mp4' });
  assert.equal(video.inOverlayBuild, false, 'a generated video is filed, not staged');
  assert.equal(video.role, 'video');
}
console.log('PASS: generated media files into the Library only — inProject, inOverlayBuild false, never staged.');
