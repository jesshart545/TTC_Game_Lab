const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript'), load = require('./load.cjs');

// ---------- The timer preview covering the live video (Jessica, 2026-12-20) ----------
// Live 22:13-22:17 CST: pressing Start with a question card already up
// showed only a frozen green "00:30" — no video countdown — even though
// the video element was in the page and playing. The video only became
// visible when a Trivia card was called, which changed the selection.
// Root cause: pressing a dashboard button SELECTS that control, and
// StageReview renders ControlAppearancePreview for the selected control
// whenever its id is not in liveControlIds. The timer run is stamped
// with the timer.show control (it exists alongside timer.toggle), so
// the selected timer.toggle id is never in liveControlIds — the
// preview renders even while the timer is live. The preview builds a
// run with id 0, and ToolRun renders a static StyledTimer ("00:30") at
// the dynamite spot, z-index 55, painted AFTER the live TimerVideo in
// the DOM — so it sits on top of the counting video and hides it.
// Fix: for Yippee Ki Yay the timer's display IS the countdown video,
// so the appearance preview must never render a static StyledTimer
// for a countdown tool on this project — it can only cover the video.
// Other projects keep their code-countdown preview.
const timerRuntime = load('lib/timer-controls.ts');
const coins = load('lib/coin-cycle.ts'), chances = load('lib/coin-toss.ts'), connections = load('lib/control-connections.ts');
const questionCards = load('lib/question-cards.ts');
function previewFor(testProject, control) {
  const slots = []; let cursor = 0; const exports = {};
  const react = {
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef: initial => { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; },
    useEffect() {}, useCallback: fn => fn,
  };
  const dependencies = {
    '../lib/timer-controls': timerRuntime, '../lib/question-cards': questionCards, '../lib/coin-cycle': coins,
    '../lib/coin-toss': chances, '../lib/control-connections': connections,
    '../lib/yippee-wheel-draw': load('lib/yippee-wheel-draw.ts'), '../lib/project': load('lib/project.ts'),
    '../lib/bank': load('lib/bank.ts'), '../lib/dj-deck': load('lib/dj-deck.ts'), '../lib/sound-board': load('lib/sound-board.ts'),
    '../lib/sequences': load('lib/sequences.ts'), '../lib/board-design': load('lib/board-design.ts'),
    '../lib/game-tools': load('lib/game-tools.ts'), '../lib/plinko-art': load('lib/plinko-art.ts'),
    '../lib/chance-art': load('lib/chance-art.ts'), '../lib/tool-style': load('lib/tool-style.ts'),
    '../lib/build-controls': load('lib/build-controls.ts'),
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports, require: id => id === 'react' ? react : id === 'react/jsx-runtime' ? require(id) : dependencies[id] || {},
    crypto: require('node:crypto').webcrypto, setTimeout, clearTimeout, Date, Math, Uint32Array,
  });
  // The component is a plain function: call it and read the return
  // value. A preview is a React element; no preview is null. Nothing
  // is rendered, so the stubbed component imports are never touched.
  return exports.ControlAppearancePreview({ control, project: testProject });
}

const YIPPEE = 'project-1794933069810';
const timerTool = { id: 'timer-1', type: 'countdown', name: 'Pick Five Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 30 } };
const toggleControl = { id: 'toggle-1', label: 'Start / Pause Timer', action: 'timer.toggle.timer-1', detail: '', sequenceOnly: false, toolIds: ['timer-1'] };
const yippee = { id: YIPPEE, name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [], gameTools: [timerTool], controls: [toggleControl], compositions: [] };

// The defect, reproduced: before the fix the Yippee countdown preview
// is a real element — a div wrapping a ToolRun whose run is the
// countdown preview (id 0), which renders the frozen StyledTimer
// "00:30" on top of the live video. After the fix it is null, so the
// video the host started is what shows.
const yippeePreview = previewFor(yippee, toggleControl);
assert.equal(yippeePreview, null, 'Yippee countdown: no appearance preview — the countdown video is the timer display, and a static StyledTimer would cover it');

// Other projects keep their code-countdown preview: the fix is
// Yippee-only.
const other = { ...yippee, id: 'other-project', gameTools: [timerTool], controls: [toggleControl] };
const otherPreview = previewFor(other, toggleControl);
assert(otherPreview && typeof otherPreview === 'object', 'other projects still get a countdown preview');
assert.equal(otherPreview.props.children.props.run.tool.type, 'countdown', 'the other-project preview is the countdown run');
assert.equal(otherPreview.props.children.props.run.id, 0, 'the other-project preview is the id-0 preview run');

// Other tools on Yippee still get their appearance preview — only
// the countdown is suppressed.
const triviaTool = { id: 'trivia-1', type: 'trivia-list', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true, config: { questions: [{ question: 'Q?', answer: 'A' }] } };
const triviaControl = { id: 'trivia-ctrl', label: 'Trivia', action: 'trivia.draw.trivia-1', detail: '', sequenceOnly: false, toolIds: ['trivia-1'] };
const yippeeTrivia = { ...yippee, gameTools: [timerTool, triviaTool], controls: [toggleControl, triviaControl] };
const triviaPreview = previewFor(yippeeTrivia, triviaControl);
assert(triviaPreview && typeof triviaPreview === 'object', 'Yippee non-countdown tools still get a preview');

console.log('PASS: Yippee countdown has no appearance preview (the video is the display); other projects and other Yippee tools keep theirs.');
