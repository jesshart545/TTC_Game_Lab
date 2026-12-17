import BulletinCard from "./BulletinCard";
import type { BulletinCardData } from "./BulletinCard";

/**
 * The Jewel outage bulletin (Jessica, 2026-12-17): a site-wide service
 * notice on the main opening page while Jewel is temporarily out of
 * service. It renders through the same shared BulletinCard as the
 * owner-posted bulletins — a large gold banner at the top — and it is
 * placed FIRST on both the signed-in Home and the signed-out landing,
 * above every other bulletin (including the subscription announcement),
 * so it is the notice people see first.
 *
 * It is in code, not in the bulletins table, so it shows whether or
 * not any owner bulletin exists, to every visitor, signed in or not.
 * It carries no credit/billing detail — only the message Jessica
 * worded: the headline and the body below read, together, exactly as
 * she wrote it.
 */
export const JEWEL_OUTAGE_HEADLINE = "Jewel is experiencing a temporary outage";
export const JEWEL_OUTAGE_BODY =
  "We appreciate everyone's patience and are working to resolve this issue in a timely fashion.";

export const JEWEL_OUTAGE_BULLETIN: BulletinCardData = {
  headline: JEWEL_OUTAGE_HEADLINE,
  body: JEWEL_OUTAGE_BODY,
  imageKey: "",
  layout: "banner",
  placement: "top",
  size: "large",
  picturePosition: "top",
  pictureFit: "fill",
  textAlign: "center",
  accent: "gold",
  showHeadline: true,
  showBody: true,
};

export default function JewelOutageBulletin() {
  return <BulletinCard bulletin={JEWEL_OUTAGE_BULLETIN} />;
}
