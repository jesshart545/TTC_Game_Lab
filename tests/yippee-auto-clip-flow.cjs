// The Yippee Ki Yay auto clip flow (Jessica, 2026-12-30), published
// dashboard only:
//  - When the wheel lands on a clip category, the drawn title is
//    auto-searched by the YouTube search — the host only picks from
//    the results. Fitting a clip by hand during a live game takes
//    too long, so a pick on this surface stages with the whole
//    video fitted inside the Clip Card frame (contain), sound on
//    (not muted), and no timing setup required: start 0, full
//    length — start/length stay optional, honored when typed.
//  - The host can also PLAY a candidate right where they choose
//    it (an embedded preview in the panel), to watch for the
//    moment the title appears and needs the bow. The preview is
//    dashboard-only: it never writes live state, never uses the
//    live command path, and its sound can never reach the game's
//    /audio page — that page plays only what the live overlay
//    state sends it, exactly as before.
//  - The bow stays 100% manual: nothing in this flow places or
//    sizes it, and the pick never touches the permanent card.
// Every other project and surface keeps today's behavior: manual
// search, the cover/muted/30s pick defaults, no preview control.
const fs = require('fs'), vm = require('vm'), assert = require('node:assert/strict'), ts = require('typescript'), path = require('path'), load = require('./load.cjs');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body><main id="root"></main><main id="root2"></main><main id="root3"></main><main id="root4"></main></body></html>', { url: 'https://example.test' });
global.window = dom.window; global.document = dom.window.document; global.HTMLElement = dom.window.HTMLElement; global.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLElement.prototype.scrollIntoView = function () {};
const React = require('react'), { createRoot } = require('react-dom/client');

const { autoClipPickDefaults, safeYoutubeClipCurrent, clipVideoRect } = load('lib/youtube.ts');
const roundTrip = value => JSON.parse(JSON.stringify(value));

// ---------- (1) The auto flow's pick defaults (lib) ----------
{
  const video = { id: 'abcdefghijk', title: 'Gladiator (2000)', channel: 'Test', durationSeconds: 125 };
  assert.deepEqual(roundTrip(autoClipPickDefaults(video)), { fit: 'contain', muted: false, startSeconds: 0, durationSeconds: 125 },
    'a pick in the auto flow fits the whole video in the frame, is not muted, starts at 0 and plays the full length');
  assert.equal(autoClipPickDefaults({ ...video, durationSeconds: null }).durationSeconds, 30,
    'with no reported length the play length falls back to the card default — still nothing the host must type');
  assert.equal(autoClipPickDefaults({ ...video, durationSeconds: 0 }).durationSeconds, 30, 'a zero length falls back too');
  // The defaults survive the card sanitizer the prepare command runs:
  const staged = safeYoutubeClipCurrent({ videoId: video.id, title: video.title, scale: 1, offsetX: 0, offsetY: 0, volume: 50, ...autoClipPickDefaults(video) });
  assert.equal(staged.fit, 'contain', 'the sanitized staged clip keeps the whole-video fit');
  assert.equal(staged.muted, false, 'the sanitized staged clip keeps sound on');
  assert.equal(staged.startSeconds, 0, 'the sanitized staged clip starts at the beginning');
  assert.equal(staged.durationSeconds, 125, 'the sanitized staged clip plays the full length');
  // The shared defaults every other surface picks with are unchanged:
  const plain = safeYoutubeClipCurrent({ videoId: video.id, title: video.title });
  assert.equal(plain.fit, 'cover', 'the shared default fit is still cover');
  assert.equal(plain.muted, true, 'the shared default is still muted');
  assert.equal(plain.durationSeconds, 30, 'the shared default length is still 30 seconds');
  // "Fit the entire video in the frame" is what contain computes:
  const frame = { x: 128, y: 144, width: 1024, height: 432 };
  const contained = clipVideoRect(frame, 'contain', 1, 0, 0);
  assert(contained.x >= frame.x && contained.y >= frame.y && contained.x + contained.width <= frame.x + frame.width && contained.y + contained.height <= frame.y + frame.height,
    'contain keeps the whole video rect inside the frame');
  const covered = clipVideoRect(frame, 'cover', 1, 0, 0);
  assert(covered.width > frame.width || covered.height > frame.height, 'cover overflows the frame (it crops) — not the auto default');
  console.log('PASS 1: auto pick defaults — contain fit, sound on, start 0, full length; shared defaults untouched.');
}

