const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const repoLoad = require('./load.cjs');

const root = path.resolve(__dirname, '..');
const presence = repoLoad(path.join(root, 'lib/presence.ts'));
const owner = repoLoad(path.join(root, 'lib/site-owner.ts'));
const bulletinsLib = repoLoad(path.join(root, 'lib/bulletins.ts'));

function moduleFrom(file, deps = {}, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(code, { exports, require: id => deps[id] || require(id), Request, Response, Headers, TextDecoder, AbortSignal, URL, Date, Math, Set, console, ...globals }, { filename: file });
  return exports;
}

const NOW = new Date('2026-11-30T20:00:00Z').getTime();
const minsAgo = (m) => new Date(NOW - m * 60000).toISOString();

test('presence dot thresholds sit exactly on Jessica\'s boundaries', () => {
  assert.equal(presence.presenceStatus({ lastSeenAt: minsAgo(29) }, NOW), 'green', '29 minutes ago is green');
  assert.equal(presence.presenceStatus({ lastSeenAt: minsAgo(30) }, NOW), 'yellow', '30 minutes ago is yellow');
  assert.equal(presence.presenceStatus({ lastSeenAt: minsAgo(119) }, NOW), 'yellow', '119 minutes ago is still yellow');
  assert.equal(presence.presenceStatus({ lastSeenAt: minsAgo(120) }, NOW), 'red', '120 minutes ago is red');
  assert.equal(presence.presenceStatus({ lastSeenAt: null }, NOW), 'red', 'never seen is red');
  assert.equal(presence.presenceStatus({ lastSeenAt: minsAgo(5), signedOutAt: minsAgo(1) }, NOW), 'red', 'logged out is red at once');
  assert.equal(presence.presenceStatus({ lastSeenAt: minsAgo(45), signedOutAt: minsAgo(90) }, NOW), 'yellow', 'a sign-out older than the latest activity does not redden');
});

test('last-active words read the way Jessica asked', () => {
  assert.equal(presence.lastActiveWords({ lastSeenAt: minsAgo(0.2) }, NOW), 'active now');
  assert.equal(presence.lastActiveWords({ lastSeenAt: minsAgo(12) }, NOW), '12 min ago');
  assert.equal(presence.lastActiveWords({ lastSeenAt: minsAgo(180) }, NOW), '3 hrs ago');
  assert.equal(presence.lastActiveWords({ lastSeenAt: minsAgo(60 * 24 * 18) }, NOW), 'Nov 12');
  assert.equal(presence.lastActiveWords({ lastSeenAt: null }, NOW), 'never');
});

test('the site-owner gate is Jessica\'s exact account and nobody else', () => {
  assert.equal(owner.isSiteOwnerEmail('ladylovelace0627@gmail.com'), true);
  assert.equal(owner.isSiteOwnerEmail('LadyLovelace0627@Gmail.com'), true, 'case does not matter');
  assert.equal(owner.isSiteOwnerEmail('sycoinc23@gmail.com'), false);
  assert.equal(owner.isSiteOwnerEmail('admin@ttcgamelab.com'), false);
  assert.equal(owner.isSiteOwner(null), false);
  assert.equal(owner.isSiteOwner({ email: 'ladylovelace0627@gmail.com' }), true);
});

/* ---- /api/admin/users: presence rides along ONLY for the owner ---- */

function usersRoute(currentUser) {
  const authRows = [
    { id: 'u-owner', email: 'ladylovelace0627@gmail.com', name: 'Lady Lovelace', createdAt: '2026-07-01T00:00:00Z' },
    { id: 'u-fan', email: 'fan@example.test', name: 'Fan', createdAt: '2026-08-01T00:00:00Z' },
  ];
  const presenceRows = [{ user_id: 'u-fan', last_seen_at: new Date(Date.now() - 5 * 60000).toISOString(), signed_out_at: null }];
  async function fakeDb(strings) {
    const text = strings.join(' ');
    if (text.includes('neon_auth.user')) return authRows;
    if (text.includes('FROM user_presence')) return presenceRows;
    return [];
  }
  return moduleFrom('app/api/admin/users/route.ts', {
    'next/server': { NextResponse: { json: (body, options) => Response.json(body, options) } },
    '../../../../lib/auth/server': { requireCreator: async () => currentUser, isAdmin: (u) => !!u && (u.role === 'admin') },
    '../../../../lib/db': { getDb: () => fakeDb, getAuthDb: () => fakeDb },
    '../../../../lib/site-owner': owner,
    '../../../../lib/presence': presence,
  });
}

