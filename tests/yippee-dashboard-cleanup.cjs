// Yippee dashboard cleanup (Jessica, 2026-12-20): the list/category
// panels sitting below the scoring feature are gone — the Movie Clip,
// TV Theme Songs, Name That Artist and Trivia draw panels — plus the
// "Show Clip Card" cycle button in the YouTube Clip Card staging area
// and the "Start new game" button in the WYR Draw area. The pools
// themselves stay: the lists, the pickers, the Trivia question pool
// and the draw actions are untouched — the wheel draws from them
// behind the scenes, without the pools visibly taking up dashboard
// space. The dashboard buttons stay: Clip Card, Trivia, and Reset
// game are untouched by this cleanup.
const fs = require('fs'), assert = require('node:assert/strict');
const read = (f) => fs.readFileSync(f, 'utf8');
const count = (src, re) => (src.match(re) || []).length;

// ---------- (1) No picker panel for a dashboard-only picker ----------
// The three clip-list panels (Movie Clip, TV Theme Songs, Name That
// Artist) each showed the whole pool — title, "N unused titles
// remain", a "Draw random title" button, a "Start new game" button
// and a manual list of all 100 titles — sitting below the scoring
// feature and taking up precious dashboard space. They were never
// meant to be there (Jessica, 2026-12-20 03:47–03:49 CST). No
// dashboard mounts a PickerHostPanel for a dashboard-only picker.
for (const f of ['app/project/[id]/page.tsx', 'app/published/[slug]/page.tsx']) {
  const src = read(f);
  assert(src.includes('t.type==="random-picker"&&t.config?.dashboardOnly!==true'), `${f} mounts no picker panel for a dashboard-only picker — the Movie Clip / TV Theme Songs / Name That Artist draw panels are gone`);
}
assert.equal(count(read('app/project/[id]/page.tsx'), /t\.type==="random-picker"&&t\.config\?\.dashboardOnly!==true/g), 2, 'the draft mounts no dashboard-only picker panel in either StageReview or BuildSpace extras');
assert.equal(count(read('app/published/[slug]/page.tsx'), /t\.type==="random-picker"&&t\.config\?\.dashboardOnly!==true/g), 1, 'the published dashboard mounts no dashboard-only picker panel');
// A normal (non-dashboard-only) picker still gets its panel.
assert(read('app/published/[slug]/page.tsx').includes('t.type==="random-picker"'), 'a normal picker still mounts its panel on the published dashboard');
console.log('PASS: no dashboard-only picker panel on any dashboard — the three clip-list draw panels are gone.');

// ---------- (2) No QuestionHostPanel for the Yippee Trivia card ----------
// The separate Trivia draw feature (Jessica, 2026-12-20 03:48 CST):
// the Trivia question-card panel — "N unused questions remain", the
// private question and answer, a Show Question button and a Start
// new game button — duplicated the Trivia dashboard button. The
// button itself (press 1 draw, press 2 answer, press 3 hide) MUST
// stay: it is the locked Trivia control, minted by the heal.
for (const f of ['app/project/[id]/page.tsx', 'app/published/[slug]/page.tsx']) {
  const src = read(f);
  assert(src.includes('!(project.id===YIPPEE_KI_YAY_PROJECT_ID&&t.type==="question-card")'), `${f} mounts no host panel for the Yippee Trivia question-card — the separate Trivia draw feature is gone`);
  assert(src.includes('t.type==="question-card"||t.type==="blank-card"'), `${f} still mounts host panels for blank cards and other projects' question cards`);
}
assert.equal(count(read('app/project/[id]/page.tsx'), /!\(project\.id===YIPPEE_KI_YAY_PROJECT_ID&&t\.type==="question-card"\)/g), 2, 'the draft excludes the Yippee Trivia panel in both StageReview and BuildSpace extras');
assert.equal(count(read('app/published/[slug]/page.tsx'), /!\(project\.id===YIPPEE_KI_YAY_PROJECT_ID&&t\.type==="question-card"\)/g), 1, 'the published dashboard excludes the Yippee Trivia panel');
assert(read('lib/sequence-repair.ts').includes("label: 'Trivia',"), 'the heal still mints the Trivia dashboard button (press 1 draw, press 2 answer, press 3 hide)');
console.log('PASS: no separate Trivia draw panel in Yippee — the Trivia dashboard button stays.');

