const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./load.cjs');

// Loaded modules run in the loader's VM realm; normalize before deepEqual.
const plain = (v) => JSON.parse(JSON.stringify(v));

const {
  GENERATOR_VOICES, GENERATOR_VOICE_NAMES, GENERATOR_VOICE_TOOLS, GENERATOR_VOICE_TOOL_IDS,
  DEFAULT_GENERATOR_VOICE_TOOL, generatorVoiceTool, isGeneratorVoiceTool,
  buildVoiceToolRequest, voiceToolAudioUrl,
} = load('lib/generator-voices.ts');
const { checkedGenerationAction } = load('lib/jewel-generation.ts');

// --- The Part 1 catalog is untouched: 22 presets, same names, same order --
assert.deepEqual(plain(GENERATOR_VOICE_NAMES), ['Aria', 'Sarah', 'Charlotte', 'Alice', 'Jessica', 'Roger', 'George', 'Brian', 'Liam', 'Bill', 'Laura', 'Rachel', 'Matilda', 'Lily', 'Charlie', 'Callum', 'River', 'Will', 'Eric', 'Chris', 'Daniel', 'Adam']);
assert.equal(GENERATOR_VOICES.length, 22);
assert.equal(GENERATOR_VOICES[0].label, 'Aria — warm female');
assert.equal(GENERATOR_VOICES[21].label, 'Adam — narrator male');

// --- The tool registry: one shared source for every voice tool ------------
assert.deepEqual(plain(GENERATOR_VOICE_TOOL_IDS), ['eleven-v3', 'eleven-turbo-v2.5', 'eleven-v4', 'f5-clone']);
assert.deepEqual(plain(GENERATOR_VOICE_TOOLS.map(t => [t.id, t.kind, t.model, t.provider])), [
  ['eleven-v3', 'preset', 'fal-ai/elevenlabs/tts/eleven-v3', 'fal-elevenlabs'],
  ['eleven-turbo-v2.5', 'preset', 'fal-ai/elevenlabs/tts/turbo-v2.5', 'fal-elevenlabs'],
  ['eleven-v4', 'preset', 'fal-ai/elevenlabs/tts/eleven-v4', 'fal-elevenlabs'],
  ['f5-clone', 'clone', 'fal-ai/f5-tts', 'fal-f5-tts'],
]);
assert.equal(DEFAULT_GENERATOR_VOICE_TOOL.id, 'eleven-v3');
assert.equal(generatorVoiceTool(undefined).id, 'eleven-v3');
assert.equal(generatorVoiceTool('not-a-tool').id, 'eleven-v3');
assert.equal(generatorVoiceTool('f5-clone').kind, 'clone');
assert.equal(isGeneratorVoiceTool('eleven-v4'), true);
assert.equal(isGeneratorVoiceTool('f5-clone'), true);
assert.equal(isGeneratorVoiceTool('Aria'), false);
assert.equal(isGeneratorVoiceTool(''), false);

// --- Request shaping: presets keep the Eleven v3 body byte-for-byte -------
assert.deepEqual(plain(buildVoiceToolRequest(generatorVoiceTool('eleven-v3'), { text: 'Hello there', voice: 'Sarah', stability: 0.7 })),
  { text: 'Hello there', voice: 'Sarah', stability: 0.7, language_code: 'en', apply_text_normalization: 'auto' });
assert.deepEqual(plain(buildVoiceToolRequest(generatorVoiceTool('eleven-v3'), { text: 'Hello there' })),
  { text: 'Hello there', voice: 'Aria', stability: 0.4, language_code: 'en', apply_text_normalization: 'auto' });
for (const id of ['eleven-turbo-v2.5', 'eleven-v4']) {
  assert.deepEqual(plain(buildVoiceToolRequest(generatorVoiceTool(id), { text: 'Hi', voice: 'Roger' })),
    { text: 'Hi', voice: 'Roger', stability: 0.4, language_code: 'en', apply_text_normalization: 'auto' },
    `${id} takes the same preset body; only the model differs`);
}

