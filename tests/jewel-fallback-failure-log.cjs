const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const repoLoad = require('./load.cjs');

const root = path.resolve(__dirname, '..');

// Same sandbox approach as tests/jewel-agent.cjs — the REAL Muse client
// and the REAL Agnes-backed fallback provider behind a mocked fetch —
// with one difference: lib/failure-log is stubbed with a recording stub,
// so these tests can see exactly what the Jewel route writes to the
// site's failure log. The blind spot under test: when Muse fails and
// the fallback ALSO fails (or answers empty, or was never configured),
// the route used to swallow the fallback's failure whole — the user got
// the unavailable message and the failure log showed only the Muse
// leg, so a dead backup was silent. These tests pin that the fallback's
// own failure is recorded (kind "jewel", source "jewel/fallback", with
// its status and provider message) while every user-visible response
// stays exactly as before.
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
  const client = loadModule(path.join(root, 'lib/muse-client.ts'), sandbox, {});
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
    '../../../lib/muse-client': client,
    '../../../lib/assistant-provider': provider,
  };
  const route = loadModule(path.join(root, 'app/api/jewel/route.ts'), sandbox, stubs);
  return { route, calls, alerts, failures, respond(fn) { handler = fn; } };
}

const post = (route, body) => route.POST(new Request('https://test/api/jewel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
const project = { id: 'project-1', assets: [], controls: [], gameTools: [] };
const META_URL = 'https://api.meta.ai/v1/chat/completions';
const AGNES_URL = 'https://apihub.agnes-ai.com/v1/chat/completions';
function byProvider({ muse, agnes }) {
  return async (url, options) => {
    if (url === META_URL) { if (!muse) throw new Error('Muse was called unexpectedly.'); return muse(url, options); }
    if (url === AGNES_URL) { if (!agnes) throw new Error('The fallback provider was called unexpectedly.'); return agnes(url, options); }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };
}
const okJson = (content) => async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] }) });
const creditDown = async () => ({ ok: false, status: 402, json: async () => ({ error: { message: 'Insufficient credit balance for this account' } }) });
const answer = (reply) => ({ reply, changes: {}, manualSteps: [], needsClarification: false, outcome: 'answer', action: null });
const UNAVAILABLE = 'The AI assistant is temporarily unavailable. The site administrator has been notified. No changes were made.';
const fallbackRecords = (failures) => failures.filter((f) => f.source === 'jewel/fallback');

test('a dead fallback (Agnes refuses the key) is recorded with its own status and message, and the user still gets the exact unavailable response', async () => {
  const stack = makeStack({ env: { META_API_KEY: 'test-key', AGNES_API_KEY: 'agnes-key' } });
  stack.respond(byProvider({
    muse: creditDown,
    agnes: async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'Invalid API key provided' } }) }),
  }));
  const response = await post(stack.route, { mode: 'draft-edit', request: 'Make a wheel', history: [], project });
  assert.equal(response.status, 502);
  const data = await response.json();
  assert.equal(data.error, UNAVAILABLE, 'the user-visible response is unchanged');
  assert.equal(stack.alerts.length, 1, 'the Muse credit alert still fires exactly once');
  assert.equal(stack.alerts[0].source, 'jewel/muse');
  const records = fallbackRecords(stack.failures);
  assert.equal(records.length, 1, 'the fallback failure is recorded exactly once');
  assert.equal(records[0].kind, 'jewel');
  assert.equal(records[0].status, 401, 'the record carries the fallback status, not the Muse 402');
  assert.match(records[0].message, /Invalid API key provided/, 'the record carries the fallback provider message');
  assert.equal(records[0].email, 'creator@example.com');
  assert.equal(records[0].projectId, 'project-1');
});

test('a fallback that answers with an empty reply is recorded, and the user still gets the exact unavailable response', async () => {
  const stack = makeStack({ env: { META_API_KEY: 'test-key', AGNES_API_KEY: 'agnes-key' } });
  stack.respond(byProvider({
    muse: creditDown,
    agnes: async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '' } }] }) }),
  }));
  const response = await post(stack.route, { mode: 'draft-edit', request: 'Make a wheel', history: [], project });
  assert.equal(response.status, 502);
  const data = await response.json();
  assert.equal(data.error, UNAVAILABLE, 'the user-visible response is unchanged');
  assert.equal(stack.alerts.length, 1);
  const records = fallbackRecords(stack.failures);
  assert.equal(records.length, 1, 'the empty fallback reply is recorded exactly once');
  assert.equal(records[0].kind, 'jewel');
  assert.match(records[0].message, /empty/i, 'the record says the fallback answered empty');
});

test('an unreachable fallback is recorded, and the user still gets the exact unavailable response', async () => {
  const stack = makeStack({ env: { META_API_KEY: 'test-key', AGNES_API_KEY: 'agnes-key' } });
  stack.respond(byProvider({
    muse: creditDown,
    agnes: async () => { throw new Error('fetch failed'); },
  }));
  const response = await post(stack.route, { mode: 'draft-edit', request: 'Make a wheel', history: [], project });
  assert.equal(response.status, 502);
  const data = await response.json();
  assert.equal(data.error, UNAVAILABLE, 'the user-visible response is unchanged');
  assert.equal(stack.alerts.length, 1);
  const records = fallbackRecords(stack.failures);
  assert.equal(records.length, 1, 'the fallback connection failure is recorded exactly once');
  assert.equal(records[0].kind, 'jewel');
  assert.match(records[0].message, /did not respond/i, 'the record carries the connection failure');
});

test('when Muse fails and no fallback is configured at all, the missing backup is recorded too', async () => {
  const stack = makeStack({ env: { META_API_KEY: 'test-key' } });
  stack.respond(creditDown);
  const response = await post(stack.route, { mode: 'draft-edit', request: 'Make a wheel', history: [], project });
  assert.equal(response.status, 502);
  const data = await response.json();
  assert.equal(data.error, UNAVAILABLE, 'the user-visible response is unchanged');
  assert.equal(stack.alerts.length, 1, 'the Muse credit alert still fires exactly once');
  const records = fallbackRecords(stack.failures);
  assert.equal(records.length, 1, 'the missing backup is recorded exactly once');
  assert.equal(records[0].kind, 'jewel');
  assert.equal(records[0].status, 503);
  assert.match(records[0].message, /not configured/i, 'the record says no backup was configured');
});

test('when the fallback serves after a Muse credit failure, the creator is served and NO fallback failure is recorded', async () => {
  const stack = makeStack({ env: { META_API_KEY: 'test-key', AGNES_API_KEY: 'agnes-key' } });
  stack.respond(byProvider({
    muse: creditDown,
    agnes: okJson(answer('The fallback kept your streak going.')),
  }));
  const response = await post(stack.route, { mode: 'draft-edit', request: 'Give me an encouraging line for my show open', history: [], project });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.reply, 'The fallback kept your streak going.');
  assert.equal(stack.alerts.length, 1, 'the credit alert still fires once even though the fallback served');
  assert.equal(fallbackRecords(stack.failures).length, 0, 'a backup that works records nothing');
  assert.equal(stack.failures.length, 0, 'nothing at all is recorded on a served request');
});
