const assert=require('node:assert/strict'),fs=require('node:fs'),load=require('./load.cjs');
const { youtubeId, clipVideoRect, safeYoutubeClipCard, defaultYoutubeClipCard, clipCardRuntime, clipCardNextAction, YOUTUBE_CLIP_CARD_ID, YOUTUBE_CLIP_CARD_BUTTON_ID, YOUTUBE_FRAME_ART, YOUTUBE_BOW_STICKER_ART } = load('lib/youtube.ts');
const { youtubeClipShowing } = load('lib/overlay-background.ts');
const { healProjectDocument } = load('lib/sequence-repair.ts');

// The reusable YouTube Clip Card (Jessica, 2026-12-18): one permanent
// card/template — frame, video frame, red bow sticker, button — with
// one replaceable video. The dashboard prepares it backstage; the
// overlay shows only the completed card. The card button runs a
// two-press cycle: display (and play) then hide and restore — there
// is no separate play press (Jessica, 2026-12-20 16:03 CST).
const ID = 'dQw4w9WgXcQ';
const plain = v => JSON.parse(JSON.stringify(v));

// 1. The selected result converts to a valid YouTube video ID.
{
  assert.equal(youtubeId(ID), ID, 'a bare 11-character id is used as-is');
  assert.equal(youtubeId('https://www.youtube.com/watch?v=' + ID), ID, 'watch URL');
  assert.equal(youtubeId('https://www.youtube.com/watch?v=' + ID + '&t=42s'), ID, 'watch URL with extra params');
  assert.equal(youtubeId('https://youtu.be/' + ID), ID, 'youtu.be URL');
  assert.equal(youtubeId('https://www.youtube.com/shorts/' + ID), ID, 'shorts URL');
  assert.equal(youtubeId('https://www.youtube.com/embed/' + ID), ID, 'embed URL');
  assert.equal(youtubeId('https://m.youtube.com/watch?v=' + ID), ID, 'mobile watch URL');
  assert.equal(youtubeId('http://www.youtube.com/watch?v=' + ID), null, 'http is not accepted');
  assert.equal(youtubeId('https://example.com/watch?v=' + ID), null, 'an arbitrary URL is not accepted');
  assert.equal(youtubeId('https://www.youtube.com/watch?v=short'), null, 'a short id is not accepted');
  assert.equal(youtubeId('not a url'), null, 'junk is not accepted');
  assert.equal(youtubeId(''), null, 'empty is not accepted');
  assert.equal(youtubeId(123), null, 'a non-string is not accepted');
  console.log('PASS: watch / youtu.be / shorts / embed URLs and bare ids convert to a video id; invalid or unsafe values are rejected.');
}

// 2. The video is fitted inside the fixed video frame.
{
  const frame = { x: 128, y: 144, width: 1024, height: 432 };
  const cover = clipVideoRect(frame, 'cover', 1, 0, 0);
  assert.deepEqual(plain(cover), { x: 128, y: 72, width: 1024, height: 576 }, 'cover fills the frame width and crops top and bottom');
  assert.ok(cover.y <= frame.y && cover.y + cover.height >= frame.y + frame.height, 'cover covers the frame — no empty areas');
  const contain = clipVideoRect(frame, 'contain', 1, 0, 0);
  assert.deepEqual(plain(contain), { x: 256, y: 144, width: 768, height: 432 }, 'contain fits the whole 16:9 video inside the frame');
  assert.ok(contain.x >= frame.x && contain.y >= frame.y && contain.x + contain.width <= frame.x + frame.width && contain.y + contain.height <= frame.y + frame.height, 'contain stays inside the frame');
  assert.deepEqual(plain(clipVideoRect(frame, 'cover', 2, 0, 0)), { x: -384, y: -216, width: 2048, height: 1152 }, 'zoom doubles the video about the frame centre');
  assert.deepEqual(plain(clipVideoRect(frame, 'cover', 99, 0, 0)), plain(clipVideoRect(frame, 'cover', 3, 0, 0)), 'zoom is clamped to 3x');
  assert.deepEqual(plain(clipVideoRect(frame, 'cover', 0, 0, 0)), plain(clipVideoRect(frame, 'cover', 1, 0, 0)), 'a zero zoom falls back to 1x');
  assert.deepEqual(plain(clipVideoRect(frame, 'cover', 1, 100, -50)), { x: 228, y: 22, width: 1024, height: 576 }, 'offsets move the crop window left/right/up/down');
  console.log('PASS: cover fills and crops, contain fits inside, zoom and offsets move the crop window, zoom is clamped.');
}