// --- Request shaping: the clone tool's F5-TTS inputs -----------------------
assert.deepEqual(plain(buildVoiceToolRequest(generatorVoiceTool('f5-clone'), {
  text: 'Welcome back to the show', referenceAudioUrl: 'https://media.test/tour.mp3', referenceText: 'Hi everyone, welcome to the tour',
})), { gen_text: 'Welcome back to the show', ref_audio_url: 'https://media.test/tour.mp3', ref_text: 'Hi everyone, welcome to the tour', model_type: 'F5-TTS' });
assert.equal(buildVoiceToolRequest(generatorVoiceTool('f5-clone'), { text: 'x', referenceText: 'words' }), null, 'no reference URL, no clone request');
assert.equal(buildVoiceToolRequest(generatorVoiceTool('f5-clone'), { text: 'x', referenceAudioUrl: 'https://media.test/a.mp3' }), null, 'no transcript, no clone request');
assert.equal(buildVoiceToolRequest(generatorVoiceTool('f5-clone'), { text: 'x', referenceAudioUrl: '  ', referenceText: ' ' }), null, 'blank inputs are missing inputs');

// --- Response shapes: the audio URL, wherever the tool nests it -----------
assert.equal(voiceToolAudioUrl({ audio: { url: 'https://fal.media/a.mp3' } }), 'https://fal.media/a.mp3');
assert.equal(voiceToolAudioUrl({ audio_url: 'https://fal.media/b.wav' }), 'https://fal.media/b.wav');
assert.equal(voiceToolAudioUrl({ audio_url: { url: 'https://fal.media/c.wav' } }), 'https://fal.media/c.wav');
assert.equal(voiceToolAudioUrl({ url: 'https://fal.media/d.mp3' }), 'https://fal.media/d.mp3');
assert.equal(voiceToolAudioUrl({}), '');
assert.equal(voiceToolAudioUrl(null), '');

// --- Jewel's checked action: tools ride along, plain actions unchanged ----
assert.deepEqual(Object.keys(checkedGenerationAction({ type: 'voice', prompt: 'x' }, '')).sort(),
  ['prompt', 'sourceKey', 'stability', 'type', 'voice'], 'a plain voice action carries exactly its original fields');
const clone = checkedGenerationAction({ type: 'voice', prompt: 'Say this in my voice', voiceTool: 'f5-clone', sourceKey: 'tour-clip', referenceText: 'Hi everyone, welcome to the tour' }, '');
assert.equal(clone.voiceTool, 'f5-clone');
assert.equal(clone.sourceKey, 'tour-clip');
assert.equal(clone.referenceText, 'Hi everyone, welcome to the tour');
assert.equal(clone.voice, null, 'a clone needs no preset voice');
const turbo = checkedGenerationAction({ type: 'voice', prompt: 'Quick line', voice: 'Aria', voiceTool: 'eleven-turbo-v2.5', referenceText: 'dropped' }, '');
assert.equal(turbo.voiceTool, 'eleven-turbo-v2.5');
assert.equal('referenceText' in turbo, false, 'a transcript only rides with the clone tool');
const bogus = checkedGenerationAction({ type: 'voice', prompt: 'x', voiceTool: 'some-other-tool', referenceText: 'words' }, '');
assert.equal('voiceTool' in bogus, false, 'an unrecognized tool is dropped, never passed on');
assert.equal('referenceText' in bogus, false);
assert.equal(checkedGenerationAction({ type: 'voice', prompt: 'x', voiceTool: 'f5-clone', referenceText: 'a'.repeat(4000) }, '').referenceText.length, 3500);

// --- One shared source: the route and the executor read the registry ------
const routeSource = fs.readFileSync('app/api/generate-asset/route.ts', 'utf8');
assert.ok(routeSource.includes('from "../../../lib/generator-voices"'), 'generate-asset reads the shared voice source');
assert.ok(routeSource.includes('generatorVoiceTool(body?.voiceTool)'), 'the route resolves the requested tool through the registry');
assert.ok(routeSource.includes('buildVoiceToolRequest'), 'the route shapes requests through the shared builder');
const pageSource = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
assert.ok(!pageSource.includes('generator-voices'), 'the executor never reads the registry itself (the doors-close guard stands): the tool name is an opaque pass-through here');
assert.ok(pageSource.includes('voiceTool: (mediaAction as any).voiceTool'), 'the executor passes the tool through to generateAsset');
assert.ok(pageSource.includes('referenceAudioUrl'), 'the executor hydrates the reference clip for the clone tool');
for (const file of ['app/api/jewel/route.ts', 'app/api/ai/route.ts']) {
  const source = fs.readFileSync(file, 'utf8');
  assert.ok(source.includes('"voiceTool":"f5-clone"'), `${file} offers Jewel the cloning door`);
  assert.ok(source.includes('"referenceText"'), `${file} names the transcript field`);
}

