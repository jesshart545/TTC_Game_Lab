const assert = require('node:assert/strict');
const fs = require('node:fs');

// The dashboard's live controls at the top (Jessica, 2026-12-21
// 13:23 CST): the buttons that control anything happening while a
// card is up sit at the top of the dashboard with the other
// overlay keys, and everything the host needs directly at hand —
// including the sound board and the scoring — sits there too, so
// he never scrolls mid-game to reach them. The keys are smaller
// and tighter, so the whole zone fits on screen. The YouTube
// search and staging area stays below, where scrolling is fine.
//
// The clip control up top is ONE key, Play/Pause (Jessica,
// 2026-12-21 13:25 CST): there is never a Stop & Hide key — the
// Clip Card button already hides the card. And the Play/Pause key
// is ONLY the clip video: it never touches the timer, and the
// timer starting or stopping never plays or pauses the clip — the
// two are completely separate (Jessica, 2026-12-21 13:28 CST).

const review = fs.readFileSync('components/StageReview.tsx', 'utf8');
const published = fs.readFileSync('app/published/[slug]/page.tsx', 'utf8');
const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
const yt = fs.readFileSync('components/YouTubeHostPanel.tsx', 'utf8');
const css = fs.readFileSync('components/dashboard-remote.css', 'utf8');
const buildSpace = fs.readFileSync('components/BuildSpace.tsx', 'utf8');

const strip = yt.slice(yt.indexOf('export function YouTubeLiveControls'), yt.indexOf('export default function YouTubeHostPanel'));
assert(strip.length > 100, 'the Play/Pause strip is a real exported component in YouTubeHostPanel.tsx');

// (a) The clip control up top is ONLY a Play/Pause toggle.
assert(yt.includes('export function YouTubeLiveControls'), 'the clip Play/Pause key is exported for both dashboards');
assert(strip.includes('▶ Play') && strip.includes('⏸ Pause'), 'the top key toggles between Play and Pause');
assert(!strip.includes('Stop & hide') && !strip.includes('>Stop<'), 'the top key has no Stop & Hide button (it only reads the stopped state to disable itself)');
assert(strip.includes('paused ? "resume" : "pause"'), 'the key sends only resume (to play) or pause');
assert(!/timer/i.test(strip), 'the clip key never mentions the timer — it controls only the clip video');
assert(!strip.includes('timer.toggle') && !strip.includes('timerAction'), 'the clip key never fires a timer action');
assert(!strip.includes('"stage"') && !strip.includes('"display"') && !strip.includes('"hide"'), 'the key never stages, displays or hides — it only pauses and resumes the playing clip');

// The top zone renders the key on both dashboards, before the
// YouTube search/staging area below.
const reviewTop = review.slice(review.indexOf('dash-top-controls'), review.indexOf('youtube-draft-testing'));
assert(reviewTop.includes('<YouTubeLiveControls'), 'the staging dashboard renders the clip key in the top zone');
assert(review.indexOf('<YouTubeLiveControls') < review.indexOf('youtube-draft-testing'), 'the staging clip key sits above the YouTube search/staging area');
const publishedTop = published.slice(published.indexOf('dash-top-controls'), published.indexOf('Private YouTube tool'));
assert(publishedTop.includes('<YouTubeLiveControls'), 'the published dashboard renders the clip key in the top zone');
assert(published.indexOf('<YouTubeLiveControls') < published.indexOf('Private YouTube tool'), 'the published clip key sits above the YouTube search/staging area');
assert(review.split('<YouTubeLiveControls').length - 1 === 1, 'the staging dashboard has exactly one clip key');
assert(published.split('<YouTubeLiveControls').length - 1 === 1, 'the published dashboard has exactly one clip key');

