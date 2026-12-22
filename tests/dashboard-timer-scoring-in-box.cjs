const assert = require('node:assert/strict');
const fs = require('node:fs');

// The timer buttons AND the scoring both ride in the overlay
// controls box (Jessica, 2026-12-21 20:06–20:08 CST): the
// timer-value picker goes in the box with the overlay controls,
// down at the bottom, under a label reading "Gamer Timer
// settings" — her exact words — and the scoring goes in the box
// too, because that works better; with the scoring buttons kept
// small there is room for both. The sound board stays in its
// own box beside the overlay-controls box, and the little
// display box that tells what the wheel drew stays exactly
// where it is, below Reset Turn / Reset Game and above the
// control boxes.
//
// Layout only, size and placement: no event handler, state
// logic, command or behavior is touched — the timer picker
// still fires through the normal dashboard trigger, the
// scoreboard still fires through its card command, and every
// button keeps its function. The buttons stay big enough to
// press: no show key or sound pad below 30px, no label below
// 11px, and the scoring buttons keep their PR #346 size —
// they are not shrunk to force the fit.

const review = fs.readFileSync('components/StageReview.tsx', 'utf8');
const published = fs.readFileSync('app/published/[slug]/page.tsx', 'utf8');
const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
const css = fs.readFileSync('components/dashboard-remote.css', 'utf8');
const picker = fs.readFileSync('components/TimerValuePicker.tsx', 'utf8');
const info = fs.readFileSync('components/GameInfoTools.tsx', 'utf8');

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

// (a) Staging: the scoreboard AND the timer picker both ride
// inside the overlay-controls box — show keys, clip key,
// scoreboard, then the timer picker at the very bottom under
// "Gamer Timer settings" — and the box closes after them, with
// the sound board outside it.
assert(reviewTop.includes('<div className="dash-control-box" aria-label="Overlay controls">'), 'the staging dashboard still wraps its overlay controls in the box');
assert(reviewTop.indexOf('dash-control-box') < reviewTop.indexOf('dashboard-preview-buttons'), 'the staging box opens before the show keys');
assert(reviewTop.indexOf('dashboard-preview-buttons') < reviewTop.indexOf('<YouTubeLiveControls'), 'the staging show keys come before the clip key inside the box');
assert(reviewTop.indexOf('<YouTubeLiveControls') < reviewTop.indexOf('dashboardScoreboard?.()'), 'the staging clip key comes before the scoreboard inside the box');
assert(reviewTop.indexOf('dashboardScoreboard?.()') < reviewTop.indexOf('Gamer Timer settings'), 'the staging scoreboard comes before the timer settings label inside the box');
assert(reviewTop.indexOf('Gamer Timer settings') < reviewTop.indexOf('<TimerValuePicker'), 'the staging timer settings label sits directly above the timer picker inside the box');
assert(reviewTop.includes('>Gamer Timer settings</div>'), 'the staging timer label reads exactly "Gamer Timer settings"');
assert(!reviewTop.includes('Game Timer settings'), 'the staging timer label is not "corrected" to "Game Timer settings" — her exact words stand');
assert(reviewTop.indexOf('</div>', reviewTop.indexOf('<TimerValuePicker')) < reviewTop.indexOf('dashboardTopExtras?.()'), 'the staging box closes after the timer picker, before the sound board outside it');
assert(reviewTop.includes('dashboardTopExtras?.()'), 'the staging sound board still renders in the top zone, outside the overlay-controls box');

// The staging page passes the scoreboard separately, so the
// review can seat it inside the box — and the top extras now
// carry only the sound board.
assert(page.includes('dashboardScoreboard={()=><>'), 'the staging page passes the scoreboard to the review separately');
const stageScoreboard = page.slice(page.indexOf('dashboardScoreboard={()=><>'), page.indexOf(' dashboardTopExtras=', page.indexOf('dashboardScoreboard')));
assert(stageScoreboard.includes('GameInfoHostPanel'), 'the staging scoreboard prop carries the scoring panel');
const stageTopExtras = page.slice(page.indexOf('dashboardTopExtras={()=><>'), page.indexOf(' dashboardExtras={()=><>', page.indexOf('dashboardTopExtras')));
assert(stageTopExtras.includes('SoundBoardHostPanel'), 'the staging top extras still carry the sound board');
assert(!stageTopExtras.includes('GameInfoHostPanel'), 'the staging top extras no longer carry the scoring panel — it rides in the box now');
assert(!stageTopExtras.includes('PickerHostPanel') && !stageTopExtras.includes('DjDeckHostPanel'), 'only the sound board stays in the top extras — pickers and the DJ deck stay below');

