// Health plain wording (Jessica, 2026-12-04): the site-health rundown
// is written for a non-technical owner. These tests guard the style she
// approved — everyday words, projects named by name, counts in words —
// for BOTH fresh recordings (classifyFailure + the backup outcome
// messages) and rows already stored with the old technical wording
// (the read-time plain layer in listFailureGroups). No line the owner
// can see may carry storage jargon, file paths, storage keys, project
// id numbers, or a "×N" count.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const repoLoad = require('./load.cjs');

const root = path.resolve(__dirname, '..');
const failureLog = repoLoad(path.join(root, 'lib/failure-log.ts'));

const BANNED = /off-?site|snapshot|storage bucket|\bmirror\b|\baspect\b|project-\d|×|projects\/|backups\//i;

function assertPlain(text, label) {
  assert.ok(typeof text === 'string' && text.length > 0, `${label} is present`);
  assert.ok(!BANNED.test(text), `${label} carries no jargon, paths, keys, ids or symbol counts: ${JSON.stringify(text)}`);
}

test('every failure kind the system records classifies into plain words', () => {
  const inputs = [
    { kind: 'jewel', status: 402, message: 'User is locked. Reason: Exhausted balance' },
    { kind: 'jewel', status: 504, message: 'The operation timed out' },
    { kind: 'jewel', status: 429, message: 'Too many requests' },
    { kind: 'jewel', status: 500, message: 'Internal error' },
    { kind: 'jewel', status: 403, message: 'Forbidden' },
    { kind: 'jewel', message: 'something odd happened' },
    { kind: 'generation-image', status: 502, message: 'Bad gateway' },
    { kind: 'generation-video', status: 503, message: 'Service unavailable' },
    { kind: 'generation-voice', message: 'no status at all' },
    { kind: 'generation-music', status: 402, message: 'payment required' },
    { kind: 'generation-sfx', status: 504, message: 'timed out' },
    { kind: 'generation-text', status: 500, message: 'boom' },
    { kind: 'task', message: 'Return one JSON object' },
    { kind: 'validation', message: 'bad shape' },
    { kind: 'save', message: 'Project not found, or the save was refused for this account.' },
    { kind: 'save', message: 'connection reset by peer' },
    { kind: 'backup', message: 'database on fire' },
    { kind: 'backup-export', message: 'write failed' },
    { kind: 'backup-media', message: 'copy failed' },
    { kind: 'backup-data', message: 'read failed' },
    { kind: 'backup-accounts', message: 'permission denied' },
    { kind: 'asset-upload', message: 'upload failed' },
    { kind: 'asset-delete', message: 'delete failed' },
    { kind: 'trash', message: 'trash failed' },
    { kind: 'restore', message: 'restore failed' },
    { kind: 'game-room', message: 'room save failed' },
    { kind: 'feedback', message: 'feedback save failed' },
    { kind: 'support', message: 'assistant failed' },
    { kind: 'youtube', message: 'youtube failed' },
    { kind: 'search', message: 'search failed' },
    { kind: 'live', message: 'live start failed' },
    { kind: 'trivia', message: 'history failed' },
  ];
  for (const input of inputs) {
    const { plain, resolve } = failureLog.classifyFailure(input);
    assertPlain(plain, `${input.kind} summary`);
    assertPlain(resolve, `${input.kind} resolve`);
  }
});

/* Fake db over the failure log's reads plus the two enrichment reads
 * (projects by id, recent backup rows' file records). */
function makeOwnerDb({ projects = [], missing = [], failures = [] } = {}) {
  async function db(strings, ...values) {
    const text = strings.join(' ');
    if (text.includes('CREATE TABLE')) return [];
    if (text.includes('FROM jewel_failure_log')) {
      if (text.includes('self_resolved_at IS NULL')) return failures.filter(r => !r.self_resolved_at).map(r => ({ ...r }));
      if (text.includes('self_resolved_at IS NOT NULL')) return failures.filter(r => r.self_resolved_at && r.self_resolved_at >= String(values[0])).map(r => ({ ...r }));
      return failures.map(r => ({ ...r }));
    }
    if (text.includes('FROM projects')) return projects.map(r => ({ ...r }));
    if (text.includes('FROM project_backups')) return [{ asset_backup: { missing } }];
    throw new Error('unexpected SQL: ' + text);
  }
  return db;
}

