const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const repoLoad = require('./load.cjs');

const root = path.resolve(__dirname, '..');

// Same sandbox approach as tests/jewel-agent.cjs — the REAL
// Agnes-backed assistant provider (Jewel's engine since Muse was
// removed from the chat's completion chain on 2027-01-01) behind a
// mocked fetch — with one difference: lib/failure-log is stubbed with
// a recording stub, so these tests can see exactly what the Jewel
// route writes to the site's failure log. The blind spot under test:
// when the engine cannot produce a message (it throws, answers empty,
// or was never configured), the failure must be recorded (kind
// "jewel", source "jewel", with its status and provider message) so a
// dead engine is never silent — the guarantee PR #371 first pinned for
// the old fallback leg, carried over to the engine itself. Muse is
// never called: the fetch router throws if the Meta URL is touched.
function loadModule(file, sandbox, stubs) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports, Buffer, URL, AbortSignal, console, setTimeout, clearTimeout, crypto: require('node:crypto').webcrypto,
    process: sandbox.process, fetch: sandbox.fetch,
    require(name) {
      if (stubs && name in stubs) return stubs[name];
      if (name.startsWith('../../../lib/')) return repoLoad(path.join(root, name.replace(/^\.\.\/\.\.\/\.\.\//, '') + '.ts'));
      if (name.startsWith('.')) return loadModule(path.resolve(path.dirname(file), name + '.ts'), sandbox, stubs);
      return require(name);
    },
  });
  return exports;
}

function makeStack({ env = {}, email = 'creator@example.com' } = {}) {
  const calls = [];
  const alerts = [];
  const failures = [];
  let handler = async () => { throw new Error('No provider response was queued for this test.'); };
  const sandbox = {
    process: { env },
    fetch: async (url, options) => { calls.push({ url: String(url), options }); return handler(String(url), options); },
  };
  const provider = loadModule(path.join(root, 'lib/assistant-provider.ts'), sandbox, {});
  const stubs = {
    'next/server': { NextResponse: { json: (body, init) => Response.json(body, init) } },
    '../../../lib/auth/server': { requireCreator: async () => ({ email }) },
    '../../../lib/admin-alerts': {
      isCreditError: (status, message) => status === 402 || /insufficient credit|not enough credit|credit balance|out of credit|exceeded.*quota|quota.*exceeded|billing|payment required/i.test(String(message || '')),
      notifyAdminOfCreditIssue: async (source, detail) => { alerts.push({ source, detail }); },
    },
    '../../../lib/failure-log': {
      recordFailure: async (input) => { failures.push({ ...input }); },
      noteOperationSuccess: async () => {},
    },
    '../../../lib/assistant-provider': provider,
  };
  const route = loadModule(path.join(root, 'app/api/jewel/route.ts'), sandbox, stubs);
  return { route, calls, alerts, failures, respond(fn) { handler = fn; } };
}

const post = (route, body) => route.POST(new Request('https://test/api/jewel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
const project = { id: 'project-1', assets: [], controls: [], gameTools: [] };
const META_URL = 'https://api.meta.ai/v1/chat/completions';
const AGNES_URL = 'https://apihub.agnes-ai.com/v1/chat/completions';
function agnesOnly(agnes) {
  return async (url, options) => {
    if (url === META_URL) throw new Error('Muse was called unexpectedly — it is out of the chat chain.');
    if (url === AGNES_URL) return agnes(url, options);
    throw new Error(`Unexpected fetch URL: ${url}`);
  };
}
const okJson = (content) => async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] }) });
const answer = (reply) => ({ reply, changes: {}, manualSteps: [], needsClarification: false, outcome: 'answer', action: null });
const UNAVAILABLE = 'The AI assistant is temporarily unavailable. The site administrator has been notified. No changes were made.';
const engineRecords = (failures) => failures.filter((f) => f.source === 'jewel');

test('a dead engine (Agnes refuses the key) is recorded with its own status and message, and the user gets the engine failure response', async () => {
  const stack = makeStack({ env: { AGNES_API_KEY: 'agnes-key' } });
  stack.respond(agnesOnly(async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'Invalid API key provided' } }) })));
  const response = await post(stack.route, { mode: 'draft-edit', request: 'Make a wheel', history: [], project });
  assert.equal(response.status, 401, 'the provider status passes through, as it did for the Muse leg');
  const data = await response.json();
  assert.equal(data.error, 'Jewel request failed: Invalid API key provided', 'a non-credit engine failure surfaces its provider message, as the Muse leg used to');
  assert.equal(stack.alerts.length, 0, 'no credit alert for a non-credit failure');
  const records = engineRecords(stack.failures);
  assert.equal(records.length, 1, 'the engine failure is recorded exactly once');
  assert.equal(records[0].kind, 'jewel');
  assert.equal(records[0].status, 401, 'the record carries the engine status');
  assert.match(records[0].message, /Invalid API key provided/, 'the record carries the engine provider message');
  assert.equal(records[0].email, 'creator@example.com');
  assert.equal(records[0].projectId, 'project-1');
});

