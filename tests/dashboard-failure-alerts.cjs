const assert = require('node:assert/strict'), fs = require('node:fs'), load = require('./load.cjs');

// Dashboard-first failure alerts (Jessica, 2026-12-17 20:45 CST):
// failures alert the host on the DASHBOARD first — the host is
// working in the dashboard, not watching the overlay. And a failure
// must NOT be pushed to the overlay (2026-12-17 20:46 CST), because
// that does nothing to solve the problem: the overlay reverts to
// the animated background and the failure is surfaced ONLY on the
// dashboard, where the host can act on it.

const alerts = load('lib/live-alerts.ts');
const { drawFailureAlert, wheelMissingArtAlert, audioBlockedAlert, assetMissingAlert, youtubeFailureAlert, sequenceFailureAlert, alertForCardError, alertForControlError, mergeLiveAlerts, liveAlert, sameLiveAlert } = alerts;

// ---- The alert builders: what failed, which tool, what to do ----
{
  const a = drawFailureAlert('Trivia', 'the pool is empty');
  assert.equal(a.kind, 'draw');
  assert.match(a.message, /Trivia draw failed/);
  assert.match(a.message, /pool is empty/);
  assert.match(a.resolve, /animated background/);
  assert(!a.message.includes('$') && !a.resolve.includes('$'), 'no dollar signs in alert copy');
}
{
  const a = wheelMissingArtAlert('Game Wheel');
  assert.equal(a.kind, 'wheel');
  assert.match(a.message, /without its own disc artwork/);
  assert.match(a.resolve, /Generate the wheel/);
}
{
  const a = audioBlockedAlert('DJ Deck', 'autoplay blocked');
  assert.equal(a.kind, 'audio');
  assert.match(a.message, /not reaching the audience/);
  assert.match(a.resolve, /Press Play again on this dashboard/);
}
{
  const a = assetMissingAlert('Question Cards', 'yippee-frame.jpg');
  assert.equal(a.kind, 'asset');
  assert.match(a.message, /yippee-frame\.jpg could not be loaded/);
  assert.match(a.resolve, /Re-upload/);
}
{
  const a = youtubeFailureAlert('YouTube', 'This video cannot play on the overlay.');
  assert.equal(a.kind, 'youtube');
  assert.match(a.message, /cannot play/);
}
{
  const a = sequenceFailureAlert('Game Start', 'Trivia draw failed');
  assert.equal(a.kind, 'sequence');
  assert.match(a.message, /stopped partway/);
  assert.match(a.resolve, /Press the control again/);
}
assert.equal(liveAlert({ kind: 'nope', message: 'x', resolve: 'y' }), null, 'an unknown kind builds no alert');
assert.equal(liveAlert({ kind: 'draw', message: '  ', resolve: 'y' }), null, 'an empty message builds no alert');

// ---- Card-server errors classify into draw alerts ----
{
  assert.equal(alertForCardError('Question Cards', new Error('No unused questions remain. Start a new game explicitly to reset the question history.'))?.kind, 'draw');
  assert.match(alertForCardError('Pick Five', new Error('No unused cards remain in this pool. Start a new game to use them again.'))?.message || '', /no unused items remain/);
  assert.match(alertForCardError('Question Cards', new Error('No question could be drawn. Add questions to this card system first.'))?.message || '', /pool is empty/);
  assert.equal(alertForCardError('Question Cards', new Error('The active question changed. Refresh the card controls and try again.')), null, 'a version conflict is not a draw failure and alerts nothing');
  assert.equal(alertForCardError('Question Cards', new Error('This card system is not connected in the published project.')), null, 'a missing tool is not a draw failure and alerts nothing');
}

// ---- Live-route control errors classify into draw alerts ----
{
  assert.equal(alertForControlError('Trivia List', new Error('Add questions to Trivia List first.'))?.kind, 'draw');
  assert.match(alertForControlError('Game Wheel', new Error('Add choices before spinning or picking.'))?.message || '', /no choices to spin/);
  assert.match(alertForControlError('Plinko', new Error('Add prize slots to the Plinko board first.'))?.message || '', /no prize slots/);
  assert.equal(alertForControlError('Timer', new Error('Control is not in the published experience.')), null, 'an unrelated control error alerts nothing');
}

// ---- Merge: identical failures collapse, newest first, capped ----
{
  const first = drawFailureAlert('Trivia', 'the pool is empty');
  const again = { ...drawFailureAlert('Trivia', 'the pool is empty'), at: (first.at || 0) + 1000 };
  const other = { ...wheelMissingArtAlert('Game Wheel'), at: (first.at || 0) + 2000 };
  const merged = mergeLiveAlerts([first], [again, other]);
  assert.equal(merged.length, 2, 'the repeated draw is one alert, not a flood');
  assert.equal(merged[0].kind, 'wheel', 'newest alert leads');
  assert.ok(sameLiveAlert(first, again), 'same kind + tool + message is the same failure');
  assert.ok(!sameLiveAlert(first, other), 'different kinds are different failures');
  const flood = Array.from({ length: 30 }, (_, i) => drawFailureAlert('Tool ' + i, 'the pool is empty'));
  assert.equal(mergeLiveAlerts([], flood).length, 20, 'the banner caps at 20 alerts');
}

