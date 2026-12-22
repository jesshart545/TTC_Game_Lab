const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');

// The overlay audio unlock (Jessica, 2026-12-22): audio from the
// dashboard was not reaching the overlay until the overlay page
// itself was clicked. The browser's autoplay policy blocks sound on
// a page that has never had a user gesture, and the published
// overlay (an OBS browser source) gets no click. lib/audio-unlock.ts
// is the shared unlock: try with sound first; on block, fall back
// to muted playback (visuals keep playing) so the caller keeps
// retrying with sound — and the sound starts the instant the
// overlay is unlocked. There is no code-only bypass: unmuting a
// muted-autoplaying element programmatically WITHOUT a gesture
// makes the browser pause it, so the helper reports 'muted' or
// 'blocked' honestly instead of pretending it sounded.
//
// This test covers the helper directly (mock media elements that
// behave like the browser: unmuted play without a gesture rejects
// with NotAllowedError, muted play resolves), and the
// dashboard/overlay split: the overlay engine never renders an
// "Enable audio" prompt, while the dashboard host panel carries the
// "Test overlay sound" button the host uses before the show.

const { playWithSound } = load('lib/audio-unlock.ts');

// A mock media element that behaves like the browser: play() with
// sound and no gesture rejects; play() while muted resolves and
// starts playback. `gesture` flips the lock, the way a click on the
// overlay page does.
function mockMedia({ gesture = false } = {}) {
  const el = {
    paused: true,
    muted: false,
    play: async function () {
      if (!this.muted && !gesture) {
        throw Object.assign(new Error("play() failed"), { name: "NotAllowedError" });
      }
      this.paused = false;
    },
  };
  return el;
}