function storedRow(overrides) {
  return {
    id: 1, kind: 'backup-media', source: 'backup/media', account_email: '', project_id: '', project_name: '',
    cls: 'provider-error',
    summary: 'Some media files could not be copied to the off-site backup.',
    resolve: 'The named files are not in the off-site backup yet — the next clean backup run copies them and clears this on its own.',
    detail: '', signature: '', self_resolved_at: null, created_at: new Date().toISOString(),
    ...overrides,
  };
}

test('a stored row about files that were already gone reads the way the owner approved', async () => {
  const keys = ['projects/project-1794793733922/intro.png', 'projects/project-1794793733922/outro.png'];
  const failures = [];
  // The live shape from 2026-12-03: the same failure recorded 17 times,
  // then cleared on its own.
  for (let i = 0; i < 17; i++) {
    failures.push(storedRow({
      id: i + 1,
      detail: `2 files could not be copied: ${keys.join(', ')}`,
      signature: 'backup-media||',
      self_resolved_at: new Date().toISOString(),
    }));
  }
  const db = makeOwnerDb({
    projects: [{ id: 'project-1794793733922', name: 'Update Proof Night', deleted_at: '2026-11-16T00:00:00.000Z' }],
    missing: keys,
    failures,
  });
  const listing = await failureLog.listFailureGroups(db);
  assert.equal(listing.open.length, 0);
  assert.equal(listing.resolved.length, 1);
  const group = listing.resolved[0];
  assert.equal(group.count, 17);
  assertPlain(group.plain, 'stored-row summary');
  assertPlain(group.resolve, 'stored-row resolve');
  assertPlain(group.detail, 'stored-row detail');
  assert.match(group.plain, /2 picture files in a deleted project couldn't be copied/);
  assert.match(group.detail, /Update Proof Night/);
  assert.match(group.detail, /in your Trash/);
  assert.match(group.detail, /already gone, so there was nothing to copy/);
  assert.match(group.detail, /Everything that exists is backed up/);
  const line = failureLog.formatFailureGroup(group);
  assertPlain(line, 'stored-row audit line');
  assert.match(line, /happened 17 times/);
  assert.match(line, /Fixed itself — a later try worked\. You don't need to do anything\./);
});

test('a stored row about a genuine copy failure never claims the files were already gone', async () => {
  const failures = [storedRow({
    detail: '1 file could not be copied: projects/project-55/poster.png',
    signature: 'backup-media||',
  })];
  const db = makeOwnerDb({
    projects: [{ id: 'project-55', name: 'Neon Nights', deleted_at: null }],
    missing: [], // the backup records do NOT list this file as already gone
    failures,
  });
  const listing = await failureLog.listFailureGroups(db);
  assert.equal(listing.open.length, 1);
  const group = listing.open[0];
  assertPlain(group.plain, 'genuine-failure summary');
  assertPlain(group.detail, 'genuine-failure detail');
  assert.match(group.detail, /1 picture file couldn't be copied/);
  assert.match(group.detail, /Neon Nights/);
  assert.ok(!/already gone/.test(group.detail), 'a genuine failure is not described as already gone');
  assert.match(group.resolve, /not backed up yet/);
  const line = failureLog.formatFailureGroup(group);
  assert.match(line, /happened once/);
  assert.match(line, /Not fixed yet\./);
});

test('stored rows for other kinds are re-worded and their details scrubbed of keys and ids', async () => {
  const failures = [storedRow({
    kind: 'jewel', cls: 'provider-outage',
    summary: 'A Jewel request could not finish — the provider had a problem on its side.',
    resolve: 'Nothing to fix on our side.',
    detail: 'provider choked on projects/project-1794793733922/big.png again',
    project_id: 'project-1794793733922', project_name: '',
    signature: 'jewel|project-1794793733922|',
  })];
  const db = makeOwnerDb({
    projects: [{ id: 'project-1794793733922', name: 'Update Proof Night', deleted_at: null }],
    failures,
  });
  const listing = await failureLog.listFailureGroups(db);
  assert.equal(listing.open.length, 1);
  const group = listing.open[0];
  assert.equal(group.projectName, 'Update Proof Night', 'the project is named from its id, never shown by number');
  assertPlain(group.plain, 'jewel summary');
  assertPlain(group.resolve, 'jewel resolve');
  assertPlain(group.detail, 'jewel detail');
  assert.equal(group.projectId, 'project-1794793733922', 'the id still rides in the data (the page simply never prints it)');
});

test('count phrases are words, never symbols', () => {
  assert.equal(failureLog.happenedPhrase(1), 'happened once');
  assert.equal(failureLog.happenedPhrase(2), 'happened twice');
  assert.equal(failureLog.happenedPhrase(17), 'happened 17 times');
});
