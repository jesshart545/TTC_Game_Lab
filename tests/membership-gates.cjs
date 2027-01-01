const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (f) => fs.readFileSync(f, 'utf8');

// Paid memberships (Jessica, 2026-12-28): the fee goes into effect
// at 12:01 AM Jan 1, 2027. A trial ended unpaid can still open/play
// what they built, but cannot create new projects, create new
// generations, or publish until they subscribe. These tests pin the
// wiring: the server gates, the Stripe webhook, the admin stamp, and
// the subscribe page copy. They read source (the repo's established
// pattern for route wiring) and unit-test the pure rules through
// lib/membership.ts (see tests/membership.cjs).

const projects = read('app/api/projects/route.ts');
const generateAsset = read('app/api/generate-asset/route.ts');
const editImage = read('app/api/edit-image/route.ts');
const editVideo = read('app/api/edit-video/route.ts');
const trivia = read('app/api/trivia/route.ts');
const triviaList = read('app/api/trivia-list/route.ts');
const me = read('app/api/me/route.ts');
const adminUsers = read('app/api/admin/users/route.ts');
const checkout = read('app/api/stripe/checkout/route.ts');
const portal = read('app/api/stripe/portal/route.ts');
const webhook = read('app/api/stripe/webhook/route.ts');
const stamp = read('app/api/admin/memberships/stamp-lifetime/route.ts');
const subscribe = read('app/subscribe/page.tsx');
const home = read('app/home-page.tsx');
const membershipServer = read('lib/membership-server.ts');
const stripeServer = read('lib/stripe-server.ts');

// ---------- (1) project creation is gated; saving an existing project is not ----------
{
  assert(projects.includes('canCreateProject'), 'POST /api/projects checks canCreateProject');
  assert(projects.includes('existingRows.length === 0'), 'the creation gate keys on a missing project row, so saving an existing project is never blocked');
  assert(projects.includes('subscriptionRequiredMessage("create")'), 'the creation refusal carries the subscribe prompt');
  assert(projects.includes('status: 402'), 'the creation refusal is a 402 with a subscribe prompt, not a bare error');
  assert(projects.includes('subscribeUrl'), 'the creation refusal names the subscribe path');
}

// ---------- (2) publishing is gated before any write ----------
{
  assert(projects.includes('canPublish'), 'POST /api/projects checks canPublish');
  assert(projects.includes('subscriptionRequiredMessage("publish")'), 'the publish refusal carries the subscribe prompt');
  const publishGateAt = projects.indexOf('canPublish(membershipStatus)');
  const upsertAt = projects.indexOf('INSERT INTO projects');
  assert(publishGateAt > 0 && upsertAt > 0 && publishGateAt < upsertAt, 'the publish gate runs before the upsert, so a refused publish leaves the draft untouched');
}

// ---------- (3) every generation route is gated before any provider is called ----------
{
  for (const [name, source] of [['generate-asset', generateAsset], ['edit-image', editImage], ['edit-video', editVideo], ['trivia', trivia], ['trivia-list', triviaList]]) {
    assert(source.includes('canGenerate') || source.includes('signedInUserMayGenerate'), `${name} checks the generation gate`);
    assert(source.includes('subscriptionRequiredMessage("generate")'), `${name} refuses with the subscribe prompt`);
    assert(source.includes('status: 402'), `${name} refuses with a 402`);
  }
  assert(generateAsset.includes('signedInUserMayGenerate'), 'generate-asset uses the session-based gate (the route takes no account context today)');
  const gateAt = generateAsset.indexOf('signedInUserMayGenerate()');
  const museAt = generateAsset.indexOf('generateMuseImage({');
  assert(gateAt > 0 && museAt > 0 && gateAt < museAt, 'the generate-asset gate runs before the first provider call, so no credit is spent');
}

// ---------- (4) /api/me returns membership (the lazy trial stamp) ----------
{
  assert(me.includes('getMembership'), '/api/me resolves membership');
  assert(me.includes('membership'), '/api/me returns the membership in its payload');
  assert(me.includes('trialEndsAt'), '/api/me returns the trial end date for the countdown');
}

// ---------- (5) Stripe: checkout, portal, webhook ----------
{
  assert(checkout.includes('priceIdForPlan'), 'checkout reads the price ID from env, never a hardcoded price');
  assert(!/price_[A-Za-z0-9]+/.test(checkout), 'checkout hardcodes no Stripe price ID');
  assert(checkout.includes('trial_end'), 'checkout carries the site trial end into Stripe so the first charge lands when the trial ends');
  assert(checkout.includes('lifetime'), 'checkout refuses lifetime members with a plain answer instead of a checkout');
  assert(checkout.includes('alreadySubscribed'), 'checkout tells an already-subscribed member so instead of charging twice');
  assert(portal.includes('billingPortal'), 'the portal route opens Stripe billing portal sessions');
  assert(webhook.includes('constructEvent'), 'the webhook verifies the Stripe signature');
  assert(webhook.includes('request.text()'), 'the webhook reads the raw body so the signature holds');
  for (const event of ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'invoice.payment_failed']) {
    assert(webhook.includes(event), `the webhook handles ${event}`);
  }
  assert(webhook.includes('past_due'), 'a past-due subscription keeps access while Stripe retries');
  assert(!webhook.includes("status: 'trial_ended'") || webhook.includes('applyDowngrade'), 'downgrades go through the guard that never shortens a live trial or touches lifetime');
  assert(stripeServer.includes('STRIPE_PRICE_MONTHLY') && stripeServer.includes('STRIPE_PRICE_YEARLY'), 'price IDs come from STRIPE_PRICE_MONTHLY / STRIPE_PRICE_YEARLY env');
  assert(stripeServer.includes('STRIPE_SECRET_KEY') && stripeServer.includes('STRIPE_WEBHOOK_SECRET'), 'the Stripe key and webhook secret come from env');
}