// (b) Sound board and scoring sit in the top zone, no scrolling.
assert(reviewTop.includes('dashboardTopExtras?.()'), 'the staging dashboard renders its top extras inside the top zone');
assert(page.includes('dashboardTopExtras={()=><>'), 'the staging page passes top extras to the review');
const stageTopExtras = page.slice(page.indexOf('dashboardTopExtras={()=><>'), page.indexOf(' dashboardExtras={()=><>', page.indexOf('dashboardTopExtras')));
assert(stageTopExtras.includes('SoundBoardHostPanel'), 'the sound board is a top extra on the staging dashboard');
assert(!stageTopExtras.includes('GameInfoHostPanel'), 'the scoring panel is no longer a top extra — it rides in the overlay-controls box now');
assert(!stageTopExtras.includes('PickerHostPanel') && !stageTopExtras.includes('DjDeckHostPanel'), 'only the sound board stays in the top extras — pickers and the DJ deck stay below');
assert(page.includes('dashboardScoreboard={()=><>'), 'the staging page passes the scoring panel separately so it can ride in the box');
const stageScoreboard = page.slice(page.indexOf('dashboardScoreboard={()=><>'), page.indexOf(' dashboardTopExtras=', page.indexOf('dashboardScoreboard')));
assert(stageScoreboard.includes('GameInfoHostPanel'), 'the scoring panel is passed through the scoreboard prop');
assert(publishedTop.includes('SoundBoardHostPanel'), 'the sound board sits in the published top zone');
assert(publishedTop.includes('GameInfoHostPanel'), 'the scoring panel sits in the published top zone');
assert(published.split('t.type==="sound-board"').length - 1 === 1, 'the published dashboard renders the sound board once — up top, not below');
assert(published.split('infoTypes.includes(t.type)').length - 1 === 1, 'the published dashboard renders the scoring panel once — up top, not below');

// The keys and panels up top are smaller and tighter.
assert(css.includes('.dash-remote .dash-top-controls .dashboard-preview-buttons') && css.includes('minmax(110px, 1fr)'), 'the top show keys use a tighter grid than the old 132px one');
assert(css.includes('min-height: 30px'), 'the top show keys are shorter than the old 48px keys');
assert(css.includes('.dash-remote .dash-top-controls .sound-pads') && css.includes('minmax(76px, 1fr)'), 'the top sound-board pads use a denser grid');
assert(css.includes('.dash-remote .dash-top-controls .game-info-row'), 'the top score rows are tightened');
assert(css.includes('.dash-remote .youtube-live-controls'), 'the clip key carries its own compact styling');

// (c) The YouTube search and staging area stays below, untouched.
assert(review.includes('<div className="youtube-draft-testing">') && review.slice(review.indexOf('youtube-draft-testing')).includes('<YouTubeHostPanel'), 'the staging YouTube search/staging panel still sits below the top zone');
assert(published.includes('<section className="dash-remote-module"><h2>Private YouTube tool</h2>'), 'the published YouTube search/staging module still sits below the top zone');
assert(published.slice(published.indexOf('Private YouTube tool')).includes('<YouTubeHostPanel'), 'the published module still renders the full YouTube panel');
assert(buildSpace.includes('<YouTubeHostPanel'), 'the builder search preview is untouched');

// (d) No Stop & Hide key anywhere on the Yippee dashboard.
assert(!reviewTop.includes('>Stop'), 'no Stop button in the staging top zone');
assert(!publishedTop.includes('>Stop'), 'no Stop button in the published top zone');
assert(yt.includes('{!hideLiveControls && <><button type="button" disabled={busy || !active} onClick={()=>void command("pause")}>Pause</button><button type="button" disabled={busy || !active} onClick={()=>void command("resume")}>Resume</button><button type="button" disabled={busy || !active} onClick={()=>void command("stop")}>Stop & hide</button></>}'), 'the panel hides its Pause/Resume/Stop & hide row when the top key is showing');
assert(review.includes('hideLiveControls={project.id === YIPPEE_KI_YAY_PROJECT_ID}'), 'the staging dashboard hides the panel row on Yippee, whose Clip Card button hides the card');
assert(published.includes('hideLiveControls={project.id === YIPPEE_KI_YAY_PROJECT_ID}'), 'the published dashboard hides the panel row on Yippee too');
assert(!review.includes('hideLiveControls={true}') && !published.includes('hideLiveControls={true}'), 'other projects keep their panel row — only Yippee hides it, because only Yippee hides with the Clip Card button');

// (e) The timer stays separate and untouched: its picker still
// sits in the top zone, its button still in the show keys, and
// nothing about the timer changed hands with the clip key.
assert(reviewTop.includes('<TimerValuePicker'), 'the staging timer-value picker still sits in the top zone');
assert(publishedTop.includes('<TimerValuePicker'), 'the published timer-value picker still sits in the top zone');
assert(review.includes('onTrigger={onTrigger} target={timerTarget}') || review.includes('<TimerValuePicker key={timerTool.id} project={project} tool={timerTool} onTrigger={onTrigger}'), 'the staging picker still fires through the normal dashboard trigger');
assert(review.includes('buttonPointerDown') && review.includes('onTrigger(c)'), 'the staging show keys still drag to reorder and still fire — only where they sit changed');
assert(published.includes('onClick={() => trigger(control)}'), 'the published show keys still fire — only where they sit changed');
