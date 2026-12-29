const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, mocks = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, Buffer, URL, AbortSignal, process: { env: { FAL_KEY: 'test', RUNWAYML_API_SECRET: 'test' } },
    require(name) {
      if (name === 'next/server') return { NextResponse: { json: (body, init) => Response.json(body, init) } };
      // Paid memberships (2026-12-28): the edit-video route gates
      // generations on membership. These tests run with no session,
      // and the production gate allows a session-less call (fail
      // open), so the gate is stubbed to allow and the pure rules
      // load for real.
      if (name.endsWith('lib/membership-server')) return { signedInUserMayGenerate: async () => true };
      if (name.endsWith('lib/membership')) return load('lib/membership.ts', mocks);
      if (name.startsWith('.')) return load(path.resolve(path.dirname(file), name + '.ts'), mocks);
      return require(name);
    }, ...mocks });
  return exports;
}

const QUEUE_SUBMIT = 'https://queue.fal.run/fal-ai/wan-vace-apps/video-edit';
const TASK = {
  id: 'edit-job',
  status: 'https://queue.fal.run/fal-ai/wan-vace-apps/video-edit/requests/edit-job/status',
  result: 'https://queue.fal.run/fal-ai/wan-vace-apps/video-edit/requests/edit-job',
};
const editRequest = (body) => new Request('https://test/api/edit-video', { method: 'POST', body: JSON.stringify(body) });

test('video edit submits to the fal queue (not the sync endpoint) and returns a decodable task handle', async () => {
  const calls = [];
  const route = load('app/api/edit-video/route.ts', { fetch: async (url, options) => {
    calls.push({ url, options });
    return Response.json({ request_id: TASK.id, status_url: TASK.status, response_url: TASK.result });
  } });
  const response = await route.POST(editRequest({ prompt: 'Make it night', videoUrl: 'https://test/source.mp4' }));
  assert.equal(response.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, QUEUE_SUBMIT);
  assert.ok(!calls.some(call => call.url.startsWith('https://fal.run/')), 'must not call the synchronous fal.run endpoint');
  assert.deepEqual(JSON.parse(calls[0].options.body), { prompt: 'Make it night', video_url: 'https://test/source.mp4' });
  assert.equal(calls[0].options.headers.Authorization, 'Key test');
  const data = await response.json();
  assert.equal(data.status, 'processing');
  assert.equal(data.provider, 'fal');
  assert.equal(data.model, 'fal-ai/wan-vace-apps/video-edit');
  assert.deepEqual(JSON.parse(Buffer.from(data.videoId, 'base64url').toString('utf8')), TASK);
});

test('video edit keeps its validation, missing-key, provider-error and incomplete-task behavior', async () => {
  let calls = 0;
  const noKey = load('app/api/edit-video/route.ts', { process: { env: {} }, fetch: async () => { calls += 1; } });
  const missing = await noKey.POST(editRequest({ prompt: 'Make it night', videoUrl: 'https://test/source.mp4' }));
  assert.equal(missing.status, 503);
  assert.equal((await missing.json()).error, 'FAL_KEY is not configured in Vercel.');
  assert.equal(calls, 0);

  const route = load('app/api/edit-video/route.ts', { fetch: async () => Response.json({ request_id: TASK.id, status_url: TASK.status, response_url: TASK.result }) });
  const noPrompt = await route.POST(editRequest({ prompt: '  ', videoUrl: 'https://test/source.mp4' }));
  assert.equal(noPrompt.status, 400);
  assert.equal((await noPrompt.json()).error, 'Tell me what you want changed.');
  const noVideo = await route.POST(editRequest({ prompt: 'Make it night' }));
  assert.equal(noVideo.status, 400);
  assert.equal((await noVideo.json()).error, 'A source video is required.');

  const rejected = load('app/api/edit-video/route.ts', { fetch: async () => Response.json({ detail: 'video_url is not reachable' }, { status: 422 }) });
  const rejectedResponse = await rejected.POST(editRequest({ prompt: 'Make it night', videoUrl: 'https://test/source.mp4' }));
  assert.equal(rejectedResponse.status, 422);
  assert.equal((await rejectedResponse.json()).error, 'video_url is not reachable');

  const incomplete = load('app/api/edit-video/route.ts', { fetch: async () => Response.json({ request_id: TASK.id, status_url: TASK.status }) });
  const incompleteResponse = await incomplete.POST(editRequest({ prompt: 'Make it night', videoUrl: 'https://test/source.mp4' }));
  assert.equal(incompleteResponse.status, 502);
  assert.equal((await incompleteResponse.json()).error, 'The video editor returned an incomplete task.');
});

