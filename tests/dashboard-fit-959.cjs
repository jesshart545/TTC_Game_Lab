const assert = require('node:assert/strict');
const fs = require('node:fs');

// The dashboard's live controls fit at 1920x959 with NO scrolling
// (Jessica, 2026-12-21 17:29–17:33 CST): every control the host
// needs — overlay controls box, sound board box, timer picker,
// scoreboard, wheel-draw display box — sits on one page, and
// only the YouTube search and staging area lives below the fold.
// PR #346 built the little remote-control boxes, but its 925px
// height math was optimistic: live, the timer picker sat at the
// very bottom edge with its status line cut off, and the
// scoreboard was below the fold. This pass tightens every gap,
// shell and key a little more — roughly 50–100px of vertical
// savings. (Jessica, 2026-12-22): the sound board box is cut
// down to end right below its pads, and the timer picker sits
// in the right column below the sound board, in the space that
// was empty inside the stretched sound board box — so the timer
// clears the fold instead of sitting at the bottom of the
// taller left box below it.
//
// Usability comes first (Jessica, 2026-12-21 19:07 CST — a hard
// stop): the buttons must NOT become too small to press or work
// with. So the shrink stops at a floor — no button goes below
// 30px tall for the show keys and sound pads, no working label
// goes below 11px, and the most-pressed panel buttons (the
// scoreboard's Add/Remove strike and immunity keys) keep their
// PR #346 size exactly. If the fit cannot be had without going
// below that floor, the fit is not done — the buttons stay
// usable and the layout stays as it is.
//
// Sizes only, no wiring: no event handler, state logic, command
// or behavior is touched — only padding, gaps, margins and fonts.

const review = fs.readFileSync('components/StageReview.tsx', 'utf8');
const published = fs.readFileSync('app/published/[slug]/page.tsx', 'utf8');
const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
const css = fs.readFileSync('components/dashboard-remote.css', 'utf8');
const stageCss = fs.readFileSync('components/stage-review.css', 'utf8');
const picker = fs.readFileSync('components/TimerValuePicker.tsx', 'utf8');

const reviewTop = review.slice(review.indexOf('dash-top-controls'), review.indexOf('youtube-draft-testing'));
const publishedTop = published.slice(published.indexOf('dash-top-controls'), published.indexOf('Private YouTube tool'));

// The body of a CSS rule: the text from a selector to its closing
// brace, so an assertion can pin what that one rule actually sets.
function ruleBody(source, selector) {
  const at = source.indexOf(selector);
  assert(at !== -1, `CSS is missing the rule for ${selector}`);
  const end = source.indexOf('}', at);
  assert(end !== -1, `CSS rule for ${selector} never closes`);
  return source.slice(at, end);
}

// (a) The fit: the remote's own chrome is tightened, the empty
// display screen costs no space, and every box in the top zone
// is a little shorter — so the whole control block clears the
// fold at 1920x959.
assert(ruleBody(css, '.dash-remote,\n.published-dashboard section.dash-remote {').includes('padding: 8px'), 'the remote body padding is tightened to 8px');
assert(ruleBody(css, '.dash-remote,\n.published-dashboard section.dash-remote {').includes('gap: 6px'), 'the remote zone gap is tightened to 6px');
assert(ruleBody(css, '.dash-remote-top {').includes('padding: 2px 6px 6px'), 'the remote top strip bottom padding is tightened to 6px');
assert(!css.includes('.dash-screen:empty'), 'an empty display screen is never display:none — the box stays in the layout');
assert(ruleBody(css, '.dash-screen:not(:empty) {').includes('padding: 9px 13px'), 'a filled display screen still shows, lit like an LCD');
assert(ruleBody(css, '.dash-remote .build-reset-row > button,\n.dash-remote .published-reset > button {').includes('padding: 5px 12px'), 'the reset keys are tightened to 5px padding');
assert(ruleBody(css, '.dash-remote .dash-top-controls {').includes('gap: 4px'), 'the top zone gap is tightened to 4px');
assert(ruleBody(css, '.dash-remote .dash-control-box {').includes('padding: 6px 8px'), 'the overlay controls box shell is tightened to 6px padding');
assert(ruleBody(css, '.dash-remote .dash-control-box {').includes('gap: 4px'), 'the overlay controls box gaps are tightened to 4px');
assert(ruleBody(css, '.dash-remote .dash-top-controls .card-host {').includes('padding: 6px 8px'), 'the panel shells in the top zone are tightened to 6px padding');
assert(ruleBody(css, '.dash-remote .dash-top-controls .card-host h3 {').includes('margin: 0 0 4px'), 'the panel headings sit tighter at 4px below');
assert(ruleBody(css, '.dash-remote .dash-top-controls .game-info-row {').includes('padding: 2px 0'), 'the scoreboard rows are tightened to 2px padding');
assert(ruleBody(css, '.dash-remote .dash-top-controls .sound-pads {').includes('margin-top: 3px'), 'the sound pads sit tighter under the volume row');
assert(ruleBody(css, '.dash-remote .dash-top-controls .sound-volume {').includes('margin-top: 2px'), 'the volume row sits tighter under the heading');