// (b) Published: the same, in the same order — show keys, clip
// key, scoreboard, then the timer picker at the very bottom
// under "Gamer Timer settings" — and the box closes after
// them, with the sound board outside it.
assert(publishedTop.includes('<div className="dash-control-box" aria-label="Overlay controls">'), 'the published dashboard still wraps its overlay controls in the box');
assert(publishedTop.indexOf('dash-control-box') < publishedTop.indexOf('published-controls'), 'the published box opens before the show keys');
assert(publishedTop.indexOf('published-controls') < publishedTop.indexOf('<YouTubeLiveControls'), 'the published show keys come before the clip key inside the box');
assert(publishedTop.indexOf('<YouTubeLiveControls') < publishedTop.indexOf('GameInfoHostPanel'), 'the published clip key comes before the scoreboard inside the box');
assert(publishedTop.indexOf('GameInfoHostPanel') < publishedTop.indexOf('Gamer Timer settings'), 'the published scoreboard comes before the timer settings label inside the box');
assert(publishedTop.indexOf('Gamer Timer settings') < publishedTop.indexOf('<TimerValuePicker'), 'the published timer settings label sits directly above the timer picker inside the box');
assert(publishedTop.includes('>Gamer Timer settings</div>'), 'the published timer label reads exactly "Gamer Timer settings"');
assert(!publishedTop.includes('Game Timer settings'), 'the published timer label is not "corrected" to "Game Timer settings" — her exact words stand');
assert(publishedTop.indexOf('</div>', publishedTop.indexOf('<TimerValuePicker')) < publishedTop.indexOf('SoundBoardHostPanel'), 'the published box closes after the timer picker, before the sound board outside it');
assert(publishedTop.includes('SoundBoardHostPanel'), 'the published sound board still renders in the top zone, outside the overlay-controls box');
assert(published.split('t.type==="sound-board"').length - 1 === 1, 'the published dashboard renders the sound board once — up top, not below');
assert(published.split('infoTypes.includes(t.type)').length - 1 === 1, 'the published dashboard renders the scoring panel once — in the box, not below');

// (c) The grid: the top row is still two boxes side by side —
// the overlay-controls box on the left, the sound board on
// the right. The timer picker and the scoreboard are no longer
// full-width rows below the top row — they ride inside the
// left box now, so those full-width grid rules are gone.
assert(css.includes('@media (min-width: 1100px)'), 'the two top boxes still sit side by side at a wide viewport');
const wide = css.slice(css.indexOf('@media (min-width: 1100px)'));
assert(wide.includes('grid-template-columns: 1.25fr 1fr'), 'the top row is still two boxes: overlay controls, then sound board');
assert(ruleBody(wide, '.dash-remote .dash-top-controls > .dash-control-box {').includes('grid-column: 1'), 'the overlay-controls box is still the left box on the top row');
assert(ruleBody(wide, '.dash-remote .dash-top-controls > .card-host.sound-host {').includes('grid-column: 2'), 'the sound board box is still the right box on the top row');
assert(!css.includes('.dash-remote .dash-top-controls > .timer-value-picker {'), 'the timer picker is no longer a full-width row below the top row — it rides inside the box');
assert(!css.includes('.dash-remote .dash-top-controls > .card-host:not(.sound-host):not(.timer-value-picker) {'), 'the scoreboard is no longer a full-width row below the top row — it rides inside the box');
assert(ruleBody(css, '.dash-remote .dash-control-box {').includes('border: 1px solid'), 'the overlay-controls box still wears the little remote shell: a border');
assert(ruleBody(css, '.dash-remote .dash-control-box {').includes('border-radius: 16px'), 'the overlay-controls box still wears the little remote shell: rounded corners');

// The panels nested inside the box still wear the tightened
// top-zone shell, and the timer picker's explainer paragraphs
// still take no space on the remote.
assert(ruleBody(css, '.dash-remote .dash-top-controls .card-host {').includes('padding: 6px 8px'), 'a panel nested in the box still wears the tightened shell');
assert(ruleBody(css, '.dash-remote .dash-top-controls .timer-value-picker > p:not([aria-live]):not([role="alert"]) {').includes('display: none'), 'the picker explainer paragraphs still take no space on the remote');
assert(css.includes('.dash-remote .dash-top-controls .timer-value-picker > p[aria-live]'), 'the live status line still shows on the remote');