test('an engine credit failure is recorded, alerts the admin exactly once, and the user gets the exact unavailable response', async () => {
  const stack = makeStack({ env: { AGNES_API_KEY: 'agnes-key' } });
  stack.respond(agnesOnly(async () => ({ ok: false, status: 402, json: async () => ({ error: { message: 'Insufficient credit balance for this account' } }) })));
  const response = await post(stack.route, { mode: 'draft-edit', request: 'Make a wheel', history: [], project });
  assert.equal(response.status, 502);
  const data = await response.json();
  assert.equal(data.error, UNAVAILABLE, 'the user-visible unavailable response is unchanged');
  assert.equal(stack.alerts.length, 1, 'the credit alert fires exactly once');
  assert.equal(stack.alerts[0].source, 'jewel');
  const records = engineRecords(stack.failures);
  assert.equal(records.length, 1, 'the credit failure is recorded exactly once');
  assert.equal(records[0].kind, 'jewel');
  assert.equal(records[0].status, 402);
  assert.match(records[0].message, /Insufficient credit balance/);
});

test('an engine that answers with an empty reply is recorded, and the failure surfaces to the user', async () => {
  const stack = makeStack({ env: { AGNES_API_KEY: 'agnes-key' } });
  stack.respond(agnesOnly(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '' } }] }) })));
  const response = await post(stack.route, { mode: 'draft-edit', request: 'Make a wheel', history: [], project });
  assert.equal(response.status, 502);
  const data = await response.json();
  assert.match(data.error, /empty reply/i, 'the empty reply surfaces as the engine failure it is');
  assert.equal(stack.alerts.length, 0);
  const records = engineRecords(stack.failures);
  assert.equal(records.length, 1, 'the empty reply is recorded exactly once');
  assert.equal(records[0].kind, 'jewel');
  assert.match(records[0].message, /empty/i, 'the record says the engine answered empty');
});

test('an unreachable engine is recorded, and the user gets the did-not-respond response', async () => {
  const stack = makeStack({ env: { AGNES_API_KEY: 'agnes-key' } });
  stack.respond(agnesOnly(async () => { throw new Error('fetch failed'); }));
  const response = await post(stack.route, { mode: 'draft-edit', request: 'Make a wheel', history: [], project });
  assert.equal(response.status, 504);
  const data = await response.json();
  assert.equal(data.error, 'The AI service did not respond in time. No changes were made. Please try your request again.');
  assert.equal(stack.alerts.length, 0);
  const records = engineRecords(stack.failures);
  assert.equal(records.length, 1, 'the connection failure is recorded exactly once');
  assert.equal(records[0].kind, 'jewel');
  assert.match(records[0].message, /did not respond/i, 'the record carries the connection failure');
});

test('with no engine configured at all, POST returns 503 configured:false and GET reports unconfigured', async () => {
  const stack = makeStack({ env: {} });
  const getResponse = await stack.route.GET();
  assert.equal(getResponse.status, 200);
  assert.deepEqual(await getResponse.json(), { configured: false });
  const response = await post(stack.route, { mode: 'draft-edit', request: 'Make a wheel', history: [], project });
  assert.equal(response.status, 503);
  const data = await response.json();
  assert.equal(data.configured, false);
  assert.match(data.error, /AGNES_API_KEY/, 'the guard names the engine key that is missing');
  assert.equal(stack.failures.length, 0, 'no completion was attempted, so nothing is recorded');
  assert.equal(stack.calls.length, 0, 'no provider is called');
});

test('when the engine serves, the creator is served and NO failure is recorded — and Muse is never called', async () => {
  const stack = makeStack({ env: { META_API_KEY: 'test-key', AGNES_API_KEY: 'agnes-key' } });
  stack.respond(agnesOnly(okJson(answer('The engine kept your streak going.'))));
  const response = await post(stack.route, { mode: 'draft-edit', request: 'Give me an encouraging line for my show open', history: [], project });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.reply, 'The engine kept your streak going.');
  assert.equal(stack.alerts.length, 0);
  assert.equal(stack.failures.length, 0, 'nothing at all is recorded on a served request');
  assert.equal(stack.calls.filter((call) => call.url === META_URL).length, 0, 'Muse is never called, even with a Meta key present');
  assert.ok(stack.calls.length >= 1 && stack.calls.every((call) => call.url === AGNES_URL), 'every call goes to the assistant engine');
});
