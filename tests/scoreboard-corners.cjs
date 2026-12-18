const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');

// The scoreboard is only the MARKS on the picture Jessica sent
// (2026-12-17): the DEFINITIVE frame image (image_a6f1137a.jpg —
// "see how good those look," the standard this build must match
// perfectly or it fails) already has the four team boards baked
// into it — TEAM 1–4, each a compact industrial board with a red
// TEAM header, a STRIKES label, exactly three small red-lit strike
// squares, and a tall dark IMMUNITY plate — and the standalone
// tactical-status board is the same board on the animated backdrop.
// The code never rebuilds those boards. The only live elements are
// a red X inside the next empty square when a team earns a strike,
// and white chalk tally marks inside the IMMUNITY plate when a team
// has immunities. Exactly three strike squares per team, max three
// strikes, no SCORE display, nothing else. The timer in the
// dynamite box is untouched. These tests fail if any of that stops
// working.

const bc = load('lib/build-controls.ts');
const { countdownDragPlacement, initialResult } = bc;

function projectWith(tools, controls = []) {
  return { id: 'score-test', assets: [], assetPools: [], compositions: [], controls, gameTools: tools, overlay: {} };
}
const timerTool = (id, overrides = {}) => ({
  id, type: 'countdown', name: 'Pick Five Timer', enabled: true, inToolbox: true, inOverlayBuild: true,
  config: { seconds: 20, ...overrides },
});

// ---------- Part A: the timer's drag frame sits on the timer ----------
// A deliberately positioned firing control wins — the frame sits
// where the timer actually renders, not where the tool would sit.
{
  const project = projectWith(
    [timerTool('timer1', { placement: { x: 46, y: 87, width: 8, height: 7 } })],
    [{ id: 'c1', toolIds: ['timer1'], overlayResult: { x: 88, y: 55, width: 10, height: 10, entrance: 'none', exit: 'none', entranceSeconds: 0, exitSeconds: 0, layer: 20 } }],
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(countdownDragPlacement(project, project.gameTools[0]))),
    { x: 88, y: 55, width: 10, height: 10 },
    'a firing control with a deliberate position puts the timer drag frame on the timer',
  );
}
// A control still stamped with the "never positioned" default defers
// to the tool's own saved placement.
{
  const project = projectWith(
    [timerTool('timer1', { placement: { x: 46, y: 87, width: 8, height: 7 } })],
    [{ id: 'c1', toolIds: ['timer1'], overlayResult: { ...initialResult } }],
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(countdownDragPlacement(project, project.gameTools[0]))),
    { x: 46, y: 87, width: 8, height: 7 },
    'a default-stamped control defers to the tool placement, so the frame can sit in the dynamite box',
  );
}
// No control and no tool placement falls back to the timer's own
// default — the same spot StyledTimer renders at: the dynamite box
// on the question-card frame (Jessica, 2026-12-17: the timer lives
// only in the dynamite box, so a timer with nothing saved sits in
// its designed home, never bottom-left on the backdrop).
{
  const project = projectWith([timerTool('timer1')]);
  assert.deepEqual(
    JSON.parse(JSON.stringify(countdownDragPlacement(project, project.gameTools[0]))),
    { x: 46, y: 87, width: 8, height: 7 },
    'with nothing saved, the drag frame falls back to the timer default — the dynamite box',
  );
}
// A control for another tool does not move this timer's frame.
{
  const project = projectWith(
    [timerTool('timer1', { placement: { x: 46, y: 87, width: 8, height: 7 } })],
    [{ id: 'c2', toolIds: ['other'], overlayResult: { x: 88, y: 55, width: 10, height: 10, entrance: 'none', exit: 'none', entranceSeconds: 0, exitSeconds: 0, layer: 20 } }],
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(countdownDragPlacement(project, project.gameTools[0]))),
    { x: 46, y: 87, width: 8, height: 7 },
    'a control for another tool does not move this timer',
  );
}
console.log('PASS: the timer drag frame sits on the timer — a deliberate control position wins, a default-stamped control defers to the tool placement, otherwise the timer default.');