// ---------- (2) The published dashboard hands over only clip draws with a title ----------
{
  const published = fs.readFileSync('app/published/[slug]/page.tsx', 'utf8');
  assert(published.includes('const [autoClipSearch, setAutoClipSearch] = useState<{title:string;nonce:number} | null>(null);'),
    'the published dashboard holds the auto-search hand-off state');
  const drawAt = published.indexOf('yippeeWheelDrawTarget(project, landed)');
  assert(drawAt >= 0, 'the wheel draw block exists');
  const drawBlock = published.slice(drawAt, drawAt + 1600);
  assert(drawBlock.includes('if (target.clip && title) setAutoClipSearch({ title, nonce: ++autoClipNonce.current });'),
    'only a clip draw with a drawn title hands the title to the YouTube panel');
  const catchBlock = drawBlock.slice(drawBlock.indexOf('} catch {'));
  assert(!catchBlock.slice(0, catchBlock.indexOf('} else {')).includes('setAutoClipSearch'),
    'a failed draw hands over nothing — no auto-search, no error text');
  assert(published.includes('`Wheel → ${target.category} → ${title}`'), 'the status box wording is unchanged');
  assert(published.includes('autoSearch={autoClipSearch}'), 'the panel receives the hand-off');
  assert(published.includes('autoClipFlow={project.id === YIPPEE_KI_YAY_PROJECT_ID}'),
    'the auto flow surface is Yippee only — every other published project gets neither the flow nor its defaults');
  console.log('PASS 2: published dashboard hands over only clip draws with a title, Yippee only.');
}

// ---------- shared harness for the panel ----------
const calls = [];
let resultsFor = () => ([
  { id: 'abcdefghijk', title: 'Gladiator trailer', channel: 'Test channel', durationSeconds: 125 },
  { id: 'klmnopqrstu', title: 'Gladiator behind the scenes', channel: 'Other channel', durationSeconds: 90 },
]);
const fakeFetch = async (url, options) => {
  calls.push({ url: String(url), method: (options && options.method) || 'GET' });
  const u = new URL(String(url), 'https://example.test');
  if (u.searchParams.get('mode') === 'status') return { ok: true, json: async () => ({ state: null, feedback: null, searchConfigured: true }) };
  return { ok: true, json: async () => ({ videos: resultsFor(u.searchParams.get('q') || '') }) };
};
function compile(file, deps = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: id => id === 'react' ? React : id === 'react/jsx-runtime' ? require(id) : id.startsWith('../lib/') ? load('lib/' + path.basename(id) + '.ts') : deps[id] || { default: () => null }, crypto: require('node:crypto').webcrypto, fetch: fakeFetch, console, Intl, URLSearchParams, setTimeout, clearTimeout });
  return exports;
}
let clipCardProps = [];
const ClipCardMarker = (props) => { clipCardProps.push(props); return React.createElement('div', { 'data-clip-card-panel': true }, 'Clip Card'); };
const Youtube = compile('components/YouTubeHostPanel.tsx', {
  './YouTubeOverlayPlayer': { default: () => React.createElement('div', { 'data-private-player': true }) },
  './YouTubePlacementPreview': { default: () => React.createElement('div', { 'data-placement-preview': true }) },
  './YouTubeClipCardPanel': { default: ClipCardMarker },
}).default;
const buttons = (container, text) => [...container.querySelectorAll('button')].filter(b => b.textContent === text);
const typeIn = async (input, value) => {
  await React.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
};

