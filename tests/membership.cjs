const assert = require('node:assert/strict');
const load = require('./load.cjs');
const {
  SWITCH_ON_MS, TRIAL_DAYS, TRIAL_MS, MONTHLY_AMOUNT, YEARLY_AMOUNT,
  ANNOUNCEMENT_COPY, YEARLY_COPY, SUBSCRIBE_PATH,
  trialEndsAtFor, resolveMembership, canCreateProject, canGenerate,
  canPublish, subscriptionRequiredMessage, daysLeftInTrial, membershipLabel,
} = load('lib/membership.ts');

// Paid memberships (Jessica, 2026-12-28): the fee goes into effect
// at 12:01 AM Jan 1, 2027 America/Chicago (2027-01-01T06:01:00Z).
// Accounts created before it are lifetime; on/after it start a
// 3-day free trial, then pay 8.99 a month or 69 a year. A trial ended
// unpaid can still open/play what they built, but cannot create new
// projects, create new generations, or publish until they subscribe.

// ---------- (1) the cutoff is exactly Jan 1, 2027 12:01 AM Chicago ----------
{
  assert.equal(new Date(SWITCH_ON_MS).toISOString(), '2027-01-01T06:01:00.000Z', 'switch-on is 2027-01-01T06:01:00Z');
  assert.equal(TRIAL_DAYS, 3, 'the free trial is 3 days');
  assert.equal(TRIAL_MS, 3 * 24 * 60 * 60 * 1000, 'trial length in ms is 3 days');
  assert.equal(MONTHLY_AMOUNT, 8.99, 'monthly price is 8.99');
  assert.equal(YEARLY_AMOUNT, 69, 'yearly price is 69');
}

// ---------- (2) cutoff boundary: before = lifetime, on/after = trial ----------
{
  const before = resolveMembership({ createdAtMs: SWITCH_ON_MS - 1, row: null, nowMs: SWITCH_ON_MS });
  assert.equal(before.status, 'lifetime', 'an account created one millisecond before the switch-on is lifetime');
  assert.equal(before.trialEndsAtMs, null, 'a lifetime account has no trial end');
  const at = resolveMembership({ createdAtMs: SWITCH_ON_MS, row: null, nowMs: SWITCH_ON_MS });
  assert.equal(at.status, 'trial', 'an account created exactly at the switch-on starts a trial');
  const after = resolveMembership({ createdAtMs: SWITCH_ON_MS + 1, row: null, nowMs: SWITCH_ON_MS });
  assert.equal(after.status, 'trial', 'an account created after the switch-on starts a trial');
  const old = resolveMembership({ createdAtMs: Date.parse('2026-06-15T12:00:00Z'), row: null, nowMs: Date.parse('2027-01-05T12:00:00Z') });
  assert.equal(old.status, 'lifetime', 'a 2026 account is lifetime even when resolved after the switch-on');
}

// ---------- (3) trial math: ends 3 days after sign-up ----------
{
  const createdAt = Date.parse('2027-01-01T06:01:00Z');
  assert.equal(trialEndsAtFor(createdAt), Date.parse('2027-01-04T06:01:00Z'), 'the trial ends 3 days after sign-up');
  const inTrial = resolveMembership({ createdAtMs: createdAt, row: null, nowMs: Date.parse('2027-01-03T06:01:00Z') });
  assert.equal(inTrial.status, 'trial', 'day 2 of the trial is still a trial');
  assert.equal(inTrial.trialEndsAtMs, Date.parse('2027-01-04T06:01:00Z'), 'the trial end date rides with the resolution');
  const over = resolveMembership({ createdAtMs: createdAt, row: null, nowMs: Date.parse('2027-01-04T06:01:00Z') });
  assert.equal(over.status, 'trial_ended', 'at the trial end instant the trial has ended');
  const later = resolveMembership({ createdAtMs: createdAt, row: null, nowMs: Date.parse('2027-02-01T06:01:00Z') });
  assert.equal(later.status, 'trial_ended', 'a month later, with no payment, the trial has ended');
}

// ---------- (4) a stored trial row is time-enforced ----------
{
  const endsAt = Date.parse('2027-01-04T06:01:00Z');
  const active = resolveMembership({ createdAtMs: Date.parse('2027-01-01T06:01:00Z'), row: { status: 'trial', trial_ends_at: new Date(endsAt).toISOString() }, nowMs: Date.parse('2027-01-02T00:00:00Z') });
  assert.equal(active.status, 'trial', 'a stored trial with a future end date is active');
  const expired = resolveMembership({ createdAtMs: Date.parse('2027-01-01T06:01:00Z'), row: { status: 'trial', trial_ends_at: new Date(endsAt).toISOString() }, nowMs: Date.parse('2027-01-05T00:00:00Z') });
  assert.equal(expired.status, 'trial_ended', 'a stored trial past its end date resolves to trial_ended');
  const noEnd = resolveMembership({ createdAtMs: Date.parse('2027-01-01T06:01:00Z'), row: { status: 'trial', trial_ends_at: null }, nowMs: Date.parse('2027-01-02T00:00:00Z') });
  assert.equal(noEnd.status, 'trial', 'a trial row with no stored end date derives it from sign-up');
  assert.equal(noEnd.trialEndsAtMs, Date.parse('2027-01-04T06:01:00Z'), 'the derived end date is sign-up plus 3 days');
}

