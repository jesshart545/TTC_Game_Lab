"use client";

import Link from "next/link";

/**
 * Owner-only Home notification (Jessica, 2026-12-02): when failures are
 * waiting in the site-health rundown, the owner — and only the owner —
 * sees this card on the signed-in Home page, linking to the full rundown
 * at /admin/health. The count reaches the page only through the
 * owner-gated /api/admin/health endpoint: for every other account (other
 * admins included) that endpoint refuses, the count stays null, and this
 * renders nothing at all. Zero open groups also renders nothing.
 */
export default function OwnerHealthNotice({ openCount }: { openCount: number | null }) {
  if (openCount === null || openCount <= 0) return null;
  return (
    <section aria-label="Site issues" style={{ marginBottom: 28 }}>
      <Link href="/admin/health" className="rd-news-card" style={{ display: "block", textDecoration: "none", color: "inherit" }}>
        <div className="rd-news-body">
          <div className="rd-news-t">Site issues need your attention: {openCount}</div>
          <p className="rd-news-d">
            Things that went wrong on the site are waiting in the list — what happened, how often,
            and whether you need to do anything.
          </p>
        </div>
      </Link>
    </section>
  );
}
