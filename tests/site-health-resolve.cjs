// Site health manual resolution (Jessica, 2026-12-30): the owner can
// mark a failure group resolved from the Site health page — one group
// ("Resolve this issue") or every open group ("Resolve all") — instead
// of waiting for each group to clear on its own. These tests pin:
//  - a manual resolution moves its group from open to cleared in
//    listFailureGroups, stamped with the resolution time, under the
//    same 7-day cleared window as self-resolutions;
//  - a failure recorded AFTER a manual resolution reopens the group —
//    the stale stamp no longer applies;
//  - resolveAllFailureGroups resolves every open group and reports
//    how many;
//  - the /api/admin/health POST carries the same admin-surface gate
//    as the GET (owner, full admins, team admins — the team tier is
//    pinned in team-admin-tier.cjs), resolves one group by signature
//    or all groups, answers with the fresh rundown, and refuses a
//    body that names neither;
//  - the page carries both resolve controls.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const repoLoad = require('./load.cjs');

const root = path.resolve(__dirname, '..');
const failureLog = repoLoad(path.join(root, 'lib/failure-log.ts'));
const siteOwner = repoLoad(path.join(root, 'lib/site-owner.ts'));

function moduleFrom(file, deps = {}, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { exports, module: { exports }, require: id => deps[id] || require(id), Request, Response, Headers, URL, Date, Math, Set, console, ...globals }, { filename: file });
  return exports;
}

/* Fake db over the failure log's SQL shapes, plus the manual
 * resolutions table. The resolutions map is exposed so a test can move
 * a stamp in time. */
function makeFakeDb() {
  const failures = [];
  const resolutions = new Map();
  let nextId = 1;
  async function db(strings, ...values) {
    const text = strings.join(' ');
    if (text.includes('CREATE TABLE')) return [];
    if (text.includes('INSERT INTO jewel_failure_resolutions')) {
      resolutions.set(String(values[0]), new Date().toISOString());
      return [];
    }
    if (text.includes('FROM jewel_failure_resolutions')) {
      return [...resolutions.entries()].map(([signature, resolved_at]) => ({ signature, resolved_at }));
    }
    if (text.includes('INSERT INTO jewel_failure_log')) {
      const [kind, source, account_email, project_id, project_name, cls, summary, resolve, detail, signature] = values;
      const row = { id: nextId++, kind, source, account_email, project_id, project_name, cls, summary, resolve, detail, signature, self_resolved_at: null, reported_at: null, created_at: new Date().toISOString() };
      failures.push(row);
      return [{ id: row.id }];
    }
    if (text.includes('UPDATE jewel_failure_log SET self_resolved_at')) {
      for (const row of failures) if (!row.reported_at && !row.self_resolved_at && row.signature === values[0]) row.self_resolved_at = new Date().toISOString();
      return [];
    }
    if (text.includes('FROM jewel_failure_log')) {
      if (text.includes('self_resolved_at IS NULL')) return failures.filter(r => !r.self_resolved_at).map(r => ({ ...r }));
      if (text.includes('self_resolved_at IS NOT NULL')) return failures.filter(r => r.self_resolved_at && r.self_resolved_at >= String(values[0])).map(r => ({ ...r }));
      return failures.map(r => ({ ...r }));
    }
    throw new Error('unexpected SQL: ' + text);
  }
  return { db, failures, resolutions };
}

let currentUser = null;
function loadHealthRoute(db) {
  return moduleFrom(path.join(root, 'app/api/admin/health/route.ts'), {
    'next/server': { NextResponse: { json: (body, options) => Response.json(body, options) } },
    '../../../../lib/auth/server': { requireCreator: async () => currentUser, isAdmin: (u) => !!u && (u.role === 'admin'), isTeamAdmin: () => false, hasAdminAccess: (u) => !!u && (u.role === 'admin') },
    '../../../../lib/db': { getDb: () => db },
    '../../../../lib/site-owner': siteOwner,
    '../../../../lib/failure-log': failureLog,
  });
}

