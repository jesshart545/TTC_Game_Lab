const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');

const { canUseCityCrimeScene, CITY_CRIME_SCENE_ENTITLED_EMAILS } = load('lib/city-crime-scene-access.ts');

// The entitlement list is exactly the two accounts — the creator and
// Jessica's admin account — and nothing else.
assert.deepEqual(
  [...CITY_CRIME_SCENE_ENTITLED_EMAILS],
  ['biscoe1972@gmail.com', 'ladylovelace0627@gmail.com'],
  'the CCS allowlist holds exactly the two entitled accounts'
);
assert.equal(canUseCityCrimeScene('biscoe1972@gmail.com'), true, 'the creator is entitled');
assert.equal(canUseCityCrimeScene('ladylovelace0627@gmail.com'), true, 'Jessica\'s admin account is entitled');
assert.equal(canUseCityCrimeScene('Ladylovelace0627@Gmail.com'), true, 'entitlement ignores case');
assert.equal(canUseCityCrimeScene('sycoinc23@gmail.com'), false, 'a tester is not entitled');
assert.equal(canUseCityCrimeScene(''), false, 'no email is not entitled');
assert.equal(canUseCityCrimeScene(null), false, 'null is not entitled');
console.log('PASS: canUseCityCrimeScene admits exactly the two entitled accounts.');

// The three hard-coded allowlists are gone: the builder page and the
// create flow both go through the shared helper, and no other file
// outside the byte-locked story module keeps its own copy.
for (const file of ['app/project/[id]/page.tsx', 'app/project/new/flow.tsx']) {
  const src = fs.readFileSync(file, 'utf8');
  assert(!src.includes('biscoe1972@gmail.com'), `${file} no longer hard-codes the CCS allowlist`);
  assert(src.includes('canUseCityCrimeScene'), `${file} uses the shared CCS helper`);
}
const locked = fs.readFileSync('lib/city-crime-scene.ts', 'utf8');
assert(locked.includes('biscoe1972@gmail.com'), 'the byte-locked story file keeps its own copy untouched');
console.log('PASS: the CCS allowlist lives in one place, used by the builder and the create flow.');

// The overlay never renders City Crime Scene for a project the caller
// knows is not entitled, even if a CCS tool is still stored in the draft.
const layers = fs.readFileSync('components/RuntimeActionLayers.tsx', 'utf8');
assert(
  layers.includes('ccssEntitled !== false && <CityCrimeSceneOverlay'),
  'RuntimeActionLayers guards the CCS overlay render on entitlement'
);
assert(
  layers.includes('ccssEntitled={ccssEntitled}'),
  'the live overlay path passes the entitlement it knows into the tool run'
);
// The builder re-checks at render time, not just when the tool opens.
const builder = fs.readFileSync('components/CityCrimeSceneBuilder.tsx', 'utf8');
assert(
  builder.includes('if (!ccssEntitled) return null;'),
  'CityCrimeSceneBuilder refuses to render when not entitled'
);
// The template browser uses the prop it already received: the CCS
// template shows only for entitled projects.
const browser = fs.readFileSync('components/TemplateBrowser.tsx', 'utf8');
assert(
  browser.includes('(!t.restricted || ccssEntitled)'),
  'TemplateBrowser shows restricted templates only when entitled'
);
console.log('PASS: the CCS overlay, builder, and template browser are all gated on entitlement.');

console.log('ccs-scope: all assertions passed');