(async () => {
  // ---------- (3) Auto-search: the panel searches the drawn title itself ----------
  const c1 = document.getElementById('root'), r1 = createRoot(c1);
  const panelProps = { hideDirectOverlayControls: true, hideLiveControls: true, canShow: true, placement: { x: 10, y: 20, width: 80, height: 60 } };
  calls.length = 0; clipCardProps = [];
  await React.act(async () => r1.render(React.createElement(Youtube, { ...panelProps, autoClipFlow: true, autoSearch: null })));
  assert.equal(calls.length, 0, 'no hand-off, no search — the panel sits idle');
  await React.act(async () => r1.render(React.createElement(Youtube, { ...panelProps, autoClipFlow: true, autoSearch: { title: 'Gladiator (2000)', nonce: 1 } })));
  assert.equal(calls.length, 1, 'the drawn title is searched on its own — one search, no host typing');
  assert(new URL(calls[0].url, 'https://example.test').searchParams.get('q') === 'Gladiator (2000)', 'the search is for the drawn title');
  assert(c1.querySelector('.youtube-results').textContent.includes('Gladiator trailer'), 'the results are there for the host to pick from');
  assert.equal(c1.querySelector('input[placeholder="Song, artist, video or topic"]').value, 'Gladiator (2000)', 'the drawn title is in the search box');
  assert.equal(typeof clipCardProps.at(-1).pickDefaults, 'function', 'the auto flow hands its pick defaults to the Clip Card');
  assert.deepEqual(roundTrip(clipCardProps.at(-1).pickDefaults({ id: 'abcdefghijk', title: 'Gladiator trailer', durationSeconds: 125 })),
    roundTrip(autoClipPickDefaults({ id: 'abcdefghijk', title: 'Gladiator trailer', durationSeconds: 125 })), 'the forwarded defaults are the auto flow defaults');
  // The same nonce again (a re-render, not a new draw) must not re-search.
  await React.act(async () => r1.render(React.createElement(Youtube, { ...panelProps, autoClipFlow: true, autoSearch: { title: 'Gladiator (2000)', nonce: 1 } })));
  assert.equal(calls.length, 1, 'the same draw never searches twice');
  // Pick a result, then a new draw: results replaced, the old pick cleared.
  await React.act(async () => c1.querySelector('.youtube-results button').click());
  assert(c1.querySelector('.youtube-host-panel').textContent.includes('Selected privately:'), 'the host pick selects the clip');
  resultsFor = () => ([{ id: 'vwxyzabcdef', title: 'Cheers theme full', channel: 'Themes', durationSeconds: 95 }]);
  await React.act(async () => r1.render(React.createElement(Youtube, { ...panelProps, autoClipFlow: true, autoSearch: { title: 'Cheers (1982)', nonce: 2 } })));
  assert.equal(calls.length, 2, 'a new draw runs a fresh search');
  assert(c1.querySelector('.youtube-results').textContent.includes('Cheers theme full'), 'the new results replace the old ones');
  assert(!c1.querySelector('.youtube-host-panel').textContent.includes('Selected privately:'), 'the previous pick is cleared by the new draw');
  await React.act(async () => r1.unmount());
  console.log('PASS 3: auto-search fires once per clip draw, replaces results, clears the old pick.');

  // ---------- (4) No props: manual search exactly as before, no preview ----------
  resultsFor = () => ([{ id: 'abcdefghijk', title: 'Gladiator trailer', channel: 'Test channel', durationSeconds: 125 }]);
  const c2 = document.getElementById('root2'), r2 = createRoot(c2);
  calls.length = 0; clipCardProps = [];
  await React.act(async () => r2.render(React.createElement(Youtube, { canShow: true, placement: { x: 10, y: 20, width: 80, height: 60 } })));
  assert.equal(clipCardProps.at(-1).pickDefaults, undefined, 'other surfaces get no pick defaults');
  await typeIn(c2.querySelector('input[placeholder="Song, artist, video or topic"]'), 'music');
  await React.act(async () => buttons(c2, 'Search')[0].click());
  assert.equal(calls.length, 1, 'manual search still runs from the Search button');
  assert(c2.querySelector('.youtube-results').textContent.includes('Gladiator trailer'), 'manual results render as before');
  assert.equal(buttons(c2, 'Preview').length, 0, 'no preview control off the auto flow surface');
  assert(!c2.querySelector('iframe'), 'no preview player off the auto flow surface');
  await React.act(async () => r2.unmount());
  console.log('PASS 4: panels without the flow props behave exactly as today.');

  // ---------- (5) The in-panel preview: play a candidate where you pick it ----------
  resultsFor = () => ([
    { id: 'abcdefghijk', title: 'Gladiator trailer', channel: 'Test channel', durationSeconds: 125 },
    { id: 'klmnopqrstu', title: 'Gladiator behind the scenes', channel: 'Other channel', durationSeconds: 90 },
  ]);
  const c3 = document.getElementById('root3'), r3 = createRoot(c3);
  calls.length = 0;
  await React.act(async () => r3.render(React.createElement(Youtube, { ...panelProps, autoClipFlow: true, autoSearch: { title: 'Gladiator (2000)', nonce: 1 } })));
  assert.equal(buttons(c3, 'Preview').length, 2, 'each result offers a preview on the auto flow surface');
  await React.act(async () => buttons(c3, 'Preview')[0].click());
  const frame = c3.querySelector('.youtube-preview iframe');
  assert(frame, 'the preview player opens in the panel');
  assert(frame.getAttribute('src').includes('youtube.com/embed/abcdefghijk'), 'the preview is the standard embed of the chosen result');
  assert(!c3.querySelector('.youtube-host-panel').textContent.includes('Selected privately:'), 'previewing is not picking — the pick stays a separate press');
  assert.equal(calls.filter(c => c.method !== 'GET').length, 0, 'the preview sends no command anywhere');
  // One preview at a time: previewing the second result replaces the first.
  await React.act(async () => c3.querySelectorAll('.youtube-preview-toggle')[1].click());
  assert.equal(c3.querySelectorAll('.youtube-preview iframe').length, 1, 'only one preview plays at a time');
  assert(c3.querySelector('.youtube-preview iframe').getAttribute('src').includes('youtube.com/embed/klmnopqrstu'), 'the preview moved to the second result');
  await React.act(async () => buttons(c3, 'Stop preview')[0].click());
  assert(!c3.querySelector('.youtube-preview'), 'Stop preview closes the player and returns to the list');
  assert(c3.querySelector('.youtube-results').textContent.includes('Gladiator trailer'), 'the results list is still there after the preview');
  await React.act(async () => r3.unmount());
  console.log('PASS 5: preview plays a candidate in the panel; picking stays separate; nothing is sent anywhere.');

  // ---------- (6) Live mode: the preview never touches the live command path ----------
  // On the published dashboard the panel is live (slug + host key):
  // its commands would POST to the live route and write the state
  // the /audio page plays. The preview must produce none of that —
  // the only traffic is the read-only status poll and the search.
  const c4 = document.getElementById('root4'), r4 = createRoot(c4);
  calls.length = 0;
  await React.act(async () => r4.render(React.createElement(Youtube, { ...panelProps, autoClipFlow: true, slug: 'yippee-auto-test', hostKey: 'k'.repeat(64), autoSearch: { title: 'Gladiator (2000)', nonce: 1 } })));
  assert(calls.some(c => c.url.includes('/api/live/yippee-auto-test/youtube')), 'the live search ran');
  await React.act(async () => buttons(c4, 'Preview')[0].click());
  assert(c4.querySelector('.youtube-preview iframe'), 'the preview opens on the live dashboard too');
  await React.act(async () => buttons(c4, 'Stop preview')[0].click());
  assert(!c4.querySelector('.youtube-preview'), 'the preview closes on the live dashboard');
  assert.equal(calls.filter(c => c.method !== 'GET').length, 0,
    'the preview made no live command call — no POST, no live state write, nothing for the /audio page to pick up');
  await React.act(async () => r4.unmount());
  console.log('PASS 6: on the live dashboard the preview never calls the live command path.');

  // ---------- (7) The real Clip Card panel stages a pick with the flow defaults ----------
  const ClipCard = compile('components/YouTubeClipCardPanel.tsx', {
    './YouTubeClipCardView': { default: ({ video, videoBoxEditor, stickerEditor }) => React.createElement('div', null, video, videoBoxEditor, stickerEditor) },
    './YouTubePlacementEditor': { default: () => null },
  }).default;
  const picked = { id: 'abcdefghijk', title: 'Gladiator trailer', channel: 'Test channel', thumbnail: '', durationSeconds: 125 };
  async function stageAndRead(extraProps) {
    const holder = document.createElement('main'); document.body.appendChild(holder);
    const root = createRoot(holder);
    const sent = [];
    await React.act(async () => root.render(React.createElement(ClipCard, {
      placement: { x: 10, y: 20, width: 80, height: 60 }, selected: picked, region: 'US', connected: true,
      liveState: null, feedback: null, sendCommand: async (body) => { sent.push(body); return {}; }, ...extraProps,
    })));
    const fitSelect = holder.querySelector('select');
    const mutedBox = holder.querySelector('input[type="checkbox"]');
    const playFor = [...holder.querySelectorAll('label')].find(l => l.textContent.includes('Play for (seconds)')).querySelector('input');
    await React.act(async () => buttons(holder, 'Stage Clip Card')[0].click());
    await React.act(async () => root.unmount());
    holder.remove();
    assert.equal(sent.length, 1, 'the card stages with one prepare command');
    assert.equal(sent[0].action, 'prepare');
    return { clip: sent[0].card.currentClip, fitSelect, mutedBox, playFor };
  }
  const auto = await stageAndRead({ pickDefaults: autoClipPickDefaults });
  assert.equal(auto.clip.fit, 'contain', 'the staged clip fits the whole video in the frame');
  assert.equal(auto.clip.muted, false, 'the staged clip is not muted — its sound plays through the audio page');
  assert.equal(auto.clip.startSeconds, 0, 'the staged clip starts at the beginning with nothing typed');
  assert.equal(auto.clip.durationSeconds, 125, 'the staged clip plays the full length with nothing typed');
  assert.equal(auto.fitSelect.value, 'contain', 'the Fit control shows the whole-video fit');
  assert.equal(auto.mutedBox.checked, false, 'the Muted box starts unticked in the auto flow');
  assert.equal(auto.playFor.value, '125', 'the Play for box shows the full length, already filled in');
  const plainPick = await stageAndRead({});
  assert.equal(plainPick.clip.fit, 'cover', 'without the flow a pick still stages cover');
  assert.equal(plainPick.clip.muted, true, 'without the flow a pick still stages muted');
  assert.equal(plainPick.clip.durationSeconds, 30, 'without the flow a pick still stages 30 seconds');
  console.log('PASS 7: staging a pick needs no timing setup in the flow (start 0, full length, sound on); other surfaces unchanged.');

  // ---------- (8) Source pins: the bow is never touched; the preview has no live path ----------
  const panel = fs.readFileSync('components/YouTubeClipCardPanel.tsx', 'utf8');
  const pickEffect = panel.slice(panel.indexOf('// A newly selected video replaces only the current clip'), panel.indexOf('}, [selected?.id, pickDefaults]);'));
  assert(pickEffect.includes('currentClip'), 'the pick replaces only the current clip');
  assert(!pickEffect.includes('permanentCard') && !pickEffect.includes('sticker'),
    'the pick never touches the permanent card or the bow — placing and sizing the bow stays manual');
  const host = fs.readFileSync('components/YouTubeHostPanel.tsx', 'utf8');
  const previewBlock = host.slice(host.indexOf('{autoClipFlow && previewVideo'), host.indexOf('{selected && <p><strong>Selected privately:</strong>'));
  assert(previewBlock.includes('youtube.com/embed/'), 'the preview is the standard YouTube embed');
  assert(!previewBlock.includes('sendYoutube') && !previewBlock.includes('onCommand') && !previewBlock.includes('applyState'),
    'the preview block holds no live command path at all');
  assert(host.includes('pickDefaults={autoClipFlow ? autoClipPickDefaults : undefined}'),
    'the Clip Card receives the auto defaults only on the auto flow surface');
  console.log('PASS 8: bow untouched by picks; the preview block contains no command path.');
})().catch(error => { console.error(error); process.exitCode = 1; });
