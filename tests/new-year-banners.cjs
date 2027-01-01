const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// Jessica (2027-01-01, just after the subscription switch-on): an
// animated New Year banner on BOTH the signed-in Home page and the
// pre-sign-in landing — but NOT the same banner on both, and on Home
// not even the same banner for every member:
//   - Landing (visitors, no account): the newcomer offer — a 3-day
//     free trial, then 8.99 a month or 69 a year — with the sign-up
//     door. Its own centered cyan-and-violet look.
//   - Home (signed-in members): account-specific, keyed to the same
//     membership status the page already resolves. Lifetime members
//     get her greeting word for word plus the free-forever Legacy
//     reassurance. Brand new trial members get her greeting, a
//     welcome, the trial terms, and their live days-left countdown
//     folded into the same banner — Home shows that countdown
//     exactly once, never in a second strip on top of it.
//     Subscribed members get the greeting alone: no free-forever
//     claim, no trial pitch. A status that has not loaded gets no
//     banner at all — free forever is only ever said to a verified
//     lifetime member.
// Her locked announcement words bind every version: existing
// accounts keep free Legacy status forever; accounts created from
// January 1 get a 3-day free trial, then 8.99 a month or 69 a year.
// No currency sign ever renders on the site, the subscription is
// never an "optional upgrade", no plan name is invented, no
// waitlist exists.

// 1. Each page renders its OWN banner — and only its own. Home keys
// its banner to the membership status and trial end it already
// resolved for the page.
const landing = read('app/landing.tsx');
assert(landing.includes('import NewYearTrialBanner from "../components/NewYearTrialBanner"'), 'landing imports the visitor banner');
assert(landing.includes('<NewYearTrialBanner />'), 'landing renders the visitor banner');
assert(!landing.includes('HomeNewYearBanner'), 'landing does NOT carry the member banner');
const home = read('app/home-page.tsx');
assert(home.includes('import HomeNewYearBanner from "../components/HomeNewYearBanner"'), 'Home imports the member banner');
assert(home.includes('<HomeNewYearBanner status={membership?.status ?? null} trialEndsAt={membership?.trialEndsAt ?? null} />'), 'Home renders the member banner keyed to the viewer\'s membership status and trial end');
assert(!home.includes('NewYearTrialBanner'), 'Home does NOT carry the visitor banner');
console.log('PASS: each page renders its own New Year banner, never the other page\'s; Home keys its banner to the viewer\'s membership.');

// 2. The visitor banner speaks to someone who has not joined yet.
const visitor = read('components/NewYearTrialBanner.tsx');
assert(visitor.includes('Happy New Year 2027'), 'visitor banner greets the New Year');
assert(visitor.includes('3-day free trial'), 'visitor banner offers the 3-day free trial');
assert(visitor.includes('8.99 a month'), 'visitor banner states the monthly price in plain numbers');
assert(visitor.includes('69 a year'), 'visitor banner states the yearly price in plain numbers');
assert(visitor.includes('href="/auth/sign-up"'), 'visitor banner doors to sign-up');
console.log('PASS: the visitor banner carries the newcomer trial offer and the sign-up door.');

// 3. The member banner's wording is chosen by membership status.
// Each version is its own named piece of the component, so the pins
// read each version's own words.
const member = read('components/HomeNewYearBanner.tsx');
const seg = (from, to) => member.slice(member.indexOf(from), member.indexOf(to));
const lifetimeSeg = seg('function LifetimeGreeting', 'function TrialGreeting');
const trialSeg = seg('function TrialGreeting', 'function MemberGreeting');
const plainSeg = seg('function MemberGreeting', 'export default function HomeNewYearBanner');
assert(lifetimeSeg.length > 0 && trialSeg.length > 0 && plainSeg.length > 0, 'the member banner has a named version per audience');
// Lifetime: Jessica's greeting, word for word, plus free forever.
assert(lifetimeSeg.includes('Happy New Year from TTCGAMELAB! Cant wait to spend 2027 creating new memories with you!'), 'lifetime greeting is Jessica\'s sentence, verbatim');
assert(lifetimeSeg.includes('free forever'), 'lifetime version says the account is free forever');
assert(lifetimeSeg.includes('Legacy'), 'lifetime version names the free Legacy status');
assert(lifetimeSeg.includes('changes nothing for you'), 'lifetime version says the switch-on changes nothing for members');
// Trial: her greeting, a welcome, the terms, and the live countdown
// with the subscribe link — and never a free-forever claim.
assert(trialSeg.includes('Happy New Year from TTCGAMELAB!'), 'trial version carries her greeting');
assert(trialSeg.includes('brand new here'), 'trial version welcomes the member as new');
assert(trialSeg.includes('3-day free trial'), 'trial version states the 3-day free trial');
assert(trialSeg.includes('8.99 a month') && trialSeg.includes('69 a year'), 'trial version states both prices in plain numbers');
assert(trialSeg.includes('daysLeftInTrial'), 'trial version computes the live days-left countdown');
assert(trialSeg.includes('href="/subscribe"'), 'trial version links the subscribe page');
assert(trialSeg.includes('to keep creating when it ends'), 'trial version carries the countdown sentence');
assert(!trialSeg.includes('free forever'), 'trial version never claims free forever');
// Subscribed and every other resolved status: the greeting alone —
// no free-forever claim, no trial pitch.
assert(plainSeg.includes('Happy New Year 2027!'), 'plain version greets the New Year');
assert(!plainSeg.includes('free forever'), 'plain version makes no free-forever claim');
assert(!plainSeg.includes('3-day free trial') && !plainSeg.includes('8.99'), 'plain version carries no trial pitch');
// The choice itself, and the fail-safe: an unloaded status renders
// nothing rather than an unverified claim.
assert(member.includes('status === "lifetime"'), 'the free-forever version sits behind the lifetime status');
assert(member.includes('status === "trial"'), 'the countdown version sits behind the trial status');
assert(member.includes('if (!status) return null'), 'an unknown status gets no banner rather than an unverified claim');
console.log('PASS: the member banner\'s wording follows the viewer\'s membership — verbatim lifetime greeting, trial greeting with the live countdown, plain greeting otherwise, nothing when unverified.');

