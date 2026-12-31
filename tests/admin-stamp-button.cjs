// Lifetime stamp button (Jessica approved the run, 2026-12-31): the
// stamp endpoint POST /api/admin/memberships/stamp-lifetime existed
// with no UI caller. These tests pin the new admin control:
//  - GET /api/admin/users carries a server-computed canStamp flag —
//    true for a full admin (the stamp endpoint's isAdmin), false for
//    a team admin, who can open the user list but must never see or
//    run the stamp;
//  - the users page renders the "Lifetime stamp" panel only under
//    canStamp, explains it in plain words, confirms in-page (no
//    native dialog), and POSTs to the stamp endpoint on confirm.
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

function moduleFrom(file, deps = {}, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { exports, module: { exports }, require: id => deps[id] || require(id), Request, Response, Headers, URL, Date, Math, Set, Map, JSON, Promise, console, setTimeout, clearTimeout, ...globals }, { filename: file });
  return exports;
}

/* The REAL lib/auth/server, Neon Auth stubbed, env + session
 * controllable — same harness as tests/team-admin-tier.cjs. */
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

test('the users payload carries canStamp true for a full admin and false for a team admin', async () => {
  fakeEnv.ADMIN_EMAILS = '';
  fakeEnv.TEAM_ADMIN_EMAILS = 'biscoe1972@gmail.com';
  const route = loadUsersRoute();

  currentUser = FULL;
  let response = await route.GET();
  assert.equal(response.status, 200);
  let body = await response.json();
  assert.equal(body.canStamp, true, 'a full admin (admin role) may run the stamp');
  assert.equal(body.users.length, 2, 'the user list itself is unchanged');

  currentUser = OWNER;
  body = await (await route.GET()).json();
  assert.equal(body.canStamp, true, 'the owner may run the stamp');

  fakeEnv.ADMIN_EMAILS = 'listed-admin@example.test';
  currentUser = { id: 'admin-3', email: 'listed-admin@example.test', role: 'user' };
  body = await (await route.GET()).json();
  assert.equal(body.canStamp, true, 'an ADMIN_EMAILS full admin may run the stamp');
  fakeEnv.ADMIN_EMAILS = '';

  currentUser = TEAM;
  response = await route.GET();
  assert.equal(response.status, 200, 'a team admin still gets the user list');
  body = await response.json();
  assert.equal(body.canStamp, false, 'a team admin may NOT run the stamp — the flag says so');
  assert.equal(body.users.length, 2, 'his list is the same list');

  currentUser = FAN;
  response = await route.GET();
  assert.equal(response.status, 403, 'a regular account is still refused the list');
  body = await response.json();
  assert(!('canStamp' in body), 'a refusal carries no stamp flag');

  currentUser = null;
  response = await route.GET();
  assert.equal(response.status, 403, 'signed out is still refused');
});

test('the users route computes canStamp from isAdmin and keeps its hasAdminAccess gate', () => {
  const source = fs.readFileSync(path.join(root, 'app/api/admin/users/route.ts'), 'utf8');
  assert(source.includes('canStamp:isAdmin(user)'), 'the response stamps canStamp from the server-side isAdmin check');
  assert(source.includes('hasAdminAccess(user)'), 'the list gate itself is unchanged — full and team admins alike');
});

test('the users page shows the stamp panel only under canStamp and runs the stamp on an in-page confirm', () => {
  const page = fs.readFileSync(path.join(root, 'app/admin/users/page.tsx'), 'utf8');

  assert(page.includes('canStamp&&'), 'the stamp panel renders only when the payload allows it');
  assert(page.includes('data.canStamp'), 'the page takes the flag from the users payload, never from a client-side guess');
  assert(page.includes('<h2>Lifetime stamp</h2>'), 'the panel is headed "Lifetime stamp"');
  assert(page.includes('Accounts created before January 1, 2027 are free forever'), 'the panel says in plain words who is free forever');
  assert(page.includes('safe to run more than once'), 'the panel says the stamp is safe to re-run');

  assert(page.includes("'Run the lifetime stamp'") || page.includes('Run the lifetime stamp'), 'the button is labeled "Run the lifetime stamp"');
  assert(page.includes('>Run it</button>'), 'the confirm step offers "Run it"');
  assert(page.includes('>Cancel</button>'), 'the confirm step offers "Cancel"');
  assert(page.includes("stampStep==='confirm'"), 'the confirm is a second in-page step, not a dialog');
  assert(!page.includes('window.confirm') && !/(^|[^\w.])confirm\(/.test(page), 'no native confirmation dialog anywhere on the page');
  assert(!/(^|[^\w.])alert\(/.test(page), 'no native alert either');

  assert(page.includes("fetch('/api/admin/memberships/stamp-lifetime',{method:'POST'})"), 'confirming POSTs to the stamp endpoint');
  assert(page.includes("disabled={stampStep==='running'}"), 'the control disables while the stamp runs');

  assert(page.includes('Accounts from before the cutoff:'), 'the result names the pre-cutoff count');
  assert(page.includes('newly stamped:'), 'the result names the newly stamped count');
  assert(page.includes('already lifetime:'), 'the result names the already-lifetime count');
  assert(page.includes('corrected:'), 'the result names the corrected count');
  assert(page.includes('reloadUsers'), 'the list reloads after a run so the Membership column reflects the stamp');
});
