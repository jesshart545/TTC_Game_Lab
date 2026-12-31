// Site health (Jessica, 2026-12-02): the failure rundown moved OUT of
// the support mailbox into the owner's admin dashboard. These tests pin:
//  - the /api/admin/health data path: admin surfaces only — the owner,
//    full admins, and team admins (Jessica, 2026-12-30; the team tier
//    is pinned in team-admin-tier.cjs) — never regular users or the
//    signed-out, groups in the audit's shape — open groups and recently
//    self-resolved groups kept apart, identical failures collapsed
//    into one counted group, stale resolutions gone;
//  - the Home notification component: renders the attention card with
//    the count for the owner-with-open-failures case (a positive count
//    can only arrive via the gated endpoint) and renders NOTHING for a
//    zero or absent count — which is all a refused account can ever
//    produce, since the endpoint refuses them;
//  - the wiring: Home fetches the gated endpoint, the dashboard links
//    the page for the owner and team admins, the page reads the endpoint.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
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

/* Fake db over the failure log's exact SQL shapes. */
function makeFakeDb() {
  const failures = [];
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
    if (text.includes('FROM jewel_failure_log')) {
      if (text.includes('self_resolved_at IS NULL')) return failures.filter(r => !r.self_resolved_at).map(r => ({ ...r }));
      if (text.includes('self_resolved_at IS NOT NULL')) return failures.filter(r => r.self_resolved_at && r.self_resolved_at >= String(values[0])).map(r => ({ ...r }));
      return failures.map(r => ({ ...r }));
    }
    throw new Error('unexpected SQL: ' + text);
  }
  return { db, failures };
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

async function seed(db) {
  // One open group, recorded twice (collapses into one counted group).
  await failureLog.recordFailure({ kind: 'backup-media', source: 'backup/media', message: '2 files could not be copied: projects/p1/a.png, projects/p1/b.png' }, db);
  await failureLog.recordFailure({ kind: 'backup-media', source: 'backup/media', message: '2 files could not be copied: projects/p1/a.png, projects/p1/b.png' }, db);
  // One open group tied to a project and an account.
  await failureLog.recordFailure({ kind: 'jewel', source: 'jewel/muse', status: 502, message: 'Bad gateway', email: 'maker@example.test', projectId: 'project-7', projectName: 'Neon Nights' }, db);
  // One group that cleared on its own just now.
  await failureLog.recordFailure({ kind: 'generation-video', source: 'generate-asset/video', status: 503, message: 'Service unavailable', email: 'maker@example.test', projectId: 'project-9', projectName: 'Clip Show' }, db);
  await failureLog.noteOperationSuccess({ kind: 'generation-video', email: 'maker@example.test', projectId: 'project-9' }, db);
  // One group that cleared on its own 8 days ago — outside the window.
  await failureLog.recordFailure({ kind: 'save', source: 'projects/save', message: 'connection reset', email: 'old@example.test', projectId: 'project-old', projectName: 'Old Show' }, db);
  await failureLog.noteOperationSuccess({ kind: 'save', email: 'old@example.test', projectId: 'project-old' }, db);
}

test('the rundown endpoint serves the owner groups in the audit shape, open apart from resolved', async () => {
  const { db, failures } = makeFakeDb();
  await seed(db);
  const stale = failures.find(r => r.project_id === 'project-old');
  stale.self_resolved_at = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();

  currentUser = OWNER;
  const route = loadHealthRoute(db);
  const response = await route.GET();
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.owner, true);

  // Open: the two open groups only, each fully described.
  assert.equal(data.open.length, 2);
  const media = data.open.find(g => g.kind === 'backup-media');
  assert(media, 'the backup media group is open');
  assert.equal(media.count, 2, 'identical failures collapse into one counted group');
  assert.equal(media.resolved, false);
  assert.match(media.plain, /could not be copied to the off-site backup/);
  assert.ok(media.resolve.length > 0, 'an open group carries its resolve line');
  assert.ok(media.firstAt && media.lastAt, 'an open group carries its first and most recent dates');
  assert.ok(media.firstAt <= media.lastAt, 'the first date never comes after the most recent');
  assert.equal(media.resolvedAt, null, 'an open group has no cleared date');
  const jewel = data.open.find(g => g.kind === 'jewel');
  assert.equal(jewel.projectName, 'Neon Nights');
  assert.equal(jewel.projectId, 'project-7');
  assert.equal(jewel.email, 'maker@example.test');

  // Resolved: only the group that cleared within the last 7 days.
  assert.equal(data.resolved.length, 1);
  assert.equal(data.resolved[0].kind, 'generation-video');
  assert.equal(data.resolved[0].resolved, true);
  const clipRow = failures.find(r => r.project_id === 'project-9');
  assert.equal(data.resolved[0].firstAt, clipRow.created_at, 'a cleared group still reports when it happened');
  assert.equal(data.resolved[0].resolvedAt, clipRow.self_resolved_at, 'a cleared group reports when it cleared');
  assert(![...data.open, ...data.resolved].some(g => g.projectId === 'project-old'), 'a resolution older than 7 days drops off the rundown');
});

