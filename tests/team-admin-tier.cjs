// Team admin tier (Jessica, 2026-12-30): biscoe1972@gmail.com is added
// as a LIMITED admin — "just the user list and site issues and so on
// and so forth; he shouldn't be able to see into everyone else's
// individual projects the same way I do." These tests pin the tier:
//  - isTeamAdmin reads TEAM_ADMIN_EMAILS exactly the way isAdmin reads
//    ADMIN_EMAILS (comma-separated, trimmed, case-insensitive), and
//    hasAdminAccess is the two tiers together — while isAdmin itself
//    is NOT widened, so a team admin is never a full admin;
//  - the admin surfaces accept the tier: /api/me's admin flag (the
//    Admin door), the /api/admin/users list, the /api/help admin
//    branch + PATCH, and the /api/admin/health rundown GET + POST;
//  - the tier buys NO project access: /api/projects still returns
//    only the team admin's own projects, and backups and the lifetime
//    stamp still refuse him — those gates stay isAdmin-only, in
//    behavior and in source.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const repoLoad = require('./load.cjs');

const root = path.resolve(__dirname, '..');
const siteOwner = repoLoad(path.join(root, 'lib/site-owner.ts'));
const presence = repoLoad(path.join(root, 'lib/presence.ts'));
const failureLog = repoLoad(path.join(root, 'lib/failure-log.ts'));

function moduleFrom(file, deps = {}, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { exports, module: { exports }, require: id => deps[id] || require(id), Request, Response, Headers, URL, Date, Math, Set, Map, JSON, Promise, console, setTimeout, clearTimeout, ...globals }, { filename: file });
  return exports;
}

/* The REAL lib/auth/server, with Neon Auth stubbed out and a
 * controllable env + session: requireCreator answers currentUser, and
 * the helpers read fakeEnv at call time — the production code paths,
 * env parsing included. */
let currentUser = null;
const fakeEnv = {
  NEON_AUTH_BASE_URL: 'https://auth.example.test',
  NEON_AUTH_COOKIE_SECRET: 'test-secret-that-is-long-enough-for-auth',
  ADMIN_EMAILS: '',
  TEAM_ADMIN_EMAILS: 'biscoe1972@gmail.com',
};
const authServer = moduleFrom(path.join(root, 'lib/auth/server.ts'), {
  '@neondatabase/auth/next/server': { createNeonAuth: () => ({ getSession: async () => ({ user: currentUser }) }) },
}, { process: { env: fakeEnv } });

const OWNER = { id: 'owner-1', email: 'ladylovelace0627@gmail.com', role: 'admin' };
const TEAM = { id: 'team-1', email: 'biscoe1972@gmail.com', role: 'user' };
const FULL = { id: 'admin-2', email: 'other-admin@example.test', role: 'admin' };
const FAN = { id: 'user-9', email: 'fan@example.test', role: 'user' };

const nextServer = { NextResponse: { json: (body, options) => Response.json(body, options) } };

test('isTeamAdmin matches the TEAM_ADMIN_EMAILS list the way isAdmin matches ADMIN_EMAILS', () => {
  fakeEnv.TEAM_ADMIN_EMAILS = 'biscoe1972@gmail.com';
  assert.equal(authServer.isTeamAdmin(TEAM), true, 'the listed account is a team admin');
  assert.equal(authServer.isTeamAdmin({ email: 'Biscoe1972@Gmail.com' }), true, 'case does not matter');
  assert.equal(authServer.isTeamAdmin(FAN), false, 'an unlisted account is not');
  assert.equal(authServer.isTeamAdmin(OWNER), false, 'the owner is not on the team list');
  assert.equal(authServer.isTeamAdmin(null), false, 'signed out is not');
  assert.equal(authServer.isTeamAdmin({}), false, 'no email is not');
  assert.equal(authServer.isTeamAdmin({ email: '' }), false, 'an empty email is not');

  fakeEnv.TEAM_ADMIN_EMAILS = ' first@example.test , Second@Example.Test ';
  assert.equal(authServer.isTeamAdmin({ email: 'first@example.test' }), true, 'entries are trimmed');
  assert.equal(authServer.isTeamAdmin({ email: 'second@example.test' }), true, 'every entry on the list counts');
  assert.equal(authServer.isTeamAdmin(TEAM), false, 'an account off the new list is out');

  fakeEnv.TEAM_ADMIN_EMAILS = '';
  assert.equal(authServer.isTeamAdmin(TEAM), false, 'an empty list makes nobody a team admin');
  delete fakeEnv.TEAM_ADMIN_EMAILS;
  assert.equal(authServer.isTeamAdmin(TEAM), false, 'an unset list makes nobody a team admin');
  fakeEnv.TEAM_ADMIN_EMAILS = 'biscoe1972@gmail.com';
});

