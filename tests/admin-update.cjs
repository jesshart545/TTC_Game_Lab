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
    '../../../../lib/auth/server': { requireCreator: async () => currentUser, isAdmin: (u) => !!u && (u.role === 'admin'), isTeamAdmin: () => false, hasAdminAccess: (u) => !!u && (u.role === 'admin') },
    '../../../../lib/db': { getDb: () => fakeDb, getAuthDb: () => fakeDb },
    '../../../../lib/site-owner': owner,
    '../../../../lib/presence': presence,
    // Paid memberships (2026-12-28): the users route resolves each
    // account's membership for the admin column. The schema ensure is
    // a no-op here and the pure rules load for real; the fake db
    // returns no membership rows, so the 2026 sign-up dates resolve
    // to lifetime by the cutoff rule.
    '../../../../lib/membership-server': { ensureMembershipSchema: async () => {} },
    '../../../../lib/membership': repoLoad(path.join(root, 'lib/membership.ts')),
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
    if (text.includes('CREATE TABLE') || text.includes('ALTER TABLE')) return [];
    if (text.includes('INSERT INTO landing_bulletins')) {
      const row = { id: nextId++, headline: values[0], body: values[1], image_key: values[2], layout: values[3], placement: values[4], size: values[5], picture_position: values[6], picture_fit: values[7], text_align: values[8], accent: values[9], show_headline: values[10], show_body: values[11], created_by: values[12], created_at: new Date().toISOString() };
      rows.push(row);
      return [row];
    }
    if (text.includes('UPDATE landing_bulletins')) {
      const row = rows.find(r => r.id === values[12]);
      if (!row) return [];
      Object.assign(row, { headline: values[0], body: values[1], image_key: values[2], layout: values[3], placement: values[4], size: values[5], picture_position: values[6], picture_fit: values[7], text_align: values[8], accent: values[9], show_headline: values[10], show_body: values[11] });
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

test('bulletin appearance defaults to the original card look, and choices are whitelisted', () => {
  const plain = bulletinsLib.cleanBulletinInput({ headline: 'Hello', body: 'World' });
  assert.deepEqual(
    { layout: plain.layout, placement: plain.placement, size: plain.size, picturePosition: plain.picturePosition, pictureFit: plain.pictureFit, textAlign: plain.textAlign, accent: plain.accent, showHeadline: plain.showHeadline, showBody: plain.showBody },
    { layout: 'card', placement: 'announcements', size: 'standard', picturePosition: 'top', pictureFit: 'fill', textAlign: 'left', accent: 'purple', showHeadline: true, showBody: true },
    'omitted appearance keeps today\'s exact look');
  const styled = bulletinsLib.cleanBulletinInput({ headline: 'Flyer', body: '', imageKey: 'projects/bulletins/flyer.png', layout: 'feature', placement: 'top', size: 'large', picturePosition: 'behind', pictureFit: 'whole', textAlign: 'center', accent: 'gold', showHeadline: false, showBody: false });
  assert(styled && styled.layout === 'feature' && styled.placement === 'top' && styled.pictureFit === 'whole' && styled.showHeadline === false, 'a picture flyer can stand alone with its chosen look');
  assert.equal(bulletinsLib.cleanBulletinInput({ headline: 'Hi', layout: 'billboard' }), null, 'an unknown layout is rejected');
  assert.equal(bulletinsLib.cleanBulletinInput({ headline: 'Hi', placement: 'footer' }), null, 'an unknown placement is rejected');
  assert.equal(bulletinsLib.cleanBulletinInput({ headline: 'Hi', accent: 'red' }), null, 'an unknown accent is rejected');
  assert.equal(bulletinsLib.cleanBulletinInput({ headline: 'Hi', showHeadline: 'yes' }), null, 'show flags must be true/false');
  assert.equal(bulletinsLib.cleanBulletinInput({ headline: 'Hi', body: '', showHeadline: false, showBody: false }), null, 'a bulletin where nothing would show cannot be saved');
  assert.equal(bulletinsLib.cleanBulletinInput({ headline: 'Hi', body: 'words', showHeadline: false, showBody: false }), null, 'hidden words with no picture still shows nothing');
});

test('bulletin appearance is stored on post and adjustable afterward — owner only', async () => {
  const asOwner = bulletinsRoute({ id: 'u1', email: 'ladylovelace0627@gmail.com', role: 'admin' });
  let response = await call(asOwner.route, 'POST', { headline: 'Sale', body: 'This week', layout: 'banner', placement: 'top', size: 'large', accent: 'cyan', textAlign: 'center' });
  assert.equal(response.status, 200);
  let body = await response.json();
  assert.equal(body.bulletin.layout, 'banner');
  assert.equal(body.bulletin.placement, 'top');
  assert.equal(body.bulletin.accent, 'cyan');
  assert.equal(body.bulletin.picturePosition, 'top', 'unchosen appearance fields default');

  const otherAdmin = bulletinsRoute({ id: 'u2', email: 'sycoinc23@gmail.com', role: 'admin' });
  otherAdmin.rows.push(...asOwner.rows);
  response = await call(otherAdmin.route, 'PATCH', { id: 1, headline: 'Sale', layout: 'card' });
  assert.equal(response.status, 403, 'another admin cannot adjust a bulletin');
  const plainUser = bulletinsRoute({ id: 'u3', email: 'fan@example.test', role: 'creator' });
  response = await call(plainUser.route, 'PATCH', { id: 1, headline: 'Sale', layout: 'card' });
  assert.equal(response.status, 403, 'a regular account cannot adjust a bulletin');

  response = await call(asOwner.route, 'PATCH', { id: 1, headline: 'Big sale', body: 'All week', layout: 'compact', placement: 'lower', size: 'compact', accent: 'pink', picturePosition: 'left', pictureFit: 'whole', textAlign: 'left', showHeadline: true, showBody: true });
  assert.equal(response.status, 200, 'the owner can adjust a live bulletin');
  body = await response.json();
  assert.equal(body.bulletin.headline, 'Big sale');
  assert.equal(body.bulletin.layout, 'compact');
  assert.equal(body.bulletin.placement, 'lower');
  assert.equal(asOwner.rows[0].layout, 'compact', 'the adjustment is stored');

  response = await call(asOwner.route, 'PATCH', { id: 'nope', headline: 'Sale' });
  assert.equal(response.status, 400, 'an invalid id is rejected');
  response = await call(asOwner.route, 'PATCH', { id: 1, headline: 'Sale', layout: 'billboard' });
  assert.equal(response.status, 400, 'an invalid appearance choice is rejected');
  response = await call(asOwner.route, 'PATCH', { id: 999, headline: 'Sale' });
  assert.equal(response.status, 404, 'adjusting a missing bulletin is a plain not-found');
  response = await call(asOwner.route, 'POST', { headline: 'Hi', body: '', showHeadline: false, showBody: false });
  assert.equal(response.status, 400, 'posting an invisible bulletin is refused');
});

/* ---- render paths: signed-in Home yes, signed-out landing no ---- */

test('bulletins render on the signed-in Home and never on the signed-out landing', () => {
  const home = fs.readFileSync(path.join(root, 'app/home-page.tsx'), 'utf8');
  assert(home.includes('/api/admin/bulletins'), 'the Home page loads bulletins');
  assert(home.includes('if (!placed.length) return null'), 'no bulletins in a placement means nothing renders there');
  assert(home.includes('renderBulletins("announcements", "Announcements")'), 'the announcements area keeps its label');
  assert(home.includes('renderBulletins("top")'), 'bulletins can sit at the top of Home');
  assert(home.includes('renderBulletins("lower")'), 'bulletins can sit lower on Home');
  assert(home.indexOf('renderBulletins("top")') < home.indexOf('Welcome back.'), 'top placement comes before the welcome');
  assert(home.indexOf('renderBulletins("lower")') > home.indexOf('Coming soon'), 'lower placement comes after Coming soon');
  assert(home.indexOf('renderBulletins("lower")') < home.indexOf('aria-label="Donate"'), 'lower placement comes before Donate');
  assert(home.includes('BulletinCard'), 'Home renders bulletins through the shared component');
  const card = fs.readFileSync(path.join(root, 'components/BulletinCard.tsx'), 'utf8');
  assert(card.includes('/api/bulletins/image?key='), 'bulletin pictures stream through the bulletin image route');
  assert(card.includes('bltn-layout-') && card.includes('bltn-pic-') && card.includes('bltn-fit-'), 'the shared component carries layout, picture position, and picture fit');
  const admin = fs.readFileSync(path.join(root, 'app/admin/bulletins/page.tsx'), 'utf8');
  for (const words of ['How it looks', 'Wide banner', 'Picture feature', 'Compact notice', 'Where it sits on Home', 'Top of Home', 'Lower on Home', 'Picture position', 'Behind the words', 'Show the whole picture', 'Accent color', 'Show the headline on the page', 'Adjust appearance', 'Save changes', 'Preview — exactly how it will look on Home']) {
    assert(admin.includes(words), 'admin bulletins offer: ' + words);
  }
  assert(admin.includes('BulletinCard'), 'the admin preview uses the same component as Home');
  assert(admin.includes("method:'PATCH'"), 'adjusting a live bulletin saves through PATCH');
  const landing = fs.readFileSync(path.join(root, 'app/landing.tsx'), 'utf8');
  // Owner-posted bulletins still never reach the signed-out landing.
  // The one exception (Jessica, 2026-12-17): the Jewel outage bulletin
  // is a site-wide service notice in code, not an owner bulletin, so
  // it shows there too — and it is the only bulletin that does.
  const landingWithoutOutageBulletin = landing
    .replace('import JewelOutageBulletin from "../components/JewelOutageBulletin";', '')
    .replace('<JewelOutageBulletin />', '');
  assert(!/bulletin/i.test(landingWithoutOutageBulletin), 'the signed-out landing never mentions owner bulletins — only the Jewel outage bulletin');
  assert(!landing.includes('/api/admin/bulletins'), 'the signed-out landing never loads owner bulletins');
});

test('the Admin door renders only for admin accounts, in both signed-in headers', () => {
  const home = fs.readFileSync(path.join(root, 'app/home-page.tsx'), 'utf8');
  assert(home.includes('{viewerIsAdmin && <Link href="/admin">Admin</Link>}'), 'Home header shows the Admin door to admins only');
  assert(home.includes('data?.admin === true'), 'Home learns admin status from /api/me');
  const workspace = fs.readFileSync(path.join(root, 'app/workspace-home.tsx'), 'utf8');
  assert(workspace.includes('{viewerIsAdmin && <Link href="/admin">Admin</Link>}'), 'Projects header shows the Admin door to admins only');
  const me = fs.readFileSync(path.join(root, 'app/api/me/route.ts'), 'utf8');
  assert(me.includes('admin: hasAdminAccess(user)'), '/api/me reports the admin-surface check (full admins and team admins)');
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
    '../../../lib/auth/server': { requireCreator: async () => ({ id: 'admin-1', email: 'ladylovelace0627@gmail.com', role: 'admin' }), isAdmin: () => true, isTeamAdmin: () => false, hasAdminAccess: () => true },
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