// 3. The staged card is sanitized: the permanent frame and bow assets
// are forced to the known package art, boxes are clamped into the
// 1280x720 card, creator-chosen positions are kept, and anything that
// is not a Clip Card is rejected.
{
  assert.equal(safeYoutubeClipCard(null), null, 'no card is not a card');
  assert.equal(safeYoutubeClipCard({}), null, 'a card without the card id is not a card');
  assert.equal(safeYoutubeClipCard({ cardId: 'other-card' }), null, 'a different card id is not a card');
  const card = safeYoutubeClipCard({
    cardId: YOUTUBE_CLIP_CARD_ID,
    permanentCard: {
      frame: { asset: 'https://evil.example/custom.png' },
      videoFrame: { x: 100, y: 100, width: 500, height: 300 },
      sticker: { asset: 'https://evil.example/bow.png', x: 200, y: 300, width: 150, height: 100, zIndex: 1, visible: true },
      buttonId: 'someone-elses-button',
    },
    currentClip: { videoId: ID, title: 'Test clip', startSeconds: 5, durationSeconds: 45, fit: 'contain', scale: 1.5, offsetX: 10, offsetY: -10, volume: 80, muted: false },
  });
  assert.ok(card, 'a well-formed card sanitizes');
  assert.equal(card.permanentCard.frame.asset, YOUTUBE_FRAME_ART, 'the frame asset is forced to the package art');
  assert.equal(card.permanentCard.sticker.asset, YOUTUBE_BOW_STICKER_ART, 'the bow asset is forced to the package art');
  assert.equal(card.permanentCard.buttonId, YOUTUBE_CLIP_CARD_BUTTON_ID, 'the button id is forced to the card button');
  assert.deepEqual(plain(card.permanentCard.videoFrame), { x: 100, y: 100, width: 500, height: 300 }, 'a creator-chosen video frame is kept');
  assert.deepEqual(plain(card.permanentCard.sticker), { asset: YOUTUBE_BOW_STICKER_ART, x: 200, y: 300, width: 150, height: 100, zIndex: 20, visible: true }, 'a creator-chosen bow position/size is kept, on top of the video');
  assert.deepEqual(plain(card.designSize), { width: 1280, height: 720 }, 'the design size is fixed at 1280x720');
  assert.equal(card.currentClip.fit, 'contain', 'the clip fit is kept');
  assert.equal(card.currentClip.muted, false, 'the clip mute setting is kept');
  const clamped = safeYoutubeClipCard({
    cardId: YOUTUBE_CLIP_CARD_ID,
    permanentCard: { videoFrame: { x: -50, y: 0, width: 99999, height: 5 }, sticker: { x: 0, y: 0, width: 99999, height: 1 } },
    currentClip: { videoId: ID },
  });
  assert.deepEqual(plain(clamped.permanentCard.videoFrame), { x: 0, y: 0, width: 1280, height: 20 }, 'an out-of-bounds video frame is clamped into the card');
  assert.equal(clamped.permanentCard.sticker.width, 1280, 'an out-of-bounds bow width is clamped into the card');
  assert.deepEqual(plain(clamped.currentClip), { videoId: ID, title: 'YouTube video', startSeconds: 0, durationSeconds: 30, fit: 'cover', scale: 1, offsetX: 0, offsetY: 0, volume: 50, muted: true }, 'a bare clip id gets the card defaults');
  assert.equal(safeYoutubeClipCard({ cardId: YOUTUBE_CLIP_CARD_ID, currentClip: { videoId: 'short' } }).currentClip, null, 'an invalid clip id leaves the card empty');
  const fresh = defaultYoutubeClipCard();
  assert.equal(fresh.permanentCard.sticker.zIndex, 20, 'the bow starts above the video');
  assert.equal(fresh.permanentCard.videoFrame.width, 1024, 'the default video frame keeps the live look (80% of the card wide)');
  assert.equal(fresh.currentClip, null, 'a fresh card has no clip');
  console.log('PASS: the card is sanitized to the package art and the 1280x720 card, creator positions are kept, out-of-bounds boxes clamp, invalid clips leave it empty.');
}

