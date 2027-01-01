const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// Jessica (2027-01-01, just after the subscription switch-on): an
// animated New Year banner on BOTH the signed-in Home page and the
// pre-sign-in landing — but NOT the same banner on both:
//   - Landing (visitors, no account): the banner is the film alone —
//     Jessica's chosen animated banner, her own neon artwork with
//     the greeting and the newcomer offer baked into it. Nothing is
//     overlaid on it; the artwork says everything in her words.
//   - Home (signed-in members): a different film of hers, whose
//     artwork carries the greeting and her "spend 2027 creating new
//     memories" line. The component adds no greeting of its own —
//     only the account-specific lines under the film, keyed to the
//     same membership status the page already resolves. Lifetime
//     members get the free-forever Legacy reassurance. Brand new
//     trial members get the welcome, the trial terms, and their
//     live days-left countdown folded into the same banner — Home
//     shows that countdown exactly once, never in a second strip
//     on top of it. Subscribed members get a plain thank-you: no
//     free-forever claim, no trial pitch. A status that has not
//     loaded gets no banner at all — free forever is only ever
//     said to a verified lifetime member.
// Her locked announcement words bind every line the code renders:
// existing accounts keep free Legacy status forever; accounts
// created from January 1 get a 3-day free trial, then 8.99 a month
// or 69 a year. No currency sign in any rendered line, the
// subscription is never an "optional upgrade", no plan name is
// invented, no waitlist exists.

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

// 2. The visitor banner is the film alone (Jessica, 2027-01-01: her
// chosen animated artwork goes on the pre-login page on a loop).
// Every word lives in the film itself, so the component overlays
// nothing — no greeting, no offer text, no prices, no button.
const visitor = read('components/NewYearTrialBanner.tsx');
assert(visitor.includes('/banners/new-year-landing.mp4'), 'visitor banner is the landing film');
assert(!visitor.includes('Happy New Year'), 'visitor banner overlays no greeting — the film carries the words');
assert(!visitor.includes('3-day free trial'), 'visitor banner overlays no trial text — the film carries the offer');
assert(!visitor.includes('8.99') && !visitor.includes('69 a year'), 'visitor banner overlays no prices — the film carries them');
assert(!visitor.includes('<Link') && !visitor.includes('/auth/sign-up'), 'visitor banner overlays no sign-up button — the film alone');
console.log('PASS: the visitor banner is the film alone — every word lives in Jessica\'s artwork, nothing overlaid.');

// 3. The member banner's lines are chosen by membership status.
// Each version is its own named piece of the component, so the pins
// read each version's own words. The greeting itself is in the
// film now — no version duplicates it as an overlay.
const member = read('components/HomeNewYearBanner.tsx');
const seg = (from, to) => member.slice(member.indexOf(from), member.indexOf(to));
const lifetimeSeg = seg('function LifetimeGreeting', 'function TrialGreeting');
const trialSeg = seg('function TrialGreeting', 'function MemberGreeting');
const plainSeg = seg('function MemberGreeting', 'export default function HomeNewYearBanner');
assert(lifetimeSeg.length > 0 && trialSeg.length > 0 && plainSeg.length > 0, 'the member banner has a named version per audience');
// Lifetime: the free-forever lines, exactly as worded before.
assert(!lifetimeSeg.includes('Cant wait to spend 2027'), 'lifetime version does not duplicate the greeting — the film carries it');
assert(lifetimeSeg.includes('free forever'), 'lifetime version says the account is free forever');
assert(lifetimeSeg.includes('Legacy'), 'lifetime version names the free Legacy status');
assert(lifetimeSeg.includes('changes nothing for you'), 'lifetime version says the switch-on changes nothing for members');
// Trial: a welcome, the terms, and the live countdown with the
// subscribe link — and never a free-forever claim.
assert(!trialSeg.includes('Happy New Year from TTCGAMELAB!'), 'trial version does not duplicate the greeting — the film carries it');
assert(trialSeg.includes('brand new here'), 'trial version welcomes the member as new');
assert(trialSeg.includes('3-day free trial'), 'trial version states the 3-day free trial');
assert(trialSeg.includes('8.99 a month') && trialSeg.includes('69 a year'), 'trial version states both prices in plain numbers');
assert(trialSeg.includes('daysLeftInTrial'), 'trial version computes the live days-left countdown');
assert(trialSeg.includes('href="/subscribe"'), 'trial version links the subscribe page');
assert(trialSeg.includes('to keep creating when it ends'), 'trial version carries the countdown sentence');
assert(!trialSeg.includes('free forever'), 'trial version never claims free forever');
// Subscribed and every other resolved status: the thank-you alone —
// no free-forever claim, no trial pitch.
assert(!plainSeg.includes('Happy New Year'), 'plain version does not duplicate the greeting — the film carries it');
assert(plainSeg.includes('Thank you for creating with us'), 'plain version keeps its thank-you line');
assert(!plainSeg.includes('free forever'), 'plain version makes no free-forever claim');
assert(!plainSeg.includes('3-day free trial') && !plainSeg.includes('8.99'), 'plain version carries no trial pitch');
// The choice itself, and the fail-safe: an unloaded status renders
// nothing rather than an unverified claim.
assert(member.includes('status === "lifetime"'), 'the free-forever version sits behind the lifetime status');
assert(member.includes('status === "trial"'), 'the countdown version sits behind the trial status');
assert(member.includes('if (!status) return null'), 'an unknown status gets no banner rather than an unverified claim');
console.log('PASS: the member banner\'s lines follow the viewer\'s membership — free-forever lines for lifetime, welcome and live countdown for trial, thank-you otherwise, nothing when unverified; the greeting lives in the film.');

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
// component importing its own stylesheet, a trial look of its own
// inside the member banner family, and reduced-motion respected on
// both pages — the films stop and the poster frames stand in. The
// motion itself lives in the films now, not in CSS animation.
const visitorCss = read('components/newyear-trial-banner.css');
const memberCss = read('components/home-new-year-banner.css');
assert(visitor.includes('import "./newyear-trial-banner.css"'), 'visitor banner imports its own stylesheet');
assert(member.includes('import "./home-new-year-banner.css"'), 'member banner imports its own stylesheet');
assert(visitorCss.includes('.nytb'), 'visitor banner styles use the nytb- prefix');
assert(memberCss.includes('.hnyb'), 'member banner styles use the hnyb- prefix');
assert(memberCss.includes('.hnyb-trial'), 'the trial version has its own look within the member banner family');
assert(visitorCss !== memberCss, 'the two banners do not share one stylesheet');
for (const [name, css] of [['visitor', visitorCss], ['member', memberCss]]) {
  assert(css.includes('prefers-reduced-motion'), name + ' banner stops its film for reduced-motion visitors');
}
console.log('PASS: two separate stylesheets, two looks, reduced-motion respected on both pages.');

