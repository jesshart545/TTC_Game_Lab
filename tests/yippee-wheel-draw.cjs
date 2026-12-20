const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');
const { cardTransition, freshCardState, cardPhase, isOverlayCardShowing } = load('lib/question-cards.ts');
const { canonicalWheelSegment } = load('lib/wheel-segments.ts');
const { yippeeWheelDrawTarget } = load('lib/yippee-wheel-draw.ts');
const read = (f) => fs.readFileSync(f, 'utf8');

const YIPPEE_ID = 'project-1794933069810';
function yippeeProject() {
  return {
    id: YIPPEE_ID, name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [],
    gameTools: [
      { id: 'pool-trivia', type: 'trivia-list', name: 'Trivia Pool', enabled: true, inToolbox: true, config: { questions: [
        { question: 'First question', answer: 'First answer' },
        { question: 'Second question', answer: 'Second answer' },
        { question: 'Third question', answer: 'Third answer' },
      ] } },
      { id: 'card-trivia', type: 'question-card', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true, config: { poolId: 'pool-trivia' } },
      { id: 'list-pickfive', type: 'card-list', name: 'Pick Five (298)', enabled: true, inToolbox: true, config: { cards: [
        { id: 'pf-1', text: 'Pick five one', design: {} }, { id: 'pf-2', text: 'Pick five two', design: {} },
      ] } },
      { id: 'picker-pickfive', type: 'random-picker', name: 'Pick Five', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list-pickfive' } },
      { id: 'list-movies', type: 'card-list', name: 'Movies (100)', enabled: true, inToolbox: true, config: { cards: [
        { id: 'movies-001', text: 'Gladiator (2000)', design: {} }, { id: 'movies-002', text: 'Remember the Titans (2000)', design: {} },
      ] } },
      { id: 'picker-movies', type: 'random-picker', name: 'Movie Clip', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list-movies', dashboardOnly: true } },
      { id: 'list-tv', type: 'card-list', name: 'TV Theme Songs (100)', enabled: true, inToolbox: true, config: { cards: [
        { id: 'tv-001', text: 'Show One (2001)', design: {} }, { id: 'tv-002', text: 'Show Two (2002)', design: {} },
      ] } },
      { id: 'picker-tv', type: 'random-picker', name: 'TV Theme Songs', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list-tv', dashboardOnly: true } },
      { id: 'list-artist', type: 'card-list', name: 'Name That Artist (100)', enabled: true, inToolbox: true, config: { cards: [
        { id: 'nta-001', text: 'Song One (2001)', design: {} }, { id: 'nta-002', text: 'Song Two (2002)', design: {} },
      ] } },
      { id: 'picker-artist', type: 'random-picker', name: 'Name That Artist', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'cards', listId: 'list-artist', dashboardOnly: true } },
      { id: 'picker-wyr', type: 'random-picker', name: 'W U Rather Draw', enabled: true, inToolbox: true, inOverlayBuild: true, config: { source: 'images' } },
    ],
    controls: [],
  };
}

// ---------- (1) Every wheel segment maps to its pool ----------
// Jessica, 2026-12-20: the wheel landing on a category triggers the
// random draw from that category's pool behind the scenes.
{
  const project = yippeeProject();
  const trivia = yippeeWheelDrawTarget(project, 'TRIVIA');
  assert.equal(trivia.tool.id, 'card-trivia', 'TRIVIA draws from the Trivia question-card');
  assert.equal(trivia.action, 'draw-stage', 'Trivia is staged, not shown, by the wheel draw');
  assert.equal(trivia.category, 'Trivia', 'the box names the Trivia category');
  assert.equal(trivia.clip, false, 'Trivia is a question category, not a clip category');
  const pickFive = yippeeWheelDrawTarget(project, 'PICK FIVE');
  assert.equal(pickFive.tool.id, 'picker-pickfive', 'PICK FIVE draws from the Pick Five picker');
  assert.equal(pickFive.action, 'draw-private', 'Pick Five is drawn privately by the wheel draw');
  assert.equal(pickFive.category, 'Pick Five', 'the box names the Pick Five category');
  const wyr = yippeeWheelDrawTarget(project, 'WOULD YOU RATHER');
  assert.equal(wyr.tool.id, 'picker-wyr', 'WOULD YOU RATHER draws from the image picker');
  assert.equal(wyr.category, 'Would You Rather', 'the box names the Would You Rather category');
  const movie = yippeeWheelDrawTarget(project, 'MOVIE CLIP');
  assert.equal(movie.tool.id, 'picker-movies', 'MOVIE CLIP draws from the Movie Clip picker');
  assert.equal(movie.action, 'draw-private', 'a clip category is drawn privately');
  assert.equal(movie.category, 'Movie Clip', 'the box names the Movie Clip category');
  assert.equal(movie.clip, true, 'Movie Clip is a clip category, so the box also shows the drawn title');
  assert.equal(yippeeWheelDrawTarget(project, 'TV THEME SONGS').tool.id, 'picker-tv', 'TV THEME SONGS draws from the TV Theme Songs picker');
  assert.equal(yippeeWheelDrawTarget(project, 'TV THEME SONGS').clip, true, 'TV Theme Songs is a clip category');
  assert.equal(yippeeWheelDrawTarget(project, 'NAME THAT ARTIST').tool.id, 'picker-artist', 'NAME THAT ARTIST draws from the Name That Artist picker');
  assert.equal(yippeeWheelDrawTarget(project, 'NAME THAT ARTIST').clip, true, 'Name That Artist is a clip category');
  console.log('PASS: all six wheel segments map to their pools.');
}

// ---------- (2) Aliases, unknown segments, and fail-closed ----------
// The wheel's saved labels are canonicalized by the heal, but the
// draw must not guess: only a recognizable segment draws.
{
  const project = yippeeProject();
  assert.equal(canonicalWheelSegment('Pick 5'), 'PICK FIVE', '"Pick 5" is the Pick Five segment');
  assert.equal(canonicalWheelSegment('T.V. THEMES'), 'TV THEME SONGS', '"T.V. THEMES" is the TV Theme Songs segment');
  assert.equal(canonicalWheelSegment('MUSIC'), 'NAME THAT ARTIST', '"MUSIC" is the Name That Artist segment');
  assert.equal(canonicalWheelSegment('W U RATHER'), 'WOULD YOU RATHER', '"W U RATHER" is the Would You Rather segment');
  assert.equal(canonicalWheelSegment('movie'), 'MOVIE CLIP', '"movie" is the Movie Clip segment');
  assert.equal(yippeeWheelDrawTarget(project, 'Pick 5').category, 'Pick Five', 'an aliased segment still draws from the right pool');
  assert.equal(yippeeWheelDrawTarget(project, 'PRIZE'), null, 'an unknown segment draws nothing');
  assert.equal(yippeeWheelDrawTarget(project, ''), null, 'an empty segment draws nothing');
  assert.equal(yippeeWheelDrawTarget({ ...project, id: 'project-other' }, 'TRIVIA'), null, 'the wheel draw is Yippee-only — another project draws nothing');
  const missing = yippeeProject();
  missing.gameTools = missing.gameTools.filter((t) => t.id !== 'card-trivia');
  assert.equal(yippeeWheelDrawTarget(missing, 'TRIVIA'), null, 'a missing Trivia card draws nothing');
  const duplicated = yippeeProject();
  duplicated.gameTools = [...duplicated.gameTools, { id: 'card-trivia-2', type: 'question-card', name: 'Trivia 2', enabled: true, config: { poolId: 'pool-trivia' } }];
  assert.equal(yippeeWheelDrawTarget(duplicated, 'TRIVIA'), null, 'two question-cards draw nothing — the target must be unambiguous');
  console.log('PASS: aliases resolve, unknown segments and other projects draw nothing.');
}

// ---------- (3) draw-stage stages a Trivia question; show calls it ----------
// The locked pool model: the wheel draws, the button calls. The
// staged question stays hidden (phase hidden, nothing on the
// overlay) until the Trivia button's show calls it — and show must
// call THAT question, not draw a new one.
{
  const project = yippeeProject();
  const tool = project.gameTools.find((t) => t.id === 'card-trivia');
  let state = cardTransition(project, tool, freshCardState(), 'draw-stage', Date.now(), () => 0);
  assert.equal(state.question.question, 'First question', 'a wheel draw-stage with random 0 stages the first unused question');
  assert.equal(state.cleared, true, 'a staged question leaves the card cleared');
  assert.equal(state.stagedChoice, true, 'a staged question is marked staged');
  assert.equal(state.frameDrawn, undefined, 'a staged question never sets frameDrawn');
  assert.equal(JSON.stringify(state.used), JSON.stringify(['first question']), 'a staged question is marked used at draw time');
  assert.equal(cardPhase(project, tool, state), 'hidden', 'a staged question is hidden from the overlay');
  assert.equal(isOverlayCardShowing(project, { 'card-trivia': state }), false, 'a staged question never counts as a card showing on the overlay');
  const shown = cardTransition(project, tool, state, 'show', Date.now(), () => 0.99);
  assert.equal(shown.question.question, 'First question', 'show calls the staged question instead of drawing a new one');
  assert.equal(shown.cleared, false, 'show brings the staged question to the overlay');
  assert.equal(shown.stagedChoice, false, 'the staged question is consumed once shown');
  assert.equal(cardPhase(project, tool, shown), 'question', 'the staged question shows as a question');
  const cleared = cardTransition(project, tool, shown, 'clear', Date.now(), () => 0);
  const next = cardTransition(project, tool, cleared, 'show', Date.now(), () => 0);
  assert.equal(next.question.question, 'Second question', 'after the staged question is cleared, the next show draws a fresh unused question');
  assert.throws(() => {
    let s = freshCardState();
    for (let i = 0; i < 3; i++) s = cardTransition(project, tool, s, 'draw-stage', Date.now(), () => 0);
    cardTransition(project, tool, s, 'draw-stage', Date.now(), () => 0);
  }, /No unused/, 'a wheel draw-stage with an exhausted pool throws');
  console.log('PASS: draw-stage stages a Trivia question and show calls it.');
}

// ---------- (4) draw-private stages a picker pick; toggle shows it ----------
// A wheel draw-private on a picker now marks the pick staged, so
// the Pick Five / Would You Rather button shows THAT pick instead
// of drawing a new one — the same pool model as Trivia.
{
  const project = yippeeProject();
  const tool = project.gameTools.find((t) => t.id === 'picker-pickfive');
  let state = cardTransition(project, tool, freshCardState(), 'draw-private', Date.now(), () => 0);
  assert.equal(state.question.question, 'Pick five one', 'a wheel draw-private stages the first unused topic');
  assert.equal(state.cleared, true, 'a staged pick leaves the card cleared');
  assert.equal(state.stagedChoice, true, 'a staged pick is marked staged');
  assert.equal(cardPhase(project, tool, state), 'hidden', 'a staged pick is hidden from the overlay');
  const shown = cardTransition(project, tool, state, 'toggle', Date.now(), () => 0.99);
  assert.equal(shown.question.question, 'Pick five one', 'toggle shows the staged pick instead of drawing a new one');
  assert.equal(shown.cleared, false, 'toggle brings the staged pick to the overlay');
  assert.equal(shown.stagedChoice, false, 'the staged pick is consumed once shown');
  const hidden = cardTransition(project, tool, shown, 'toggle', Date.now(), () => 0);
  assert.equal(hidden.cleared, true, 'toggle hides the shown pick');
  const fresh = cardTransition(project, tool, hidden, 'toggle', Date.now(), () => 0);
  assert.equal(fresh.question.question, 'Pick five two', 'after the staged pick is hidden, the next toggle draws a fresh unused topic');
  console.log('PASS: draw-private stages a picker pick and toggle shows it.');
}

// ---------- (5) The wheel spin wires the draw and the status box ----------
// The box Jessica highlighted is the draft dashboard's status box
// (eventLog[0] → feedback). The wheel spin draws behind the scenes
// and reports the line through the runtime's onWheelDrawn callback;
// trigger() writes that line instead of the generic one. The drawn
// title travels ONLY to that callback — the published overlay's
// runtime is created with no callback at all, so the title can
// never reach the audience.
{
  const runtime = read('components/RuntimeActionLayers.tsx');
  assert(runtime.includes('onWheelDrawn?:(line:string)=>void'), 'useRuntimeActions takes an onWheelDrawn callback for the dashboard status box');
  assert(runtime.includes('yippeeWheelDrawTarget(p, segment)'), 'the wheel spin maps its landed segment to a draw target');
  assert(runtime.includes('cardCommand(target.tool.id, target.action)'), 'the wheel spin draws from the landed category behind the scenes');
  assert(runtime.includes('`Wheel → ${target.category} → ${drawn}`'), 'a clip-category draw reports its title in the status box line');
  assert(runtime.includes('`Wheel → ${target.category}`'), 'a question-category draw reports only its category in the status box line');
  assert(runtime.includes('wheelDrawnCallback.current?.'), 'the drawn line is reported through the callback, never rendered on the overlay');
  const draft = read('app/project/[id]/page.tsx');
  assert(draft.includes('wheelDrawNote'), 'the draft dashboard holds the wheel-draw line until trigger writes it');
  // The draw happens on press 2 of the wheel's primary button, not
  // on the legacy wheel.spin action — so the trigger writes the
  // draw line whenever one was handed over, whatever press made it.
  assert(draft.includes('if (wheelDrawNote.current)'), 'a wheel spin writes the wheel-draw line to the status box instead of the generic line');
  const overlay = read('app/published/[slug]/overlay/page.tsx');
  assert(overlay.includes('useRuntimeActions(project)'), 'the published overlay creates its runtime with no wheel callback — the drawn title never reaches the overlay');
  console.log('PASS: the wheel spin draws behind the scenes and the status box reports the category and the clip title.');
}
console.log('PASS: Yippee wheel draw — the wheel draws from the landed category and the status box shows what was drawn.');
