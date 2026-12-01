/**
 * The site owner gate. A few surfaces are Jessica's alone — not "any
 * admin": who is active on the site right now (presence), and posting
 * bulletins to the signed-in landing page. Other admins keep every
 * admin power they already have; these two are hers personally,
 * enforced by exact account email, server-side, everywhere the data
 * or the action exists.
 */
export const SITE_OWNER_EMAIL = "ladylovelace0627@gmail.com";

export function isSiteOwnerEmail(email: unknown): boolean {
  return typeof email === "string" && email.trim().toLowerCase() === SITE_OWNER_EMAIL;
}

export function isSiteOwner(user: { email?: string } | null | undefined): boolean {
  return !!user && isSiteOwnerEmail(user.email);
}