// 7. Different visuals on the two pages: each banner's poster is a
// frame of its own film, and neither stylesheet touches the other
// page's visual.
assert(visitorCss.includes('/banners/new-year-landing.jpg'), 'the visitor banner poster is a frame of the landing film');
assert(memberCss.includes('/banners/new-year-home.jpg'), 'the member banner poster is a frame of the home film');
assert(!visitorCss.includes('new-year-home') && !memberCss.includes('new-year-landing'), 'neither stylesheet touches the other page\'s visual');
console.log('PASS: the two pages carry different visuals — each banner\'s poster is a frame of its own film.');

// 8. The banners are real animated visuals, not decorated words
// (Jessica, 2027-01-01): each banner is a looping film filling the
// whole banner, a different film per page. Neither component ever
// touches the other page's film.
assert(visitor.includes('<video') && visitor.includes('/banners/new-year-landing.mp4'), 'the visitor banner is the landing film');
assert(member.includes('<video') && member.includes('/banners/new-year-home.mp4'), 'the member banner is the home film');
assert(!visitor.includes('new-year-home.mp4') && !member.includes('new-year-landing.mp4'), 'neither banner uses the other page\'s film');
assert(visitor.includes('autoPlay') && visitor.includes('loop') && visitor.includes('playsInline'), 'the landing film plays on its own, loops, and stays inline on phones');
assert(member.includes('autoPlay') && member.includes('loop') && member.includes('playsInline'), 'the Home film plays on its own, loops, and stays inline on phones');
assert(visitorCss.includes('.nytb-video') && memberCss.includes('.hnyb-video'), 'both films fill their whole banner');
assert(member.includes('free forever') && member.includes('daysLeftInTrial'), 'the member film is joined by the account lines — free-forever for lifetime, the live countdown for trial');
console.log('PASS: both banners are real looping films — the landing film alone, the Home film with the member\'s own account lines under it.');

// 9. The films must actually reach a signed-out visitor: the site
// gate (proxy.ts) sends everything it does not know to the sign-in
// page, so /banners/ has to be on its public list next to
// /game-art/ — without this the landing film and its poster were
// redirected to sign-in and the banner showed plain navy.
const proxy = read('proxy.ts');
assert(proxy.includes('path.startsWith("/banners/")'), 'the site gate lets the banner films through to signed-out visitors');
console.log('PASS: the banner films are public — the site gate passes /banners/ through like the game art.');

console.log('new-year-banners: all assertions passed');