// 4. No duplicated countdown on Home: the standalone trial strip is
// gone, and the trial-ended prompt is untouched.
assert(!home.includes('membership?.status === "trial" &&'), 'Home renders no standalone trial countdown next to the banner');
assert(home.includes('membership?.status === "trial_ended" &&'), 'the trial-ended subscribe prompt is untouched');
console.log('PASS: trial members see their countdown once, inside the banner; the trial-ended prompt stands as it was.');

// 5. Her locked wording rules bind BOTH banners (and their styles):
// no currency sign, never an optional upgrade, no invented plan
// name, no waitlist.
for (const file of ['components/NewYearTrialBanner.tsx', 'components/newyear-trial-banner.css', 'components/HomeNewYearBanner.tsx', 'components/home-new-year-banner.css']) {
  const src = read(file);
  assert(!src.includes('$'), file + ': no currency sign anywhere');
  assert(!/optional/i.test(src), file + ': never an optional upgrade');
  assert(!/waitlist/i.test(src), file + ': no waitlist');
  assert(!src.includes('Premium'), file + ': no invented Premium plan name');
  assert(!/\bPro\b/.test(src), file + ': no invented Pro plan name');
}
console.log('PASS: both banners keep the locked announcement wording — no currency sign, no optional upgrade, no invented plan name, no waitlist.');

// 6. Two genuinely separate looks: different class prefixes, each
// component importing its own stylesheet, CSS-only animation that
// stops for reduced-motion visitors, and a trial look of its own
// inside the member banner family.
const visitorCss = read('components/newyear-trial-banner.css');
const memberCss = read('components/home-new-year-banner.css');
assert(visitor.includes('import "./newyear-trial-banner.css"'), 'visitor banner imports its own stylesheet');
assert(member.includes('import "./home-new-year-banner.css"'), 'member banner imports its own stylesheet');
assert(visitorCss.includes('.nytb'), 'visitor banner styles use the nytb- prefix');
assert(memberCss.includes('.hnyb'), 'member banner styles use the hnyb- prefix');
assert(memberCss.includes('.hnyb-trial'), 'the trial version has its own look within the member banner family');
assert(visitorCss !== memberCss, 'the two banners do not share one stylesheet');
for (const [name, css] of [['visitor', visitorCss], ['member', memberCss]]) {
  assert(css.includes('@keyframes'), name + ' banner is animated');
  assert(css.includes('prefers-reduced-motion'), name + ' banner stops its animation for reduced-motion visitors');
}
console.log('PASS: two separate stylesheets, two looks, CSS-only animation with reduced-motion respected.');

// 7. Different animations on the two pages (Jessica, 2027-01-01:
// "different animations on the pre sign and post sign in pages").
// The landing banner shimmers and twinkles; the Home banner must
// not — its greeting breathes with a glow and its sparkles rise.
// The two stylesheets share no keyframe names at all.
const keyframeNames = (css) => [...css.matchAll(/@keyframes\s+([a-z0-9-]+)/gi)].map((m) => m[1]);
const visitorKeys = keyframeNames(visitorCss);
const memberKeys = keyframeNames(memberCss);
assert(visitorKeys.length > 0 && memberKeys.length > 0, 'both banners define their own keyframes');
assert(!visitorKeys.some((k) => memberKeys.includes(k)), 'the two banners share no animation keyframes: ' + visitorKeys.join(',') + ' vs ' + memberKeys.join(','));
assert(!/shimmer/i.test(memberCss), 'the Home banner does not shimmer — that motion belongs to the pre-sign-in page');
assert(!/twinkle/i.test(memberCss), 'the Home banner does not twinkle — that motion belongs to the pre-sign-in page');
assert(memberCss.includes('hnyb-breathe') && memberCss.includes('hnyb-rise'), 'the Home banner has its own motion: a breathing glow and rising sparkles');
console.log('PASS: the two pages animate differently — the landing shimmers and twinkles, Home breathes and rises, and they share no keyframes.');

// 8. The banners are real animated visuals, not decorated words
// (Jessica, 2027-01-01): each banner is a looping fireworks film
// filling the whole banner, a different film per page, with the
// wording over it. Neither component ever touches the other page's
// film.
assert(visitor.includes('<video') && visitor.includes('/banners/new-year-landing.mp4'), 'the visitor banner is the landing fireworks film');
assert(member.includes('<video') && member.includes('/banners/new-year-home.mp4'), 'the member banner is the gold fireworks film');
assert(!visitor.includes('new-year-home.mp4') && !member.includes('new-year-landing.mp4'), 'neither banner uses the other page film');
assert(visitor.includes('autoPlay') && visitor.includes('loop') && visitor.includes('playsInline'), 'the landing film plays on its own, loops, and stays inline on phones');
assert(member.includes('autoPlay') && member.includes('loop') && member.includes('playsInline'), 'the Home film plays on its own, loops, and stays inline on phones');
assert(visitorCss.includes('.nytb-video') && memberCss.includes('.hnyb-video'), 'both films fill their whole banner');
console.log('PASS: both banners are real looping fireworks films — cyan and violet for visitors, gold for members — with the wording over them.');

console.log('new-year-banners: all assertions passed');