// ---------- (5) stored lifetime / subscribed / trial_ended pass through ----------
{
  const now = Date.parse('2027-03-01T00:00:00Z');
  assert.equal(resolveMembership({ createdAtMs: Date.parse('2027-02-01T00:00:00Z'), row: { status: 'lifetime' }, nowMs: now }).status, 'lifetime', 'a stored lifetime stays lifetime');
  assert.equal(resolveMembership({ createdAtMs: Date.parse('2027-02-01T00:00:00Z'), row: { status: 'subscribed' }, nowMs: now }).status, 'subscribed', 'a stored subscription stays subscribed');
  assert.equal(resolveMembership({ createdAtMs: Date.parse('2027-02-01T00:00:00Z'), row: { status: 'trial_ended' }, nowMs: now }).status, 'trial_ended', 'a stored trial_ended stays trial_ended');
  assert.equal(resolveMembership({ createdAtMs: null, row: null, nowMs: now }).status, null, 'no account record means unknown, never an invented status');
}

// ---------- (6) the gating matrix: only trial_ended is blocked ----------
{
  for (const status of ['lifetime', 'trial', 'subscribed', null]) {
    assert.equal(canCreateProject(status), true, `${status} can create projects`);
    assert.equal(canGenerate(status), true, `${status} can generate`);
    assert.equal(canPublish(status), true, `${status} can publish`);
  }
  assert.equal(canCreateProject('trial_ended'), false, 'trial ended unpaid cannot create projects');
  assert.equal(canGenerate('trial_ended'), false, 'trial ended unpaid cannot create generations');
  assert.equal(canPublish('trial_ended'), false, 'trial ended unpaid cannot publish');
}

// ---------- (7) subscribe prompts: plain, point at /subscribe, no $ ----------
{
  for (const action of ['create', 'generate', 'publish']) {
    const message = subscriptionRequiredMessage(action);
    assert(message.includes(SUBSCRIBE_PATH), `the ${action} prompt points at ${SUBSCRIBE_PATH}`);
    assert(!message.includes('$'), `the ${action} prompt renders no dollar sign`);
    assert(message.includes('free trial'), `the ${action} prompt names the free trial`);
  }
  assert(subscriptionRequiredMessage('create').includes('create new projects'), 'the create prompt names new projects');
  assert(subscriptionRequiredMessage('generate').includes('create new generations'), 'the generate prompt names new generations');
  assert(subscriptionRequiredMessage('publish').includes('publish'), 'the publish prompt names publishing');
}

// ---------- (8) trial countdown: whole days left, never negative ----------
{
  const now = Date.parse('2027-01-02T06:01:00Z');
  const ends = Date.parse('2027-01-04T06:01:00Z');
  assert.equal(daysLeftInTrial(ends, now), 2, 'two days left reads as 2');
  assert.equal(daysLeftInTrial(ends, ends), 0, 'at the end instant, 0 days are left');
  assert.equal(daysLeftInTrial(ends, Date.parse('2027-01-05T06:01:00Z')), 0, 'past the end, days left never goes negative');
  assert.equal(daysLeftInTrial(null, now), 0, 'no end date means no countdown');
}

// ---------- (9) announcement copy: locked wording, plain numbers ----------
{
  assert(ANNOUNCEMENT_COPY.includes('January 1, 2027'), 'the announcement names January 1, 2027');
  assert(ANNOUNCEMENT_COPY.includes('8.99'), 'the announcement states the monthly amount');
  assert(ANNOUNCEMENT_COPY.includes('free Legacy'), 'the announcement promises free Legacy for earlier accounts');
  assert(!ANNOUNCEMENT_COPY.includes('$'), 'the announcement renders no dollar sign');
  assert(!/optional upgrade/i.test(ANNOUNCEMENT_COPY), 'the announcement never says optional upgrade');
  assert(!/waitlist/i.test(ANNOUNCEMENT_COPY), 'the announcement never mentions a waitlist');
  assert(!YEARLY_COPY.includes('$'), 'the yearly line renders no dollar sign');
  assert(YEARLY_COPY.includes('69'), 'the yearly line states the yearly amount');
}

// ---------- (10) labels: admin-facing, never a balance ----------
{
  assert.equal(membershipLabel('lifetime'), 'Legacy — free forever', 'lifetime reads as Legacy');
  assert.equal(membershipLabel('trial'), 'Free trial', 'trial reads as Free trial');
  assert.equal(membershipLabel('subscribed'), 'Subscribed', 'subscribed reads as Subscribed');
  assert.equal(membershipLabel('trial_ended'), 'Trial ended', 'trial_ended reads as Trial ended');
  assert.equal(membershipLabel(null), 'Unknown', 'unknown reads as Unknown');
}

console.log('PASS: membership cutoff (Jan 1, 2027 12:01 AM Chicago), 3-day trial math, time-enforced trial end, lifetime/subscribed pass-through, gating matrix (only trial_ended blocked), subscribe prompts pointing at /subscribe with no dollar signs, trial countdown, and the locked announcement copy.');