// --- The real route, in a VM with an injectable fetch (the harness style
// --- of tests/hf-space-fallback.cjs) ---------------------------------------
function loadRoute(mocks = {}) {
  const exports = {};
  const file = 'app/api/generate-asset/route.ts';
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports, Buffer, URL, AbortSignal, AbortController, setTimeout, clearTimeout, console, Blob,
    process: { env: mocks.env || { FAL_KEY: 'test-fal' } },
    require(name) {
      if (name === 'next/server') return { NextResponse: { json: (body, init) => Response.json(body, init) } };
      if (name.endsWith('lib/membership-server')) return { signedInUserMayGenerate: async () => true };
      if (name.endsWith('lib/membership')) return loadRouteModule('lib/membership.ts', mocks);
      if (name.startsWith('.')) return loadRouteModule(path.resolve(path.dirname(file), name + '.ts'), mocks);
      return require(name);
    },
    fetch: mocks.fetch,
  });
  return exports;
}
function loadRouteModule(file, mocks) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports, Buffer, URL, AbortSignal, AbortController, setTimeout, clearTimeout, console, Blob,
    process: { env: mocks.env || { FAL_KEY: 'test-fal' } },
    require(name) {
      if (name === 'next/server') return { NextResponse: { json: (body, init) => Response.json(body, init) } };
      if (name.endsWith('lib/membership-server')) return { signedInUserMayGenerate: async () => true };
      if (name.startsWith('.')) return loadRouteModule(path.resolve(path.dirname(file), name + '.ts'), mocks);
      return require(name);
    },
    fetch: mocks.fetch,
  });
  return exports;
}
function post(route, body) {
  return route.POST(new Request('https://test/api/generate-asset', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }));
}

test('voice default is unchanged: eleven-v3 model, preset body, fal-elevenlabs', async () => {
  const calls = [];
  const route = loadRoute({
    fetch: async (url, options) => {
      calls.push({ url: String(url), options });
      return Response.json({ audio: { url: 'https://fal.media/voice.mp3' } });
    },
  });
  const response = await post(route, { type: 'voice', prompt: 'Welcome to the show!', voice: 'Sarah' });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.provider, 'fal-elevenlabs');
  assert.equal(data.model, 'fal-ai/elevenlabs/tts/eleven-v3');
  assert.equal(data.voice, 'Sarah');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://fal.run/fal-ai/elevenlabs/tts/eleven-v3');
  assert.deepEqual(JSON.parse(calls[0].options.body),
    { text: 'Welcome to the show!', voice: 'Sarah', stability: 0.4, language_code: 'en', apply_text_normalization: 'auto' });
  assert.equal(calls[0].options.headers.Authorization, 'Key test-fal');
});

test('voice tool eleven-turbo-v2.5 swaps only the model', async () => {
  const calls = [];
  const route = loadRoute({
    fetch: async (url, options) => {
      calls.push({ url: String(url), options });
      return Response.json({ audio: { url: 'https://fal.media/turbo.mp3' } });
    },
  });
  const response = await post(route, { type: 'voice', prompt: 'A quick line', voice: 'Roger', voiceTool: 'eleven-turbo-v2.5' });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.provider, 'fal-elevenlabs');
  assert.equal(data.model, 'fal-ai/elevenlabs/tts/turbo-v2.5');
  assert.equal(calls[0].url, 'https://fal.run/fal-ai/elevenlabs/tts/turbo-v2.5');
  assert.deepEqual(JSON.parse(calls[0].options.body),
    { text: 'A quick line', voice: 'Roger', stability: 0.4, language_code: 'en', apply_text_normalization: 'auto' });
});