test('the team tier never widens isAdmin, and hasAdminAccess is exactly the two tiers', () => {
  fakeEnv.ADMIN_EMAILS = '';
  fakeEnv.TEAM_ADMIN_EMAILS = 'biscoe1972@gmail.com';
  assert.equal(authServer.isAdmin(TEAM), false, 'a team admin is NOT a full admin — project gates read isAdmin');
  assert.equal(authServer.isAdmin(FULL), true, 'the admin role still counts');
  assert.equal(authServer.hasAdminAccess(TEAM), true, 'team admin has admin-surface access');
  assert.equal(authServer.hasAdminAccess(FULL), true, 'full admin has admin-surface access');
  assert.equal(authServer.hasAdminAccess(OWNER), true, 'the owner has admin-surface access');
  assert.equal(authServer.hasAdminAccess(FAN), false, 'a regular account has neither tier');
  assert.equal(authServer.hasAdminAccess(null), false, 'signed out has neither tier');

  fakeEnv.ADMIN_EMAILS = 'biscoe1972@gmail.com';
  assert.equal(authServer.isAdmin(TEAM), true, 'the ADMIN_EMAILS path to full admin is unchanged');
  fakeEnv.ADMIN_EMAILS = '';
});

test('/api/me raises the Admin door for a team admin and nobody new', async () => {
  const route = moduleFrom(path.join(root, 'app/api/me/route.ts'), {
    'next/server': nextServer,
    '../../../lib/auth/server': authServer,
    '../../../lib/membership-server': { getMembership: async () => null },
  });
  fakeEnv.TEAM_ADMIN_EMAILS = 'biscoe1972@gmail.com';

  currentUser = TEAM;
  let body = await (await route.GET()).json();
  assert.equal(body.admin, true, 'the team admin sees the Admin door');
  assert.equal(body.email, 'biscoe1972@gmail.com');

  currentUser = FULL;
  body = await (await route.GET()).json();
  assert.equal(body.admin, true, 'a full admin still sees the Admin door');

  currentUser = FAN;
  body = await (await route.GET()).json();
  assert.equal(body.admin, false, 'a regular account does not');

  currentUser = null;
  body = await (await route.GET()).json();
  assert.equal(body.admin, false, 'signed out does not');
  assert.equal(body.email, null);
});

function loadUsersRoute() {
  const authRows = [
    { id: 'owner-1', email: 'ladylovelace0627@gmail.com', name: 'Lady Lovelace', createdAt: '2026-07-01T00:00:00Z' },
    { id: 'team-1', email: 'biscoe1972@gmail.com', name: 'Biscoe', createdAt: '2026-08-01T00:00:00Z' },
  ];
  const presenceRows = [{ user_id: 'team-1', last_seen_at: new Date(Date.now() - 5 * 60000).toISOString(), signed_out_at: null }];
  async function fakeDb(strings) {
    const text = strings.join(' ');
    if (text.includes('neon_auth.user')) return authRows;
    if (text.includes('FROM user_presence')) return presenceRows;
    return [];
  }
  return moduleFrom(path.join(root, 'app/api/admin/users/route.ts'), {
    'next/server': nextServer,
    '../../../../lib/auth/server': authServer,
    '../../../../lib/db': { getDb: () => fakeDb, getAuthDb: () => fakeDb },
    '../../../../lib/site-owner': siteOwner,
    '../../../../lib/presence': presence,
    '../../../../lib/membership-server': { ensureMembershipSchema: async () => {} },
    '../../../../lib/membership': repoLoad(path.join(root, 'lib/membership.ts')),
  });
}