test('the users payload carries presence for the owner and NOT for another admin', async () => {
  const asOwner = usersRoute({ id: 'u-owner', email: 'ladylovelace0627@gmail.com', role: 'admin' });
  let body = await (await asOwner.GET()).json();
  const fan = body.users.find(u => u.id === 'u-fan');
  assert(fan.presence, 'the owner sees presence');
  assert.equal(fan.presence.status, 'green');
  assert.equal(fan.presence.words, '5 min ago');

  const asOtherAdmin = usersRoute({ id: 'u-other', email: 'sycoinc23@gmail.com', role: 'admin' });
  const response = await asOtherAdmin.GET();
  body = await response.json();
  assert.equal(body.users.length, 2, 'the user list itself still works for other admins');
  assert(!JSON.stringify(body).includes('presence'), 'no presence data anywhere in a non-owner payload');
  assert(!JSON.stringify(body).includes('lastSeenAt'), 'no last-seen data either');
});

/* ---- /api/admin/bulletins: writes are the owner's alone ---- */

function bulletinsRoute(currentUser) {
  const rows = [];
  let nextId = 1;
  async function fakeDb(strings, ...values) {
    const text = strings.join(' ');
    if (text.includes('CREATE TABLE')) return [];
    if (text.includes('INSERT INTO landing_bulletins')) {
      const row = { id: nextId++, headline: values[0], body: values[1], image_key: values[2], created_by: values[3], created_at: new Date().toISOString() };
      rows.push(row);
      return [row];
    }
    if (text.includes('DELETE FROM landing_bulletins')) {
      const i = rows.findIndex(r => r.id === values[0]);
      if (i < 0) return [];
      rows.splice(i, 1);
      return [{ id: values[0] }];
    }
    if (text.includes('FROM landing_bulletins')) return [...rows].sort((a, b) => b.id - a.id);
    return [];
  }
  const route = moduleFrom('app/api/admin/bulletins/route.ts', {
    'next/server': { NextResponse: { json: (body, options) => Response.json(body, options) } },
    '../../../../lib/auth/server': { requireCreator: async () => currentUser },
    '../../../../lib/db': { getDb: () => fakeDb },
    '../../../../lib/site-owner': owner,
    '../../../../lib/bulletins': bulletinsLib,
  });
  return { route, rows };
}

