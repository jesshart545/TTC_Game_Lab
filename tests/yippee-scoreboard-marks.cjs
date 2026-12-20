const assert = require('node:assert/strict'), fs = require('fs'), vm = require('vm'), ts = require('typescript'), path = require('path'), load = require('./load.cjs');
const React = require('react'), { renderToStaticMarkup } = require('react-dom/server');
const { applyBuildChanges } = load('lib/build-edits.ts');
const { cardTransition, freshCardState } = load('lib/question-cards.ts');
const { validateExplicitSettings } = load('lib/ai-edit-validation.ts');
const { healProjectDocument } = load('lib/sequence-repair.ts');

// The Yippee scoreboard, built the way the site builds it: strikes
// mode, two teams. The marks are the red X in the picture's baked-in
// squares and the chalk tallies in the IMMUNITY plates — never code.
const project = { id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [], assetPools: [], compositions: [], controls: [], overlay: {}, gameTools: [] };
const changes = { newTools: [{ type: 'scoreboard', name: 'Team Strikes', connect: true, config: { scoreMode: 'strikes', entries: [{ id: 'red', name: 'Red Team', score: 0 }, { id: 'blue', name: 'Blue Team', score: 0 }] } }] };
validateExplicitSettings('Add a tally style scoreboard that accumulates each team number of strikes', { changes });
const built = applyBuildChanges(project, changes);
const tool = built.project.gameTools[0];

// ---------- (a) a strike press unhides the board ----------
// Jessica, 2026-12-20: a strike added on the dashboard never
// showed on the overlay, because the marks were gated on a card
// phase no score or immunity press could ever set. A strike or
// immunity press now unhides the board, so the mark shows.
{
  let state = freshCardState();
  state = cardTransition(built.project, tool, state, 'clear');
  assert.equal(state.cleared, true, 'the board starts hidden');
  state = cardTransition(built.project, tool, JSON.parse(JSON.stringify(state)), 'score', 1, () => 0, JSON.stringify({ id: 'red', delta: 1 }));
  assert.equal(state.cleared, false, 'a strike press unhides the board');
  assert.equal(state.blankText, 'Team Strikes', 'a strike press shows the board name, not the hidden text');
  assert.equal(state.scores.red, 1, 'the strike is still recorded');
  let imm = freshCardState();
  imm = cardTransition(built.project, tool, imm, 'clear');
  imm = cardTransition(built.project, tool, JSON.parse(JSON.stringify(imm)), 'immunity', 1, () => 0, JSON.stringify({ id: 'blue', delta: 1 }));
  assert.equal(imm.cleared, false, 'an immunity press unhides the board');
  assert.equal(imm.immunities.blue, 1, 'the immunity is still recorded');
  // The heal unhides a saved board that already has scores on it —
  // the strike Jessica pressed at 09:02 CST was saved hidden.
  const savedState = { ...freshCardState(), cleared: true, blankText: 'Scoreboard hidden', scores: { red: 1 }, immunities: {} };
  const healed = healProjectDocument({ ...built.project, cardPreviewStates: { [tool.id]: savedState } });
  const healedState = healed.cardPreviewStates[tool.id];
  assert.equal(healedState.cleared, false, 'the heal unhides a saved scored board');
  assert.equal(healedState.blankText, 'Team Strikes', 'the heal shows the board name');
  assert.equal(healedState.scores.red, 1, 'the heal keeps the saved strike count');
  const emptyState = { ...freshCardState(), cleared: true, blankText: 'Scoreboard hidden', scores: {}, immunities: {} };
  const emptyHealed = healProjectDocument({ ...built.project, cardPreviewStates: { [tool.id]: emptyState } });
  assert.equal(emptyHealed.cardPreviewStates[tool.id].cleared, true, 'the heal leaves a board with no scores hidden');
}
console.log('PASS: a strike or immunity press unhides the board, and the heal unhides a saved scored board.');

