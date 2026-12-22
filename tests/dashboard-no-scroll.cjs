const assert = require('node:assert/strict');
const fs = require('node:fs');

// The dashboard's live controls as little remote-control boxes
// (Jessica, 2026-12-21 17:29–17:33 CST): condense the buttons
// into little boxed areas, each one looking like a little remote
// control — small, compact, remote-style buttons, not big
// full-page buttons. One box holds one control group and is
// clearly that group: the overlay controls in their box, the
// sound board in its box, the timer picker in its box, the
// scoreboard in its box — and the little display box that tells
// what the wheel drew stays too. Nothing is removed or dropped,
// only shrunk to fit. Top to bottom: the overlay controls box
// and the sound board box side by side on the top row; the timer
// picker directly below them; the scoreboard below that. Below
// all of that, the YouTube search and staging area stays where
// it is — scrolling to reach it is fine. The whole control block
// fits on one page at 1920x959 with no scrolling and no
// overlapping buttons: the keys are big enough to press and small
// enough to all fit. And the wiring is never touched — only
// sizes, spacing, padding, gaps, fonts, and which box goes where.

const review = fs.readFileSync('components/StageReview.tsx', 'utf8');
const published = fs.readFileSync('app/published/[slug]/page.tsx', 'utf8');
const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
const css = fs.readFileSync('components/dashboard-remote.css', 'utf8');
const picker = fs.readFileSync('components/TimerValuePicker.tsx', 'utf8');
const sound = fs.readFileSync('components/SoundBoardHostPanel.tsx', 'utf8');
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

// (a) The boxes: one box per control group, in Jessica's order —
// overlay controls box and sound board box side by side on the
// top row, timer picker below them, scoreboard below that.
assert(css.includes('.dash-remote .dash-control-box {'), 'the overlay controls ride in their own little box');
assert(ruleBody(css, '.dash-remote .dash-control-box {').includes('border: 1px solid'), 'the box wears the little remote shell: a border');
assert(ruleBody(css, '.dash-remote .dash-control-box {').includes('border-radius: 16px'), 'the box wears the little remote shell: rounded corners');
assert(ruleBody(css, '.dash-remote .dash-top-controls {').includes('display: grid'), 'the top zone is a grid of boxes');
assert(css.includes('@media (min-width: 1100px)'), 'the two top boxes sit side by side at a wide viewport');
const wide = css.slice(css.indexOf('@media (min-width: 1100px)'));
assert(wide.includes('grid-template-columns: 1.25fr 1fr'), 'the top row is two boxes: overlay controls, then sound board');
assert(ruleBody(wide, '.dash-remote .dash-top-controls > .dash-control-box {').includes('grid-column: 1'), 'the overlay controls box is the left box on the top row');
assert(ruleBody(wide, '.dash-remote .dash-top-controls > .card-host.sound-host {').includes('grid-column: 2'), 'the sound board box is the right box on the top row');
assert(ruleBody(wide, '.dash-remote .dash-top-controls > .timer-value-picker {').includes('grid-column: 1 / -1'), 'the timer picker sits below the top row, full width');
assert(ruleBody(wide, '.dash-remote .dash-top-controls > .card-host:not(.sound-host):not(.timer-value-picker) {').includes('grid-column: 1 / -1'), 'the scoreboard sits below the timer picker, full width');

// The staging dashboard wraps its overlay controls in the box,
// in order: box, show keys, clip key, box close, timer picker.
assert(reviewTop.includes('<div className="dash-control-box" aria-label="Overlay controls">'), 'the staging dashboard wraps its overlay controls in the box');
assert(reviewTop.indexOf('dash-control-box') < reviewTop.indexOf('dashboard-preview-buttons'), 'the staging box opens before the show keys');
assert(reviewTop.indexOf('dashboard-preview-buttons') < reviewTop.indexOf('<YouTubeLiveControls'), 'the staging show keys come before the clip key inside the box');
assert(reviewTop.indexOf('</div>', reviewTop.indexOf('<YouTubeLiveControls')) < reviewTop.indexOf('<TimerValuePicker'), 'the staging box closes before the timer picker');
assert(reviewTop.indexOf('<TimerValuePicker') < reviewTop.indexOf('dashboardTopExtras?.()'), 'the staging timer picker comes before the scoreboard and sound board');
assert(reviewTop.includes('dashboardTopExtras?.()'), 'the staging scoreboard and sound board still render in the top zone');
const stageTopExtras = page.slice(page.indexOf('dashboardTopExtras={()=><>'), page.indexOf(' dashboardExtras={()=><>', page.indexOf('dashboardTopExtras')));
assert(stageTopExtras.indexOf('GameInfoHostPanel') < stageTopExtras.indexOf('SoundBoardHostPanel'), 'the staging scoreboard comes before the sound board in the top extras');

// The published dashboard does the same, in the same order.
assert(publishedTop.includes('<div className="dash-control-box" aria-label="Overlay controls">'), 'the published dashboard wraps its overlay controls in the box');
assert(publishedTop.indexOf('dash-control-box') < publishedTop.indexOf('published-controls'), 'the published box opens before the show keys');
assert(publishedTop.indexOf('published-controls') < publishedTop.indexOf('<YouTubeLiveControls'), 'the published show keys come before the clip key inside the box');
assert(publishedTop.indexOf('</div>', publishedTop.indexOf('<YouTubeLiveControls')) < publishedTop.indexOf('<TimerValuePicker'), 'the published box closes before the timer picker');
assert(publishedTop.indexOf('<TimerValuePicker') < publishedTop.indexOf('GameInfoHostPanel'), 'the published timer picker comes before the scoreboard');
assert(publishedTop.indexOf('GameInfoHostPanel') < publishedTop.indexOf('SoundBoardHostPanel'), 'the published scoreboard comes before the sound board');

