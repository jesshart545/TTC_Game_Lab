// Stripe access for paid memberships. The price IDs live in Vercel
// env (STRIPE_PRICE_MONTHLY / STRIPE_PRICE_YEARLY) — never hardcoded:
// the products themselves are created in Jessica's Stripe account in
// a separate step, and the code reads whatever IDs are configured.
// No Stripe key configured means subscriptions are not set up yet;
// callers answer 503 with a plain message, never a stack trace.
import Stripe from "stripe";

export type BillingPlan = "monthly" | "yearly";

let client: Stripe | null | undefined;

export function getStripe(): Stripe | null {
  if (client !== undefined) return client;
  const key = (process.env.STRIPE_SECRET_KEY || "").trim();
  if (!key) {
    client = null;
    return null;
  }
  client = new Stripe(key);
  return client;
}

export function getStripeWebhookSecret(): string {
  return (process.env.STRIPE_WEBHOOK_SECRET || "").trim();
}

/** The configured price ID for a plan, or null when it is not set. */
export function priceIdForPlan(plan: BillingPlan): string | null {
  const raw = plan === "monthly" ? process.env.STRIPE_PRICE_MONTHLY : process.env.STRIPE_PRICE_YEARLY;
  const id = (raw || "").trim();
  return id || null;
}

export function isBillingPlan(value: unknown): value is BillingPlan {
  return value === "monthly" || value === "yearly";
}