test('voice cloning runs the F5-TTS queue: submit, poll, fetch the cloned audio', async () => {
  const calls = [];
  let statusReads = 0;
  const route = loadRoute({
    env: { FAL_KEY: 'test-fal', FAL_CLONE_QUEUE_POLL_MS: '1', FAL_CLONE_QUEUE_DEADLINE_MS: '5000' },
    fetch: async (url, options) => {
      const href = String(url);
      calls.push({ url: href, options });
      if (href === 'https://queue.fal.run/fal-ai/f5-tts') {
        return Response.json({
          request_id: 'req-clone-1',
          status_url: 'https://queue.fal.run/fal-ai/f5-tts/requests/req-clone-1/status',
          response_url: 'https://queue.fal.run/fal-ai/f5-tts/requests/req-clone-1',
        });
      }
      if (href === 'https://queue.fal.run/fal-ai/f5-tts/requests/req-clone-1/status') {
        statusReads += 1;
        return Response.json({ status: statusReads === 1 ? 'IN_PROGRESS' : 'COMPLETED' });
      }
      if (href === 'https://queue.fal.run/fal-ai/f5-tts/requests/req-clone-1') {
        return Response.json({ audio_url: { url: 'https://fal.media/cloned.wav' } });
      }
      throw new Error('unexpected fetch: ' + href);
    },
  });
  const response = await post(route, {
    type: 'voice', prompt: 'Welcome back, everyone', voiceTool: 'f5-clone',
    referenceAudioUrl: 'https://media.test/tour-clip.mp3', referenceText: 'Hi everyone, welcome to the tour',
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.type, 'voice');
  assert.equal(data.url, 'https://fal.media/cloned.wav');
  assert.equal(data.model, 'fal-ai/f5-tts');
  assert.equal(data.provider, 'fal-f5-tts');
  // F5-TTS is queue-only: the submit goes to queue.fal.run (the sync
  // fal.run endpoint answers "deprecated"), then the status is polled
  // until COMPLETED and the result fetched from the queue.
  assert.deepEqual(calls.map(call => call.url), [
    'https://queue.fal.run/fal-ai/f5-tts',
    'https://queue.fal.run/fal-ai/f5-tts/requests/req-clone-1/status',
    'https://queue.fal.run/fal-ai/f5-tts/requests/req-clone-1/status',
    'https://queue.fal.run/fal-ai/f5-tts/requests/req-clone-1',
  ]);
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    gen_text: 'Welcome back, everyone',
    ref_audio_url: 'https://media.test/tour-clip.mp3',
    ref_text: 'Hi everyone, welcome to the tour',
    model_type: 'F5-TTS',
  });
  assert.equal(calls[0].options.headers.Authorization, 'Key test-fal');
  assert.equal(calls[1].options.headers.Authorization, 'Key test-fal');
});

test('a clone job that fails in the fal queue takes the never-show-the-creator path', async () => {
  const calls = [];
  const route = loadRoute({
    env: { FAL_KEY: 'test-fal', FAL_CLONE_QUEUE_POLL_MS: '1', FAL_CLONE_QUEUE_DEADLINE_MS: '5000' },
    fetch: async (url) => {
      const href = String(url);
      calls.push(href);
      if (href === 'https://queue.fal.run/fal-ai/f5-tts') {
        return Response.json({
          request_id: 'req-fail-1',
          status_url: 'https://queue.fal.run/fal-ai/f5-tts/requests/req-fail-1/status',
          response_url: 'https://queue.fal.run/fal-ai/f5-tts/requests/req-fail-1',
        });
      }
      if (href === 'https://queue.fal.run/fal-ai/f5-tts/requests/req-fail-1/status') {
        return Response.json({ status: 'FAILED', error: 'the reference audio could not be read' });
      }
      throw new Error('unexpected fetch: ' + href);
    },
  });
  const response = await post(route, {
    type: 'voice', prompt: 'A line', voiceTool: 'f5-clone',
    referenceAudioUrl: 'https://media.test/clip.mp3', referenceText: 'the words in the clip',
  });
  assert.equal(response.status, 502);
  const data = await response.json();
  assert.equal(data.error, 'This generation is temporarily unavailable. The site administrator has been notified.');
  assert.equal(calls.some(url => url.includes('hf.space')), false, 'Kokoro is never asked to fake the cloned voice');
});