const call = (route, method, body) => route[method](new Request('https://example.test/api/admin/bulletins', { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));

test('bulletin create/delete reject everyone but the owner — other admins included', async () => {
  const otherAdmin = bulletinsRoute({ id: 'u2', email: 'sycoinc23@gmail.com', role: 'admin' });
  let response = await call(otherAdmin.route, 'POST', { headline: 'Hi', body: 'there' });
  assert.equal(response.status, 403, 'another admin cannot post a bulletin');
  assert.equal(otherAdmin.rows.length, 0, 'nothing was stored');

  const plainUser = bulletinsRoute({ id: 'u3', email: 'fan@example.test', role: 'creator' });
  response = await call(plainUser.route, 'POST', { headline: 'Hi', body: 'there' });
  assert.equal(response.status, 403, 'a regular account cannot post a bulletin');

  const asOwner = bulletinsRoute({ id: 'u1', email: 'ladylovelace0627@gmail.com', role: 'admin' });
  response = await call(asOwner.route, 'POST', { headline: 'Game Night is live', body: 'For everyone, starting now.' });
  assert.equal(response.status, 200, 'the owner can post');
  assert.equal(asOwner.rows.length, 1);

  response = await call(otherAdmin.route, 'DELETE', { id: 1 });
  assert.equal(response.status, 403, 'another admin cannot delete a bulletin');

  response = await call(asOwner.route, 'GET');
  let body = await response.json();
  assert.equal(body.owner, true);
  assert.equal(body.bulletins.length, 1);
  assert.equal(body.bulletins[0].headline, 'Game Night is live');

  response = await call(plainUser.route, 'GET');
  body = await response.json();
  assert.equal(response.status, 200, 'any signed-in account can read bulletins for the Home page');
  assert.equal(body.owner, false);

  response = await call(asOwner.route, 'DELETE', { id: 1 });
  assert.equal(response.status, 200, 'the owner can delete');
  assert.equal(asOwner.rows.length, 0);
});

test('bulletin input is cleaned: headline required, image keys stay bulletin uploads', () => {
  assert.equal(bulletinsLib.cleanBulletinInput({ headline: '  ', body: 'x' }), null);
  assert.equal(bulletinsLib.cleanBulletinInput({ headline: 'Ok', body: 'x', imageKey: 'projects/someone-else/secret.png' }), null, 'a bulletin picture must be a bulletin upload');
  const ok = bulletinsLib.cleanBulletinInput({ headline: ' Hello ', body: ' World ', imageKey: 'projects/bulletins/abc-photo.png' });
  assert(ok && ok.headline === 'Hello' && ok.body === 'World' && ok.imageKey === 'projects/bulletins/abc-photo.png', 'valid input is trimmed and kept');
});

/* ---- render paths: signed-in Home yes, signed-out landing no ---- */

test('bulletins render on the signed-in Home and never on the signed-out landing', () => {
  const home = fs.readFileSync(path.join(root, 'app/home-page.tsx'), 'utf8');
  assert(home.includes('/api/admin/bulletins'), 'the Home page loads bulletins');
  assert(home.includes('bulletins.length > 0'), 'no bulletins means no section at all');
  assert(home.includes('aria-label="Announcements"'), 'the announcements section is labeled');
  assert(home.includes('/api/bulletins/image?key='), 'bulletin pictures stream through the bulletin image route');
  const landing = fs.readFileSync(path.join(root, 'app/landing.tsx'), 'utf8');
  assert(!/bulletin/i.test(landing), 'the signed-out landing never mentions bulletins');
});

test('the Admin door renders only for admin accounts, in both signed-in headers', () => {
  const home = fs.readFileSync(path.join(root, 'app/home-page.tsx'), 'utf8');
  assert(home.includes('{viewerIsAdmin && <Link href="/admin">Admin</Link>}'), 'Home header shows the Admin door to admins only');
  assert(home.includes('data?.admin === true'), 'Home learns admin status from /api/me');
  const workspace = fs.readFileSync(path.join(root, 'app/workspace-home.tsx'), 'utf8');
  assert(workspace.includes('{viewerIsAdmin && <Link href="/admin">Admin</Link>}'), 'Projects header shows the Admin door to admins only');
  const me = fs.readFileSync(path.join(root, 'app/api/me/route.ts'), 'utf8');
  assert(me.includes('admin: isAdmin(user)'), '/api/me reports the existing admin check');
});

test('presence plumbing: heartbeat, sign-out stamp, owner-only users column', () => {
  const heartbeat = fs.readFileSync(path.join(root, 'components/PresenceHeartbeat.tsx'), 'utf8');
  assert(heartbeat.includes('/api/presence'), 'the heartbeat posts to the presence endpoint');
  assert(heartbeat.includes('60 * 1000'), 'the heartbeat cadence is about a minute');
  const layout = fs.readFileSync(path.join(root, 'app/layout.tsx'), 'utf8');
  assert(layout.includes('<PresenceHeartbeat/>'), 'the heartbeat is mounted site-wide from the layout');
  const signOut = fs.readFileSync(path.join(root, 'app/sign-out-button.tsx'), 'utf8');
  const stampAt = signOut.indexOf('event: "sign-out"');
  const authAt = signOut.indexOf('authClient.signOut()');
  assert(stampAt >= 0 && authAt > stampAt, 'sign-out stamps presence before the session ends');
  const usersPage = fs.readFileSync(path.join(root, 'app/admin/users/page.tsx'), 'utf8');
  assert(usersPage.includes('u.presence'), 'the users page renders presence when the payload carries it');
  assert(usersPage.includes('showPresence'), 'the Activity column exists only when presence data arrived');
  const presenceRoute = fs.readFileSync(path.join(root, 'app/api/presence/route.ts'), 'utf8');
  assert(presenceRoute.includes('requireCreator'), 'the presence endpoint is authenticated');
});

/* ---- /api/help: the mailbox split ---- */

test('mailbox views: user feedback by default set, system alerts behind their own view, counts ride along', async () => {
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
  const route = moduleFrom('app/api/help/route.ts', {
    'next/server': { NextResponse: { json: (body, options) => Response.json(body, options) } },
    '../../../lib/auth/server': { requireCreator: async () => ({ id: 'admin-1', email: 'ladylovelace0627@gmail.com', role: 'admin' }), isAdmin: () => true },
    '../../../lib/db': { getDb: () => fakeDb },
    '../../../lib/feedback-email': { sendFeedbackEmail: async () => ({ sent: true }), sendFeedbackReply: async () => ({ sent: true }) },
    '../../../lib/site-owner': owner,
    '../../../lib/failure-log': { recordFailure: async () => {}, noteOperationSuccess: async () => {} },
  }, { console: { ...console, error: () => {} } });
  const get = (url) => route.GET(new Request(url));

  let body = await (await get('https://example.test/api/help?view=user')).json();
  assert.deepEqual(body.messages.map(m => m.id), [1], 'the user view holds only real feedback');
  assert.deepEqual(body.counts, { user: 1, system: 2 }, 'both counts ride along for the tab labels');
  assert.equal(body.owner, true, 'the owner flag rides along for the dashboard');

  body = await (await get('https://example.test/api/help?view=system')).json();
  assert.deepEqual(body.messages.map(m => m.id), [2, 3], 'the system view holds the automated alerts');

  body = await (await get('https://example.test/api/help')).json();
  assert.equal(body.messages.length, 3, 'the combined view (the /help page) is unchanged');

  const mailbox = fs.readFileSync(path.join(root, 'app/admin/mailbox/page.tsx'), 'utf8');
  assert(mailbox.includes("useState<MailboxView>('user')"), 'the mailbox opens on user feedback');
  assert(mailbox.includes('System alerts'), 'system alerts sit behind their own labeled tab');
  assert(mailbox.includes('view=${which}'), 'the mailbox asks the API for the chosen view');
});
