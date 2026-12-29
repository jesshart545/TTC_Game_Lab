import { NextResponse } from "next/server";
import { getMembership, findMembershipUserId, setMembershipStatus } from "../../../../lib/membership-server";
import { getStripe, getStripeWebhookSecret } from "../../../../lib/stripe-server";

export const runtime = "nodejs";

/**
 * Stripe webhook: the source of truth for subscription state.
 * Signature-verified with STRIPE_WEBHOOK_SECRET; the raw body is
 * read as text (never parsed as JSON first) so the signature holds.
 * Events handled:
 * - checkout.session.completed → subscribed (the member committed;
 *   the Stripe trial, if any, runs to the site trial end date).
 * - customer.subscription.created/updated → subscribed while the
 *   subscription is active, trialing, or past due (Stripe retries a
 *   failed payment before giving up — the member is not locked out
 *   mid-retry).
 * - customer.subscription.deleted → trial_ended, unless the account
 *   is lifetime (never downgraded) or still inside its site trial
 *   (the trial runs to its own end date first).
 * - invoice.payment_failed → no status change; Stripe retries, and
 *   the subscription events above carry the final verdict.
 * A downgrade never shortens what the site already grants, and a
 * webhook event never touches a lifetime account.
 */
export async function POST(request: Request) {
  const stripe = getStripe();
  const secret = getStripeWebhookSecret();
  if (!stripe || !secret) {
    console.error("[stripe/webhook] Stripe webhook is not configured.");
    return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });
  }
  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature." }, { status: 400 });
  const raw = await request.text();
  let event: any;
  try {
    event = stripe.webhooks.constructEvent(raw, signature, secret);
  } catch (error) {
    console.error("[stripe/webhook] signature verification failed:", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  async function userIdFor(object: any): Promise<string | null> {
    const fromMetadata = typeof object?.metadata?.userId === "string" ? object.metadata.userId : null;
    if (fromMetadata) return fromMetadata;
    const customerId = typeof object?.customer === "string" ? object.customer : null;
    const subscriptionId = typeof object?.id === "string" ? object.id : null;
    return findMembershipUserId({ stripeCustomerId: customerId, stripeSubscriptionId: subscriptionId });
  }

  async function applyDowngrade(userId: string): Promise<void> {
    const current = await getMembership(userId);
    if (!current || current.status === "lifetime") return;
    // Still inside the site trial: the trial runs to its own end
    // date first — a cancelled subscription does not cut it short.
    if (current.status === "trial" && current.trialEndsAtMs && current.trialEndsAtMs > Date.now()) return;
    if (current.status === "trial_ended") return;
    await setMembershipStatus(userId, { status: "trial_ended" });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        const userId = await userIdFor(session);
        if (!userId) break;
        const subscriptionId = typeof session.subscription === "string" ? session.subscription : null;
        const customerId = typeof session.customer === "string" ? session.customer : null;
        await setMembershipStatus(userId, {
          status: "subscribed",
          stripeCustomerId: customerId,
          stripeSubscriptionId: subscriptionId,
        });
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const subscription = event.data.object;
        const userId = await userIdFor(subscription);
        if (!userId) break;
        const status = String(subscription.status || "");
        const customerId = typeof subscription.customer === "string" ? subscription.customer : null;
        if (status === "active" || status === "trialing" || status === "past_due") {
          await setMembershipStatus(userId, {
            status: "subscribed",
            stripeCustomerId: customerId,
            stripeSubscriptionId: subscription.id,
          });
        } else if (status === "canceled" || status === "unpaid" || status === "incomplete_expired") {
          await applyDowngrade(userId);
        }
        break;
      }
      case "customer.subscription.deleted": {
        const subscription = event.data.object;
        const userId = await userIdFor(subscription);
        if (!userId) break;
        await applyDowngrade(userId);
        break;
      }
      case "invoice.payment_failed": {
        // No status change: Stripe retries, and the subscription
        // events carry the final verdict.
        break;
      }
      default:
        break;
    }
  } catch (error) {
    console.error("[stripe/webhook] event handling failed:", event.type, error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: "Webhook handling failed." }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
