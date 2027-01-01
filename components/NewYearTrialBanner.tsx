"use client";

import Link from "next/link";
import "./newyear-trial-banner.css";

/**
 * New Year banner for the public landing page — visitors who have not
 * joined yet (Jessica, 2027-01-01). A Happy New Year 2027 greeting
 * plus the newcomer offer, in her locked announcement words: accounts
 * created from January 1 start with a 3-day free trial, then 8.99 a
 * month or 69 a year. Signed-in members never see this one — Home
 * carries their own, different banner (HomeNewYearBanner). Prices
 * never carry a currency sign anywhere on the site.
 */
export default function NewYearTrialBanner() {
  return (
    <section className="nytb" aria-label="New Year offer for new accounts">
      <video className="nytb-video" autoPlay muted loop playsInline preload="auto" poster="/banners/new-year-landing.jpg" aria-hidden="true">
        <source src="/banners/new-year-landing.mp4" type="video/mp4" />
      </video>
      <p className="nytb-greeting">
        <span className="nytb-sparkle" aria-hidden="true">✦</span>
        <span className="nytb-greeting-text">Happy New Year 2027!</span>
        <span className="nytb-sparkle nytb-sparkle-b" aria-hidden="true">✦</span>
      </p>
      <p className="nytb-line">
        Start the year creating. New accounts begin with a <strong>3-day free trial</strong>,
        then 8.99 a month or 69 a year.
      </p>
      <p className="nytb-cta">
        <Link className="nytb-link" href="/auth/sign-up">Start your free trial</Link>
      </p>
    </section>
  );
}