// (d) The button floor — usability first (Jessica, 2026-12-21
// 19:07 CST): no button in the top zone goes below 30px tall
// for the show keys and sound pads, and no working label goes
// below 11px. The scoring buttons keep their PR #346 size
// exactly — they are not shrunk to force both into the box.
assert(ruleBody(css, '.dash-remote .dash-top-controls .dashboard-preview-buttons .sr-buttonwrap > button,\n.dash-remote .dash-top-controls .published-controls > button {').includes('min-height: 30px'), 'the show keys stay big enough to press: 30px tall');
assert(ruleBody(css, '.dash-remote .dash-top-controls .dashboard-preview-buttons .sr-buttonwrap > button,\n.dash-remote .dash-top-controls .published-controls > button {').includes('font-size: 11px'), 'the show key labels stay readable at 11px');
assert(ruleBody(css, '.dash-remote .dash-top-controls .sound-pads button {').includes('min-height: 30px'), 'the sound-board pads stay big enough to press: 30px tall');
assert(ruleBody(css, '.dash-remote .dash-top-controls .sound-pads button .pad-label {').includes('font-size: 11px'), 'the sound pad labels stay readable at 11px');
assert(ruleBody(css, '.dash-remote .dash-top-controls .card-host button {').includes('padding: 4px 7px'), 'the scoring buttons keep their PR #346 padding — not shrunk to force the fit');
assert(ruleBody(css, '.dash-remote .dash-top-controls .card-host button {').includes('font-size: 11px'), 'the scoring button labels keep their PR #346 size — not shrunk to force the fit');
assert(ruleBody(css, '.dash-remote .dash-top-controls .timer-value-picker button {').includes('font-size: 11px'), 'the timer picker buttons keep an 11px label');
assert(ruleBody(css, '.dash-remote .youtube-live-controls > button {').includes('font-size: 11px'), 'the clip Play/Pause key keeps an 11px label');

// (e) The wheel-draw display box is untouched: it still sits
// below Reset Turn / Reset Game and above the control boxes,
// and it always stays in the layout, even when empty.
assert(review.includes('className="dash-screen"'), 'the staging dashboard still renders the wheel-draw display box');
assert(review.indexOf('dash-screen') > review.indexOf('build-reset-row'), 'the staging display box still sits below the reset row');
assert(review.indexOf('dash-screen') < review.indexOf('dash-top-controls'), 'the staging display box still sits above the control boxes');
assert(!css.includes('.dash-screen:empty'), 'an empty display screen is never display:none');
assert(published.includes('<p role="status" className="dash-screen">{status}</p>'), 'the published dashboard still renders the wheel-draw display box');
assert(published.indexOf('dash-screen') < published.indexOf('dash-top-controls'), 'the published display box still sits above the control boxes');

// (f) Nothing is removed and no wiring is touched: every
// control stays, every group stays, and every button still
// fires exactly as before — only where it sits changed.
assert(reviewTop.includes('dashboard-preview-buttons sr-buttons'), 'the staging show keys are all still there');
assert(reviewTop.includes('<YouTubeLiveControls'), 'the staging clip key is still there');
assert(reviewTop.includes('<TimerValuePicker'), 'the staging timer picker is still there');
assert(reviewTop.includes('dashboardScoreboard?.()'), 'the staging scoreboard is still there, in the box');
assert(publishedTop.includes('published-controls'), 'the published show keys are all still there');
assert(publishedTop.includes('<YouTubeLiveControls'), 'the published clip key is still there');
assert(publishedTop.includes('<TimerValuePicker'), 'the published timer picker is still there');
assert(publishedTop.includes('GameInfoHostPanel') && publishedTop.includes('SoundBoardHostPanel'), 'the published scoreboard and sound board are still there');
assert(review.includes('onTrigger(c)') && review.includes('buttonPointerDown'), 'the staging show keys still fire and still drag to reorder — only where they sit changed');
assert(published.includes('onClick={() => trigger(control)}'), 'the published show keys still fire — only where they sit changed');
assert(picker.includes('onTrigger(control)'), 'the timer picker still fires through the normal dashboard trigger');
assert(info.includes('onCommand(tool.id,action,text)'), 'the scoreboard still fires through its card command');
assert(!reviewTop.includes('>Stop'), 'no Stop button in the staging top zone');
assert(!publishedTop.includes('>Stop'), 'no Stop button in the published top zone');
assert(review.indexOf('youtube-draft-testing') > review.indexOf('dash-top-controls'), 'the staging YouTube search/staging area is still below the control boxes');
assert(published.indexOf('Private YouTube tool') > published.indexOf('dash-top-controls'), 'the published YouTube search/staging area is still below the control boxes');