test('a clone job that never finishes is abandoned at the queue deadline with the same generic 502', async () => {
  const calls = [];
  const route = loadRoute({
    env: { FAL_KEY: 'test-fal', FAL_CLONE_QUEUE_POLL_MS: '1', FAL_CLONE_QUEUE_DEADLINE_MS: '5' },
    fetch: async (url) => {
      const href = String(url);
      calls.push(href);
      if (href === 'https://queue.fal.run/fal-ai/f5-tts') {
        return Response.json({
          request_id: 'req-hang-1',
          status_url: 'https://queue.fal.run/fal-ai/f5-tts/requests/req-hang-1/status',
          response_url: 'https://queue.fal.run/fal-ai/f5-tts/requests/req-hang-1',
        });
      }
      if (href === 'https://queue.fal.run/fal-ai/f5-tts/requests/req-hang-1/status') {
        return Response.json({ status: 'IN_PROGRESS' });
      }
      throw new Error('unexpected fetch: ' + href);
    },
  });
  const response = await post(route, {
    type: 'voice', prompt: 'A line', voiceTool: 'f5-clone',
    referenceAudioUrl: 'https://media.test/clip.mp3', referenceText: 'the words in the clip',
  });
  assert.equal(response.status, 502);
  const data = await response.json();
  assert.equal(data.error, 'This generation is temporarily unavailable. The site administrator has been notified.');
  assert.ok(calls.filter(url => url.endsWith('/status')).length >= 2, 'the job was polled more than once before the deadline');
  assert.equal(calls.some(url => url.includes('hf.space')), false, 'Kokoro is never asked to fake the cloned voice');
});

test('the clone queue default deadline is 240000ms, so a slow fal job is not cut off early', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'app/api/generate-asset/route.ts'), 'utf8');
  assert.match(source, /const FAL_CLONE_QUEUE_DEADLINE_DEFAULT_MS = 240000;/,
    'the default clone deadline stays 240000ms; the old 50000ms default abandoned real fal jobs as "did not finish in time"');
});

test('voice cloning without a transcript is a 400 and never reaches fal', async () => {
  let fetched = false;
  const route = loadRoute({
    fetch: async () => { fetched = true; throw new Error('must not be called'); },
  });
  const response = await post(route, {
    type: 'voice', prompt: 'A line', voiceTool: 'f5-clone', referenceAudioUrl: 'https://media.test/clip.mp3',
  });
  assert.equal(response.status, 400);
  const data = await response.json();
  assert.match(data.error, /reference clip/);
  assert.equal(fetched, false);
});

test('a failed cloning call takes the never-show-the-creator path, with no substitute voice', async () => {
  const calls = [];
  const route = loadRoute({
    fetch: async (url) => {
      calls.push(String(url));
      return Response.json({ detail: 'Internal error' }, { status: 500 });
    },
  });
  const response = await post(route, {
    type: 'voice', prompt: 'A line', voiceTool: 'f5-clone',
    referenceAudioUrl: 'https://media.test/clip.mp3', referenceText: 'the words in the clip',
  });
  assert.equal(response.status, 502);
  const data = await response.json();
  assert.equal(data.error, 'This generation is temporarily unavailable. The site administrator has been notified.');
  assert.equal(calls.some(url => url.includes('hf.space')), false, 'Kokoro is never asked to fake the cloned voice');
});

test('a cloning billing failure is the same generic 502 (admin alerted, creator never told)', async () => {
  const route = loadRoute({
    fetch: async () => Response.json({ detail: 'Insufficient credits' }, { status: 402 }),
  });
  const response = await post(route, {
    type: 'voice', prompt: 'A line', voiceTool: 'f5-clone',
    referenceAudioUrl: 'https://media.test/clip.mp3', referenceText: 'the words in the clip',
  });
  assert.equal(response.status, 502);
  const data = await response.json();
  assert.equal(data.error, 'This generation is temporarily unavailable. The site administrator has been notified.');
});

test('a cloning connection failure is the same generic 502', async () => {
  const route = loadRoute({
    fetch: async () => { throw new Error('socket hang up'); },
  });
  const response = await post(route, {
    type: 'voice', prompt: 'A line', voiceTool: 'f5-clone',
    referenceAudioUrl: 'https://media.test/clip.mp3', referenceText: 'the words in the clip',
  });
  assert.equal(response.status, 502);
  const data = await response.json();
  assert.equal(data.error, 'This generation is temporarily unavailable. The site administrator has been notified.');
});

console.log('voice-fal-tools: catalog, registry, request shapes and action checks passed');
