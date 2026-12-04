const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const repoLoad = require('./load.cjs');

const root = path.resolve(__dirname, '..');
const failureLog = repoLoad(path.join(root, 'lib/failure-log.ts'));
const presence = repoLoad(path.join(root, 'lib/presence.ts'));

/* An in-memory stand-in for the Neon tagged-template db, keyed on the
 * exact SQL shapes lib/failure-log.ts and lib/presence.ts emit. */
function makeFakeDb({ activeMinutesAgo = 10 } = {}) {
  const failures = [];
  const support = [{ id: 1, user_id: 'user-9', email: 'fan@example.test', topic: 'Comment', message: 'Love the site!', page: '/help', status: 'New' }];
  const presenceRows = [{ user_id: 'user-1', last_seen_at: new Date(Date.now() - activeMinutesAgo * 60000).toISOString(), signed_out_at: null }];
  let nextId = 1;
  async function db(strings, ...values) {
    const text = strings.join(' ');
    if (text.includes('CREATE TABLE')) return [];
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
    if (text.includes('FROM jewel_failure_log') && text.includes('reported_at IS NULL')) {
      return failures.filter(r => !r.reported_at).map(r => ({ ...r }));
    }
    if (text.includes('INSERT INTO support_messages')) {
      support.push({ id: 100 + support.length, user_id: 'system', email: 'system', topic: 'Site issue', message: values[0], page: 'jewel/failure-audit', status: 'New' });
      return [];
    }
    if (text.includes('UPDATE jewel_failure_log SET reported_at')) {
      const ids = values[0];
      for (const row of failures) if (ids.includes(row.id)) row.reported_at = new Date().toISOString();
      return [];
    }
    if (text.includes('FROM user_presence') && text.includes('COUNT')) {
      const since = new Date(values[0]).getTime();
      return [{ total: presenceRows.filter(r => r.last_seen_at && new Date(r.last_seen_at).getTime() > since).length }];
    }
    if (text.includes('user_presence')) return [];
    throw new Error('unexpected SQL: ' + text);
  }
  return { db, failures, support };
}

const audit = (db) => failureLog.runFailureAudit(db, { activityCheck: presence.anyPresenceWithin });

