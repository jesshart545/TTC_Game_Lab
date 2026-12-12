"use client";
import type { BulletinAppearance } from "../lib/bulletins";
import "./bulletin.css";

/**
 * The one bulletin rendering, shared by the signed-in Home page and
 * the Admin live preview (Jessica, 2026-12-12) — what she sees while
 * adjusting appearance is exactly what users get. All classes are
 * bltn- prefixed so nothing else on the site shifts.
 */
export type BulletinCardData = {
  headline: string;
  body: string;
  imageKey: string;
} & Partial<BulletinAppearance>;

export default function BulletinCard({ bulletin, imageSrc }: { bulletin: BulletinCardData; imageSrc?: string }) {
  const layout = bulletin.layout || "card";
  const size = bulletin.size || "standard";
  const picturePosition = bulletin.picturePosition || "top";
  const pictureFit = bulletin.pictureFit || "fill";
  const textAlign = bulletin.textAlign || "left";
  const accent = bulletin.accent || "purple";
  const showHeadline = bulletin.showHeadline !== false;
  const showBody = bulletin.showBody !== false;

  const src = imageSrc || (bulletin.imageKey ? "/api/bulletins/image?key=" + encodeURIComponent(bulletin.imageKey) : "");
  const hasPicture = !!src;
  const headline = showHeadline ? bulletin.headline : "";
  const body = showBody ? bulletin.body : "";
  const hasText = !!(headline || body);

  const classes = [
    "bltn",
    `bltn-layout-${layout}`,
    `bltn-size-${size}`,
    `bltn-accent-${accent}`,
    `bltn-align-${textAlign}`,
    hasPicture ? `bltn-pic-${picturePosition}` : "bltn-pic-none",
    hasPicture ? `bltn-fit-${pictureFit}` : "",
    hasText ? "" : "bltn-picture-only",
  ].filter(Boolean).join(" ");

  return (
    <article className={classes}>
      {hasPicture && (
        <div className="bltn-imgwrap">
          <img src={src} alt="" />
          {picturePosition === "behind" && hasText && <div className="bltn-shade" aria-hidden="true" />}
        </div>
      )}
      {hasText && (
        <div className="bltn-body">
          {headline && <div className="bltn-headline">{headline}</div>}
          {body && <p className="bltn-message">{body}</p>}
        </div>
      )}
    </article>
  );
}
