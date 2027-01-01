import "./newyear-trial-banner.css";

/**
 * New Year banner for the public landing page — visitors who have not
 * joined yet (Jessica, 2027-01-01). The banner is the film alone:
 * Jessica's chosen animated banner, her own neon artwork with every
 * word baked into it — the greeting, the site name and the newcomer
 * offer — looping across the whole banner. Nothing is overlaid on
 * it; the artwork already says everything, in her words. Signed-in
 * members never see this one — Home carries their own, different
 * banner (HomeNewYearBanner).
 */
export default function NewYearTrialBanner() {
  return (
    <section className="nytb" aria-label="New Year offer for new accounts">
      <video className="nytb-video" autoPlay muted loop playsInline preload="auto" poster="/banners/new-year-landing.jpg" aria-hidden="true">
        <source src="/banners/new-year-landing.mp4" type="video/mp4" />
      </video>
    </section>
  );
}
