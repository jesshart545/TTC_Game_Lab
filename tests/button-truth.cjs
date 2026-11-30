const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');

const { inGameTools, toolLinkedToDashboard, unlinkedInGameTools } = load('lib/tool-linkage.ts');
const { evaluateWorkflow } = load('lib/workflow-progress.ts');
const { buildReadiness } = load('lib/build-readiness.ts');
const { validateButtonCoverageClaim } = load('lib/ai-edit-validation.ts');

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
const step = (evaluation, stageIndex, stepId) => evaluation.stages[stageIndex].steps.find(s => s.id === stepId);
// Values loaded through the vm test loader live in another realm, so
// structural comparisons go through JSON (the jewel-workflow-spine way).
const eq = (actual, expected, msg) => assert.equal(JSON.stringify(actual), JSON.stringify(expected), msg);
const tool = (id, type, name, extra = {}) => ({ id, type, name, enabled: true, inToolbox: true, config: {}, ...extra });

// --- The shared linkage definition: one meaning of "has a button" ---
{
  const wheel = tool('w1', 'wheel', 'Game Wheel');
  const board = tool('s1', 'scoreboard', 'Scoreboard');
  const shelf = tool('x1', 'wheel', 'Spare Wheel', { inToolbox: false, inOverlayBuild: false });
  const placed = tool('p1', 'blank-card', 'Blank Card', { inToolbox: false, inOverlayBuild: true });
  const off = tool('d1', 'wheel', 'Disabled Wheel', { enabled: false });
  const project = baseProject({ kind: 'gameshow', gameTools: [wheel, board, shelf, placed, off] });
  eq(inGameTools(project).map(t => t.id), ['w1', 's1', 'p1'], 'in-game = enabled and in the toolbox or on the overlay build; shelf-only and disabled tools owe nothing');
  eq(inGameTools({ ...project, kind: 'multiplayer' }), [], 'a game night has no dashboard, so no tool owes a button');

  const forms = [
    [{ id: 'c', label: 'Wheel', action: '', detail: '', toolIds: ['w1'] }],
    [{ id: 'c', label: 'Wheel', action: 'tool.w1', detail: '' }],
    [{ id: 'c', label: 'Wheel', action: 'coin.cycle.w1', detail: '' }],
    [{ id: 'c', label: 'Cards', action: 'cards.toggle.w1', detail: '' }],
    [{ id: 'c', label: 'Seq', action: 'sequence', detail: '', chain: [{ kind: 'control', refId: 'inner' }] }, { id: 'inner', label: 'Wheel', action: '', detail: '', toolIds: ['w1'] }],
  ];
  for (const controls of forms) {
    assert.equal(toolLinkedToDashboard(baseProject({ kind: 'gameshow', controls, gameTools: [wheel] }), wheel), true, `linkage form ${controls[0].action || 'toolIds'} counts`);
  }
  const timer = tool('t1', 'countdown', 'Countdown');
  assert.equal(toolLinkedToDashboard(baseProject({ kind: 'gameshow', controls: [{ id: 'c', label: 'Timer', action: 'timer.show.t1', detail: '' }], gameTools: [timer] }), timer), true, 'a timer action links its countdown');
  assert.equal(toolLinkedToDashboard(baseProject({ kind: 'gameshow', controls: [{ id: 'c', label: 'Other', action: 'tool.other', detail: '' }], gameTools: [wheel] }), wheel), false, 'a button for a different tool is not a link');
  console.log('PASS: the shared linkage definition counts every real button form and nothing else.');
}

// --- Defect 1a: the buttons step cannot complete over buttonless tools ---
{
  // The Yippee Ki Yay shape (2026-11-29): Game Wheel + Scoreboard in the
  // toolbox; the dashboard's only tool button is YouTube's.
  const yippee = baseProject({
    kind: 'gameshow', name: 'Yippee Ki Yay',
    gameTools: [tool('w1', 'wheel', 'Game Wheel'), tool('s1', 'scoreboard', 'Scoreboard'), tool('y1', 'youtube', 'YouTube')],
    controls: [
      { id: 'reset', label: 'Reset game', action: 'game.reset', detail: '' },
      { id: 'yt', label: 'YouTube', action: 'tool.y1', detail: '' },
    ],
  });
  eq(unlinkedInGameTools(yippee).map(t => t.name), ['Game Wheel', 'Scoreboard']);
  assert.equal(step(evaluateWorkflow(yippee), 1, 'buttons').complete, false, 'the buttons step stays open while in-game tools have no button');

  const wired = baseProject({
    kind: 'gameshow',
    gameTools: [tool('w1', 'wheel', 'Game Wheel'), tool('s1', 'scoreboard', 'Scoreboard')],
    controls: [
      { id: 'a', label: 'Spin', action: 'tool.w1', detail: '' },
      { id: 'b', label: 'Scores', action: 'tool.s1', detail: '', toolIds: ['s1'] },
    ],
  });
  const buttonsStep = step(evaluateWorkflow(wired), 1, 'buttons');
  assert.equal(buttonsStep.complete, true, 'full coverage plus decided buttons completes the step');
  assert.equal(buttonsStep.checkLine, 'every tool in your game has its dashboard button, and every button has a decided job.', 'the check-off line states the strengthened meaning');

  const shelfOnly = baseProject({
    kind: 'gameshow',
    gameTools: [tool('w1', 'wheel', 'Game Wheel'), tool('x1', 'wheel', 'Spare Wheel', { inToolbox: false, inOverlayBuild: false })],
    controls: [{ id: 'a', label: 'Spin', action: 'tool.w1', detail: '' }],
  });
  assert.equal(step(evaluateWorkflow(shelfOnly), 1, 'buttons').complete, true, 'a shelf-only tool without a button does not block completion — it is an unused option');

  const unassigned = baseProject({
    kind: 'gameshow',
    gameTools: [tool('w1', 'wheel', 'Game Wheel')],
    controls: [{ id: 'a', label: 'Spin', action: 'tool.w1', detail: '' }, { id: 'b', label: 'Blank', action: 'unassigned', detail: '' }],
  });
  assert.equal(step(evaluateWorkflow(unassigned), 1, 'buttons').complete, false, 'an unassigned button still blocks completion, as before');
  console.log('PASS: buttonsComplete requires coverage — every in-game tool linked, every button decided.');
}