test('a queued video edit polls through the status route to the finished video URL', async () => {
  const id = Buffer.from(JSON.stringify(TASK)).toString('base64url');
  let statusPayload = { status: 'IN_PROGRESS' };
  const route = load('app/api/generate-asset/status/route.ts', { fetch: async (url) =>
    Response.json(url === TASK.status ? statusPayload : { video: { url: 'https://fal.media/edited.mp4' }, seed: 7 }) });
  const statusUrl = `https://test/api/generate-asset/status?id=${id}&provider=fal&model=fal-ai/wan-vace-apps/video-edit`;
  const pending = await route.GET(new Request(statusUrl));
  assert.equal(pending.status, 200);
  assert.deepEqual(await pending.json(), { status: 'processing', progress: 50 });
  statusPayload = { status: 'COMPLETED' };
  const done = await route.GET(new Request(statusUrl));
  assert.equal(done.status, 200);
  const data = await done.json();
  assert.equal(data.status, 'completed');
  assert.equal(data.progress, 100);
  assert.equal(data.url, 'https://fal.media/edited.mp4');
  assert.equal(data.provider, 'fal');
});

test('the status route still rejects fal task endpoints outside the allowlist', async () => {
  let calls = 0;
  const route = load('app/api/generate-asset/status/route.ts', { fetch: async () => { calls += 1; throw new Error('Must not fetch'); } });
  const rejected = [
    // Right model family, wrong origin.
    { id: 'edit-job', status: 'https://example.com/fal-ai/wan-vace-apps/video-edit/requests/edit-job/status', result: 'https://example.com/fal-ai/wan-vace-apps/video-edit/requests/edit-job' },
    // Right origin, unapproved model path.
    { id: 'job', status: 'https://queue.fal.run/fal-ai/other-model/requests/job/status', result: 'https://queue.fal.run/fal-ai/other-model/requests/job' },
    // Allowlisted path but the URLs do not belong to the claimed request id.
    { id: 'edit-job', status: 'https://queue.fal.run/fal-ai/wan-vace-apps/video-edit/requests/someone-else/status', result: 'https://queue.fal.run/fal-ai/wan-vace-apps/video-edit/requests/someone-else' },
  ];
  for (const task of rejected) {
    const id = Buffer.from(JSON.stringify(task)).toString('base64url');
    const response = await route.GET(new Request(`https://test/api/generate-asset/status?id=${id}&provider=fal&model=fal-ai/wan-vace-apps/video-edit`));
    assert.equal(response.status, 400);
  }
  assert.equal(calls, 0);
});

