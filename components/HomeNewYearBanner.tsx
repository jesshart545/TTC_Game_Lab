"use client";

import Link from "next/link";
import { daysLeftInTrial } from "../lib/membership";
import "./home-new-year-banner.css";

/**
 * New Year banner for the signed-in Home page (Jessica, 2027-01-01),
 * keyed to the viewer's own membership — the same status that drives
 * the rest of the page picks the wording:
 *   - lifetime (free Legacy forever): her greeting, word for word,
 *     with the free-forever reassurance under it.
 *   - trial (brand new members): her greeting, a welcome, the trial
 *     terms, and their live days-left countdown with the subscribe
 *     link. The countdown lives here now — Home used to show it in a
 *     separate strip as well, and she directed one banner carrying
 *     both, never the countdown twice.
 *   - subscribed: the greeting and a thank-you — no free-forever
 *     claim, no trial pitch.
 *   - any other resolved status: the plain greeting, no claims.
 *   - a status that has not loaded yet: no banner at all, rather
 *     than a claim the page has not verified. Only the lifetime
 *     branch ever says free forever.
 * Visitors never see this component — the public landing carries
 * its own, different banner (NewYearTrialBanner).
 */

function LifetimeGreeting() {
  return (
    <section className="hnyb" aria-label="New Year message for members">
      <video className="hnyb-video" autoPlay muted loop playsInline preload="auto" poster="/banners/new-year-home.jpg" aria-hidden="true">
        <source src="/banners/new-year-home.mp4" type="video/mp4" />
      </video>
      <p className="hnyb-greeting">
        <span className="hnyb-sparkle" aria-hidden="true">✦</span>
        <span className="hnyb-greeting-text">Happy New Year from TTCGAMELAB! Cant wait to spend 2027 creating new memories with you!</span>
        <span className="hnyb-sparkle hnyb-sparkle-b" aria-hidden="true">✦</span>
      </p>
      <p className="hnyb-line">
        Your account is <strong>free forever</strong> — you keep free Legacy status, the
        membership switch-on changes nothing for you, and no payment is ever needed.
      </p>
      <p className="hnyb-note">
        Accounts created from January 1 start with a 3-day free trial. That is for new
        accounts only — yours is already covered, for good.
      </p>
    </section>
  );
}

function TrialGreeting({ trialEndsAt }: { trialEndsAt: string | null }) {
  return (
    <section className="hnyb hnyb-trial" aria-label="New Year welcome for new members">
      <video className="hnyb-video" autoPlay muted loop playsInline preload="auto" poster="/banners/new-year-home.jpg" aria-hidden="true">
        <source src="/banners/new-year-home.mp4" type="video/mp4" />
      </video>
      <p className="hnyb-greeting">
        <span className="hnyb-sparkle" aria-hidden="true">✦</span>
        <span className="hnyb-greeting-text">Happy New Year from TTCGAMELAB!</span>
        <span className="hnyb-sparkle hnyb-sparkle-b" aria-hidden="true">✦</span>
      </p>
      <p className="hnyb-line">
        Welcome in — you are brand new here, and we are glad you came. Your account
        started with a <strong>3-day free trial</strong>; after that it is 8.99 a month
        or 69 a year.
      </p>
      <p className="hnyb-countdown" role="status">
        Your free trial {trialEndsAt ? <>has <strong>{daysLeftInTrial(Date.parse(trialEndsAt), Date.now())} {daysLeftInTrial(Date.parse(trialEndsAt), Date.now()) === 1 ? "day" : "days"}</strong> left</> : "is running"} — <Link href="/subscribe" className="hnyb-link">Subscribe</Link> to keep creating when it ends.
      </p>
    </section>
  );
}

function MemberGreeting() {
  return (
    <section className="hnyb" aria-label="New Year message for members">
      <video className="hnyb-video" autoPlay muted loop playsInline preload="auto" poster="/banners/new-year-home.jpg" aria-hidden="true">
        <source src="/banners/new-year-home.mp4" type="video/mp4" />
      </video>
      <p className="hnyb-greeting">
        <span className="hnyb-star" aria-hidden="true">✦</span>
        Happy New Year 2027!
      </p>
      <p className="hnyb-line">
        Thank you for creating with us. Here is to everything you will make in 2027.
      </p>
    </section>
  );
}

export default function HomeNewYearBanner({ status, trialEndsAt }: { status: string | null; trialEndsAt: string | null }) {
  if (status === "lifetime") return <LifetimeGreeting />;
  if (status === "trial") return <TrialGreeting trialEndsAt={trialEndsAt} />;
  if (!status) return null;
  return <MemberGreeting />;
}