// The chrome above the remote on staging is tightened too —
// the fit is measured from the top of the viewport, and the
// toggle and review head sit above the remote.
assert(ruleBody(stageCss, '.sr-review-toggle button {').includes('padding: 7px 20px'), 'the Dashboard/Overlay toggle is tightened to 7px padding');
assert(ruleBody(stageCss, '.stage-review-spot {').includes('gap: 10px'), 'the review spot gap is tightened to 10px');
assert(ruleBody(stageCss, '.sr-review-head {').includes('margin-bottom: 6px'), 'the review head sits tighter at 6px below');
assert(ruleBody(stageCss, '.sr-review-head h3 {').includes('font-size: 17px'), 'the review head is tightened to 17px');

// The order is unchanged: the boxes and the display box sit in
// Jessica's order — display box below the reset row and above
// the control boxes, overlay controls and right column side by
// side on the top row, the scoreboard inside the overlay
// controls box, and the timer picker in the right column below
// the sound board, in the space that was empty.
assert(review.indexOf('dash-screen') > review.indexOf('build-reset-row'), 'the staging display box sits below the reset row');
assert(review.indexOf('dash-screen') < review.indexOf('dash-top-controls'), 'the staging display box still sits above the control boxes');
assert(review.indexOf('dash-control-box') < review.indexOf('<TimerValuePicker'), 'the staging overlay controls box still comes before the timer picker');
assert(review.indexOf('dashboardScoreboard?.()') < review.indexOf('<TimerValuePicker'), 'the staging scoreboard still comes before the timer picker');
assert(review.indexOf('dashboardTopExtras?.()') < review.indexOf('<TimerValuePicker'), 'the staging sound board still comes before the timer picker in the right column');
assert(review.indexOf('dash-right-column') < review.indexOf('<TimerValuePicker'), 'the staging timer picker sits inside the right column');
assert(published.indexOf('dash-screen') < published.indexOf('dash-top-controls'), 'the published display box still sits above the control boxes');
assert(publishedTop.indexOf('GameInfoHostPanel') < publishedTop.indexOf('<TimerValuePicker'), 'the published scoreboard still comes before the timer picker');
assert(publishedTop.indexOf('SoundBoardHostPanel') < publishedTop.indexOf('<TimerValuePicker'), 'the published sound board still comes before the timer picker in the right column');

// (b) No overlap: a key's grid cell may shrink below its
// content width, so a long label wraps instead of forcing its
// track wider and overlapping the next key.
assert(ruleBody(css, '.dash-remote .dash-top-controls .dashboard-preview-buttons .sr-buttonwrap,').includes('min-width: 0'), 'the staging key wrap may still shrink below its content width');
assert(ruleBody(css, '.dash-remote .dash-top-controls .published-controls > button {').includes('min-width: 0'), 'the published key may still shrink below its content width');
assert(ruleBody(css, '.dash-remote .dash-top-controls .dash-key-text {').includes('overflow-wrap: break-word'), 'a long key label still wraps instead of pushing out');
assert(css.includes('minmax(110px, 1fr)'), 'the top show keys still sit on a tight grid');
assert(ruleBody(css, '.dash-remote .dash-top-controls .card-host {').includes('min-width: 0'), 'a panel in the top zone still may not force its box wider');

// (c) The timer picker is fully visible — nothing cut off: it
// sits in the right column below the sound board, in the space
// that was empty, and its stack is tightened top to bottom, so
// the live status line ("Timer set to 30 seconds.") clears the
// fold instead of sitting on the viewport's bottom edge.
assert(picker.includes('marginBottom: 4'), 'the timer location toggle sits tighter at 4px below');
assert(picker.includes('padding: "4px 0"'), 'the timer toggle and value buttons are tightened to 4px padding');
assert(ruleBody(css, '.dash-remote .dash-top-controls .timer-value-picker > p[aria-live] {').includes('margin: 1px 0 0'), 'the live status line sits tighter at 1px above');
assert(ruleBody(css, '.dash-remote .dash-top-controls .card-host h3 {').includes('font-size: 12px'), 'the picker heading is tightened to 12px');
assert(ruleBody(css, '.dash-remote .dash-top-controls .timer-value-picker > p:not([aria-live]):not([role="alert"]) {').includes('display: none'), 'the picker explainer paragraphs still take no space on the remote');
assert(picker.includes('onTrigger(control)'), 'the timer picker still fires through the normal dashboard trigger');

