const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');

// The replacement engine (Jessica, 2027-01-01): Muse is OUT of the
// Jewel chat's completion chain — every Muse call carried a per-pull
// charge — and the Agnes-backed assistant provider is the engine. Two
// failures made the old setup fragile and both are pinned shut here:
// (1) assistantProvider() used to collapse its model list to a single
// configured model whenever TTC_AI_MODEL or TTC_AI_BASE_URL was set,
// so when Agnes reported agnes-2.5-flash "temporarily unavailable" the
// chat had nowhere else to go; the chain must be a real failover chain
// in EVERY configuration. (2) The Jewel route must never call Muse
// again — a source pin keeps museChatCompletion out of its completion
// path. The provider iterator itself must move to the next model on an
// unavailable-model reply (and on 429/5xx), and must NOT churn the
// chain on a hard failure like a refused key.
function loadProvider(sandbox) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, 'lib/assistant-provider.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports, URL, AbortSignal, console, process: sandbox.process, fetch: sandbox.fetch,
  });
  return exports;
}
// Spread into a local array: the provider runs in a vm realm, whose
// arrays fail deepEqual's prototype check even when identical.
const chainWith = (env) => [...providerWith(env).models];
const providerWith = (env) => loadProvider({ process: { env }, fetch: async () => { throw new Error('fetch not expected'); } }).assistantProvider();

test('assistantProvider returns the full ordered failover chain with TTC_AI_MODEL set', () => {
  const models = chainWith({ AGNES_API_KEY: 'k', TTC_AI_MODEL: 'my-model' });
  assert.deepEqual(models, ['my-model', 'agnes-2.5-flash', 'agnes-3.0-flash', 'agnes-2.0-flash']);
});

test('assistantProvider returns the full ordered failover chain with AGNES_MODEL set', () => {
  const models = chainWith({ AGNES_API_KEY: 'k', AGNES_MODEL: 'custom-fallback' });
  assert.deepEqual(models, ['custom-fallback', 'agnes-2.5-flash', 'agnes-3.0-flash', 'agnes-2.0-flash']);
});

test('assistantProvider returns the full ordered failover chain with neither model set', () => {
  const models = chainWith({ AGNES_API_KEY: 'k' });
  assert.deepEqual(models, ['agnes-2.5-flash', 'agnes-3.0-flash', 'agnes-2.0-flash']);
});

test('assistantProvider keeps the full chain in the old collapse case: TTC_AI_BASE_URL and TTC_AI_MODEL both set', () => {
  const models = chainWith({ TTC_AI_BASE_URL: 'https://inference.example/v1/', TTC_AI_MODEL: 'my-model', TTC_AI_API_KEY: 'k' });
  assert.deepEqual(models, ['my-model', 'agnes-2.5-flash', 'agnes-3.0-flash', 'agnes-2.0-flash'], 'a custom endpoint no longer collapses the chain to one model');
});

test('assistantProvider deduplicates a configured model that is already in the chain, order preserved', () => {
  const models = chainWith({ AGNES_API_KEY: 'k', AGNES_MODEL: 'agnes-3.0-flash' });
  assert.deepEqual(models, ['agnes-3.0-flash', 'agnes-2.5-flash', 'agnes-2.0-flash']);
});

test('assistantProvider never puts a cpk- prefixed configured model in the chain', () => {
  const models = chainWith({ AGNES_API_KEY: 'k', TTC_AI_MODEL: 'cpk-internal' });
  assert.deepEqual(models, ['agnes-2.5-flash', 'agnes-3.0-flash', 'agnes-2.0-flash']);
});

test('the Jewel route no longer calls Muse anywhere in its completion path', () => {
  const route = fs.readFileSync(path.join(root, 'app/api/jewel/route.ts'), 'utf8');
  assert.doesNotMatch(route, /museChatCompletion/, 'the route must not call the Muse completion client');
  assert.doesNotMatch(route, /museConfigured/, 'the route must not gate on Muse configuration');
  assert.doesNotMatch(route, /from\s+"[^"]*muse-client"/, 'the route must not import the Muse client at all');
  assert.doesNotMatch(route, /META_API_KEY/, 'the route must not speak of the Meta key');
  assert.match(route, /assistantChatCompletion/, 'the assistant chain is the engine');
  assert.match(route, /assistantConfigured\(\)/, 'the configured checks are assistant-only');
});

test('the provider iterator moves to the next model when the first is temporarily unavailable (the 2027-01-01 failure)', async () => {
  const sentModels = [];
  const provider = loadProvider({
    process: { env: { AGNES_API_KEY: 'k' } },
    fetch: async (url, options) => {
      const model = JSON.parse(options.body).model;
      sentModels.push(model);
      if (model === 'agnes-2.5-flash') {
        return { ok: false, status: 503, json: async () => ({ error: { message: 'Model agnes-2.5-flash is temporarily unavailable. Please try again later' } }) };
      }
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'served by the next model' } }] }) };
    },
  });
  const content = await provider.assistantChatCompletion([{ role: 'user', content: 'hi' }], {});
  assert.equal(content, 'served by the next model');
  assert.deepEqual(sentModels, ['agnes-2.5-flash', 'agnes-3.0-flash'], 'the chain fails over in order');
});

test('the provider iterator moves on when a model reports no available channel, even on a 4xx', async () => {
  const sentModels = [];
  const provider = loadProvider({
    process: { env: { AGNES_API_KEY: 'k' } },
    fetch: async (url, options) => {
      const model = JSON.parse(options.body).model;
      sentModels.push(model);
      if (model === 'agnes-2.5-flash') {
        return { ok: false, status: 400, json: async () => ({ error: { message: 'No available channel for model agnes-2.5-flash' } }) };
      }
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'served anyway' } }] }) };
    },
  });
  const content = await provider.assistantChatCompletion([{ role: 'user', content: 'hi' }], {});
  assert.equal(content, 'served anyway');
  assert.deepEqual(sentModels, ['agnes-2.5-flash', 'agnes-3.0-flash']);
});

test('the provider iterator does NOT churn the chain on a hard failure like a refused key', async () => {
  const sentModels = [];
  const provider = loadProvider({
    process: { env: { AGNES_API_KEY: 'k' } },
    fetch: async (url, options) => {
      sentModels.push(JSON.parse(options.body).model);
      return { ok: false, status: 401, json: async () => ({ error: { message: 'Invalid API key provided' } }) };
    },
  });
  await assert.rejects(
    () => provider.assistantChatCompletion([{ role: 'user', content: 'hi' }], {}),
    (error) => error.name === 'AssistantApiError' && error.status === 401 && /Invalid API key/.test(error.providerMessage),
  );
  assert.deepEqual(sentModels, ['agnes-2.5-flash'], 'a non-retryable failure stops at the first model');
});
