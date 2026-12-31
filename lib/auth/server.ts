import { createNeonAuth } from "@neondatabase/auth/next/server";

const baseUrl = process.env.NEON_AUTH_BASE_URL;
const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET;
if (!baseUrl) throw new Error("NEON_AUTH_BASE_URL is required.");
if (!cookieSecret || cookieSecret.length < 32) throw new Error("NEON_AUTH_COOKIE_SECRET must be at least 32 characters.");

export const auth = createNeonAuth({
  baseUrl,
  cookies: {
    secret: cookieSecret,
    sessionDataTtl: 300,
  },
});

export async function requireCreator() {
  const result: any = await auth.getSession();
  const session = result?.data ?? result;
  const user = session?.user;
  if (!user?.id) return null;
  return { id: String(user.id), email: String(user.email || ""), role: String(user.role || "user") };
}

export function isAdmin(user: { role?: string; email?: string } | null) {
  if (user?.role === "admin") return true;
  const emails = (process.env.ADMIN_EMAILS || "").split(",").map(e => e.trim().toLowerCase()).filter(Boolean);
  return !!user?.email && emails.includes(user.email.toLowerCase());
}

/** Team admins (Jessica, 2026-12-30): accounts listed in
 * TEAM_ADMIN_EMAILS get the admin SURFACES — the user list, the
 * support mailbox, the site-health rundown — so a trusted team member
 * can help run the site. The tier is deliberately narrower than a
 * full admin: it grants NO access to other users' projects. Every
 * project route keeps gating on isAdmin alone, so a team admin's
 * project list stays scoped to their own projects and they cannot
 * open, save, or take keys for anyone else's. */
export function isTeamAdmin(user: { role?: string; email?: string } | null) {
  const emails = (process.env.TEAM_ADMIN_EMAILS || "").split(",").map(e => e.trim().toLowerCase()).filter(Boolean);
  return !!user?.email && emails.includes(user.email.toLowerCase());
}

/** Admin-surface access: full admins and team admins alike. Use this
 * ONLY for the admin surfaces (user list, mailbox, site health, the
 * Admin door) — never for project data, which stays isAdmin-only. */
export function hasAdminAccess(user: { role?: string; email?: string } | null) {
  return isAdmin(user) || isTeamAdmin(user);
}