// --- Readiness generation is untouched: buttonless tools stay silent ---
{
  const yippee = baseProject({
    kind: 'gameshow', name: 'Yippee Ki Yay',
    gameTools: [tool('w1', 'wheel', 'Game Wheel', { config: { segments: ['A', 'B'] } }), tool('y1', 'youtube', 'YouTube')],
    controls: [{ id: 'yt', label: 'YouTube', action: 'tool.y1', detail: '' }],
  });
  const issues = buildReadiness(yippee);
  assert(!issues.some(i => /no dashboard button/i.test(i.message)), 'readiness raises no dashboard-button row for an unconnected tool (tools are options, 2026-11-14)');
  assert(!issues.some(i => i.targetId === 'w1'), 'the unconnected wheel draws no readiness row at all');
  console.log('PASS: buildReadiness issue generation is unchanged — no new readiness rows.');
}

// --- Defect 1b: Jewel's blanket coverage claims are refused ---
{
  const project = baseProject({
    kind: 'gameshow',
    gameTools: [tool('w1', 'wheel', 'Game Wheel'), tool('s1', 'scoreboard', 'Scoreboard')],
    controls: [{ id: 'yt', label: 'YouTube', action: 'tool.other', detail: '' }],
  });
  const claims = [
    'Every tool has a button on the dashboard.',
    'Everything has an assigned button in the dashboard.',
    'All your buttons are set and ready.',
    'Everything is connected and wired up.',
    'Each tool now has its own dashboard button.',
  ];
  for (const reply of claims) {
    assert.throws(() => validateButtonCoverageClaim({ reply }, project), /Game Wheel.*Scoreboard|Scoreboard.*Game Wheel/, `blanket claim refused, naming the missing tools: ${reply}`);
  }
  assert.throws(() => validateButtonCoverageClaim({ reply: claims[0] }, project), /Do not claim full button coverage/, 'the correction instructs a truthful restatement');

  const covered = baseProject({
    kind: 'gameshow',
    gameTools: [tool('w1', 'wheel', 'Game Wheel')],
    controls: [{ id: 'a', label: 'Spin', action: 'tool.w1', detail: '' }],
  });
  validateButtonCoverageClaim({ reply: claims[0] }, covered); // coverage real: passes
  validateButtonCoverageClaim({ reply: 'Your wheel is in the toolbox, ready when you are.' }, project); // no claim: passes
  validateButtonCoverageClaim({ reply: 'Every tool has a button except the Scoreboard, which still needs one.' }, project); // names the gap: passes
  validateButtonCoverageClaim({ reply: '' }, project); // no reply: passes
  console.log('PASS: the coverage guard refuses blanket claims over buttonless tools and passes truthful replies.');
}

// --- Route wiring: both routes judge claims against the resulting project ---
{
  for (const route of ['app/api/jewel/route.ts', 'app/api/ai/route.ts']) {
    const source = fs.readFileSync(route, 'utf8');
    assert(source.includes('validateButtonCoverageClaim({ ...parsed, reply }, resultingProject)'), `${route} runs the coverage guard on the final reply`);
    assert(/resultingProject\s*=\s*checked\.project/.test(source), `${route} judges against the project after the response's own changes`);
  }
  console.log('PASS: both Jewel routes wire the coverage guard to the resulting project.');
}

// --- Defect 2: checklist labels and destinations follow the fix type ---
{
  const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  assert(page.includes('(issue.kind === "tool" && issue.fix === "customize") ? "Fix in Imagine and Create" : "Fix in Set the Stage"'), 'a customize tool row is labeled Fix in Imagine and Create');
  assert(page.includes('if (issue.kind === "tool" && issue.fix === "customize") { openWorkshopToolForFix(issue.targetId); return; }'), 'a customize tool fix lands on that tool in Imagine and Create');
  assert(page.includes('document.getElementById(`workshop-tool-${toolId}`)'), 'the customize landing targets the tool’s own folder');
  assert(page.includes('onClick={fixMissingBackground}>Fix in Imagine and Create'), 'the no-background row is labeled Fix in Imagine and Create');
  assert(page.includes('function fixMissingBackground()'), 'the no-background row has its own Imagine and Create routing');
  assert(page.includes('requestBuildEntry("background")'), 'the stage-side background placement entry survives for its other consumers');
  assert(page.includes('onClick={() => requestBuildEntry("add", true)}>Fix in Set the Stage'), 'the no-dashboard-buttons row still fixes in Set the Stage');
  const panel = fs.readFileSync('components/WorkshopAssetsPanel.tsx', 'utf8');
  assert(panel.includes('sectionId={`workshop-tool-${tool.id}`}'), 'each tool folder carries its landing anchor');
  console.log('PASS: checklist Fix labels and destinations follow each issue’s own fix type.');
}