// (d) The button floor — usability first (Jessica, 2026-12-21
// 19:07 CST): no button in the top zone goes below 30px tall
// for the show keys and sound pads, and no working label goes
// below 11px. The most-pressed panel buttons keep their PR #346
// size exactly — they are not shrunk for the fit.
assert(ruleBody(css, '.dash-remote .dash-top-controls .dashboard-preview-buttons .sr-buttonwrap > button,\n.dash-remote .dash-top-controls .published-controls > button {').includes('min-height: 30px'), 'the show keys stay big enough to press: 30px tall');
assert(ruleBody(css, '.dash-remote .dash-top-controls .dashboard-preview-buttons .sr-buttonwrap > button,\n.dash-remote .dash-top-controls .published-controls > button {').includes('font-size: 11px'), 'the show key labels stay readable at 11px');
assert(ruleBody(css, '.dash-remote .dash-top-controls .sound-pads button {').includes('min-height: 30px'), 'the sound-board pads stay big enough to press: 30px tall');
assert(ruleBody(css, '.dash-remote .dash-top-controls .sound-pads button .pad-label {').includes('font-size: 11px'), 'the sound pad labels stay readable at 11px');
assert(ruleBody(css, '.dash-remote .dash-top-controls .card-host button {').includes('padding: 4px 7px'), 'the panel buttons keep their PR #346 padding — not shrunk for the fit');
assert(ruleBody(css, '.dash-remote .dash-top-controls .card-host button {').includes('font-size: 11px'), 'the panel button labels keep their PR #346 size — not shrunk for the fit');
assert(ruleBody(css, '.dash-remote .dash-top-controls .timer-value-picker button {').includes('font-size: 11px'), 'the timer picker buttons keep an 11px label');
assert(ruleBody(css, '.dash-remote .youtube-live-controls > button {').includes('font-size: 11px'), 'the clip Play/Pause key keeps an 11px label');
assert(ruleBody(css, '.dash-remote .build-reset-row > button,\n.dash-remote .published-reset > button {').includes('font-size: 11px'), 'the reset keys keep an 11px label');

// (e) The wheel-draw display box still shows what the wheel
// drew: the staging dashboard passes the last wheel draw as
// the screen's feedback, and the screen renders it — always in
// the layout, empty at baseline, filled the moment a spin draws,
// below the reset row and above the control boxes, where the
// host can see it. The published dashboard renders its screen
// unconditionally too — never gated on the status being truthy.
assert(review.includes('className="dash-screen"'), 'the staging dashboard still renders the wheel-draw display box');
assert(review.includes('{sequenceError || feedback}'), 'the display box still shows the feedback — the wheel draw when there is one');
assert(page.includes('feedback={lastWheelDraw ?? eventLog[0]}'), 'the staging dashboard is still fed the last wheel draw for the display box');
assert(published.includes('<p role="status" className="dash-screen">{status}</p>'), 'the published dashboard still renders the wheel-draw display box');
assert(!published.includes('{status && <p role="status" className="dash-screen">'), 'the published display box is no longer gated on the status being truthy');
assert(published.indexOf('<p role="status" className="dash-screen"', published.indexOf('Private YouTube tool')) === -1, 'the published display box is still not buried below the YouTube area');

// (f) Nothing is removed and no wiring is touched: every
// control stays, every group stays, and every button still
// fires exactly as before — only smaller and tighter.
assert(reviewTop.includes('dashboard-preview-buttons sr-buttons'), 'the staging show keys are all still there');
assert(reviewTop.includes('<YouTubeLiveControls'), 'the staging clip key is still there');
assert(reviewTop.includes('<TimerValuePicker'), 'the staging timer picker is still there');
assert(reviewTop.includes('dashboardScoreboard?.()'), 'the staging scoreboard is still there, in the box');
assert(reviewTop.includes('dashboardTopExtras?.()'), 'the staging sound board is still there, outside the box');
assert(publishedTop.includes('published-controls'), 'the published show keys are all still there');
assert(publishedTop.includes('<YouTubeLiveControls'), 'the published clip key is still there');
assert(publishedTop.includes('<TimerValuePicker'), 'the published timer picker is still there');
assert(publishedTop.includes('GameInfoHostPanel') && publishedTop.includes('SoundBoardHostPanel'), 'the published scoreboard and sound board are still there');
assert(review.includes('onTrigger(c)') && review.includes('buttonPointerDown'), 'the staging show keys still fire and still drag to reorder — only where they sit changed');
assert(published.includes('onClick={() => trigger(control)}'), 'the published show keys still fire — only where they sit changed');
assert(!reviewTop.includes('>Stop'), 'no Stop button in the staging top zone');
assert(!publishedTop.includes('>Stop'), 'no Stop button in the published top zone');
assert(review.indexOf('youtube-draft-testing') > review.indexOf('dash-top-controls'), 'the staging YouTube search/staging area is still below the control boxes');
assert(published.indexOf('Private YouTube tool') > published.indexOf('dash-top-controls'), 'the published YouTube search/staging area is still below the control boxes');
