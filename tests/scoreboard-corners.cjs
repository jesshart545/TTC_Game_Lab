const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react');
const { createRoot } = require('react-dom/client');

// The scoreboard corner boxes and the timer in the dynamite box
// (Jessica, 2026-12-17): the scoreboard stands as four live corner
// boxes on the question-card frame — one team per corner, in the
// frame's steel rails, never in the black center where the question
// goes — and the countdown timer's MM:SS numbers sit only inside
// the small display box on the dynamite bundle. These tests fail
// if any of that stops working.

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
// default — the same spot StyledTimer renders at.
{
  const project = projectWith([timerTool('timer1')]);
  assert.deepEqual(
    JSON.parse(JSON.stringify(countdownDragPlacement(project, project.gameTools[0]))),
    { x: 15, y: 78, width: 20, height: 12 },
    'with nothing saved, the drag frame falls back to the timer default',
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

  const { GameInfoOverlay, SCOREBOARD_CORNERS, DYNAMITE_BOX } = compileGameInfoTools();
  // The corner boxes and the dynamite box are measured from the
  // target frame image (1920x1080), percent of the overlay.
  assert.deepEqual(
    JSON.parse(JSON.stringify(SCOREBOARD_CORNERS)),
    [
      { x: 1, y: 30, width: 21.5, height: 17.6 },
      { x: 76, y: 30, width: 23, height: 17.7 },
      { x: 1, y: 54, width: 21.5, height: 18.1 },
      { x: 76, y: 54, width: 23, height: 18.2 },
    ],
    'the four corner boxes are the frame rails, measured from the target image',
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(DYNAMITE_BOX)),
    { x: 46, y: 87, width: 8, height: 7 },
    'the dynamite box is the spot the timer numbers sit in — the same spot the frame test pins the timer at',
  );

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
  const boxPosition = box => ({
    left: parseFloat(box.style.left),
    top: parseFloat(box.style.top),
    width: parseFloat(box.style.width),
    height: parseFloat(box.style.height),
  });
  const filledSlots = box => box.querySelectorAll('.score-corner-slot.filled').length;

  // Four teams, 0/1/2/3 strikes: four corner boxes, one per team,
  // each with three strike slots, filled to match the live scores,
  // and an immunity tally area that is empty until an immunity
  // count exists.
  {
    const tool = scoreboardTool(fourTeams);
    const { container, unmount } = await render(React.createElement(GameInfoOverlay, { tool, project: scoreProject(tool), state: scoreState({ team1: 0, team2: 1, team3: 2, team4: 3 }) }));
    const corners = container.querySelector('.score-corners');
    assert(corners, 'a strikes scoreboard renders as corner boxes');
    assert(!container.querySelector('h3'), 'the corner boxes carry no central panel title — nothing stacks over the frame');
    const boxes = Array.from(container.querySelectorAll('.score-corner'));
    assert.equal(boxes.length, 4, 'one corner box per team');
    const names = ['Team 1', 'Team 2', 'Team 3', 'Team 4'];
    const expectedFilled = [0, 1, 2, 3];
    boxes.forEach((box, i) => {
      assert(box.textContent.includes(names[i]), `box ${i + 1} names ${names[i]}`);
      const position = boxPosition(box);
      assert.deepEqual(
        position,
        { left: SCOREBOARD_CORNERS[i].x, top: SCOREBOARD_CORNERS[i].y, width: SCOREBOARD_CORNERS[i].width, height: SCOREBOARD_CORNERS[i].height },
        `${names[i]} sits in its corner of the frame rails`,
      );
      // The black center is roughly x 24–76%: a left box must end
      // before it starts, a right box must start after it ends.
      if (position.left < 50) assert(position.left + position.width <= 24, `${names[i]} ends before the black center`);
      else assert(position.left >= 76, `${names[i]} starts after the black center`);
      assert.equal(box.querySelectorAll('.score-corner-slot').length, 3, `${names[i]} has three strike slots`);
      assert.equal(filledSlots(box), expectedFilled[i], `${names[i]} has ${expectedFilled[i]} filled strike slot(s)`);
      const immunity = box.querySelector('.score-corner-immunity');
      assert(immunity, `${names[i]} has an immunity tally area`);
      assert(immunity.textContent.includes('IMMUNITY'), `${names[i]} labels its immunity tally`);
      assert.equal(immunity.querySelectorAll('span')[1].textContent, '', `${names[i]} immunity tally is empty when no immunity count exists`);
    });
    await unmount();
  }
  // The boxes are live: the same overlay re-rendered with new
  // scores fills and empties slots at once.
  {
    const tool = scoreboardTool(fourTeams);
    const element = state => React.createElement(GameInfoOverlay, { tool, project: scoreProject(tool), state });
    const { container, rerender, unmount } = await render(element(scoreState({ team1: 0, team2: 0, team3: 0, team4: 0 })));
    let boxes = Array.from(container.querySelectorAll('.score-corner'));
    assert(boxes.every(box => filledSlots(box) === 0), 'with no strikes, every slot is empty');
    await rerender(element(scoreState({ team1: 3, team2: 2, team3: 1, team4: 0 })));
    boxes = Array.from(container.querySelectorAll('.score-corner'));
    assert.deepEqual(boxes.map(filledSlots), [3, 2, 1, 0], 'the same overlay re-rendered with new scores fills and empties slots at once');
    await unmount();
  }
  // When an entry carries an immunity count, the tally shows it;
  // the counter itself is not invented here, only read if present.
  {
    const entries = [
      { id: 'team1', name: 'Team 1', immunities: 2 },
      { id: 'team2', name: 'Team 2' },
    ];
    const tool = scoreboardTool(entries);
    const { container, unmount } = await render(React.createElement(GameInfoOverlay, { tool, project: scoreProject(tool), state: scoreState({ team1: 1, team2: 0 }) }));
    const boxes = Array.from(container.querySelectorAll('.score-corner'));
    assert.equal(boxes.length, 2, 'two teams render two boxes');
    assert.equal(boxes[0].querySelectorAll('.score-corner-immunity span')[1].textContent, '2', 'a team with two immunities shows 2 in its tally');
    assert.equal(boxes[1].querySelectorAll('.score-corner-immunity span')[1].textContent, '', 'a team with no immunity count still shows an empty tally');
    assert.equal(filledSlots(boxes[0]), 1, 'the immunity tally does not disturb the strike slots');
    await unmount();
  }
  // A points scoreboard is untouched — the corner boxes are for
  // strike scoreboards only.
  {
    const tool = scoreboardTool(fourTeams, { scoreMode: 'points' });
    const { container, unmount } = await render(React.createElement(GameInfoOverlay, { tool, project: scoreProject(tool), state: scoreState({ team1: 10, team2: 20, team3: 30, team4: 40 }) }));
    assert.equal(container.querySelectorAll('.score-corner').length, 0, 'a points scoreboard does not render corner boxes');
    assert(container.querySelector('h3'), 'a points scoreboard keeps its old list render');
    assert(container.textContent.includes('Team 1'), 'a points scoreboard still names its teams');
    await unmount();
  }
  console.log('PASS: the scoreboard renders as four live corner boxes in the frame rails — team name, three strike slots that follow the live scores, and an immunity tally that is empty until a count exists — with the black center clear, and points scoreboards unchanged.');
  console.log('ALL SCOREBOARD-CORNERS TESTS PASSED');
})();