(async () => {
  // 1. Unmuted play succeeds: the sound is playing.
  {
    const el = mockMedia({ gesture: true });
    assert.equal(await playWithSound(el), "sounded", "unmuted play allowed -> sounded");
    assert.equal(el.paused, false, "the element is playing");
    assert.equal(el.muted, false, "the element is unmuted");
  }

  // 2. Unmuted play is blocked, muted play succeeds: the picture
  // keeps playing (muted) and the caller knows the sound is not
  // on yet, so it keeps retrying with sound.
  {
    const el = mockMedia();
    assert.equal(await playWithSound(el), "muted", "blocked with sound -> muted fallback");
    assert.equal(el.paused, false, "the element is playing (muted)");
    assert.equal(el.muted, true, "the element is muted");
  }

  // 3. Even muted play is blocked: the element stays paused.
  {
    const el = mockMedia();
    el.play = async function () { throw Object.assign(new Error("blocked"), { name: "NotAllowedError" }); };
    assert.equal(await playWithSound(el), "blocked", "muted play also blocked -> blocked");
    assert.equal(el.paused, true, "the element stays paused");
  }

  // 4. Audio-only callers (soundboard pads, DJ deck) pass
  // allowMutedFallback=false: a pad or a song played muted is
  // silence the audience never gets back, so the element stays
  // paused and the retry keeps attempting with sound instead of
  // spending the moment silently.
  {
    const el = mockMedia();
    assert.equal(await playWithSound(el, false), "blocked", "audio-only caller, blocked -> blocked, not muted");
    assert.equal(el.paused, true, "the pad stays paused for retry");
    assert.equal(el.muted, false, "the pad is not left playing muted");
  }

  // 5. Already playing: report the actual state, so a retry never
  // mistakes a muted playback for sound.
  {
    const playing = mockMedia({ gesture: true });
    playing.paused = false;
    playing.muted = false;
    assert.equal(await playWithSound(playing), "sounded", "already playing unmuted -> sounded");
    const playingMuted = mockMedia();
    playingMuted.paused = false;
    playingMuted.muted = true;
    assert.equal(await playWithSound(playingMuted), "muted", "already playing muted -> muted");
    assert.equal(await playWithSound(playingMuted, false), "blocked", "already playing muted, audio-only -> blocked");
  }

  // 6. The overlay never renders an "Enable audio" prompt, and the
  // dashboard carries the "Test overlay sound" button instead.
  // (The overlay shows only what the user puts on it; the Dec 17
  // broken publish showing "Enable audio" was a defect.)
  const { JSDOM } = require('jsdom');
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const Null = () => null;
  function compile(file, stubs) {
    const exports = {};
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    vm.runInNewContext(code, {
      exports,
      require: id => {
        if (stubs[id]) return stubs[id];
        throw new Error('unstubbed import in overlay-audio-unlock harness: ' + id);
      },
      window: global.window,
      console,
      setInterval, clearInterval, setTimeout, clearTimeout,
    });
    return exports;
  }
  const dom = new JSDOM('<!doctype html><html><body><main id="root"></main></body></html>', { url: 'https://example.test' });
  global.window = dom.window;
  global.document = dom.window.document;
  global.HTMLElement = dom.window.HTMLElement;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom has no media playback: make play() reject, the way a
  // fresh overlay page with no gesture does, so the engines run
  // their blocked path deterministically.
  dom.window.HTMLMediaElement.prototype.play = async function () {
    throw Object.assign(new Error("play() failed"), { name: "NotAllowedError" });
  };
  const soundBoard = load('lib/sound-board.ts');
  const baseStubs = {
    react: React,
    'react/jsx-runtime': require('react/jsx-runtime'),
    './audio-tools.css': {},
    '../lib/sound-board': soundBoard,
    '../lib/project': load('lib/project.ts'),
    '../lib/audio-unlock': load('lib/audio-unlock.ts'),
  };
  const player = compile('components/SoundBoardPlayer.tsx', {
    ...baseStubs,
    '../lib/asset-store': { displayAssetUrl: (asset) => asset.url },
  });
  const hostPanel = compile('components/SoundBoardHostPanel.tsx', baseStubs);

  const project = {
    id: 'audio-unlock-1', name: 'Audio Unlock', kind: 'talk', status: 'Draft', updatedAt: 'now',
    assets: [{ storageKey: 'sound1.mp3', name: 'sound1.mp3', url: 'https://example.test/sound1.mp3', type: 'audio/mp3' }],
    assetPools: [], compositions: [],
    gameTools: [
      { id: 'sb1', type: 'sound-board', name: 'Sound Board', enabled: true, inToolbox: true, inOverlayBuild: false, config: { pads: [{ id: 'p1', label: 'Test pad', assetKey: 'sound1.mp3' }] } },
    ],
    controls: [],
    wheel: { segments: [], spinning: false, visible: false, enabled: false, title: '' },
    gamePlan: {},
  };
  const tool = project.gameTools[0];
  const state = { pads: { p1: { playing: true, startedAt: Date.now(), nonce: 1 } }, visible: false, volume: 100, version: 1 };
  const container = document.getElementById('root');

  // The overlay engine (what the audience's page runs): only audio
  // elements, never an "Enable audio" prompt — even while the pad
  // is blocked and retrying.
  const root = createRoot(container);
  await React.act(async () => root.render(React.createElement(player.SoundBoardEngine, { project, tool, state })));
  assert.equal(container.querySelectorAll('audio').length, 1, 'the overlay engine renders the pad audio element');
  assert.doesNotMatch(container.textContent || '', /enable audio/i, 'the overlay engine never shows an "Enable audio" prompt');
  await React.act(async () => { root.unmount(); });

  // The dashboard host panel (what the host sees): it carries the
  // "Test overlay sound" button the host uses before the show.
  const root2 = createRoot(container);
  await React.act(async () => root2.render(React.createElement(hostPanel.SoundBoardHostPanel, { tool, project, state, onCommand: async () => {} })));
  assert.match(container.textContent || '', /Test overlay sound/, 'the dashboard carries the "Test overlay sound" button');
  await React.act(async () => { root2.unmount(); });

  console.log('PASS: playWithSound sounds when allowed, falls back to muted visuals when blocked, never spends an audio-only moment silently — and the overlay never shows an "Enable audio" prompt while the dashboard carries the test button.');
})().catch(error => { console.error(error); process.exitCode = 1; });
