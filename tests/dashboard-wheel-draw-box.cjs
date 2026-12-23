const assert = require('node:assert/strict');
const fs = require('node:fs');

// The little display box that tells what the wheel drew
// (Jessica, 2026-12-21 20:10 CST): PR #348 hid it — an empty
// screen was display:none, so the box vanished from the layout
// at baseline, before any spin. Jessica asked that it never be
// removed: it belongs below Reset Turn / Reset Game and above
// the control boxes, and it always stays in the layout, even
// when empty. This test pins the restore: the box is present on
// both dashboards, in that spot, and nothing hides it when it
// is empty.
//
// A restore, not a redesign: no wiring, handler, state logic or
// behavior is touched — the screen still shows the same
// feedback, fed the same way. Jessica moved the reset buttons
// back to the top (2026-12-22), so on the published dashboard
// the box now sits below them, in the same spot as staging.

const review = fs.readFileSync('components/StageReview.tsx', 'utf8');
const published = fs.readFileSync('app/published/[slug]/page.tsx', 'utf8');
const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
const css = fs.readFileSync('components/dashboard-remote.css', 'utf8');

// (a) The box is never hidden when empty: no rule removes an
// empty display screen from the layout, and no display:none
// touches the screen at all.
assert(!css.includes('.dash-screen:empty'), 'an empty display screen is never display:none');
assert(!/\.dash-screen[^{]*\{[^}]*display:\s*none/.test(css), 'no display:none hides the screen in any of its rules');
assert(css.includes('.dash-screen:not(:empty)'), 'a filled display screen still lights up, lit like an LCD');

// (b) Staging: the box sits below Reset Turn / Reset Game and
// above the control boxes — the spot Jessica described.
assert(review.includes('className="dash-screen"'), 'the staging dashboard renders the wheel-draw display box');
assert(review.indexOf('dash-screen') > review.indexOf('build-reset-row'), 'the staging display box sits below the reset row');
assert(review.indexOf('dash-screen') < review.indexOf('dash-top-controls'), 'the staging display box sits above the control boxes');
assert(review.indexOf('dash-screen') < review.indexOf('dashboard-canvas'), 'the staging display box sits above the dashboard canvas');
assert(review.includes('{sequenceError || feedback}'), 'the display box still shows the feedback — the wheel draw when there is one');
assert(page.includes('feedback={lastWheelDraw ?? eventLog[0]}'), 'the staging dashboard is still fed the last wheel draw for the display box');

// (c) Published: the box renders unconditionally — never gated
// on the status being truthy — and sits below the reset buttons
// (back at the top, Jessica 2026-12-22) and above the control
// boxes: the same spot as staging.
assert(published.includes('<p role="status" className="dash-screen">{status}</p>'), 'the published dashboard renders the wheel-draw display box');
assert(!published.includes('{status && <p role="status" className="dash-screen">'), 'the published display box is not gated on the status being truthy');
assert(published.split('<p role="status" className="dash-screen">{status}</p>').length - 1 === 1, 'the published display box renders exactly once');
assert(published.indexOf('dash-screen') < published.indexOf('dash-top-controls'), 'the published display box sits above the control boxes');
assert(published.indexOf('dash-screen') > published.indexOf('published-reset'), 'the published display box sits below the reset buttons, back at the top');
assert(published.includes('<div className="published-reset">'), 'the published reset buttons are still there, at the top');
