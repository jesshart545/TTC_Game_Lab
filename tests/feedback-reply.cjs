const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
function moduleFrom(file, deps = {}, globals = {}) {
  const exports = {}; const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(code, { exports, require: id => deps[id] || require(id), Request, Response, Headers, TextDecoder, AbortSignal, URL, Date, Math, Set, console, ...globals }, { filename: file }); return exports;
}

(async () => {
  // ---- lib/feedback-email.ts: sendFeedbackReply + unchanged original -----
  const transportOpts = [], sentMail = [];
  let sendMailError = null;
  const createTransport = (opts) => {
    transportOpts.push(opts);
    return { sendMail: async (mail) => { if (sendMailError) throw sendMailError; sentMail.push(mail); return { messageId: 'test-id' }; } };
  };
  const nodemailerStub = { createTransport, default: { createTransport } };
  const quietConsole = { ...console, error: () => {} };
  const email = moduleFrom('lib/feedback-email.ts', { nodemailer: nodemailerStub }, { console: quietConsole });
  const env = { FEEDBACK_SMTP_HOST: 'mail.example.test', FEEDBACK_SMTP_PORT: '587', FEEDBACK_SMTP_USER: 'site@example.test', FEEDBACK_SMTP_PASS: 'secret' };

  // Reply email is not configured -> clean report, no throw, no transport.
  let result = await email.sendFeedbackReply({ toEmail: 'user@example.test', topic: 'Comment', reply: 'Thanks!', originalMessage: 'It broke.' }, {});
  assert.equal(result.sent, false); assert.equal(result.reason, 'not-configured');
  assert.equal(transportOpts.length, 0, 'no SMTP transport is created for a reply when unconfigured');

  // Configured: reply goes TO the user, admin stays reachable via replyTo.
  result = await email.sendFeedbackReply({ toEmail: 'user@example.test', topic: 'Request', reply: 'Dark mode is on the list.', originalMessage: 'Please add a dark mode.' }, env);
  assert.equal(result.sent, true);
  assert.equal(sentMail.length, 1);
  assert.equal(sentMail[0].to, 'user@example.test', 'the reply email goes to the person who sent the feedback');
  assert.equal(sentMail[0].from, 'site@example.test', 'the reply sends from the configured feedback address');
  assert.equal(sentMail[0].replyTo, 'jessica@ttcgamelab.com', 'the user can answer the reply by email and it reaches the admin');
  assert.equal(sentMail[0].subject, 'Re: [TTC Game Lab feedback] Request');
  assert(sentMail[0].text.startsWith('Dark mode is on the list.'), 'the reply text opens the body');
  assert(sentMail[0].text.includes('----- Your original message -----'), 'a separator divides the reply from the original');
  assert(sentMail[0].text.includes('Please add a dark mode.'), 'the original message is quoted after the separator');

  // A failing SMTP server is reported, never thrown.
  sendMailError = new Error('connection refused');
  result = await email.sendFeedbackReply({ toEmail: 'user@example.test', topic: 'Comment', reply: 'Hi.', originalMessage: 'Hello.' }, env);
  assert.equal(result.sent, false); assert.equal(result.reason, 'send-failed');
  sendMailError = null;

  // The original submission email is behavior-identical: fixed recipient,
  // same subject shape, replyTo still the submitter.
  sentMail.length = 0;
  result = await email.sendFeedbackEmail({ fromEmail: 'user@example.test', topic: 'Comment', page: '/help', message: 'Love the new stage.' }, env);
  assert.equal(result.sent, true);
  assert.equal(sentMail[0].to, 'jessica@ttcgamelab.com', 'submissions still go to the fixed admin address');
  assert.equal(sentMail[0].subject, '[TTC Game Lab feedback] Comment', 'submission subject is unchanged (no Re: prefix)');
  assert.equal(sentMail[0].replyTo, 'user@example.test', 'the admin can still reply to a submission by email');

  // ---- app/api/help/route.ts: admin reply action --------------------------
  let currentUser = { id: 'user-1', email: 'user@example.test' };
  let adminFlag = false, lastId = 0;
  const rows = [], events = [], replyEmailCalls = [], submitEmailCalls = [];
  let replyEmailResult = { sent: true };
  function fakeDb(strings, ...values) {
    const text = strings.join(' ');
    if (text.includes('CREATE TABLE') || text.includes('ALTER TABLE')) return Promise.resolve([]);
    if (text.includes('UPDATE support_messages SET status') && text.includes('RETURNING id')) {
      const systemSide = text.includes("user_id='system'");
      const hit = rows.filter(r => (systemSide ? r.user_id === 'system' : r.user_id !== 'system') && r.status !== values[0]);
      hit.forEach(r => { r.status = values[0]; });
      return Promise.resolve(hit.map(r => ({ id: r.id })));
    }
    if (text.includes('GROUP BY')) return Promise.resolve([{ is_system: false, total: rows.filter(r => r.user_id !== 'system').length }, { is_system: true, total: rows.filter(r => r.user_id === 'system').length }]);
    if (text.includes("user_id<>'system'")) return Promise.resolve(rows.filter(r => r.user_id !== 'system').sort((a, b) => b.id - a.id).map(r => ({ ...r })));
    if (text.includes("user_id='system'")) return Promise.resolve(rows.filter(r => r.user_id === 'system').sort((a, b) => b.id - a.id).map(r => ({ ...r })));
    if (text.includes('COUNT(*)')) return Promise.resolve([{ total: 0 }]);
    if (text.includes('INSERT INTO support_messages')) {
      const row = { id: ++lastId, user_id: values[0], email: values[1], topic: values[2], message: values[3], page: values[4], status: 'New', created_at: new Date(), admin_reply: null, admin_reply_at: null };
      rows.push(row); return Promise.resolve([{ id: row.id }]);
    }
    if (text.includes('UPDATE support_messages SET admin_reply')) {
      events.push('save-reply');
      const row = rows.find(r => r.id === values[1]);
      if (!row) return Promise.resolve([]);
      row.admin_reply = values[0]; row.admin_reply_at = new Date();
      return Promise.resolve([{ email: row.email, topic: row.topic, message: row.message }]);
    }
    if (text.includes('UPDATE support_messages SET status')) {
      const row = rows.find(r => r.id === values[1]); if (row) row.status = values[0];
      return Promise.resolve([]);
    }
    if (text.includes('FROM support_messages') && text.includes('WHERE user_id')) {
      return Promise.resolve(rows.filter(r => r.user_id === values[0]).sort((a, b) => b.id - a.id).map(r => ({ ...r })));
    }
    if (text.includes('FROM support_messages')) {
      return Promise.resolve([...rows].sort((a, b) => b.id - a.id).map(r => ({ ...r })));
    }
    return Promise.resolve([]);
  }
  const route = moduleFrom('app/api/help/route.ts', {
    'next/server': { NextResponse: { json: (body, options) => Response.json(body, options) } },
    '../../../lib/auth/server': { requireCreator: async () => currentUser, isAdmin: () => adminFlag, isTeamAdmin: () => false, hasAdminAccess: () => adminFlag },
    '../../../lib/db': { getDb: () => fakeDb },
    '../../../lib/site-owner': { isSiteOwner: (u) => !!u && String(u.email || '').trim().toLowerCase() === 'ladylovelace0627@gmail.com' },
    '../../../lib/failure-log': { recordFailure: async () => {}, noteOperationSuccess: async () => {} },
    '../../../lib/feedback-email': {
      sendFeedbackEmail: async (input) => { submitEmailCalls.push(input); return { sent: true }; },
      sendFeedbackReply: async (input) => { events.push('email-reply'); replyEmailCalls.push(input); return replyEmailResult; },
    },
  }, { console: quietConsole });
  const call = (method, body) => route[method](new Request('https://example.test/api/help', { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));

  // A user submits feedback; it saves and the admin submission email fires.
  let response = await call('POST', { topic: 'Request', message: 'Please add a dark mode.', page: '/projects' });
  assert.equal(response.status, 200);
  assert.equal(rows.length, 1);
  assert.equal(submitEmailCalls.length, 1, 'submission flow unchanged: admin email attempted after save');

  // A non-admin CANNOT reply: 403, nothing saved, no reply email attempted.
  events.length = 0; replyEmailCalls.length = 0;
  response = await call('PATCH', { id: 1, reply: 'Sneaky reply.' });
  assert.equal(response.status, 403, 'the reply action rejects non-admins');
  assert.equal(rows[0].admin_reply, null, 'a rejected reply is not saved');
  assert.equal(events.length, 0, 'a rejected reply touches neither the save nor the email');

  // The existing status action keeps its admin-only guard too.
  response = await call('PATCH', { id: 1, status: 'Reviewed' });
  assert.equal(response.status, 403, 'the status action still rejects non-admins');
  assert.equal(rows[0].status, 'New');

  // Admin replies: saved FIRST (trimmed), reply email attempted only after.
  adminFlag = true;
  events.length = 0;
  response = await call('PATCH', { id: 1, reply: '  Thanks — dark mode is on the list.  ' });
  assert.equal(response.status, 200);
  let body = await response.json();
  assert.equal(body.ok, true); assert.equal(body.emailed, true);
  assert.deepEqual(events, ['save-reply', 'email-reply'], 'the reply email is attempted only after the reply is saved');
  assert.equal(rows[0].admin_reply, 'Thanks — dark mode is on the list.', 'the saved reply is trimmed');
  assert(rows[0].admin_reply_at, 'the save stamps admin_reply_at');
  assert.equal(replyEmailCalls.length, 1);
  assert.equal(replyEmailCalls[0].toEmail, 'user@example.test', 'the reply email targets the address on the saved row');
  assert.equal(replyEmailCalls[0].topic, 'Request');
  assert.equal(replyEmailCalls[0].reply, 'Thanks — dark mode is on the list.');
  assert.equal(replyEmailCalls[0].originalMessage, 'Please add a dark mode.');

  // The owner sees the reply in their own messages.
  adminFlag = false;
  response = await call('GET');
  body = await response.json();
  assert.equal(body.messages.length, 1);
  assert.equal(body.messages[0].admin_reply, 'Thanks — dark mode is on the list.', 'a saved reply appears in the owner\'s own-messages GET');
  assert(body.messages[0].admin_reply_at, 'the owner\'s GET carries the reply time');

  // The admin inbox GET carries the reply as well.
  adminFlag = true;
  response = await call('GET');
  body = await response.json();
  assert.equal(body.messages[0].admin_reply, 'Thanks — dark mode is on the list.');

  // Re-sending REPLACES the one reply and re-emails; an email failure still
  // returns ok with emailed:false and keeps the saved reply.
  replyEmailResult = { sent: false, reason: 'send-failed' };
  events.length = 0;
  response = await call('PATCH', { id: 1, reply: 'Update: dark mode ships Friday.' });
  assert.equal(response.status, 200, 'an email failure never fails the reply request');
  body = await response.json();
  assert.equal(body.ok, true); assert.equal(body.emailed, false, 'the response reports the failed email copy honestly');
  assert.equal(rows[0].admin_reply, 'Update: dark mode ships Friday.', 're-sending replaces the single reply slot');
  assert.deepEqual(events, ['save-reply', 'email-reply'], 'the replacement also saves before emailing');
  replyEmailResult = { sent: true };

  // Validation: blank and oversized replies are refused and touch nothing.
  events.length = 0; replyEmailCalls.length = 0;
  response = await call('PATCH', { id: 1, reply: '   ' });
  assert.equal(response.status, 400, 'a blank reply is refused');
  response = await call('PATCH', { id: 1, reply: 'x'.repeat(5001) });
  assert.equal(response.status, 400, 'an oversized reply is refused');
  assert.equal(rows[0].admin_reply, 'Update: dark mode ships Friday.', 'refused replies leave the saved reply alone');
  assert.equal(events.length, 0); assert.equal(replyEmailCalls.length, 0);

  // A reply to a message that does not exist is a 404 and emails nobody.
  response = await call('PATCH', { id: 999, reply: 'Anyone there?' });
  assert.equal(response.status, 404);
  assert.equal(replyEmailCalls.length, 0);

  // The admin status action still works exactly as before.
  response = await call('PATCH', { id: 1, status: 'Resolved' });
  assert.equal(response.status, 200);
  assert.equal(rows[0].status, 'Resolved');

  // BIGSERIAL ids reach the browser as text; the status dropdown and the
  // reply box send that text back, so a string id must work too
  // (Jessica, 2026-12-11: status changes from the dropdown did not stick).
  response = await call('PATCH', { id: '1', status: 'Reviewed' });
  assert.equal(response.status, 200, 'a string id status change is accepted');
  assert.equal(rows[0].status, 'Reviewed');
  response = await call('PATCH', { id: '1', reply: 'String id reply.' });
  assert.equal(response.status, 200, 'a string id reply is accepted');
  assert.equal(rows[0].admin_reply, 'String id reply.');
  response = await call('PATCH', { id: 'not-a-number', status: 'New' });
  assert.equal(response.status, 400, 'a non-numeric id is still refused');

  // Mark-all (Jessica, 2026-12-11): one action marks a whole side of the
  // mailbox, and only that side.
  rows.push({ id: ++lastId, user_id: 'system', email: 'system', topic: 'Site issue', message: 'alert', page: '', status: 'New', created_at: new Date(), admin_reply: null, admin_reply_at: null });
  response = await call('PATCH', { bulk: true, view: 'system', status: 'Resolved' });
  assert.equal(response.status, 200, 'bulk system mark is accepted');
  assert.equal((await response.json()).updated, 1, 'only the system alert was marked');
  assert.equal(rows[1].status, 'Resolved');
  assert.equal(rows[0].status, 'Reviewed', 'user feedback is untouched by a system-side mark-all');
  response = await call('PATCH', { bulk: true, view: 'user', status: 'Resolved' });
  assert.equal((await response.json()).updated, 1, 'only the user message was marked');
  assert.equal(rows[0].status, 'Resolved');
  response = await call('PATCH', { bulk: true, view: 'everything', status: 'Resolved' });
  assert.equal(response.status, 400, 'an unknown mailbox side is refused');
  response = await call('PATCH', { bulk: true, view: 'user', status: 'New' });
  assert.equal(response.status, 400, 'mark-all only offers Reviewed or Resolved');

  // ---- UI wiring (source-level) --------------------------------------------
  const help = fs.readFileSync('app/help/page.tsx', 'utf8');
  assert(help.includes('Admin reply'), 'the user side of the help page labels the admin reply block');
  assert(help.includes('Your reply'), 'the admin side of the help page labels its reply');
  assert(help.includes('Update reply') && help.includes('Send reply'), 'the help page offers Send reply / Update reply');
  assert(help.includes('reply:draft'), 'the help page reply box posts the reply through the same PATCH endpoint');
  const mailbox = fs.readFileSync('app/admin/mailbox/page.tsx', 'utf8');
  assert(mailbox.includes('Your reply'), 'the admin mailbox shows the existing reply');
  assert(mailbox.includes('Update reply') && mailbox.includes('Send reply'), 'the admin mailbox offers Send reply / Update reply');
  assert(mailbox.includes('reply:draft'), 'the admin mailbox reply form posts the reply through the same PATCH endpoint');
  assert(mailbox.includes('Mark all') && mailbox.includes('as Reviewed') && mailbox.includes('as Resolved'), 'the admin mailbox offers mark-all Reviewed and Resolved for the side being viewed');
  assert(mailbox.includes('bulk:true'), 'mark-all posts the bulk action through the same PATCH endpoint');

  console.log('PASS: admin reply is admin-only, saves before it emails, replaces in one slot, surfaces in both GETs and both admin surfaces plus the owner view, email failures stay soft, and the original submission email path is untouched.');
})().catch((e) => { console.error(e); process.exitCode = 1; });
