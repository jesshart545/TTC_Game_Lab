const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict'), ts = require('typescript'), path = require('path'), load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const React = require('react'), { createRoot } = require('react-dom/client');
const dom = new JSDOM('<!doctype html><main id="root"></main>', { url: 'https://example.test' });
global.window = dom.window; global.document = dom.window.document; global.HTMLElement = dom.window.HTMLElement; global.IS_REACT_ACT_ENVIRONMENT = true;

const cache = {};
function compile(file) {
  if (cache[file]) return cache[file];
  const exports = {}; cache[file] = exports;
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports, require: id => id === 'react' ? React : id === 'react/jsx-runtime' ? require(id) : id.endsWith('.css') ? {} : id.startsWith('../lib/') ? load('lib/' + path.basename(id) + '.ts') : id.startsWith('./') ? compile(path.join(path.dirname(file), id + '.tsx')) : require(id),
    crypto: require('node:crypto').webcrypto, Intl, URLSearchParams, setTimeout, clearTimeout, setInterval, clearInterval, console, window: dom.window, document: dom.window.document,
  });
  return exports;
}

// ---------- The Question/Clip toggle forgetting the choice (Jessica, 2026-12-20) ----------
// Live: pressing Clip highlights Clip and moves the video to the clip
// card — correct — but after switching to the Overlay tab and back to
// the Dashboard, the toggle shows Question selected again, while the
// video does NOT return to the question card. The buttons and the
// actual timer location are out of sync. Root cause: the picker held
// `target` in local useState initialized to 'question', and a remount
// (tab switch) reset it — it never read the timer's actual target.
// Fix: the picker takes the timer's actual current target as a prop
// (staging passes runtime.timerVideo.target) and follows it; when no
// prop is given (the published dashboard, whose timer state lives on
// the server) it remembers the host's choice in this browser, so a
// remount shows the choice that was made, not always Question.
(async () => {
  const TimerValuePicker = compile('components/TimerValuePicker.tsx').default;
  const pickerProject = {
    id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [],
    gameTools: [{ id: 'timer-1', type: 'countdown', name: 'Pick Five Timer', enabled: true, inToolbox: true, inOverlayBuild: true, config: { seconds: 30 } }],
    controls: [5, 10, 15, 20, 30].map(seconds => ({ id: `set-${seconds}`, label: `Timer ${seconds} seconds`, action: `timer.set.timer-1.${seconds}`, detail: '', sequenceOnly: true }))
      .concat([
        { id: 'target-q', label: 'Timer on Question card', action: 'timer.target.timer-1.question', detail: '', sequenceOnly: true },
        { id: 'target-c', label: 'Timer on Clip card', action: 'timer.target.timer-1.clip', detail: '', sequenceOnly: true },
      ]),
  };
  const button = text => [...document.querySelectorAll('button')].find(b => b.textContent === text);
  const renderPicker = async (props) => {
    const root = createRoot(document.getElementById('root'));
    await React.act(async () => { root.render(React.createElement(TimerValuePicker, props)); });
    return root;
  };

  // Part A — the prop: when the dashboard knows the timer is on Clip,
  // the picker shows Clip on mount, not Question.
  dom.window.localStorage.clear();
  const rootA = await renderPicker({ project: pickerProject, tool: pickerProject.gameTools[0], onTrigger: () => {}, target: 'clip' });
  assert.equal(button('Clip').getAttribute('aria-pressed'), 'true', 'with the actual target Clip, the toggle shows Clip pressed on mount');
  assert.equal(button('Question').getAttribute('aria-pressed'), 'false', 'with the actual target Clip, Question is unpressed');
  await React.act(async () => { rootA.unmount(); });

  // Part B — the remembered choice: with no prop (published), a Clip
  // choice survives an unmount and remount (the tab switch), instead
  // of resetting to Question.
  dom.window.localStorage.clear();
  const fired = [];
  const rootB = await renderPicker({ project: pickerProject, tool: pickerProject.gameTools[0], onTrigger: control => { fired.push(control.action); } });
  assert.equal(button('Question').getAttribute('aria-pressed'), 'true', 'with no prop and no remembered choice, the toggle defaults to Question');
  await React.act(async () => { button('Clip').click(); });
  assert.equal(button('Clip').getAttribute('aria-pressed'), 'true', 'pressing Clip selects Clip');
  await React.act(async () => { rootB.unmount(); });
  const rootB2 = await renderPicker({ project: pickerProject, tool: pickerProject.gameTools[0], onTrigger: () => {} });
  assert.equal(button('Clip').getAttribute('aria-pressed'), 'true', 'after a remount (tab switch), the toggle still shows Clip — the choice survived');
  assert.equal(button('Question').getAttribute('aria-pressed'), 'false', 'after a remount, Question stays unpressed');
  await React.act(async () => { rootB2.unmount(); });

  // Part C — the prop wins over a remembered choice: if the timer's
  // actual target is Question, the picker shows Question even when
  // this browser last remembered Clip (the real state is the truth,
  // the memory is only a fallback).
  dom.window.localStorage.setItem('yippee-timer-target:project-1794933069810:timer-1', 'clip');
  const rootC = await renderPicker({ project: pickerProject, tool: pickerProject.gameTools[0], onTrigger: () => {}, target: 'question' });
  assert.equal(button('Question').getAttribute('aria-pressed'), 'true', 'the actual target prop wins over the remembered choice');
  assert.equal(button('Clip').getAttribute('aria-pressed'), 'false', 'Clip is unpressed when the actual target is Question');
  await React.act(async () => { rootC.unmount(); });
  dom.window.localStorage.clear();

  console.log('PASS: the Question/Clip toggle shows the timer\'s actual target on mount, remembers the choice across a remount, and the actual target wins over the memory.');
})();
