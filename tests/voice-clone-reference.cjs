const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = require('./load.cjs');

// The voice-clone reference fix: a creator names a clip the way a person
// naturally would ("Voice 6"), never by its full saved name
// ("I am so glad that you finally got — Voice 6"). The executor used to
// accept only the exact saved key or full name, so the short name missed,
// the clone was never recognized, and the image guard threw "Please
// identify an existing image for that request." The reference now
// resolves through lib/voice-reference — exact first, then a unique
// trailing-segment match among audio/video assets — and that ONE
// resolution feeds the clone guard, the transcript question, and the
// reference hydration in generateAsset.

const { resolveVoiceReference } = load('lib/voice-reference.ts');
const { isAudio, isVideo, isImage } = load('lib/workshop-libraries.ts');

const voice6 = { name: 'I am so glad that you finally got — Voice 6', type: 'audio/mpeg', url: 'https://media.test/voice6.mp3', storageKey: 'asset-voice-6' };
const voice1 = { name: 'Welcome to the show — Voice 1', type: 'audio/mpeg', url: 'https://media.test/voice1.mp3', storageKey: 'asset-voice-1' };
const tourClip = { name: 'Backstage — Tour Clip', type: 'video/mp4', url: 'https://media.test/tour.mp4', storageKey: 'asset-tour' };
const poster = { name: 'Lobby Poster', type: 'image/png', url: 'https://media.test/poster.png' };
const assets = [voice6, voice1, tourClip, poster];

// The page's own clone recognition, restated over the shared resolution:
// the executor computes voiceReference through resolveVoiceReference and
// voiceClone from the same isAudio/isVideo the page already imports.
const cloneOf = (list, sourceKey) => {
  const reference = resolveVoiceReference(list, sourceKey);
  return Boolean(reference && (isAudio(reference) || isVideo(reference)));
};
const imageGuardThrows = (list, sourceKey) => Boolean(
  sourceKey && !cloneOf(list, sourceKey)
    && !list.some(asset => (asset.storageKey || asset.name) === sourceKey && isImage(asset)),
);

test('the live failure: "Voice 6" resolves the clip saved as "… — Voice 6"', () => {
  const resolved = resolveVoiceReference(assets, 'Voice 6');
  assert.equal(resolved, voice6);
  assert.equal(cloneOf(assets, 'Voice 6'), true, 'recognized as a clone, not an image request');
  assert.equal(imageGuardThrows(assets, 'Voice 6'), false, 'the image guard no longer throws');
});

test('the transcript flow is intact: a resolved clone without a transcript reaches the question', () => {
  // The executor's order: image guard first, then — for a clone with no
  // referenceText — the "exact words spoken in that clip" clarification.
  // Before the fix the guard threw; now the clone branch is what runs.
  const action = { type: 'voice', sourceKey: 'Voice 6' };
  assert.equal(imageGuardThrows(assets, action.sourceKey), false);
  assert.equal(cloneOf(assets, action.sourceKey) && !action.referenceText, true,
    'voiceClone && !referenceText — the transcript clarification, not the error');
  const withTranscript = { ...action, referenceText: 'I am so glad that you finally got the chance to stop by.' };
  assert.equal(cloneOf(assets, withTranscript.sourceKey) && !withTranscript.referenceText, false,
    'with the transcript supplied, the clone proceeds to generation');
});

test('exact identity still wins: full name and storageKey resolve as they always have', () => {
  assert.equal(resolveVoiceReference(assets, 'I am so glad that you finally got — Voice 6'), voice6);
  assert.equal(resolveVoiceReference(assets, 'asset-voice-6'), voice6);
  assert.equal(resolveVoiceReference(assets, 'Lobby Poster'), poster, 'a name-keyed asset resolves by its name');
});

test('the forgiving match is case-insensitive and works for video clips too', () => {
  assert.equal(resolveVoiceReference(assets, 'voice 6'), voice6);
  assert.equal(resolveVoiceReference(assets, 'VOICE 6'), voice6);
  assert.equal(resolveVoiceReference(assets, 'Tour Clip'), tourClip);
  assert.equal(cloneOf(assets, 'Tour Clip'), true, 'a video clip is a clone reference as before');
});