test('the user list serves a team admin — without the owner-only presence data', async () => {
  fakeEnv.TEAM_ADMIN_EMAILS = 'biscoe1972@gmail.com';
  const route = loadUsersRoute();

  currentUser = TEAM;
  let response = await route.GET();
  assert.equal(response.status, 200, 'the team admin gets the user list');
  let body = await response.json();
  assert.equal(body.users.length, 2);
  assert(body.users.every(u => !('presence' in u)), 'presence stays the owner\u2019s alone — no presence data rides along for a team admin');

  currentUser = OWNER;
  response = await route.GET();
  assert.equal(response.status, 200);
  body = await response.json();
  assert(body.users.some(u => 'presence' in u), 'the owner still gets presence, exactly as before');

  currentUser = FAN;
  response = await route.GET();
  assert.equal(response.status, 403, 'a regular account is still refused');
});

function loadHelpRoute() {
  const rows = [
    { id: 1, user_id: 'user-1', email: 'fan@example.test', topic: 'Comment', message: 'Great site', page: '/help', status: 'New', admin_reply: null, admin_reply_at: null },
    { id: 2, user_id: 'system', email: 'system', topic: 'Site issue', message: '[Automated alert] jewel/muse: HTTP 402', page: 'jewel/muse', status: 'New', admin_reply: null, admin_reply_at: null },
    { id: 3, user_id: 'system', email: 'system', topic: 'Site issue', message: 'Failure audit from Jewel — 2 failures', page: 'jewel/failure-audit', status: 'New', admin_reply: null, admin_reply_at: null },
  ];
  async function fakeDb(strings, ...values) {
    const text = strings.join(' ');
    if (text.includes('CREATE TABLE') || text.includes('ALTER TABLE')) return [];
    if (text.includes('GROUP BY')) return [{ is_system: false, total: 1 }, { is_system: true, total: 2 }];
    if (text.includes("user_id<>'system'")) return rows.filter(r => r.user_id !== 'system');
    if (text.includes("user_id='system'")) return rows.filter(r => r.user_id === 'system');
    if (text.includes('WHERE user_id')) return rows.filter(r => r.user_id === values[0]);
    return [];
  }
  return moduleFrom(path.join(root, 'app/api/help/route.ts'), {
    'next/server': nextServer,
    '../../../lib/auth/server': authServer,
    '../../../lib/db': { getDb: () => fakeDb },
    '../../../lib/feedback-email': { sendFeedbackEmail: async () => ({ sent: true }), sendFeedbackReply: async () => ({ sent: true }) },
    '../../../lib/site-owner': siteOwner,
    '../../../lib/failure-log': { recordFailure: async () => {} },
  }, { console: { ...console, error: () => {} } });
}