// Each box holds one control group: the panels already wear the
// card-host shell, and the overlay box wears the same shell.
assert(sound.includes('className="card-host sound-host"'), 'the sound board is its own boxed panel');
assert(info.includes('<section className="card-host" aria-label={`${tool.name} controls`}>'), 'the scoreboard is its own boxed panel');
assert(picker.includes('className="card-host timer-value-picker"'), 'the timer picker is its own boxed panel');

// (b) No overlap, and big enough to press: a key's grid cell may
// shrink below its content width, so a long label wraps instead
// of forcing its track wider and overlapping the next key.
assert(css.includes('minmax(110px, 1fr)'), 'the top show keys sit on a tight grid');
assert(ruleBody(css, '.dash-remote .dash-top-controls .dashboard-preview-buttons .sr-buttonwrap,').includes('min-width: 0'), 'the staging key wrap may shrink below its content width');
assert(ruleBody(css, '.dash-remote .dash-top-controls .published-controls > button {').includes('min-width: 0'), 'the published key may shrink below its content width — the page’s 120px floor is lifted here');
assert(ruleBody(css, '.dash-remote .dash-top-controls .dash-key-text {').includes('overflow-wrap: break-word'), 'a long key label wraps instead of pushing out');
assert(ruleBody(css, '.dash-remote .dash-top-controls .dashboard-preview-buttons .sr-buttonwrap > button,\n.dash-remote .dash-top-controls .published-controls > button {').includes('min-height: 30px'), 'the show keys stay big enough to press: 30px tall');
assert(ruleBody(css, '.dash-remote .dash-top-controls .sound-pads button {').includes('min-height: 30px'), 'the sound-board pads stay big enough to press: 30px tall');

// (c) The little display box that tells what the wheel drew
// stays: it is the status box, and it stays visible in the top
// control area on both dashboards — never removed, never
// sacrificed for the layout. On staging it sits below the reset
// row and above the control boxes; on published it renders
// unconditionally, never gated on the status being truthy.
assert(review.includes('className="dash-screen"'), 'the staging dashboard still renders the wheel-draw display box');
assert(review.indexOf('dash-screen') > review.indexOf('build-reset-row'), 'the staging display box sits below the reset row');
assert(review.indexOf('dash-screen') < review.indexOf('dash-top-controls'), 'the staging display box sits above the control boxes');
assert(published.split('<p role="status" className="dash-screen">{status}</p>').length - 1 === 1, 'the published dashboard still renders the wheel-draw display box, exactly once');
assert(published.indexOf('<p role="status" className="dash-screen"') < published.indexOf('dash-top-controls'), 'the published display box sits at the top of the remote, above the control boxes');
assert(published.indexOf('<p role="status" className="dash-screen"', published.indexOf('Private YouTube tool')) === -1, 'the published display box is no longer buried below the YouTube area');

// (d) The remote shows, it does not tell: the timer picker's
// setup paragraphs stay out of the live remote — only the live
// status line ("Timer set to 30 seconds.") and any error stay.
assert(css.includes('.dash-remote .dash-top-controls .timer-value-picker > p:not([aria-live]):not([role="alert"])'), 'the timer picker’s explainer paragraphs are hidden on the remote');
assert(ruleBody(css, '.dash-remote .dash-top-controls .timer-value-picker > p:not([aria-live]):not([role="alert"]) {').includes('display: none'), 'the explainer paragraphs do not take space on the remote');
assert(css.includes('.dash-remote .dash-top-controls .timer-value-picker > p[aria-live]'), 'the live status line still shows on the remote');
assert(picker.includes('padding: "4px 0"'), 'the timer picker’s own buttons are tightened too');

// (e) Nothing is removed and no wiring is touched: every control
// stays, every group stays, and every button still fires exactly
// as before — only smaller and in its box.
assert(reviewTop.includes('dashboard-preview-buttons sr-buttons'), 'the staging show keys are all still there');
assert(reviewTop.includes('<YouTubeLiveControls'), 'the staging clip key is still there');
assert(reviewTop.includes('<TimerValuePicker'), 'the staging timer picker is still there');
assert(publishedTop.includes('published-controls'), 'the published show keys are all still there');
assert(publishedTop.includes('<YouTubeLiveControls'), 'the published clip key is still there');
assert(publishedTop.includes('<TimerValuePicker'), 'the published timer picker is still there');
assert(publishedTop.includes('GameInfoHostPanel') && publishedTop.includes('SoundBoardHostPanel'), 'the published scoreboard and sound board are still there');
assert(review.includes('onTrigger(c)') && review.includes('buttonPointerDown'), 'the staging show keys still fire and still drag to reorder — only where they sit changed');
assert(published.includes('onClick={() => trigger(control)}'), 'the published show keys still fire — only where they sit changed');
assert(picker.includes('onTrigger(control)'), 'the timer picker still fires through the normal dashboard trigger');
assert(!reviewTop.includes('>Stop'), 'no Stop button in the staging top zone');
assert(!publishedTop.includes('>Stop'), 'no Stop button in the published top zone');

// (f) The YouTube search and staging area stays below, where
// scrolling to reach it is fine.
assert(review.indexOf('youtube-draft-testing') > review.indexOf('dash-top-controls'), 'the staging YouTube search/staging area is still below the control boxes');
assert(published.indexOf('Private YouTube tool') > published.indexOf('dash-top-controls'), 'the published YouTube search/staging area is still below the control boxes');