// 4. The permanent card is seeded into Yippee Ki Yay (document and
// published snapshot) exactly once, and a creator-chosen card is
// never overwritten. Other projects are untouched.
{
  function yippeeProject() {
    const youtube = { id: 'youtube-1', type: 'youtube', name: 'YouTube search', enabled: true, inToolbox: true, config: { placement: { x: 10, y: 20, width: 80, height: 60 } } };
    return {
      id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [],
      gameTools: [
        { id: 'trivia-1', type: 'question-card', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true, config: { poolId: 'pool-1' } },
        { id: 'pool-1', type: 'trivia-list', name: 'Trivia questions', enabled: true, config: { questions: [{ question: 'Q1', answer: 'A1' }] } },
        youtube,
      ],
      controls: [],
      publishedSnapshot: {
        id: 'project-1794933069810', name: 'Yippee Ki Yay', slug: 'yippee', kind: 'gameshow', assets: [],
        gameTools: [
          { id: 'trivia-1', type: 'question-card', name: 'Trivia', enabled: true, inToolbox: true, inOverlayBuild: true, config: { poolId: 'pool-1' } },
          { id: 'pool-1', type: 'trivia-list', name: 'Trivia questions', enabled: true, config: { questions: [{ question: 'Q1', answer: 'A1' }] } },
          { id: 'youtube-1', type: 'youtube', name: 'YouTube search', enabled: true, inToolbox: true, config: { placement: { x: 10, y: 20, width: 80, height: 60 } } },
        ],
        controls: [],
      },
    };
  }
  const healed = healProjectDocument(yippeeProject());
  const tool = healed.gameTools.find(t => t.type === 'youtube');
  assert.ok(tool.config.clipCard, 'the Clip Card is minted on the document');
  assert.equal(tool.config.clipCard.cardId, YOUTUBE_CLIP_CARD_ID, 'the minted card has the card id');
  assert.equal(tool.config.clipCard.permanentCard.frame.asset, YOUTUBE_FRAME_ART, 'the minted card uses the Yippee frame');
  assert.equal(tool.config.clipCard.permanentCard.sticker.asset, YOUTUBE_BOW_STICKER_ART, 'the minted card uses the red bow sticker');
  assert.equal(tool.config.clipCard.permanentCard.buttonId, YOUTUBE_CLIP_CARD_BUTTON_ID, 'the minted card has the permanent button');
  const snapshotTool = healed.publishedSnapshot.gameTools.find(t => t.type === 'youtube');
  assert.ok(snapshotTool.config.clipCard, 'the Clip Card is minted on the published snapshot too');
  assert.equal(healProjectDocument(healed), healed, 'healing a healed project returns the same reference — the card is never duplicated');
  assert.equal(healProjectDocument(healed).gameTools.find(t => t.type === 'youtube').config.clipCard, tool.config.clipCard, 'the second heal keeps the same card object');
  const custom = yippeeProject();
  const customCard = defaultYoutubeClipCard();
  customCard.permanentCard.videoFrame = { x: 100, y: 100, width: 500, height: 300 };
  customCard.permanentCard.sticker = { ...customCard.permanentCard.sticker, x: 200, y: 300, width: 150, height: 100 };
  custom.gameTools.find(t => t.type === 'youtube').config.clipCard = customCard;
  const healedCustom = healProjectDocument(custom);
  const kept = healedCustom.gameTools.find(t => t.type === 'youtube').config.clipCard;
  assert.deepEqual(plain(kept.permanentCard.videoFrame), { x: 100, y: 100, width: 500, height: 300 }, 'a creator-chosen video frame is never overwritten by the heal');
  assert.equal(kept.permanentCard.sticker.x, 200, 'a creator-chosen bow position is never overwritten by the heal');
  assert.equal(kept.permanentCard.sticker.width, 150, 'a creator-chosen bow size is never overwritten by the heal');
  const other = { id: 'project-other', name: 'Other', slug: 'other', kind: 'gameshow', assets: [], gameTools: [{ id: 'youtube-1', type: 'youtube', name: 'YouTube search', enabled: true, config: {} }], controls: [] };
  assert.equal(healProjectDocument(other), other, 'a non-Yippee project is returned unchanged — no card is seeded for it');
  assert.equal(other.gameTools[0].config.clipCard, undefined, 'no card is seeded for another project');
  console.log('PASS: the Clip Card is seeded once into Yippee Ki Yay (document and snapshot), creator values are kept, other projects are untouched.');
}