test('the mailbox serves a team admin (flagged as such) and takes his status updates', async () => {
  fakeEnv.TEAM_ADMIN_EMAILS = 'biscoe1972@gmail.com';
  const route = loadHelpRoute();
  const patch = (body) => route.PATCH(new Request('https://example.test/api/help', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

  currentUser = TEAM;
  let body = await (await route.GET(new Request('https://example.test/api/help'))).json();
  assert.equal(body.admin, true, 'the team admin gets the admin branch');
  assert.equal(body.teamAdmin, true, 'the response says he is a team admin — the dashboard health link keys off it');
  assert.equal(body.owner, false, 'he is not the owner');
  assert.equal(body.messages.length, 3, 'he reads the full mailbox, both sides');
  assert.deepEqual(body.counts, { user: 1, system: 2 }, 'the tab counts ride along');

  body = await (await route.GET(new Request('https://example.test/api/help?view=system'))).json();
  assert.deepEqual(body.messages.map(m => m.id), [2, 3], 'the system-alerts side is his too');

  let response = await patch({ id: 1, status: 'Reviewed' });
  assert.equal(response.status, 200, 'his status updates save');
  assert.equal((await response.json()).ok, true);

  currentUser = { id: 'user-1', email: 'fan@example.test', role: 'user' };
  body = await (await route.GET(new Request('https://example.test/api/help'))).json();
  assert.equal(body.admin, false, 'a regular account keeps the personal view');
  assert.deepEqual(body.messages.map(m => m.id), [1], 'a regular account sees only its own messages');
  response = await patch({ id: 1, status: 'Resolved' });
  assert.equal(response.status, 403, 'a regular account still cannot update statuses');
});

/* Fake db over the failure log's SQL shapes, plus the manual
 * resolutions table (the site-health-resolve.cjs harness). */
function makeHealthFakeDb() {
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

const JEWEL_FAILURE = { kind: 'jewel', source: 'jewel/muse', status: 502, message: 'Bad gateway', email: 'maker@example.test', projectId: 'project-7', projectName: 'Neon Nights' };
const JEWEL_SIGNATURE = failureLog.failureSignature({ kind: 'jewel', projectId: 'project-7', email: 'maker@example.test' });

test('the site-health rundown serves a team admin, GET and resolve POST alike', async () => {
  fakeEnv.TEAM_ADMIN_EMAILS = 'biscoe1972@gmail.com';
  const { db, resolutions } = makeHealthFakeDb();
  await failureLog.recordFailure(JEWEL_FAILURE, db);
  const route = moduleFrom(path.join(root, 'app/api/admin/health/route.ts'), {
    'next/server': nextServer,
    '../../../../lib/auth/server': authServer,
    '../../../../lib/db': { getDb: () => db },
    '../../../../lib/site-owner': siteOwner,
    '../../../../lib/failure-log': failureLog,
  });

  currentUser = TEAM;
  let response = await route.GET();
  assert.equal(response.status, 200, 'the team admin reads the rundown');
  let data = await response.json();
  assert.equal(data.owner, true, 'the response shape is unchanged');
  assert.equal(data.open.length, 1);

  response = await route.POST({ json: async () => ({ signature: JEWEL_SIGNATURE }) });
  assert.equal(response.status, 200, 'the team admin can resolve an issue');
  data = await response.json();
  assert.equal(data.open.length, 0);
  assert.equal(data.resolved.length, 1);
  assert.equal(resolutions.size, 1, 'his resolution is recorded');

  await failureLog.recordFailure(JEWEL_FAILURE, db);
  currentUser = FAN;
  response = await route.GET();
  assert.equal(response.status, 403, 'a regular account is still refused the rundown');
  data = await response.json();
  assert(!('open' in data) && !('resolved' in data), 'a refusal leaks no failure data');
  response = await route.POST({ json: async () => ({ all: true }) });
  assert.equal(response.status, 403, 'a regular account still cannot resolve');
  assert.equal(resolutions.size, 1, 'a refused POST records no resolution');

  currentUser = null;
  response = await route.GET();
  assert.equal(response.status, 403, 'signed out is still refused');
});

test('a team admin\u2019s project list holds only his own projects', async () => {
  fakeEnv.TEAM_ADMIN_EMAILS = 'biscoe1972@gmail.com';
  const PROJECT_ROWS = [
    { id: 'p-team', slug: 'ccs', name: 'City Crime Scene', description: '', status: 'Published', theme: 'cyan', updated_at: new Date(0), prompt: '', owner_id: 'team-1', data: { id: 'p-team', name: 'City Crime Scene' } },
    { id: 'p-other', slug: 'yippee', name: 'Yippee Ki Yay', description: '', status: 'Published', theme: 'cyan', updated_at: new Date(0), prompt: '', owner_id: 'user-2', data: { id: 'p-other', name: 'Yippee Ki Yay' } },
    { id: 'p-owner', slug: 'music', name: 'Music Showdown', description: '', status: 'Draft', theme: 'cyan', updated_at: new Date(0), prompt: '', owner_id: 'owner-1', data: { id: 'p-owner', name: 'Music Showdown' } },
  ];
  const OWNER_EMAILS = { 'team-1': 'biscoe1972@gmail.com', 'user-2': 'other@example.com', 'owner-1': 'ladylovelace0627@gmail.com' };
  const fakeDb = async (strings, ...values) => {
    const text = strings.join(' ');
    if (text.includes('CREATE TABLE') || text.includes('ALTER TABLE') || text.includes('CREATE INDEX')) return [];
    if (text.includes('FROM neon_auth.user')) return (values[0] || []).filter(id => OWNER_EMAILS[id]).map(id => ({ id, email: OWNER_EMAILS[id] }));
    if (text.includes('FROM projects')) {
      if (text.includes('owner_id =')) return PROJECT_ROWS.filter(r => r.owner_id === values[0]).map(r => ({ ...r }));
      return PROJECT_ROWS.map(r => ({ ...r }));
    }
    return [];
  };
  const route = moduleFrom(path.join(root, 'app/api/projects/route.ts'), {
    'next/server': nextServer,
    '../../../lib/db': { getDb: () => fakeDb, getAuthDb: () => fakeDb },
    '../../../lib/auth/server': authServer,
    '../../../lib/membership-server': { getMembership: async () => null },
    '../../../lib/membership': repoLoad(path.join(root, 'lib/membership.ts')),
    '../../../lib/project-protection': { ensureProtectionSchema: async () => {} },
    '../../../lib/city-crime-scene': { readCityCrimeSceneConfig: c => c, sanitizeCityCrimeSceneForOverlay: c => c, canUseCityCrimeScene: () => false, stripCityCrimeSceneTools: d => d },
    '../../../lib/quiz': repoLoad(path.join(root, 'lib/quiz.ts')),
    '../../../lib/project-kinds': repoLoad(path.join(root, 'lib/project-kinds.ts')),
    '../../../lib/creator-identity': repoLoad(path.join(root, 'lib/creator-identity.ts')),
    '../../../lib/failure-log': { recordFailure: async () => {}, noteOperationSuccess: async () => {} },
    '../../../lib/sequence-repair': repoLoad(path.join(root, 'lib/sequence-repair.ts')),
    '../../../lib/live-host-key': repoLoad(path.join(root, 'lib/live-host-key.ts')),
  });

  currentUser = TEAM;
  let response = await route.GET();
  assert.equal(response.status, 200);
  let body = await response.json();
  assert.deepEqual(body.projects.map(p => p.id), ['p-team'], 'only his own project comes back — nobody else\u2019s');
  assert.equal(body.viewerIsAdmin, false, 'he is not flagged admin to the client');
  assert(body.projects.every(p => p.creatorEmail === null), 'no creator emails ride along for him');
  assert(!JSON.stringify(body).includes('other@example.com'), 'no other creator\u2019s email appears anywhere in his payload');

  currentUser = FULL;
  body = await (await route.GET()).json();
  assert.equal(body.projects.length, 3, 'a full admin still sees every project — that gate did not move');
  assert.equal(body.viewerIsAdmin, true);
});

test('backups and the lifetime stamp still refuse a team admin', async () => {
  fakeEnv.TEAM_ADMIN_EMAILS = 'biscoe1972@gmail.com';
  const backups = moduleFrom(path.join(root, 'app/api/admin/backups/route.ts'), {
    'next/server': nextServer,
    '../../../../lib/auth/server': authServer,
    '../../../../lib/db': { getDb: () => async () => [] },
    '../../../../lib/project-protection': { asJsonObject: (v) => v ?? {}, createBackupSnapshot: async () => { throw new Error('must not run for a team admin'); }, listBackupSnapshots: async () => [], listDeletionAudit: async () => [] },
  });
  currentUser = TEAM;
  assert.equal((await backups.GET()).status, 403, 'the backup list refuses a team admin');
  assert.equal((await backups.POST()).status, 403, 'back up now refuses a team admin');
  currentUser = FULL;
  assert.equal((await backups.GET()).status, 200, 'a full admin still gets the backups');

  let stampCalls = 0;
  const stamp = moduleFrom(path.join(root, 'app/api/admin/memberships/stamp-lifetime/route.ts'), {
    'next/server': nextServer,
    '../../../../../lib/auth/server': authServer,
    '../../../../../lib/membership-server': { stampLifetimeAccounts: async () => { stampCalls += 1; return { stamped: 0 }; } },
    '../../../../../lib/membership': repoLoad(path.join(root, 'lib/membership.ts')),
  });
  currentUser = TEAM;
  assert.equal((await stamp.POST()).status, 403, 'the lifetime stamp refuses a team admin');
  assert.equal(stampCalls, 0, 'the stamp never ran for him');
  currentUser = FULL;
  assert.equal((await stamp.POST()).status, 200, 'a full admin can still run the stamp');
  assert.equal(stampCalls, 1);
});

test('no project, backup, or owner-only route learned the team tier', () => {
  const isAdminOnly = [
    'app/api/projects/route.ts',
    'app/api/projects/[id]/route.ts',
    'app/api/projects/trash/route.ts',
    'app/api/projects/trash/[id]/route.ts',
    'app/api/projects/[id]/host-key/route.ts',
    'app/api/projects/[id]/game-room/route.ts',
    'app/api/assets/route.ts',
    'app/api/admin/backups/route.ts',
    'app/api/admin/backups/[id]/route.ts',
    'app/api/admin/memberships/stamp-lifetime/route.ts',
  ];
  for (const file of isAdminOnly) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    assert(source.includes('isAdmin'), `${file}: still gates on isAdmin`);
    assert(!source.includes('isTeamAdmin') && !source.includes('hasAdminAccess'), `${file}: the team tier reaches nowhere near it`);
  }
  const ownerOnly = [
    'app/api/admin/bulletins/route.ts',
    'app/api/presence/route.ts',
  ];
  for (const file of ownerOnly) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    assert(!source.includes('isTeamAdmin') && !source.includes('hasAdminAccess'), `${file}: still the owner\u2019s alone — no team tier`);
  }
});

test('the admin index and health page show the tier its surfaces — and only those', () => {
  const dashboard = fs.readFileSync(path.join(root, 'app/admin/page.tsx'), 'utf8');
  assert(dashboard.includes('{(owner||teamAdmin)&&<li><Link href="/admin/health">Site health</Link>'), 'the health link shows for the owner and team admins');
  assert(dashboard.includes('Owner and team admins.'), 'the health link note names the tier');
  assert(dashboard.includes('data.teamAdmin'), 'the dashboard learns the tier from /api/help');
  assert(dashboard.includes('{owner&&<li><Link href="/admin/bulletins">Landing bulletins</Link>'), 'bulletins stay owner-only on the index');
  const healthPage = fs.readFileSync(path.join(root, 'app/admin/health/page.tsx'), 'utf8');
  assert(healthPage.includes('for the site owner and team admins only'), 'the health page refusal names who the rundown is for now');
  assert(!healthPage.includes('owner&apos;s alone'), 'the old owner-alone refusal is gone');
  assert(healthPage.includes('Resolve this issue') && healthPage.includes('Resolve all'), 'the resolve controls are untouched');
});
