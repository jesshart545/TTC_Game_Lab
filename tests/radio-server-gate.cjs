const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');

const { canUseRadioKind, radioPilotEmails } = load('lib/project-kinds.ts');

// The radio pilot is exactly the two accounts Jessica named — her own
// and sycoinc23's — and no one else, admin or not.
assert.deepEqual(
  [...radioPilotEmails()],
  ['ladylovelace0627@gmail.com', 'sycoinc23@gmail.com'],
  'the radio pilot holds exactly the two named accounts'
);
assert.equal(canUseRadioKind('ladylovelace0627@gmail.com'), true, 'Jessica is in the pilot');
assert.equal(canUseRadioKind('sycoinc23@gmail.com'), true, 'sycoinc23 is in the pilot');
assert.equal(canUseRadioKind('Sycoinc23@Gmail.com'), true, 'pilot check ignores case');
assert.equal(canUseRadioKind('biscoe1972@gmail.com'), false, 'a founder outside the pilot is gated');
assert.equal(canUseRadioKind(null), false, 'no email is gated');
console.log('PASS: canUseRadioKind admits exactly the two pilot accounts.');

// The save route enforces the pilot server-side, not just in the kind
// picker: a radio project from a non-pilot account is refused, and the
// verdict follows the project OWNER (like the CCS verdict above it),
// so repairing a pilot's radio project still saves.
const route = fs.readFileSync('app/api/projects/route.ts', 'utf8');
assert(route.includes('canUseRadioKind'), 'the save route uses the radio pilot check');
assert(
  route.includes('if (incomingKind === "radio")'),
  'the save route gates on the incoming project kind'
);
assert(
  route.includes('return NextResponse.json({ error: "Radio shows are limited to pilot accounts." }, { status: 403 })'),
  'a non-pilot radio save is refused with a plain 403'
);
assert(
  route.includes('storedOwnerId !== user.id'),
  'the radio verdict re-decides by the stored owner for cross-account saves'
);
console.log('PASS: the save route refuses non-pilot radio projects server-side.');

console.log('radio-server-gate: all assertions passed');