test('the rundown reports the exact first, most recent, and cleared dates', async () => {
  const { db, failures } = makeFakeDb();
  await seed(db);
  const media = failures.filter(r => r.kind === 'backup-media');
  media[0].created_at = '2026-12-20T18:00:00.000Z';
  media[1].created_at = '2026-12-28T18:00:00.000Z';
  const clip = failures.find(r => r.project_id === 'project-9');
  clip.created_at = '2026-12-21T18:00:00.000Z';
  clip.self_resolved_at = '2026-12-29T18:00:00.000Z';
  const stale = failures.find(r => r.project_id === 'project-old');
  stale.self_resolved_at = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();

  currentUser = OWNER;
  const route = loadHealthRoute(db);
  const response = await route.GET();
  assert.equal(response.status, 200);
  const data = await response.json();
  const mediaGroup = data.open.find(g => g.kind === 'backup-media');
  assert.equal(mediaGroup.firstAt, '2026-12-20T18:00:00.000Z', 'firstAt is the earliest occurrence in the group');
  assert.equal(mediaGroup.lastAt, '2026-12-28T18:00:00.000Z', 'lastAt is the most recent occurrence in the group');
  assert.equal(mediaGroup.resolvedAt, null);
  assert.equal(data.resolved.length, 1);
  assert.equal(data.resolved[0].firstAt, '2026-12-21T18:00:00.000Z');
  assert.equal(data.resolved[0].lastAt, '2026-12-21T18:00:00.000Z');
  assert.equal(data.resolved[0].resolvedAt, '2026-12-29T18:00:00.000Z', 'resolvedAt is when the group cleared');
});

test('the rundown endpoint refuses accounts with no owner or admin access', async () => {
  const { db } = makeFakeDb();
  await seed(db);
  const route = loadHealthRoute(db);
  for (const user of [
    { id: 'user-3', email: 'fan@example.test', role: 'user' },           // a regular account
    null,                                                                // signed out
  ]) {
    currentUser = user;
    const response = await route.GET();
    assert.equal(response.status, 403, `refused: ${user ? user.email : 'signed-out'}`);
    const data = await response.json();
    assert(!('open' in data) && !('resolved' in data), 'a refusal leaks no failure data');
  }
});

test('the rundown endpoint also serves a full admin (the admin-surface tier)', async () => {
  const { db } = makeFakeDb();
  await seed(db);
  const route = loadHealthRoute(db);
  currentUser = { id: 'admin-2', email: 'other-admin@example.test', role: 'admin' };
  const response = await route.GET();
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.open.length, 2, 'a full admin reads the same rundown as the owner');
});

function loadNotice() {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, 'components/OwnerHealthNotice.tsx'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const LinkStub = (props) => React.createElement('a', { href: props.href, className: props.className, style: props.style }, props.children);
  vm.runInNewContext(code, {
    exports, module: { exports }, console,
    require: id => id === 'next/link' ? { __esModule: true, default: LinkStub } : require(id),
  }, { filename: 'OwnerHealthNotice.tsx' });
  return exports.default;
}

test('the Home notification renders the attention card only for a positive owner count', () => {
  const Notice = loadNotice();
  const withIssues = renderToStaticMarkup(React.createElement(Notice, { openCount: 3 }));
  assert(withIssues.includes('Site issues need your attention: 3'), 'the card names the count');
  assert(withIssues.includes('href="/admin/health"'), 'the card links to the rundown');
  assert.equal(renderToStaticMarkup(React.createElement(Notice, { openCount: 0 })), '', 'zero unresolved renders nothing');
  // Every non-owner account lands here: the endpoint refused them, so
  // their count never resolves to a number at all.
  assert.equal(renderToStaticMarkup(React.createElement(Notice, { openCount: null })), '', 'no count (any non-owner) renders nothing');
});

test('the notification and page are wired to the gated endpoint, end to end', () => {
  const home = fs.readFileSync(path.join(root, 'app/home-page.tsx'), 'utf8');
  assert(home.includes('fetch("/api/admin/health"'), 'Home asks the owner-gated endpoint for the count');
  assert(home.includes('<OwnerHealthNotice openCount={healthOpenCount} />'), 'Home renders the notice from that count alone');
  const dashboard = fs.readFileSync(path.join(root, 'app/admin/page.tsx'), 'utf8');
  assert(dashboard.includes('{(owner||teamAdmin)&&<li><Link href="/admin/health">Site health</Link>'), 'the dashboard links Site health for the owner and team admins');
  const page = fs.readFileSync(path.join(root, 'app/admin/health/page.tsx'), 'utf8');
  assert(page.includes('fetch("/api/admin/health"'), 'the health page reads the rundown endpoint');
  assert(page.indexOf('Needs attention') < page.indexOf('Cleared — last 7 days'), 'unresolved groups render before cleared ones');
  assert(page.includes('Not resolved yet. Needed: '), 'open groups state what is needed');
  assert(page.includes('Cleared on its own — a later try worked.'), 'resolved groups say they cleared on their own');
  assert(page.includes('First happened'), 'the health page shows when each group first happened');
  assert(page.includes('Most recent'), 'the health page shows each group\'s most recent occurrence');
  assert(page.includes('Cleared {cleared}'), 'the health page shows when a cleared group cleared');
  assert(page.includes('America/Chicago'), 'the health page dates are Chicago dates');
});