// 5. The background hides only while a card is actually displayed —
// never while it is prepared backstage, and still while the card
// holds paused at its end.
{
  const card = defaultYoutubeClipCard();
  const base = { videoId: ID, title: 'Clip', start: 0, end: 50, position: 0, at: 0, volume: 50, placement: { x: 10, y: 20, width: 80, height: 60 }, playbackId: 'p1' };
  assert.equal(youtubeClipShowing(null), false, 'no state shows nothing');
  assert.equal(youtubeClipShowing({ ...base, action: 'stop' }), false, 'a stopped clip shows nothing');
  assert.equal(youtubeClipShowing({ ...base, action: 'play', end: null }), true, 'a plain playing clip shows');
  assert.equal(youtubeClipShowing({ ...base, action: 'play', position: 50 }), false, 'a plain clip at its end shows nothing');
  assert.equal(youtubeClipShowing({ ...base, action: 'pause', card, backstage: true }), false, 'a card prepared backstage does NOT hide the live content');
  assert.equal(youtubeClipShowing({ ...base, action: 'pause', card, backstage: false }), true, 'a displayed card hides the live content');
  assert.equal(youtubeClipShowing({ ...base, action: 'play', card, backstage: false }), true, 'a displayed PLAYING card hides the live content too — display plays, so this is the state press 1 produces');
  assert.equal(youtubeClipShowing({ ...base, action: 'pause', card, backstage: false, position: 50 }), true, 'a displayed card still hides the live content once its duration has elapsed');
  console.log('PASS: backstage preparation leaves the live overlay unchanged; a displayed card hides it, even held paused at its end.');
}

// 6. The two-press cycle is derived from the live card state alone
// — no local counter, so it survives reloads and new tabs.
{
  const card = defaultYoutubeClipCard();
  const state = (patch) => ({ videoId: ID, title: 'Clip', start: 0, end: 50, position: 0, at: 0, volume: 50, placement: { x: 10, y: 20, width: 80, height: 60 }, playbackId: 'p1', ...patch });
  assert.equal(clipCardRuntime(null), 'empty', 'no live state is empty');
  assert.equal(clipCardRuntime(state({ action: 'play' })), 'empty', 'a plain clip is not a card');
  assert.equal(clipCardRuntime(state({ action: 'stop', card })), 'empty', 'a stopped card is empty');
  assert.equal(clipCardRuntime(state({ action: 'pause', card, backstage: true })), 'staged', 'a backstage card is staged');
  assert.equal(clipCardNextAction('staged'), 'display', 'press 1 displays the staged card — and the display plays it');
  assert.equal(clipCardRuntime(state({ action: 'pause', card, backstage: false })), 'displayed', 'a displayed card is paused');
  assert.equal(clipCardNextAction('displayed'), 'hide', 'press 2 hides the displayed card — there is no separate play press');
  assert.equal(clipCardRuntime(state({ action: 'resume', card, backstage: false })), 'playing', 'a resumed card is playing');
  assert.equal(clipCardRuntime(state({ action: 'play', card, backstage: false })), 'playing', 'a playing card is playing');
  assert.equal(clipCardNextAction('playing'), 'hide', 'press 2 hides the playing card');
  assert.equal(clipCardRuntime(state({ action: 'pause', card, backstage: false, position: 50 })), 'held', 'a card held paused at its end is held');
  assert.equal(clipCardNextAction('held'), 'hide', 'a held card hides on the next press');
  assert.equal(clipCardNextAction('empty'), null, 'an empty card has no next press — it must be staged first');
  console.log('PASS: staged → display, displayed/playing/held → hide, empty → nothing; derived from the live state alone.');
}

// 7. The wire carries the card: the live route handles prepare,
// display and hide on the existing YouTube command, and the draft
// preview does the same — no separate dashboard-to-overlay system.
{
  const route = fs.readFileSync('app/api/live/[slug]/route.ts', 'utf8');
  assert.ok(route.includes('"prepare","display","hide"'), 'the live route accepts the prepare/display/hide actions');
  assert.ok(route.includes('action === "prepare"'), 'the live route stages the whole card backstage on prepare');
  assert.ok(route.includes('action === "display" || action === "hide"'), 'the live route displays and hides the prepared card');
  assert.ok(route.includes('Choose a video for the Clip Card first.'), 'prepare refuses a card with no clip');
  assert.ok(route.includes('Card is not ready.'), 'display/hide refuse a card that is not prepared');
  const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  assert.ok(page.includes('if (action === "prepare")'), 'the draft preview stages the card backstage');
  assert.ok(page.includes('} else if (action === "display" || action === "hide") {'), 'the draft preview displays and hides the prepared card');
  const player = fs.readFileSync('components/YouTubeOverlayPlayer.tsx', 'utf8');
  assert.ok(player.includes('autoplay: latest.current?.backstage ? 0 : 1'), 'a backstage card does not autoplay while it loads invisibly');
  assert.ok(player.includes('visibility: state.backstage ? "hidden" : "visible"'), 'a backstage card stays invisible until the host displays it');
  assert.ok(player.includes('durationHeld'), 'a card holds paused at its configured duration instead of hiding itself');
  assert.ok(route.includes('=== "display" ? "play" : "pause"'), 'the live route plays the clip the moment the card is displayed');
  assert.ok(page.includes('=== "display" ? "play" : "pause"'), 'the draft preview plays the clip the moment the card is displayed');
  console.log('PASS: prepare/display/hide ride the existing live route and draft preview; the backstage card loads invisibly without autoplaying and holds at its duration.');
}