const OWNER = { id: 'owner-1', email: 'ladylovelace0627@gmail.com', role: 'admin' };
const JEWEL_FAILURE = { kind: 'jewel', source: 'jewel/muse', status: 502, message: 'Bad gateway', email: 'maker@example.test', projectId: 'project-7', projectName: 'Neon Nights' };
const JEWEL_SIGNATURE = failureLog.failureSignature({ kind: 'jewel', projectId: 'project-7', email: 'maker@example.test' });

test('a manual resolution moves its group from open to cleared, stamped with the resolution time', async () => {
  const { db, resolutions } = makeFakeDb();
  await failureLog.recordFailure(JEWEL_FAILURE, db);

  let listing = await failureLog.listFailureGroups(db);
  assert.equal(listing.open.length, 1);
  assert.equal(listing.open[0].signature, JEWEL_SIGNATURE, 'open groups carry their signature');
  assert.equal(listing.open[0].resolved, false);

  await failureLog.resolveFailureGroup(JEWEL_SIGNATURE, db);
  assert(resolutions.has(JEWEL_SIGNATURE), 'the resolution is stored against the signature');

  listing = await failureLog.listFailureGroups(db);
  assert.equal(listing.open.length, 0, 'the group leaves the open list — the Home count drops with it');
  assert.equal(listing.resolved.length, 1);
  assert.equal(listing.resolved[0].signature, JEWEL_SIGNATURE);
  assert.equal(listing.resolved[0].resolved, true);
  assert.equal(listing.resolved[0].resolvedAt, resolutions.get(JEWEL_SIGNATURE), 'resolvedAt is the manual resolution time');
  assert.ok(listing.resolved[0].resolvedAt >= listing.resolved[0].lastAt, 'the stamp is at least as recent as the last failure');

  // The same 7-day window as self-resolutions: a week later the
  // manually cleared group drops off the rundown entirely.
  listing = await failureLog.listFailureGroups(db, { now: Date.now() + 8 * 24 * 60 * 60 * 1000 });
  assert.equal(listing.open.length, 0);
  assert.equal(listing.resolved.length, 0, 'a manual resolution older than 7 days drops off the rundown');
});

test('a failure recorded after a manual resolution reopens the group', async () => {
  const { db, resolutions } = makeFakeDb();
  await failureLog.recordFailure(JEWEL_FAILURE, db);
  await failureLog.resolveFailureGroup(JEWEL_SIGNATURE, db);
  let listing = await failureLog.listFailureGroups(db);
  assert.equal(listing.open.length, 0, 'resolved by hand');

  // The same failure happens again, after the resolution stamp.
  await failureLog.recordFailure(JEWEL_FAILURE, db);
  resolutions.set(JEWEL_SIGNATURE, '2026-12-30T00:00:00.000Z'); // the stamp, before the new failure
  listing = await failureLog.listFailureGroups(db);
  assert.equal(listing.open.length, 1, 'the group is open again — the stale resolution no longer applies');
  assert.equal(listing.open[0].signature, JEWEL_SIGNATURE);
  assert.equal(listing.open[0].count, 2, 'both occurrences are in the reopened group');
  assert(!listing.resolved.some(g => g.signature === JEWEL_SIGNATURE), 'the group is not also shown as cleared');

  // Resolving it again moves the stamp and clears it again.
  await failureLog.resolveFailureGroup(JEWEL_SIGNATURE, db);
  listing = await failureLog.listFailureGroups(db);
  assert.equal(listing.open.length, 0);
  assert.equal(listing.resolved.length, 1);
});

