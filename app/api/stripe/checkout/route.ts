import { NextResponse } from "next/server";
import { requireCreator } from "../../../../lib/auth/server";
import { getMembership, setMembershipStatus } from "../../../../lib/membership-server";
import { getStripe, isBillingPlan, priceIdForPlan } from "../../../../lib/stripe-server";

export const runtime = "nodejs";

/**
 * Start a subscription: monthly or yearly, through Stripe Checkout.
 * The site's 3-day free trial is the free trial — Checkout adds no
 * second trial. A member still inside their site trial gets the
 * Stripe subscription's trial_end set to their trial end date, so
 * the first charge lands when the site trial ends; a member whose
 * trial already ended is charged from the start. Lifetime members
 * are never asked to pay: they get a plain answer, not a checkout.
 */
export async function POST(request: Request) {
  const user = await requireCreator();
  if (!user) return NextResponse.json({ error: "Sign in to subscribe." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  if (!isBillingPlan(body?.plan)) {
    return NextResponse.json({ error: "Choose a monthly or yearly plan." }, { status: 400 });
  }
  const stripe = getStripe();
  const priceId = priceIdForPlan(body.plan);
  if (!stripe || !priceId) {
    console.error("[stripe/checkout] Stripe is not configured (missing key or price id).");
    return NextResponse.json({ error: "Subscriptions are not set up yet. Please try again later." }, { status: 503 });
  }
  const membership = await getMembership(user.id);
  if (membership?.status === "lifetime") {
    return NextResponse.json({ error: "Your account already has free Legacy membership — no payment is needed." }, { status: 400 });
  }
  if (membership?.status === "subscribed") {
    return NextResponse.json({ alreadySubscribed: true }, { status: 200 });
  }
  const origin = new URL(request.url).origin;
  try {
    let customerId = membership?.stripeCustomerId ?? null;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email || undefined,
        metadata: { userId: user.id },
      });
      customerId = customer.id;
      // Record the customer link when the membership is known; when
      // it is not (lookup unavailable), the webhook links it from
      // the checkout session metadata instead — never stamp a status
      // that was not resolved.
      if (membership?.status) {
        await setMembershipStatus(user.id, { status: membership.status, stripeCustomerId: customerId });
      }
    }
    const nowSeconds = Math.floor(Date.now() / 1000);
    const trialEnd =
      membership?.status === "trial" && membership.trialEndsAtMs && membership.trialEndsAtMs > Date.now()
        ? Math.floor(membership.trialEndsAtMs / 1000)
        : null;
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      subscription_data: {
        ...(trialEnd && trialEnd > nowSeconds ? { trial_end: trialEnd } : {}),
        metadata: { userId: user.id },
      },
      metadata: { userId: user.id, plan: body.plan },
      success_url: `${origin}/subscribe?success=1`,
      cancel_url: `${origin}/subscribe?canceled=1`,
    });
    if (!session.url) return NextResponse.json({ error: "The checkout could not be started. Please try again." }, { status: 502 });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("[stripe/checkout] checkout creation failed:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "The checkout could not be started. Please try again." }, { status: 502 });
  }
}