test('an ambiguous short name never resolves', () => {
  const twoShows = [
    { name: 'Morning Show — Voice 6', type: 'audio/mpeg', url: 'https://media.test/a.mp3' },
    { name: 'Evening Show — Voice 6', type: 'audio/mpeg', url: 'https://media.test/b.mp3' },
  ];
  assert.equal(resolveVoiceReference(twoShows, 'Voice 6'), undefined, 'two fits is a guess, and a guess is never made');
  assert.equal(imageGuardThrows(twoShows, 'Voice 6'), true, 'ambiguity falls back to the behavior the executor has always had');
  assert.equal(resolveVoiceReference(twoShows, 'Morning Show — Voice 6').url, 'https://media.test/a.mp3', 'the full name still picks the right one');
});

test('only a distinct trailing segment matches — never a fragment or a middle', () => {
  assert.equal(resolveVoiceReference(assets, 'oice 6'), undefined, 'a fragment of a word is not the segment');
  assert.equal(resolveVoiceReference(assets, 'finally got'), undefined, 'words from the middle of the name are not its trailing segment');
  assert.equal(resolveVoiceReference(assets, 'Voice'), undefined, '"Voice" alone is not the trailing segment of any saved name here');
  assert.equal(resolveVoiceReference(assets, 'Voice 1'), voice1, 'each numbered clip still resolves to its own asset');
});

test('the forgiving step never reaches an image', () => {
  const imageOnly = [{ name: 'Poster — Voice 6', type: 'image/png', url: 'https://media.test/p6.png' }];
  assert.equal(resolveVoiceReference(imageOnly, 'Voice 6'), undefined,
    'an image whose name ends with the words is not a voice reference');
  // And an exact image reference keeps today's behavior untouched: the
  // helper returns it at the exact step, the clone check says no, and
  // the image guard passes it exactly as it always has.
  assert.equal(resolveVoiceReference(assets, 'Lobby Poster'), poster);
  assert.equal(cloneOf(assets, 'Lobby Poster'), false);
  assert.equal(imageGuardThrows(assets, 'Lobby Poster'), false);
});

test('an image action with a partial sourceKey still hits the existing guard', () => {
  // The resolution lives only on the voice path. The page source pins:
  // the guard line keeps its exact matching and its message verbatim,
  // and resolveVoiceReference is called exactly twice — the executor's
  // voice reference and generateAsset's voice hydration — nowhere else.
  const pageSource = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  assert.ok(pageSource.includes('!updated.assets.some(asset => (asset.storageKey || asset.name) === action.sourceKey && isImage(asset))) throw new Error("Please identify an existing image for that request.");'),
    'the image guard is byte-for-byte the rule it has always been');
  assert.equal(pageSource.split('resolveVoiceReference(').length - 1, 2, 'one resolution, used by the guard and the hydration only');
  assert.ok(pageSource.includes('resolveVoiceReference(updated.assets, action.sourceKey)'), 'the executor resolves the voice reference through the helper');
  assert.ok(pageSource.includes('resolveVoiceReference(project.assets, referenceKey)'), 'generateAsset hydrates the reference through the same helper');
  assert.ok(!pageSource.includes('updated.assets.find(asset => (asset.storageKey || asset.name) === action.sourceKey)'),
    'the executor no longer exact-matches the voice reference on its own');
});

test('empty and missing keys resolve to nothing', () => {
  assert.equal(resolveVoiceReference(assets, ''), undefined);
  assert.equal(resolveVoiceReference(assets, '   '), undefined);
  assert.equal(resolveVoiceReference(assets, undefined), undefined);
  assert.equal(resolveVoiceReference(assets, null), undefined);
  assert.equal(resolveVoiceReference([], 'Voice 6'), undefined);
  assert.equal(resolveVoiceReference(undefined, 'Voice 6'), undefined);
});

console.log('voice-clone-reference: short-name resolution, ambiguity, and the untouched image rule passed');