test('the video edit client polls against a 60-minute deadline, not a 300-attempt cap', () => {
  // Jewel Piece 2 Half B removed the MediaEditor's own AI-edit request;
  // Jessica restored it on 2026-11-04 ("the AI is the main editing
  // tool"), so there are again two video edit clients — Jewel's executor
  // path on the project page, and the dialog — but the dialog submits
  // through the SAME shared pipeline (lib/ai-edit: /api/edit-video +
  // this shared poller), never a second implementation of its own.
  const editor = fs.readFileSync('components/MediaEditor.tsx', 'utf8');
  assert.ok(editor.includes('aiEditVideo'), 'the MediaEditor AI Edit section submits video edits through lib/ai-edit');
  const aiEditLib = fs.readFileSync('lib/ai-edit.ts', 'utf8');
  assert.ok(aiEditLib.includes('/api/edit-video'), 'lib/ai-edit submits video edits to the shared endpoint');
  assert.ok(aiEditLib.includes('pollForEditedVideoUrl'), 'lib/ai-edit polls video edits through the shared poller');

  const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  const submitAt = page.indexOf('fetch("/api/edit-video"');
  assert.ok(submitAt > -1, 'project page still submits video edits');
  const editBranch = page.slice(submitAt, submitAt + 3000);
  assert.ok(editBranch.includes('pollForEditedVideoUrl('), 'project page polls the edit through the shared poller');
  assert.ok(!editBranch.includes('attempt < 300'), 'project page no longer caps the edit at 300 attempts');

  const poller = fs.readFileSync('lib/video-edit-poll.ts', 'utf8');
  assert.ok(poller.includes('deadlineMs ?? 60 * 60 * 1000'), 'the shared poller waits against a 60-minute deadline by default');
  assert.ok(poller.includes('Video editing is still processing. Please try again in a little while.'), 'the shared poller keeps the project page still-processing message as its default');
});

test('the video edit client submits then polls the status route', () => {
  const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  const submitAt = page.indexOf('fetch("/api/edit-video"');
  assert.ok(submitAt > -1, 'project page still submits video edits');
  const editBranch = page.slice(submitAt, submitAt + 3000);
  assert.ok(editBranch.includes('pollForEditedVideoUrl('), 'project page polls for the edit result through the shared poller');
  assert.ok(editBranch.includes('saveAssetAsNew'), 'project page still stores the finished edit as a new asset');

  const poller = fs.readFileSync('lib/video-edit-poll.ts', 'utf8');
  assert.ok(poller.includes('/api/generate-asset/status'), 'the shared poller polls the status route for the edit result');
  assert.ok(poller.includes('provider=fal'), 'the shared poller polls with the fal provider');
});

test('the project page chains layered video edits through Jewel edit result turns', () => {
  const page = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
  assert.ok(page.includes('import { runEditLayerChain, type EditVideoAction, type EditLayerOutcome } from "../../../lib/edit-layer-chain";'), 'page runs the shared edit-layer chain');
  assert.ok(page.includes('runEditLayerChain(checked, { runLayer, askNext, onAnnounce'), 'the validated first action seeds the chain');
  const askAt = page.indexOf('const askNext');
  assert.ok(askAt > -1, 'page defines the result-turn step');
  const askFlow = page.slice(askAt, askAt + 2600);
  assert.ok(askFlow.includes('fetch("/api/jewel"'), 'the result turn goes to Jewel');
  assert.ok(askFlow.includes('editResult: { sourceKey: completed.action.sourceKey, prompt: completed.action.prompt, resultKey: completed.outcome.resultKey, resultName: completed.outcome.resultName, layer: completed.layer }'), 'the result turn reports the finished layer and the newest saved asset');
  assert.ok(askFlow.includes('checkedAssistantMediaAction(turnData.action, (projectRef.current || baseProject).assets)'), 'each chained action is revalidated against the current project assets');
  assert.ok(page.includes('Step ${layerNumber}: editing the next layer of your video…'), 'each layer shows its own progress');
  assert.ok(page.includes('chain.layers > 1'), 'the completion reply distinguishes a layered run');
  assert.ok(page.includes('"The edited copy is now in your draft assets. Your original and published live version are unchanged."'), 'a one-layer edit keeps its exact completion reply');
  const chain = fs.readFileSync('lib/edit-layer-chain.ts', 'utf8');
  assert.ok(chain.includes('export const MAX_EDIT_LAYERS = 5'), 'the chain caps one request at five layers');
});