test('classification speaks plainly and never invents a fix', () => {
  const billing = failureLog.classifyFailure({ kind: 'generation-image', status: 402, message: 'User is locked. Reason: Exhausted balance' });
  assert.equal(billing.cls, 'billing');
  assert.match(billing.plain, /out of credits/);
  assert.match(billing.resolve, /add credit to the service account/);

  const timeout = failureLog.classifyFailure({ kind: 'jewel', status: 504, message: 'The operation timed out' });
  assert.equal(timeout.cls, 'timeout');
  assert.match(timeout.resolve, /You don't need to do anything/);

  const saveRefused = failureLog.classifyFailure({ kind: 'save', message: 'Project not found, or the save was refused for this account.' });
  assert.equal(saveRefused.cls, 'save');
  assert.match(saveRefused.resolve, /belongs to a different account/);

  const deadEnd = failureLog.classifyFailure({ kind: 'task', message: 'Return one JSON object' });
  assert.equal(deadEnd.cls, 'validation');
  assert.match(deadEnd.plain, /didn't pass the site's checks/);

  const unknown = failureLog.classifyFailure({ kind: 'jewel', message: 'something odd happened' });
  assert.equal(unknown.cls, 'unknown');
  assert.match(unknown.resolve, /needs a closer look/);
});

test('recorded details are sanitized — no secret-shaped content survives', () => {
  const dirty = 'failed with api_key=sk-abcdef0123456789 and Bearer abcdefghijklmnopqrstuvwxyz0123456789abcd plus token: xyz';
  const clean = failureLog.sanitizeFailureDetail(dirty);
  assert(!clean.includes('sk-abcdef'), 'provider key redacted');
  assert(!/bearer\s+[a-z0-9]/i.test(clean), 'bearer token redacted');
  assert(!clean.includes('abcdefghijklmnopqrstuvwxyz0123456789abcd'), 'long opaque token redacted');
  assert.equal(failureLog.sanitizeFailureDetail('Provider returned HTTP 503 from queue'), 'Provider returned HTTP 503 from queue');
});

test('a burst of identical failures becomes exactly ONE audit row, fully described', async () => {
  const { db, support } = makeFakeDb();
  for (let i = 0; i < 3; i++) {
    await failureLog.recordFailure({ kind: 'generation-image', source: 'generate-asset/image', status: 402, message: 'User is locked. Reason: Exhausted balance', email: 'maker@example.test', projectId: 'project-123', projectName: 'Neon Nights' }, db);
  }
  await failureLog.recordFailure({ kind: 'save', source: 'projects/save', message: 'connection reset by peer', email: 'maker@example.test', projectId: 'project-123', projectName: 'Neon Nights' }, db);

  const result = await audit(db);
  assert.equal(result.wrote, true);
  assert.equal(result.failures, 4);
  const auditRows = support.filter(r => r.user_id === 'system');
  assert.equal(auditRows.length, 1, 'the whole burst lands as one mailbox row');
  const message = auditRows[0].message;
  assert.match(message, /Failure audit from Jewel/);
  assert.match(message, /Neon Nights/, 'the project name rides along');
  assert(!message.includes('project-123'), 'the project id never rides along — projects are named, not numbered');
  assert.match(message, /maker@example\.test/, 'the account rides along');
  assert.match(message, /happened 3 times/, 'identical failures collapse into one counted line');
  assert.match(message, /out of credits/, 'a plain-language summary leads');
  assert.match(message, /add credit to the service account/, 'the resolve line is present');
  assert.match(message, /Not fixed yet/, 'unresolved groups say so');

  // A second sweep never re-reports what was already audited.
  const second = await audit(db);
  assert.equal(second.wrote, false);
  assert.equal(second.reason, 'no-failures');
  assert.equal(support.filter(r => r.user_id === 'system').length, 1);

  // User feedback rows are untouched by the whole machinery.
  assert.equal(support.filter(r => r.user_id === 'user-9').length, 1);
  assert.equal(support.find(r => r.user_id === 'user-9').message, 'Love the site!');
});

test('no activity in the window writes nothing, and the failures wait', async () => {
  const { db, support, failures } = makeFakeDb({ activeMinutesAgo: 60 * 6 });
  await failureLog.recordFailure({ kind: 'jewel', source: 'jewel/muse', status: 502, message: 'Bad gateway', email: 'a@example.test', projectId: 'p1', projectName: 'Show One' }, db);
  const result = await audit(db);
  assert.equal(result.wrote, false);
  assert.equal(result.reason, 'no-activity');
  assert.equal(support.filter(r => r.user_id === 'system').length, 0, 'no mailbox row without activity');
  assert.equal(failures.filter(f => !f.reported_at).length, 1, 'the failure stays unreported for a later sweep');
});

test('activity with no failures writes nothing', async () => {
  const { db, support } = makeFakeDb();
  const result = await audit(db);
  assert.equal(result.wrote, false);
  assert.equal(result.reason, 'no-failures');
  assert.equal(support.filter(r => r.user_id === 'system').length, 0);
});

test('a failure a later success clears is audited as self-resolved, with no fix demanded', async () => {
  const { db, support } = makeFakeDb();
  await failureLog.recordFailure({ kind: 'generation-video', source: 'generate-asset/video', status: 503, message: 'Service unavailable', email: 'maker@example.test', projectId: 'project-9', projectName: 'Clip Show' }, db);
  await failureLog.noteOperationSuccess({ kind: 'generation-video', email: 'maker@example.test', projectId: 'project-9' }, db);
  const result = await audit(db);
  assert.equal(result.wrote, true);
  const message = support.find(r => r.user_id === 'system').message;
  const line = message.split('\n').find(l => l.includes('Clip Show'));
  assert(line, 'the group line exists');
  assert.match(line, /happened once/, 'the count matches the recorded occurrences');
  assert.match(line, /Fixed itself — a later try worked\. You don't need to do anything\./);
  assert(!line.includes('Not fixed yet'), 'a self-resolved group makes no demand');
  assert(!line.includes('Needed:'), 'a self-resolved group carries no resolve line');
});

test('failures with no project carry no project label or id, and no audit line is a bare error code', async () => {
  const { db, support } = makeFakeDb();
  await failureLog.recordFailure({ kind: 'generation-music', source: 'generate-asset/music', status: 500, message: 'HTTP 500' }, db);
  const result = await audit(db);
  assert.equal(result.wrote, true);
  const message = support.find(r => r.user_id === 'system').message;
  assert(!message.includes('not tied to a project'), 'no project label is printed for a project-less failure');
  const groupLines = message.split('\n').filter(l => l.startsWith('• '));
  assert(groupLines.length >= 1);
  for (const line of groupLines) {
    assert.match(line, /— happened (once|twice|\d+ times) —/, 'every group line carries its count in words');
    assert(!/^\S+$/.test(line.replace('• ', '')), 'no line is a single token');
    assert(!/• HTTP \d{3} —/.test(line), 'no line leads with a raw error code');
    assert(line.includes('Not fixed yet.') || line.includes('Fixed itself'), 'every group states its resolution state');
  }
});

test('the mailbox sweep is retired — the rundown lives in the dashboard, not the mailbox', () => {
  const fs = require('node:fs');
  const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  assert(!(vercel.crons || []).some(c => c.path === '/api/cron/failure-audit'), 'vercel.json no longer schedules the failure-audit sweep');
  assert((vercel.crons || []).some(c => c.path === '/api/cron/backup'), 'the nightly backup cron is untouched');
  assert(!fs.existsSync(path.join(root, 'app/api/cron/failure-audit/route.ts')), 'the sweep route is removed — nothing writes audit rows into support_messages anymore');
  const healthRoute = fs.readFileSync(path.join(root, 'app/api/admin/health/route.ts'), 'utf8');
  assert(healthRoute.includes('isSiteOwner'), 'the rundown endpoint is gated to the site owner');
  assert(healthRoute.includes('listFailureGroups'), 'the rundown reads the failure log live');
  const alerts = fs.readFileSync(path.join(root, 'lib/admin-alerts.ts'), 'utf8');
  assert(alerts.includes('recordFailure'), 'credit alerts record into the failure log instead of writing mailbox rows');
  assert(!alerts.includes('INSERT INTO support_messages'), 'the old per-failure mailbox write is gone');
});
