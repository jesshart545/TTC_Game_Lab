const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');

const { GAME_TEMPLATES, getGameTemplate } = load('lib/game-templates.ts');
const { GAME_NIGHT_TEMPLATES } = load('lib/game-night-templates.ts');

// Distinct pictures per template (Jessica, 2026-12-12): every template
// shows its own picture of what it actually is — never one shared
// generic image for everything. The pictures are generated key art
// under public/redesign/, one per template, wired through the
// template data so every surface (create flow, TemplateBrowser)
// shows the same picture for the same template.
const all = [
  ...GAME_TEMPLATES.map(t => ({ id: t.id, image: t.image })),
  ...GAME_NIGHT_TEMPLATES.map(t => ({ id: t.id, image: t.image })),
];
assert.equal(all.length, 14, 'seven game templates plus seven game-night templates');
const images = all.map(t => t.image);
assert.equal(new Set(images).size, images.length, 'no two templates share a picture');
for (const template of all) {
  assert(template.image && template.image.startsWith('/redesign/template-'),
    `${template.id} has its own template picture, not a kind image`);
  const file = 'public' + template.image;
  assert(fs.existsSync(file), `${template.id} picture exists on disk: ${file}`);
  assert(fs.statSync(file).size > 10000, `${template.id} picture is real art, not a placeholder`);
}
console.log('PASS: all 14 templates have distinct pictures on disk.');

// Animated pictures (Jessica, 2026-12-12): NOT every picture has to be
// animated — exactly two are, and the motion in them must be plainly
// visible, things actually moving (tiles flipping open to reveal the
// Candyland kingdom, buzzers lighting in sequence, confetti falling),
// the way the Candyland scene in the commercial brings the board game
// to life — never a subtle shimmer. The other twelve stay still.
// The two animated ones are Trivia Night (buzzers + confetti) and
// Picture Reveal (tiles flipping open onto the candy kingdom). Each
// picture still depicts its own game — verified by looking at them.
// Animated WebP carries ANMF frame chunks and an ANIM chunk whose loop
// count is 0 (infinite); a still WebP has neither.
function webpAnimation(file) {
  const buf = fs.readFileSync(file);
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF', `${file} is a WebP (RIFF)`);
  assert.equal(buf.toString('ascii', 8, 12), 'WEBP', `${file} is a WebP (WEBP)`);
  let frames = 0;
  let loop = null;
  let off = 12;
  while (off + 8 <= buf.length) {
    const fourcc = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (fourcc === 'ANMF') frames += 1;
    if (fourcc === 'ANIM') loop = buf.readUInt16LE(off + 8 + 4);
    off += 8 + size + (size % 2);
  }
  return { frames, loop };
}
const ANIMATED_IMAGES = [
  '/redesign/template-trivia-night.webp',
  '/redesign/template-picture-reveal.webp',
];
const animatedFound = [];
for (const template of all) {
  const info = webpAnimation('public' + template.image);
  if (ANIMATED_IMAGES.includes(template.image)) {
    animatedFound.push(template.image);
    assert(info.frames >= 10,
      `${template.id} animated picture has at least 10 frames, got ${info.frames}`);
    assert.equal(info.loop, 0, `${template.id} animated picture loops forever`);
    assert(fs.statSync('public' + template.image).size < 2500000,
      `${template.id} animated picture stays under 2.5 MB`);
  } else {
    assert.equal(info.frames, 0,
      `${template.id} picture stays still (no animation frames), got ${info.frames}`);
  }
}
assert.deepEqual(animatedFound.sort(), [...ANIMATED_IMAGES].sort(),
  'exactly the two named template pictures are animated, no more, no fewer');
console.log('PASS: exactly 2 template pictures animated (Trivia Night, Picture Reveal), 12 still.');

// The create flow renders each template's own picture — the grid card
// and the detail hero — never the shared kind image. City Crime Scene
// is NOT in the template list (Jessica, 2026-12-12): no card in the
// template grid and no crime-scene picture referenced anywhere in the
// create flow. The "HOW DO YOU WANT TO START?" popup still offers it,
// and getGameTemplate still resolves it, so that popup choice (and a
// direct ?template= link) keeps working.
const flow = fs.readFileSync('app/project/new/flow.tsx', 'utf8');
assert(flow.includes('<img src={template.image} alt="" />'),
  'the template grid and detail hero render template.image');
assert(!flow.includes('setTplDetail("city-crime-scene")'),
  'no City Crime Scene card in the template grid');
assert(!flow.includes('template-city-crime-scene.webp'),
  'no crime-scene picture referenced in the create flow');
assert(flow.includes('chooseTemplate("city-crime-scene")'),
  'the start popup still offers City Crime Scene');
assert(!GAME_TEMPLATES.some(t => t.id === 'city-crime-scene'),
  'City Crime Scene is not in the template registry');
const ccs = getGameTemplate('city-crime-scene');
assert(ccs && ccs.restricted === true,
  'the popup path still resolves City Crime Scene as a restricted template');
assert(!flow.includes('<img src="/redesign/kind-gameshow.webp"'),
  'no template card falls back to the shared gameshow image');

// TemplateBrowser (inside a project) renders each template's own picture.
const browser = fs.readFileSync('components/TemplateBrowser.tsx', 'utf8');
assert(browser.includes('<img src={template.image}'),
  'TemplateBrowser renders template.image');

// Step-7 retirements ride along: the six-article Guide, the plan form,
// and the BuildSpace help walls are gone — Jewel carries the guidance.
const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
assert(!page.includes('workshop-help'), 'the six-article Guide is gone');
assert(!page.includes('key="game-plan"'), 'the plan form is gone');
assert(!page.includes('openGamePlanEntry'), 'no opener for the retired plan form remains');
assert(!page.includes('showPlanForm'), 'no plan-form door remains');
const buildSpace = fs.readFileSync('components/BuildSpace.tsx', 'utf8');
assert(!buildSpace.includes('Help for this task'), 'the BuildSpace help wall is gone');
assert(!buildSpace.includes('guide.help'), 'the addition-guide help paragraph is gone');
assert(!buildSpace.includes('showNextGuidance'), 'the dead Next-guidance prop is gone');
const talkSteps = fs.readFileSync('components/TalkshowSteps.tsx', 'utf8');
for (const step of ['ThemeStep', 'BackgroundStep', 'SignStep', 'PromptStep', 'ResearchStep', 'QuizStep', 'MediaStep', 'MissedStep']) {
  assert(!talkSteps.includes(`function ${step}`), `dead talk step removed: ${step}`);
}
const gameshowWorkshop = fs.readFileSync('components/GameshowWorkshop.tsx', 'utf8');
assert(!gameshowWorkshop.includes('export default function GameshowWorkshop'),
  'the unrendered GameshowWorkshop default is gone');
assert(!gameshowWorkshop.includes('function PlanStep') && !gameshowWorkshop.includes('function MediaStep'),
  'the unrendered GameshowWorkshop step shells are gone');
const talkshowWorkshop = fs.readFileSync('components/TalkshowWorkshop.tsx', 'utf8');
assert(!talkshowWorkshop.includes('export default function TalkshowWorkshop'),
  'the unrendered TalkshowWorkshop default is gone');
console.log('PASS: step-7 retirements hold (Guide, plan form, BuildSpace help, dead workshop code).');
console.log('template-pictures: all assertions passed');