// ---------- (6) lifetime stamp: admin-only, idempotent, built not run ----------
{
  assert(stamp.includes('isAdmin'), 'the stamp route is admin-only');
  assert(stamp.includes('stampLifetimeAccounts'), 'the stamp route runs the lifetime-stamp pass');
  assert(stamp.includes('SWITCH_ON_ISO'), 'the stamp keys on the Jan 1, 2027 switch-on');
  assert(membershipServer.includes('ON CONFLICT'), 'the stamp upsert is idempotent');
  assert(membershipServer.includes("status IN ('trial', 'trial_ended')") || membershipServer.includes('status === "trial"'), 'the stamp only corrects trial rows — a subscribed row keeps its Stripe link');
}

// ---------- (7) admin users list carries membership, end users never see billing ----------
{
  assert(adminUsers.includes('membership'), 'the admin user list resolves membership');
  assert(adminUsers.includes('resolveMembership'), 'the admin list uses the same cutoff rule as the gates');
  assert(adminUsers.includes('hasAdminAccess'), 'the admin user list stays gated to admin-surface accounts (full and team admins)');
  const adminPage = read('app/admin/users/page.tsx');
  assert(adminPage.includes('Membership'), 'the admin users table shows a Membership column');
}

// ---------- (8) subscribe page: locked copy, plain numbers, no $ anywhere ----------
{
  assert(subscribe.includes('ANNOUNCEMENT_COPY'), 'the subscribe page prints the locked announcement copy');
  assert(subscribe.includes('8.99'), 'the subscribe page states the monthly amount');
  assert(subscribe.includes('69'), 'the subscribe page states the yearly amount');
  assert(!subscribe.includes("'$'") && !subscribe.includes('"$"') && !/\$\{/.test(subscribe), 'the subscribe page renders no dollar sign');
  assert(subscribe.includes('free Legacy'), 'the subscribe page promises free Legacy for earlier accounts');
  assert(subscribe.includes('/api/stripe/checkout'), 'the subscribe page starts checkout through the server route');
  assert(subscribe.includes('/api/stripe/portal'), 'subscribed members manage through the billing portal');
  assert(subscribe.includes('lifetime'), 'lifetime members are told no payment is needed, never shown a plan');
}

// ---------- (9) trial countdown: trial users only ----------
// Since 2027-01-01 the countdown is folded into the trial version
// of the Home New Year banner (Jessica): one banner carries the
// greeting and the days left, and Home no longer renders a second,
// standalone trial countdown on top of it.
{
  const homeBanner = read('components/HomeNewYearBanner.tsx');
  assert(home.includes('membership'), 'the home page reads membership from /api/me');
  assert(home.includes('trial_ended'), 'the home page prompts trial-ended members to subscribe');
  assert(home.includes('/subscribe'), 'the home page links the subscribe page');
  assert(homeBanner.includes('daysLeftInTrial'), 'the home page shows trial members their trial countdown in days, inside the New Year banner');
  assert(!home.includes('membership?.status === "trial" &&'), 'the standalone trial countdown no longer renders on Home — it lives in the New Year banner now');
}

// ---------- (10) membership table: app-owned, never on neon_auth.user ----------
{
  assert(membershipServer.includes('CREATE TABLE IF NOT EXISTS memberships'), 'the memberships table is created lazily');
  assert(membershipServer.includes('user_id TEXT PRIMARY KEY'), 'memberships keys on user_id');
  assert(membershipServer.includes('stripe_customer_id') && membershipServer.includes('stripe_subscription_id'), 'memberships stores the Stripe linkage');
  assert(!membershipServer.includes('ALTER TABLE neon_auth'), 'nothing is ever added to the vendor-managed neon_auth.user table');
}

console.log('PASS: project creation and publish gates (402 with subscribe prompt, publish refused before any write), generation gates on all five generation routes before any provider call, /api/me membership with lazy trial stamp, Stripe checkout (env price IDs, site-trial end carried into Stripe, lifetime refused) + portal + signature-verified webhook handling all five events, admin-only idempotent lifetime stamp, admin Membership column, subscribe page with locked copy and plain numbers, trial-only home banner, and the app-owned memberships table.');