// 8. Layer order is always frame, then video, then the red bow
// sticker — and the dashboard shows every status in the spec.
{
  const view = fs.readFileSync('components/YouTubeClipCardView.tsx', 'utf8');
  const frameAt = view.indexOf('src={YOUTUBE_FRAME_ART}');
  const videoAt = view.indexOf('left: pct(frame.x, YOUTUBE_CLIP_CARD_WIDTH)');
  const bowAt = view.indexOf('src={YOUTUBE_BOW_STICKER_ART}');
  assert.ok(frameAt > -1 && videoAt > frameAt && bowAt > videoAt, 'the card renders frame, then video, then bow');
  assert.ok(view.includes('zIndex: sticker.zIndex'), 'the bow renders above the video at its saved z-index');
  assert.ok(view.includes('aria-label="YouTube Clip Card"'), 'the card is labelled for the audience');
  const panel = fs.readFileSync('components/YouTubeClipCardPanel.tsx', 'utf8');
  for (const status of ['No video selected.', 'Video selected.', 'Card being prepared.', 'Card ready.', 'Card displayed and paused.', 'Video playing.', 'Card hidden.', 'Overlay disconnected.', 'Invalid YouTube video.', 'Video unavailable.', 'Video cannot be embedded.', 'Player failed to load.', 'Card is not ready.']) {
    assert.ok(panel.includes(status), `the dashboard can show the status "${status}"`);
  }
  assert.ok(panel.includes('Stage Clip Card'), 'the panel keeps its Stage Clip Card button');
  // The panel's own show/play/hide cycle button is gone (Jessica,
  // 2026-12-20): it duplicated the dashboard Clip Card button
  // exactly, and the dashboard button is the one way the staged
  // card reaches the overlay — so the panel has no cycle button
  // and no card-button element left.
  for (const label of ['Show Clip Card', 'Play Clip', 'Hide Clip Card']) {
    assert.ok(!panel.includes(label), `the panel has no "${label}" cycle button left`);
  }
  assert.ok(!panel.includes('buttonId'), 'the panel has no card-button element left');
  console.log('PASS: frame < video < bow in the card, and the dashboard shows every status; the panel keeps Stage Clip Card and has no show/play/hide cycle button.');
}

// 9. Sizing and positioning are only drag and drop (Jessica, 2026-12-19):
// the clip frame and the bow are sized by the perimeter handles and
// moved by dragging — there are no separate sizing or positioning
// controls in the panel. The clip's fit and playback settings stay.
{
  const panel = fs.readFileSync('components/YouTubeClipCardPanel.tsx', 'utf8');
  for (const gone of ['Bow width', 'Bow height', 'Move bow', 'Move video', 'Horizontal offset', 'Vertical offset', 'Zoom', 'bowNudge', 'const nudge']) {
    assert.ok(!panel.includes(gone), `the panel has no separate "${gone}" sizing/positioning control`);
  }
  assert.ok(panel.includes('Click the video frame or the bow to select it'), 'the panel tells the host to click, drag and resize by handle');
  assert.ok(panel.includes('Fit'), 'the clip fit choice stays');
  assert.ok(panel.includes('Start at second') && panel.includes('Play for (seconds)'), 'the clip start/duration stay, plainly asking for the starting second and how long it plays (Jessica, 2026-12-22)');
  assert.ok(panel.includes('Stage Clip Card'), 'staging the card stays');
  console.log('PASS: the clip and bow are sized by perimeter handles and moved by dragging — no separate sizing or positioning controls in the panel.');
}
console.log('PASS: youtube-clip-card');