// ---------- Shared jsdom + compile harness for the render tests ----------
const Null = () => null;
function compileGameInfoTools() {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync('components/GameInfoTools.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    require: id => {
      if (id === 'react') return React;
      if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
      if (id.endsWith('.css')) return {};
      if (id === '../lib/tool-style') return load('lib/tool-style.ts');
      if (id === '../lib/game-tools') return load('lib/game-tools.ts');
      throw new Error('unstubbed import in GameInfoTools harness: ' + id);
    },
    crypto: require('node:crypto').webcrypto,
    console, setTimeout, clearTimeout, setInterval, clearInterval, Date, Math,
    window: global.window, document: global.document,
    ResizeObserver: global.ResizeObserver,
  });
  return exports;
}

(async () => {
  const dom = new JSDOM('<!doctype html><html><body><main id="root"></main></body></html>', { url: 'https://example.test' });
  global.window = dom.window;
  global.document = dom.window.document;
  global.HTMLElement = dom.window.HTMLElement;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Object.defineProperty(dom.window.document, 'fonts', { value: { load: async () => [] }, configurable: true });

  const {
    GameInfoOverlay, chalkTallySegments, DYNAMITE_BOX,
    FRAME_STRIKE_CENTERS, FRAME_STRIKE_MARK_SIZE, FRAME_IMMUNITY_CENTERS, FRAME_IMMUNITY_SIZE,
    TACTICAL_STRIKE_CENTERS, TACTICAL_STRIKE_MARK_SIZE, TACTICAL_IMMUNITY_CENTERS, TACTICAL_IMMUNITY_SIZE,
    TACTICAL_BOARD_SRC, SCOREBOARD_MAX_TEAMS, SCOREBOARD_MAX_STRIKES,
  } = compileGameInfoTools();

  // The mark positions are measured from her pictures, percent of
  // the overlay — the definitive frame image (image_a6f1137a.jpg,
  // 1344x756, 16:9) for the frame, the authoritative tactical-status
  // board (image_ca8cd846.jpg, 1344x756, 16:9) for the backdrop.
  assert.equal(SCOREBOARD_MAX_TEAMS, 4, 'the picture only has four team boxes');
  assert.equal(SCOREBOARD_MAX_STRIKES, 3, 'a team can only get three strikes, max 3');
  assert.deepEqual(
    JSON.parse(JSON.stringify(FRAME_STRIKE_CENTERS)),
    [
      [[3.8, 43.7], [6.8, 43.7], [9.9, 43.7]],
      [[80.3, 43.7], [83.3, 43.7], [86.4, 43.7]],
      [[3.8, 67.6], [6.8, 67.6], [9.9, 67.6]],
      [[80.3, 67.6], [83.3, 67.6], [86.4, 67.6]],
    ],
    'the frame strike squares are the baked-in squares in the definitive frame image',
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(FRAME_IMMUNITY_CENTERS)),
    [[17.5, 39.8], [94.0, 40.0], [17.5, 65.0], [94.0, 65.0]],
    'the frame immunity tallies sit inside the baked-in IMMUNITY plates',
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(TACTICAL_STRIKE_CENTERS)),
    [
      [[9.7, 55.2], [14.7, 55.2], [19.7, 55.2]],
      [[55.2, 55.2], [60.3, 55.2], [65.4, 55.2]],
      [[9.7, 86.6], [14.7, 86.6], [19.8, 86.6]],
      [[55.2, 86.6], [60.3, 86.6], [65.3, 86.6]],
    ],
    'the tactical board strike squares are the baked-in squares in the authoritative board image',
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(TACTICAL_IMMUNITY_CENTERS)),
    [[40.4, 50.0], [85.7, 50.0], [40.4, 81.4], [85.7, 81.4]],
    'the tactical board immunity tallies sit inside the baked-in IMMUNITY plates',
  );
  assert.equal(TACTICAL_BOARD_SRC, '/game-art/yippee-ki-yay-tactical-scoreboard.jpg', 'the tactical board image path is the uploaded tactical-status board (kept for reference; it never renders as the scoreboard base)');
  assert.deepEqual(
    JSON.parse(JSON.stringify(DYNAMITE_BOX)),
    { x: 46, y: 87, width: 8, height: 7 },
    'the dynamite box is the spot the timer numbers sit in — the same spot the frame test pins the timer at',
  );

  // The chalk tally marks: groups of five are four verticals
  // crossed by one diagonal, the rest are plain verticals. The
  // count is never shown as a plain number.
  {
    const segments = n => chalkTallySegments(n);
    assert.equal(segments(0).length, 0, 'no count, no tally marks');
    assert.equal(segments(2).length, 2, 'two immunities is two vertical tally marks');
    assert.equal(segments(3).length, 3, 'three immunities is three vertical tally marks');
    assert.equal(segments(4).length, 4, 'four immunities is four vertical tally marks');
    assert.equal(segments(5).length, 5, 'five immunities is four verticals plus one diagonal');
    assert.equal(segments(10).length, 10, 'ten immunities is two groups of five');
    const five = segments(5);
    const verticals = five.filter(l => l.x1 === l.x2);
    const diagonals = five.filter(l => l.x1 !== l.x2);
    assert.equal(verticals.length, 4, 'a group of five has four verticals');
    assert.equal(diagonals.length, 1, 'a group of five has one diagonal');
    assert(diagonals[0].x1 < diagonals[0].x2 && diagonals[0].y1 > diagonals[0].y2, 'the diagonal runs from the bottom-left to the top-right, as in her picture');
    assert(verticals.every(l => l.y1 < l.y2), 'the verticals run top to bottom');
  }

  async function render(element) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await React.act(async () => root.render(element));
    return {
      container, root,
      rerender: async next => { await React.act(async () => root.render(next)); },
      unmount: async () => { await React.act(async () => root.unmount()); container.remove(); },
    };
  }
  const scoreboardTool = (entries, overrides = {}) => ({
    id: 'scoreboard', type: 'scoreboard', name: 'Scoreboard', enabled: true, inToolbox: true, inOverlayBuild: true,
    config: { scoreMode: 'strikes', entries, ...overrides },
  });
  const fourTeams = [
    { id: 'team1', name: 'Team 1' },
    { id: 'team2', name: 'Team 2' },
    { id: 'team3', name: 'Team 3' },
    { id: 'team4', name: 'Team 4' },
  ];
  const scoreProject = tool => ({ id: 'score-render', assets: [], assetPools: [], compositions: [], controls: [], gameTools: [tool], overlay: {} });
  const scoreState = (scores = {}) => ({
    version: 1, gameId: 'g1', used: [], question: null, shownAt: Date.now(), revealAt: null, cleared: false,
    scores,
  });
  // A mark is inside its square/plate when it is centered on the
  // measured center and smaller than the square/plate it sits in.
  // The definitive frame squares are ~2.7% wide x ~4.6% tall; the
  // strike mark is 2.5% wide and, being square, 2.5 * 16/9 = 4.4%
  // tall on a 16:9 overlay — smaller both ways, so it lands inside.
  // The definitive frame IMMUNITY plates are ~7.4% x ~14.8%; the
  // tally area is 6.3% x 8.1% — smaller both ways. Same check for
  // the tactical board: squares ~4.6% x ~7.9% against a 4.3% mark
  // (4.3 * 16/9 = 7.6% tall), plates ~13.7% x ~23.4% against an
  // 11.6% x 14.0% tally area.
  const markFitsSquare = (markWidth, squareWidth, squareHeight) =>
    markWidth < squareWidth && markWidth * 16 / 9 < squareHeight;

  // Four teams, 0/1/2/3 strikes, on the frame: only the marks
  // render — no boxes, no names, no extra labels, no SCORE. Each
  // strike mark sits inside its baked-in square; the immunity
  // tally area is empty until an immunity count exists.
  {
    const tool = scoreboardTool(fourTeams);
    const { container, unmount } = await render(React.createElement(GameInfoOverlay, { tool, project: scoreProject(tool), state: scoreState({ team1: 0, team2: 1, team3: 2, team4: 3 }) }));
    const marks = container.querySelector('.score-marks');
    assert(marks, 'a strikes scoreboard renders as marks on the picture');
    assert(!container.querySelector('.score-corner') && !container.querySelector('.score-corners'), 'no HTML corner boxes are rebuilt — the boxes come from her image');
    assert(!container.querySelector('h3'), 'the marks carry no central panel title — nothing stacks over the frame');
    assert(!container.querySelector('.score-tactical-board'), 'on the frame no board image is rendered — the frame image itself is the visual');
    const teams = Array.from(container.querySelectorAll('.score-marks-team'));
    assert.equal(teams.length, 4, 'one marks group per team');
    const names = ['Team 1', 'Team 2', 'Team 3', 'Team 4'];
    const expectedStrikes = [0, 1, 2, 3];
    teams.forEach((team, i) => {
      assert(team.getAttribute('aria-label').startsWith(names[i]), `team ${i + 1} is identified by its accessible label, not by visible text — the name is in the picture`);
      assert(!team.textContent.includes(names[i]), `team ${i + 1} has no visible name text — the name is baked into the picture`);
      const strikeMarks = Array.from(team.querySelectorAll('.score-mark-strike'));
      assert.equal(strikeMarks.length, expectedStrikes[i], `${names[i]} has ${expectedStrikes[i]} strike mark(s)`);
      assert(markFitsSquare(FRAME_STRIKE_MARK_SIZE, 2.7, 4.6), 'a frame strike mark is smaller than its square, so it lands inside it');
      strikeMarks.forEach((mark, j) => {
        const [cx, cy] = FRAME_STRIKE_CENTERS[i][j];
        assert.equal(parseFloat(mark.style.left), cx, `${names[i]} strike ${j + 1} is centered on its square's x`);
        assert.equal(parseFloat(mark.style.top), cy, `${names[i]} strike ${j + 1} is centered on its square's y`);
        assert.equal(parseFloat(mark.style.width), FRAME_STRIKE_MARK_SIZE, `${names[i]} strike ${j + 1} is sized to its square`);
        const lines = mark.querySelectorAll('svg line');
        assert.equal(lines.length, 2, `${names[i]} strike ${j + 1} is a red X — two crossing lines`);
        assert(lines[0].getAttribute('x1') !== lines[0].getAttribute('x2'), 'the X is two diagonals, not a fill');
      });
      assert.equal(team.querySelectorAll('.score-mark-immunity').length, 0, `${names[i]} immunity plate stays empty when no immunity count exists`);
    });
    assert(!container.textContent.includes('SCORE'), 'no SCORE display is added — her spec is the three squares plus the IMMUNITY tally, nothing else');
    await unmount();
  }
  // The marks are live: the same overlay re-rendered with new
  // scores fills and empties squares at once.
  {
    const tool = scoreboardTool(fourTeams);
    const element = state => React.createElement(GameInfoOverlay, { tool, project: scoreProject(tool), state });
    const { container, rerender, unmount } = await render(element(scoreState({ team1: 0, team2: 0, team3: 0, team4: 0 })));
    assert.equal(container.querySelectorAll('.score-mark-strike').length, 0, 'with no strikes, no square has a mark');
    await rerender(element(scoreState({ team1: 3, team2: 2, team3: 1, team4: 0 })));
    assert.deepEqual(
      Array.from(container.querySelectorAll('.score-marks-team')).map(t => t.querySelectorAll('.score-mark-strike').length),
      [3, 2, 1, 0],
      'the same overlay re-rendered with new scores marks and unmarks squares at once',
    );
    await unmount();
  }
  // When an entry carries an immunity count, the tally shows chalk
  // marks inside the IMMUNITY plate — never a plain number; the
  // counter itself is not invented here, only read if present.
  {
    const entries = [
      { id: 'team1', name: 'Team 1', immunities: 5 },
      { id: 'team2', name: 'Team 2', immunities: 2 },
      { id: 'team3', name: 'Team 3' },
    ];
    const tool = scoreboardTool(entries);
    const { container, unmount } = await render(React.createElement(GameInfoOverlay, { tool, project: scoreProject(tool), state: scoreState({ team1: 2, team2: 0, team3: 1 }) }));
    const teams = Array.from(container.querySelectorAll('.score-marks-team'));
    assert.equal(teams.length, 3, 'three teams render three marks groups');
    const tally1 = teams[0].querySelector('.score-mark-immunity');
    assert(tally1, 'a team with five immunities shows a tally in its IMMUNITY plate');
    assert.equal(tally1.querySelectorAll('svg line').length, 5, 'five immunities is four verticals plus one diagonal — chalk marks, not a number');
    assert(!tally1.textContent.includes('5'), 'the immunity count is never shown as a plain number');
    assert.equal(parseFloat(tally1.style.left), FRAME_IMMUNITY_CENTERS[0][0], 'the tally is centered on the IMMUNITY plate');
    assert.equal(parseFloat(tally1.style.top), FRAME_IMMUNITY_CENTERS[0][1], 'the tally is centered on the IMMUNITY plate');
    assert(FRAME_IMMUNITY_SIZE.width < 7.4 && FRAME_IMMUNITY_SIZE.height < 14.8, 'the tally area is smaller than the plate, so it lands inside it');
    const tally2 = teams[1].querySelector('.score-mark-immunity');
    assert.equal(tally2.querySelectorAll('svg line').length, 2, 'two immunities is two vertical tally marks');
    assert.equal(teams[2].querySelectorAll('.score-mark-immunity').length, 0, 'a team with no immunity count still shows an empty plate');
    assert.equal(teams[0].querySelectorAll('.score-mark-strike').length, 2, 'the immunity tally does not disturb the strike marks');
    await unmount();
  }
  // Off the frame (idle / after a clip, the animated backdrop): the
  // marks STILL land in the frame's four corner boards — the staging
  // test (2026-12-17) rejected the tactical-status board's
  // full-screen 2x2 grid of large boards as not her layout, and her
  // idle state is the animated background with the scoreboard in
  // four corners. So no tactical board ever renders, and the marks
  // never move to its grid.
  {
    const tool = scoreboardTool(fourTeams);
    const { container, unmount } = await render(React.createElement(GameInfoOverlay, { tool, project: scoreProject(tool), state: scoreState({ team1: 2, team2: 3, team3: 1, team4: 0 }), frameVisible: false }));
    const board = container.querySelector('.score-tactical-board');
    assert(!board, 'off the frame no tactical board renders — the scoreboard stays in the four corner boards');
    assert(markFitsSquare(FRAME_STRIKE_MARK_SIZE, 2.7, 4.6), 'a frame strike mark is smaller than its square, so it lands inside it');
    const teams = Array.from(container.querySelectorAll('.score-marks-team'));
    assert.deepEqual(
      teams.map(t => t.querySelectorAll('.score-mark-strike').length),
      [2, 3, 1, 0],
      'the idle marks follow the same live scores',
    );
    const firstMark = teams[0].querySelector('.score-mark-strike');
    assert.equal(parseFloat(firstMark.style.left), FRAME_STRIKE_CENTERS[0][0][0], 'an idle strike mark is centered on its frame square');
    assert.equal(parseFloat(firstMark.style.top), FRAME_STRIKE_CENTERS[0][0][1], 'an idle strike mark is centered on its frame square');
    assert(FRAME_IMMUNITY_SIZE.width < 7.4 && FRAME_IMMUNITY_SIZE.height < 14.8, 'an idle tally area is smaller than its plate, so it lands inside it');
    await unmount();
  }
  // A fifth team has no square in the picture, so it gets no mark.
  {
    const entries = [...fourTeams, { id: 'team5', name: 'Team 5' }];
    const tool = scoreboardTool(entries);
    const { container, unmount } = await render(React.createElement(GameInfoOverlay, { tool, project: scoreProject(tool), state: scoreState({ team1: 1, team2: 1, team3: 1, team4: 1, team5: 3 }) }));
    assert.equal(container.querySelectorAll('.score-marks-team').length, 4, 'only the four teams with squares in the picture get marks');
    assert.equal(container.querySelectorAll('.score-mark-strike').length, 4, 'a fifth team adds no strike marks');
    await unmount();
  }
  // Strikes cap at three — a team can only get three.
  {
    const tool = scoreboardTool(fourTeams);
    const { container, unmount } = await render(React.createElement(GameInfoOverlay, { tool, project: scoreProject(tool), state: scoreState({ team1: 9, team2: 0, team3: 0, team4: 0 }) }));
    assert.equal(container.querySelectorAll('.score-mark-strike').length, 3, 'nine recorded strikes still show only three marks — max three');
    await unmount();
  }
  // A points scoreboard is untouched — the marks are for strike
  // scoreboards only.
  {
    const tool = scoreboardTool(fourTeams, { scoreMode: 'points' });
    const { container, unmount } = await render(React.createElement(GameInfoOverlay, { tool, project: scoreProject(tool), state: scoreState({ team1: 10, team2: 20, team3: 30, team4: 40 }) }));
    assert.equal(container.querySelectorAll('.score-mark').length, 0, 'a points scoreboard does not render marks');
    assert(container.querySelector('h3'), 'a points scoreboard keeps its old list render');
    assert(container.textContent.includes('Team 1'), 'a points scoreboard still names its teams');
    await unmount();
  }
  console.log('PASS: the scoreboard renders only the marks on her picture — a red X inside the next empty square per strike (max three per team) and chalk tally marks inside the IMMUNITY plate (never a number), always in the frame four corner boards in every state (idle, drawn, after Reset), never the tactical board grid, no boxes rebuilt, no SCORE, and points scoreboards unchanged.');
  console.log('ALL SCOREBOARD-CORNERS TESTS PASSED');
})();
