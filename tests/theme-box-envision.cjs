const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// The theme box is where the creator describes their show in their own
// words, with no prompts whatsoever (Jessica, 2026-12-12, voice-call
// walkthrough): the box says "tell Jewel what you envision for your
// show" — worded for whatever they picked — so Jewel has the idea of
// what they see in their head before they come into chat with her.
// After title + theme, the next thing is one plain line carrying them
// straight into building with Jewel; the only thing allowed between
// the idea and Jewel is the template list, and only on the template
// path.
const flow = fs.readFileSync(path.join(__dirname, '..', 'app/project/new/flow.tsx'), 'utf8');

// 1. Every theme box says "Tell Jewel what you envision for your ...",
// worded for the kind picked — as its label AND its placeholder, and
// nothing else. No example prompts, no helper text on the box.
for (const wording of [
  'Tell Jewel what you envision for your show',
  'Tell Jewel what you envision for your talk show',
  'Tell Jewel what you envision for your class',
  'Tell Jewel what you envision for your game night',
]) {
  assert(flow.includes(`>${wording}<`) || flow.includes(`"${wording}"`), `a theme box label reads "${wording}"`);
  assert(flow.includes(`placeholder="${wording}"`) || flow.includes(`"${wording}"`), `a theme box placeholder reads "${wording}"`);
}
// The old theme framings and example prompts are gone from the flow.
for (const old of [
  'Theme, vibe, or subject',
  'Its theme, vibe, or subject',
  'Subject content',
  'Its subject content',
  'Its topic',
  'What kind of music show — e.g.',
  'Its subject — e.g.',
  'neon 90s music trivia',
  'spooky Halloween sleepover',
  'old-school R&B slow jams',
  'beginner Spanish, week by week',
  'cozy faith-and-life chat',
  'small habits, big change',
]) {
  assert(!flow.includes(old), `the old theme wording "${old}" is gone from the start flow`);
}
// Each envision label stands directly above its box. (Talk's two
// wordings live in one ternary, so the label/placeholder appear as
// quoted strings there rather than as >label< / placeholder="..." —
// the check accepts either form and still requires label-before-box.)
for (const wording of [
  'Tell Jewel what you envision for your show',
  'Tell Jewel what you envision for your talk show',
  'Tell Jewel what you envision for your class',
  'Tell Jewel what you envision for your game night',
]) {
  const labelHits = [flow.indexOf(`>${wording}<`), flow.indexOf(`"${wording}"`)].filter(i => i >= 0);
  const labelAt = Math.min(...labelHits);
  let inputAt = flow.indexOf(`placeholder="${wording}"`, labelAt);
  if (inputAt < 0) inputAt = flow.indexOf(`"${wording}"`, labelAt + wording.length);
  assert(labelAt >= 0 && inputAt > labelAt, `the "${wording}" label stands above its box`);
}

// 2. After title + theme, one plain line carries the creator straight
// into building with Jewel — the same line on every kind's scratch
// screen, standing just before the Next button. The old talk line is
// gone.
const line = 'Okay, now let’s start building your idea with Jewel.';
assert(flow.includes(line), 'the scratch screens carry the Jewel hand-off line');
assert(flow.split(line).length - 1 === 1, 'the hand-off line appears exactly once');
assert(!flow.includes('Okay, now let’s talk to Jewel and get started on your ideas'), 'the old talk hand-off line is gone');
assert(flow.indexOf(line) < flow.indexOf('np-nextrow'), 'the hand-off line stands before the Next button');
assert(flow.includes('onClick={startScratch}>Next — make it look like yours'), 'the scratch Next button still starts the project straight into Jewel');

// 3. No new screen was added between the title screen and Jewel: the
// screen set is exactly the kinds / branch choices / scratch /
// template list / template detail set — nothing else in between.
assert(
  flow.includes('useState<"kinds" | "talk-choice" | "radio-choice" | "scratch" | "templates" | "tpl-detail" | "gn-templates" | "gn-detail">'),
  'no new screen sits between the title screen and Jewel',
);

// 4. The template list is the only exception, and only on the
// template path: the popup's "Start with a Template" opens the list,
// a card opens its detail view (title + envision), and Continue goes
// to Jewel. The scratch path never forces the list.
assert(flow.includes('setScreen(kind === "multiplayer" ? "gn-templates" : "templates")'), 'the popup template choice opens the template list');
assert(flow.includes('screen === "templates"'), 'the gameshow template list screen stands');
assert(flow.includes('screen === "gn-templates"'), 'the game-night template list screen stands');
assert(flow.includes('screen === "tpl-detail"'), 'a picked gameshow template opens its detail view');
assert(flow.includes('screen === "gn-detail"'), 'a picked game-night template opens its detail view');

// 5. No tiles row on the scratch screen (Jessica, 2026-12-12: after
// title and idea the creator goes straight to Jewel — the only thing
// allowed between the idea and Jewel is the template list, and only on
// the template path). No manual piece pickers anywhere on the screen;
// Jewel walks the creator through pieces one at a time in chat. The
// hand-off line still stands right before the Next button.
assert(!flow.includes('np-pieces'), 'no pieces tiles row on the scratch screen');
assert(!flow.includes('setupPiecesForKind(kindInfo.id)'), 'no tiles row renders the kind’s pieces');
assert(!flow.includes('Then tap the pieces your show needs.'), 'the gameshow ask carries no pieces-tap invitation');
assert(!flow.includes('Then tap the pieces your game night needs.'), 'the game-night ask carries no pieces-tap invitation');
assert(!flow.includes('You can add or remove pieces any time. Nothing is final here.'), 'no pieces hint stands for any kind');
assert(flow.includes(line), 'the hand-off line still stands before the Next button');

// 6. A picked gameshow template starts exactly like scratch (Jessica,
// 2026-12-12, Guess the Logo walkthrough): Jewel's understanding base
// is the synopsis at the top AND the creator's idea together — the
// greeting is the verbatim opening script with that rundown inside it,
// asks the script's question, and proceeds unless they say no
// (Jessica, 2026-12-13: not saying no IS the move-forward for a brand
// new user). The game is never claimed ready.
assert(flow.includes('jewelOpeningMessage('), 'the template greeting is the verbatim opening script, with the creator’s idea as the understanding');
assert(flow.includes('you picked the "${template.name}" template: ${template.description}'), 'the rundown’s base is the template’s synopsis and the creator’s idea together');
assert(flow.includes('And you want it to be ${creatorTheme}.'), 'with an idea typed, the rundown adds the creator’s idea to the synopsis');
assert(flow.includes(': `you picked the "${template.name}" template: ${template.description}`'), 'with no idea typed, the rundown runs from the synopsis alone');
assert(!flow.includes("say yes and we'll build it"), 'the template greeting never stalls waiting for the literal word "yes" (Jessica, 2026-12-13)');
assert(!flow.includes("Let's start with your background once you say yes"), 'the template greeting does not gate the background behind a "yes"');
assert(!flow.includes('game is ready!'), 'no template greeting claims the game is ready');

// The popup and the kind cards are untouched by this slice.
assert(flow.includes('How do you want to start?'), 'the start popup still stands');
assert(flow.includes('Build from Scratch'), 'the popup still offers Build from Scratch');
assert(flow.includes('Start with a Template'), 'the popup still offers Start with a Template');
assert(flow.includes('One question: <b>what are you making?</b>'), 'the kind-choice screen still asks the one question');

console.log('PASS: the theme box asks for the creator’s vision in their own words, one line hands them to Jewel, and the template list is the only exception.');
