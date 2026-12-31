const assert = require('node:assert/strict'), fs = require('node:fs');

// Every published game gets an audio link (Jessica, 2026-12-29): the
// published overlay is silent by design, and all of the game's sound
// plays through a dedicated audio page instead. These pins are
// written against the shared published-game layer — the published
// routes, the shared audio outputs, the builder's publish panel —
// so they hold for any project that publishes, not one game.
(async () => {
  // 1. The audio page: one job, one big tap, no controls.
  {
    const page = fs.readFileSync('app/published/[slug]/audio/page.tsx', 'utf8');
    assert(page.includes('loadPublishedProjectFromServer'), 'the audio page loads the published game like the other published pages');
    assert(page.includes('Tap to turn sound on'), 'the audio page opens with one clear tap-to-turn-sound-on action');
    assert(page.includes('LiveAudioOutputs'), 'the audio page renders the shared audio outputs once sound is on');
    assert(page.includes('soundOn'), 'the players mount only after the tap — the tap is the browser sound unlock');
    assert(!page.includes('published-controls'), 'the audio page carries no game controls — control stays on the dashboard');
    assert(!page.includes('method: "POST"'), 'the audio page sends no commands — it only plays');
    assert(!page.includes('$'), 'the audio page has no dollar signs in its text');
  }

  // 2. The shared audio outputs play everything, from the same
  // state and the same players the overlay used.
  {
    const outputs = fs.readFileSync('components/LiveAudioOutputs.tsx', 'utf8');
    assert(outputs.includes('useLiveAudio'), 'the audio outputs poll the same live audio state');
    assert(outputs.includes('SoundBoardEngine'), 'the audio outputs play the soundboard pads');
    assert(outputs.includes('DjDeckEngine'), 'the audio outputs play the DJ decks and music');
    assert(outputs.includes('YouTubeOverlayPlayer'), 'the audio outputs play the clip audio through the shared clip player');
    assert(!outputs.includes('YouTubeOverlayPlayer state={youtubeState} slug={slug} timerVideo={runtime.timerVideo} forceMuted'), 'the audio page clip player is NOT force-muted — the clip sound lives here');
    assert(outputs.includes('RuntimeActionLayers runtime={runtime} project={project} live liveCardStates={cards.states}'), 'the audio outputs run the same runtime layers, unsilenced, for fired media and compositions');
    assert(outputs.includes('reportLivePadEnded'), 'the audio outputs own the pad-ended report');
    assert(outputs.includes('action: "pad-ended"'), 'the pad-ended report keeps its established shape');
    assert(outputs.includes('forceMuted={runtime.backgroundMuted}'), 'the background sound on the audio page still follows the dashboard background-mute');
    assert(outputs.includes('useRuntimeActions'), 'the audio outputs drive the runtime from the same dashboard event stream');
  }

  // 3. The published overlay is silent: no engines, every media
  // surface force-muted or silenced, visuals untouched.
  {
    const overlay = fs.readFileSync('app/published/[slug]/overlay/page.tsx', 'utf8');
    assert(!overlay.includes('SoundBoardEngine'), 'the overlay mounts no soundboard engine');
    assert(!overlay.includes('DjDeckEngine'), 'the overlay mounts no DJ deck engine');
    assert(!overlay.includes('reportPadEnded') && !overlay.includes('action: "pad-ended"'), 'the overlay sends no pad-ended report — it plays no pads');
    assert(overlay.includes('SoundBoardVisual') && overlay.includes('DjDeckVisual'), 'the overlay still renders the deck and sound board visuals');
    assert(overlay.includes('useLiveAudio'), 'the overlay still reads the shared audio state for its visuals');
    assert(overlay.includes('background playing forceMuted'), 'the overlay background video is force-muted');
    assert(overlay.includes('className="runtime-project-media" forceMuted'), 'the overlay layer media is force-muted');
    const yt = overlay.slice(overlay.indexOf('<YouTubeOverlayPlayer'), overlay.indexOf('<YouTubeOverlayPlayer') + 200);
    assert(yt.includes('forceMuted'), 'the overlay clip player is force-muted — the clip video plays, the sound does not');
    const layers = overlay.slice(overlay.indexOf('<RuntimeActionLayers'), overlay.indexOf('<RuntimeActionLayers') + 120);
    assert(layers.includes('silent'), 'the overlay runtime layers are silenced — fired media and compositions play muted');
    const player = fs.readFileSync('components/YouTubeOverlayPlayer.tsx', 'utf8');
    assert(player.includes('forceMuted'), 'the shared clip player supports force-mute for the silent overlay');
    assert(player.includes('if (monitor || forceMuted || !active || !ready) return;'), 'a force-muted player never unmutes on a gesture');
    const layersLib = fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8');
    assert(layersLib.includes('silent'), 'the runtime layers support a silent rendering');
    const composition = fs.readFileSync('components/CompositionPlayer.tsx', 'utf8');
    assert(composition.includes('silent'), 'the composition player supports a silent rendering');
  }

  // 4. The builder hands out the audio link next to the dashboard
  // and overlay links, and the link can never go dead: it is the
  // game's address plus /audio, with no key in it at all.
  {
    const builder = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
    assert(builder.includes('copyAudioLink'), 'the builder has a copy action for the audio link');
    assert(builder.includes('Copy audio URL'), 'the builder offers the audio link beside the overlay link');
    assert(builder.includes('Audio URL (every sound your game makes plays here)'), 'the builder shows the audio link in plain words');
    assert(builder.includes('projectUrl + "/audio"'), 'the audio link is the game address plus /audio');
    const audioLine = builder.slice(builder.indexOf('Audio URL (every sound'), builder.indexOf('Audio URL (every sound') + 220);
    assert(!audioLine.includes('key'), 'the audio link carries no key — nothing about it can rotate or go dead');
  }

  // 5. The subdomain router lets the audio address through: on a
  // published game's own subdomain, /audio must reach the audio
  // page — a path the router does not allow is served as a 404
  // (this is what broke the first live check of the audio link).
  {
    const proxy = fs.readFileSync('proxy.ts', 'utf8');
    assert(proxy.includes('path !== "/audio"'), 'the subdomain router allows the /audio path instead of 404ing it');
    assert(proxy.includes('`/published/${slug}${path === "/" ? "" : path}`'), 'the subdomain router maps /audio to the published audio page for that game');
  }

  console.log('PASS: every published game has an audio link beside its dashboard and overlay links; the audio page plays every sound through the shared players and owns the pad-ended report; the published overlay renders every visual and plays nothing.');
})().catch(e => { console.error(e); process.exitCode = 1; });
