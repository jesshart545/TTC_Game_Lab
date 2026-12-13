const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Title boxes must say they are the title spot (Jessica, 2026-12-12,
// voice call): on every kind's title screen the title box carries a
// visible label above it and placeholder text saying where the title
// goes — never a pre-filled value sitting there as if the title were
// already chosen. The theme box says, in the creator's own words,
// what they envision for their show (Jessica, 2026-12-12, voice
// call) — one line, no example prompts — and carries a visible label
// too.
const flow = fs.readFileSync(path.join(__dirname, '..', 'app/project/new/flow.tsx'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'app/project/new/new-project.css'), 'utf8');

// No title is ever pre-filled into the box, from any path.
assert(!flow.includes('nameSuggestion'), 'the flow writes no suggested title into any title box');
assert(!flow.includes('setName(info.nameSuggestion)'), 'no branch writes a suggested title into the box');
assert(!flow.includes('setName("My '), 'no branch writes a "My ..." title into the box');

// Every title box shows placeholder text saying where the title goes.
assert(flow.includes("Type your show's title here"), 'the gameshow / talk / radio title box says "Type your show\'s title here"');
assert(flow.includes("Type your game's title here"), 'the game-night title box says "Type your game\'s title here"');
assert(flow.includes("Type your class's title here"), 'the classroom title box says "Type your class\'s title here"');

// Every title box and every theme box carries a visible label above it.
assert(flow.includes('np-fieldlabel'), 'title and theme boxes carry visible labels');
for (const label of ['Show title', 'Game title', 'Class title', 'Show name', 'Tell Jewel what you envision for your show', 'Tell Jewel what you envision for your talk show', 'Tell Jewel what you envision for your class', 'Tell Jewel what you envision for your game night']) {
  assert(flow.includes(`>${label}<`) || flow.includes(`"${label}"`), `a visible label reads "${label}"`);
}
// Each label sits directly above its box (label then input, in order).
for (const pair of [
  ['Show title', "Type your show's title here"],
  ['Game title', "Type your game's title here"],
  ['Class title', "Type your class's title here"],
]) {
  const labelAt = flow.indexOf(pair[0]);
  const inputAt = flow.indexOf(pair[1], labelAt);
  assert(labelAt >= 0 && inputAt > labelAt, `the "${pair[0]}" label stands above its "${pair[1]}" box`);
}

// The labels are styled visibly and placeholders read as hint text.
assert(css.includes('.np-fieldlabel'), 'the field-label style exists');
assert(css.includes('.np-nameinput::placeholder'), 'placeholder text is styled to read as a hint, not a value');

// The popup itself is untouched by this change.
assert(flow.includes('How do you want to start?'), 'the start popup still stands');
assert(flow.includes('Build from Scratch'), 'the popup still offers Build from Scratch');
assert(flow.includes('Start with a Template'), 'the popup still offers Start with a Template');

console.log('PASS: every title box is labelled with placeholder text and no title is ever pre-filled.');
