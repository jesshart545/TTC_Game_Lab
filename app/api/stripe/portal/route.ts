import { NextResponse } from "next/server";
import { requireCreator } from "../../../../lib/auth/server";
import { getMembership } from "../../../../lib/membership-server";
import { getStripe } from "../../../../lib/stripe-server";

export const runtime = "nodejs";

/** Manage an existing subscription in Stripe's billing portal
 * (change plan, update payment, cancel). Admin-only billing detail
 * stays out of this: the portal is Stripe's own page, and the site
 * never shows a balance or payment-fix instructions. */
export async function POST(request: Request) {
  const user = await requireCreator();
  if (!user) return NextResponse.json({ error: "Sign in to manage your subscription." }, { status: 401 });
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json({ error: "Subscriptions are not set up yet. Please try again later." }, { status: 503 });
  }
  const membership = await getMembership(user.id);
  const customerId = membership?.stripeCustomerId ?? null;
  if (!customerId) {
    return NextResponse.json({ error: "There is no subscription to manage yet." }, { status: 400 });
  }
  const origin = new URL(request.url).origin;
  try {
    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}/subscribe`,
    });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("[stripe/portal] portal creation failed:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "The billing page could not be opened. Please try again." }, { status: 502 });
  }
}