// ---- The server records draw failures and clears them on success ----
{
  const cardsRoute = fs.readFileSync('app/api/live/[slug]/cards/route.ts', 'utf8');
  assert(cardsRoute.includes('recordLiveAlert'), 'cards route records a draw-failure alert when changeCard throws');
  assert(cardsRoute.includes("clearLiveAlerts(live.db,live.project.id,'draw'"), 'cards route clears the tool draw alerts when a draw works');
  const liveRoute = fs.readFileSync('app/api/live/[slug]/route.ts', 'utf8');
  assert(liveRoute.includes('recordLiveAlert'), 'live route records dashboard alerts on failed draws and YouTube starts');
  assert(liveRoute.includes('wheelMissingArtAlert'), 'live route alerts when a wheel spins without its disc artwork');
  assert(liveRoute.includes("clearLiveAlerts(live.db,live.project.id)"), 'a reset clears every open alert for the show');
}

// ---- The alerts endpoint is host-only to read ----
{
  const route = fs.readFileSync('app/api/live/[slug]/alerts/route.ts', 'utf8');
  assert(route.includes('validLiveHost'), 'alerts GET requires the host key — the overlay never reads them');
  assert(route.includes('["audio", "asset", "draw", "wheel"]'), 'overlay reports are limited to the validated kinds');
  assert(route.includes('derivedYoutubeAlerts'), 'YouTube playback failures derive into dashboard alerts from the feedback stream');
  assert(!route.includes('youtube-feedback') || route.includes('derivedYoutubeAlerts'), 'YouTube alerts come from the feedback stream, not a second write');
}

// ---- The dashboard shows the banner; the overlay reports, never renders ----
{
  const dashboard = fs.readFileSync('app/published/[slug]/page.tsx', 'utf8');
  assert(dashboard.includes('LiveAlertsPanel'), 'the published dashboard renders the live-alert banner');
  assert(dashboard.includes('useLiveAlerts(slug,hostKey)'), 'the dashboard polls its host-only alert feed');
  assert(dashboard.includes('sequenceFailureAlert'), 'a sequence that stops partway alerts the host in the banner');
  const panel = fs.readFileSync('components/LiveAlertsPanel.tsx', 'utf8');
  assert(panel.includes('role="alert"'), 'the banner is a prominent alert region');
  assert(panel.includes('Dismiss'), 'the host can dismiss one alert at a time');
  assert(!panel.includes('Clear all'), 'there is no clear-all button on the alert banner');
  const overlay = fs.readFileSync('app/published/[slug]/overlay/page.tsx', 'utf8');
  assert(overlay.includes('reportOverlayFailure'), 'the overlay reports its failures to the dashboard feed');
  assert(!overlay.includes('LiveAlertsPanel') && !overlay.includes('useLiveAlerts('), 'the overlay never reads or renders the alert feed');
}

// ---- No failure UI renders on the overlay ----
{
  const overlayAsset = fs.readFileSync('components/OverlayAsset.tsx', 'utf8');
  assert(!overlayAsset.includes('>Enable audio'), 'OverlayAsset renders no Enable audio button on the overlay');
  assert(!overlayAsset.includes('role="alert"'), 'OverlayAsset renders no error text on the overlay');
  assert(overlayAsset.includes('onFailure'), 'OverlayAsset reports a failed asset to the dashboard instead');
  const deck = fs.readFileSync('components/DjDeckPlayer.tsx', 'utf8');
  assert(!deck.includes('>Enable audio<'), 'the DJ Deck engine renders no Enable audio button on the overlay');
  assert(deck.includes('onAudioBlocked'), 'the DJ Deck engine reports blocked audio to the dashboard instead');
  const board = fs.readFileSync('components/SoundBoardPlayer.tsx', 'utf8');
  assert(!board.includes('>Enable audio<'), 'the Sound Board engine renders no Enable audio button on the overlay');
  assert(board.includes('onAudioBlocked'), 'the Sound Board engine reports blocked audio to the dashboard instead');
  const layers = fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8');
  assert(!layers.includes('>Enable audio<'), 'the runtime layers render no Enable audio button on the overlay');
  assert(!layers.includes('Unable to play'), 'the runtime layers render no failure text on the overlay');
  const youtube = fs.readFileSync('components/YouTubeOverlayPlayer.tsx', 'utf8');
  assert(youtube.includes('error && monitor'), 'the YouTube error text renders only in the dashboard monitor, never on the audience overlay');
  const chance = fs.readFileSync('components/ChanceTools.tsx', 'utf8');
  assert(chance.includes("preview?<p role=\"alert\">Add entries in Workshop.</p>:null"), 'the wheel empty-entries hint shows only in previews, never on the live overlay');
  const panelCss = fs.readFileSync('components/dashboard-remote.css', 'utf8');
  assert(panelCss.includes('.dash-alerts'), 'the alert banner is styled prominent on the dashboard remote');
}

console.log('PASS: failures alert the host on the dashboard first and are never pushed to the overlay — draws, wheel disc, audio, assets, YouTube and sequences surface in the dashboard banner while the overlay stays on the animated background.');