// ---------- (3) No "Start new game" button in the WYR Draw area ----------
// Jessica, 2026-12-20 03:46 CST: the WYR Draw area is Draw/Remove
// plus the chooser — resetting the game lives on the dashboard's
// Reset game control, not in a draw panel. Every other picker keeps
// its own per-picker reset exactly as before.
const picker = read('components/PickerHostPanel.tsx');
assert(picker.includes('{!isWyrChooser&&<button type="button" disabled={busy} onClick={()=>setReset(true)}>Start new game</button>'), 'the WYR Draw area has no Start new game button');
assert(!picker.includes('}<button type="button" disabled={busy} onClick={()=>setReset(true)}>Start new game</button>'), 'the Start new game button is gated, not rendered unconditionally');
console.log('PASS: no Start new game button in the WYR Draw area — other pickers keep theirs.');

// ---------- (4) No "Show Clip Card" cycle button in the staging area ----------
// Jessica, 2026-12-20 03:45 CST: below the YouTube search, in the
// Clip Card staging area, an area said "Show Clip Card" — nobody
// could tell what it referred to. It was the panel's own cycle
// button, duplicating the dashboard Clip Card button exactly (same
// display → play → hide cycle, same commands). It is gone; the
// dashboard Clip Card button is the one way the staged card reaches
// the overlay. Staging itself ("Stage Clip Card") stays.
const panel = read('components/YouTubeClipCardPanel.tsx');
assert(!panel.includes('clipCardNextAction'), 'the Clip Card panel has no cycle-button logic left');
assert(!panel.includes('cycleLabel'), 'the Clip Card panel has no Show Clip Card / Play Clip / Hide Clip Card label left');
assert(!panel.includes('buttonId'), 'the Clip Card panel has no card-button element left');
assert(!panel.includes('YOUTUBE_CLIP_CARD_ID'), 'the Clip Card panel no longer references the card id for a cycle button');
assert(panel.includes('Stage Clip Card'), 'the Stage Clip Card button stays — staging still works');
assert(panel.includes('Clip Card button on the dashboard'), 'the panel points the host at the dashboard Clip Card button');
assert(read('lib/sequence-repair.ts').includes("CLIP_CARD_BUTTON_LABEL = 'Clip Card'"), 'the dashboard Clip Card button still exists');
console.log('PASS: no Show Clip Card cycle button in the staging area — the dashboard Clip Card button is the only way the staged card reaches the overlay.');

// ---------- (5) The pools stay; the draw actions stay ----------
// Jessica, 2026-12-20 03:49 CST: the pools are present pools the
// wheel spin draws from — they must not visibly take up space, but
// the data stays. Nothing below deletes pool data.
assert(read('lib/yippee-clip-lists.ts').includes('export const YIPPEE_MOVIE_TITLES'), 'the Movies pool stays in the game');
assert(read('lib/yippee-clip-lists.ts').includes('export const YIPPEE_TV_THEME_SONGS'), 'the TV Theme Songs pool stays in the game');
assert(read('lib/yippee-clip-lists.ts').includes('export const YIPPEE_NAME_THAT_ARTIST_SONGS'), 'the Name That Artist pool stays in the game');
assert(read('lib/sequence-repair.ts').includes('seedYippeeClipLists'), 'the heal still files the three lists and their pickers into the Yippee project');
assert(read('lib/question-cards.ts').includes("action==='draw-private'"), 'the private draw action stays — the wheel can still draw from the pools behind the scenes');
assert(read('lib/sequence-repair.ts').includes("name: 'Trivia', enabled: true"), 'the Trivia question-card and its pool stay in the game');
console.log('PASS: the pools stay — only the visible draw panels go.');
console.log('PASS: Yippee dashboard cleanup — draw panels, Show Clip Card button and WYR Start new game button are gone; pools and dashboard buttons stay.');