test('resolveAllFailureGroups resolves every open group and returns the count', async () => {
  const { db } = makeFakeDb();
  await failureLog.recordFailure(JEWEL_FAILURE, db);
  await failureLog.recordFailure({ kind: 'backup-media', source: 'backup/media', message: '2 files could not be copied: projects/p1/a.png, projects/p1/b.png' }, db);
  // One group that already cleared on its own — not open, not counted.
  await failureLog.recordFailure({ kind: 'generation-video', source: 'generate-asset/video', status: 503, message: 'Service unavailable', email: 'maker@example.test', projectId: 'project-9', projectName: 'Clip Show' }, db);
  await failureLog.noteOperationSuccess({ kind: 'generation-video', email: 'maker@example.test', projectId: 'project-9' }, db);

  const count = await failureLog.resolveAllFailureGroups(db);
  assert.equal(count, 2, 'exactly the two open groups were resolved');

  const listing = await failureLog.listFailureGroups(db);
  assert.equal(listing.open.length, 0);
  assert.equal(listing.resolved.length, 3, 'both manual resolutions join the group that cleared on its own');
  assert(listing.resolved.some(g => g.signature === JEWEL_SIGNATURE));
  assert(listing.resolved.some(g => g.kind === 'backup-media'));
});

test('the health POST refuses accounts with no owner or admin access and writes nothing for them', async () => {
  const { db, resolutions } = makeFakeDb();
  await failureLog.recordFailure(JEWEL_FAILURE, db);
  const route = loadHealthRoute(db);
  for (const user of [
    { id: 'user-3', email: 'fan@example.test', role: 'user' },
    null,
  ]) {
    currentUser = user;
    const response = await route.POST({ json: async () => ({ all: true }) });
    assert.equal(response.status, 403, `refused: ${user ? user.email : 'signed-out'}`);
  }
  assert.equal(resolutions.size, 0, 'a refused POST records no resolution');
  const listing = await failureLog.listFailureGroups(db);
  assert.equal(listing.open.length, 1, 'the group is still open');
});

test('the health POST resolves one group, then all groups, and answers with the fresh rundown', async () => {
  const { db } = makeFakeDb();
  await failureLog.recordFailure(JEWEL_FAILURE, db);
  await failureLog.recordFailure({ kind: 'backup-media', source: 'backup/media', message: '2 files could not be copied: projects/p1/a.png, projects/p1/b.png' }, db);
  const route = loadHealthRoute(db);
  currentUser = OWNER;

  // The GET shape carries each group's signature, which the page
  // needs to resolve a specific group.
  const getResponse = await route.GET();
  const getData = await getResponse.json();
  assert.equal(getData.open.length, 2);
  assert(getData.open.every(g => typeof g.signature === 'string' && g.signature.length > 0), 'every open group carries its signature');

  // A body naming neither one group nor all of them is refused.
  const bad = await route.POST({ json: async () => ({}) });
  assert.equal(bad.status, 400);

  // Resolve the one group by signature.
  let response = await route.POST({ json: async () => ({ signature: JEWEL_SIGNATURE }) });
  assert.equal(response.status, 200);
  let data = await response.json();
  assert.equal(data.owner, true);
  assert.equal(data.open.length, 1);
  assert.equal(data.open[0].kind, 'backup-media', 'only the named group was resolved');
  assert(data.resolved.some(g => g.signature === JEWEL_SIGNATURE), 'the resolved group is in the cleared list');

  // Resolve all remaining groups.
  response = await route.POST({ json: async () => ({ all: true }) });
  assert.equal(response.status, 200);
  data = await response.json();
  assert.equal(data.open.length, 0, 'nothing left open — the Home notification count goes to zero');
  assert.equal(data.resolved.length, 2);
});

test('the health page carries both resolve controls and the renamed cleared heading', () => {
  const page = fs.readFileSync(path.join(root, 'app/admin/health/page.tsx'), 'utf8');
  assert(page.includes('Resolve this issue'), 'each open group gets a Resolve this issue button');
  assert(page.includes('Resolve all'), 'a Resolve all button sits above the open list');
  assert(page.includes('method: "POST"'), 'the buttons post to the health route');
  assert(page.includes('Cleared — last 7 days'), 'the cleared heading no longer claims every group cleared on its own');
  assert(!page.includes('Cleared on their own — last 7 days'), 'the old heading is gone');
});