// ---------- (b) the X shows on the question card only ----------
// The marks render layered on top of the question card in their
// assigned area, only while the question card is visible — never on
// the clip card, never on the animated background.
const cache = {};
function compile(file) {
  if (cache[file]) return cache[file];
  const exports = {}; cache[file] = exports;
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports, require: id => id === 'react' ? React : id === 'react/jsx-runtime' ? require(id) : id.endsWith('.css') ? {} : id.startsWith('../lib/') ? load('lib/' + path.basename(id) + '.ts') : id.startsWith('./') ? compile(path.join(path.dirname(file), id + '.tsx')) : require(id),
    crypto: require('node:crypto').webcrypto, Intl, URLSearchParams, setTimeout, clearTimeout, setInterval, clearInterval, console,
  });
  return exports;
}
{
  const { GameInfoOverlay, FRAME_STRIKE_CENTERS } = compile('components/GameInfoTools.tsx');
  let state = freshCardState();
  state = cardTransition(built.project, tool, state, 'score', 1, () => 0, JSON.stringify({ id: 'red', delta: 1 }));
  const markup = renderToStaticMarkup(React.createElement(GameInfoOverlay, { tool, project: built.project, state }));
  assert(markup.includes('score-marks'), 'the marks render on the question card');
  assert.equal((markup.match(/score-mark-strike/g) || []).length, 1, 'the earned strike renders as one red X');
  const first = FRAME_STRIKE_CENTERS[0][0];
  assert(markup.includes(`left:${first[0]}%`) && markup.includes(`top:${first[1]}%`), 'the X sits in its assigned strike box, not floating');
  const hidden = renderToStaticMarkup(React.createElement(GameInfoOverlay, { tool, project: built.project, state, frameVisible: false }));
  assert.equal(hidden, '', 'no marks render while the question card is hidden — not on the clip card, not on the background');
  // The clip card never renders the overlay at all: the YouTube
  // clip card view has no scoreboard slot (comments stating the
  // rule do not count — only rendered code does).
  const stripComments = source => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
  const clipSource = stripComments(fs.readFileSync('components/YouTubeClipCardView.tsx', 'utf8'));
  assert(!/GameInfoOverlay|score-marks|scoreboard/i.test(clipSource), 'the clip card has no scoreboard in it');
  const overlaySource = stripComments(fs.readFileSync('components/YouTubeOverlayPlayer.tsx', 'utf8'));
  assert(!/scoreboard/i.test(overlaySource), 'the YouTube frame never carries a scoreboard');
}
console.log('PASS: the X renders in its assigned area on the question card only.');

// ---------- (c) the tally marks are chalk tallies, never a number ----------
// One small IMMUNITY plate per team shows the count as chalk tally
// marks in groups of five — never a plain number.
{
  const { chalkTallySegments, GameInfoOverlay } = compile('components/GameInfoTools.tsx');
  const five = chalkTallySegments(5);
  assert.equal(five.length, 5, 'five immunities draw five tally lines');
  assert(five.some(line => line.y1 !== line.y2), 'a group of five has the diagonal cross line');
  const seven = chalkTallySegments(7);
  assert.equal(seven.length, 7, 'seven immunities draw seven tally lines');
  let state = freshCardState();
  state = cardTransition(built.project, tool, state, 'immunity', 1, () => 0, JSON.stringify({ id: 'red', delta: 7 }));
  const markup = renderToStaticMarkup(React.createElement(GameInfoOverlay, { tool, project: built.project, state }));
  const plate = markup.match(/score-mark-immunity[^>]*>([\s\S]*?)<\/span>/);
  assert(plate, 'an immunity plate renders for the team');
  const lines = (plate[1].match(/<line /g) || []).length;
  assert.equal(lines, 7, 'the rendered immunity plate draws seven tally lines');
  assert(!/>7</.test(plate[1]), 'the immunity plate never shows a plain number');
  assert(!/>2</.test(plate[1]), 'no plain count anywhere on the plate');
}
console.log('PASS: the immunity count shows as chalk tally marks in groups of five, never a plain number.');

// ---------- (d) the marks stay updated on any category's card ----------
// A question-card draw from another category must not touch the
// scoreboard — the marks stay updated no matter which card is pushed.
{
  let state = freshCardState();
  state = cardTransition(built.project, tool, state, 'score', 1, () => 0, JSON.stringify({ id: 'red', delta: 1 }));
  const before = JSON.stringify(state);
  const list = { id: 'list', type: 'card-list', enabled: true, config: { cards: [{ id: 'a', text: 'First question', design: {} }, { id: 'b', text: 'Second question', design: {} }, { id: 'c', text: 'Third question', design: {} }] } };
  const picker = { id: 'picker', type: 'random-picker', enabled: true, inOverlayBuild: true, config: { listId: 'list' } };
  const triviaProject = { ...built.project, gameTools: [...built.project.gameTools, list, picker] };
  let trivia = freshCardState();
  trivia = cardTransition(triviaProject, picker, trivia, 'draw', 1000, () => 0.6);
  assert(trivia.question, 'the other category card draws');
  assert.equal(JSON.stringify(state), before, 'a question-card draw leaves the scoreboard state untouched');
  assert.equal(state.scores.red, 1, 'the strike is still there after another category card is pushed');
  assert.equal(state.cleared, false, 'the board stays unhidden after another category card is pushed');
  const { GameInfoOverlay } = compile('components/GameInfoTools.tsx');
  const markup = renderToStaticMarkup(React.createElement(GameInfoOverlay, { tool, project: built.project, state }));
  assert.equal((markup.match(/score-mark-strike/g) || []).length, 1, 'the X still renders on the question card after the other category draw');
}
console.log('PASS: the marks stay updated when a different category question card is pushed.');
