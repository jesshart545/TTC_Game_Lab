import { NextResponse } from "next/server";
import { isAdmin, requireCreator } from "../../../lib/auth/server";

export async function GET() {
  const user = await requireCreator();
  // `admin` drives the signed-in header's Admin door: the link renders
  // only for accounts the site's admin check recognizes, and /admin
  // itself stays gated server-side regardless.
  return NextResponse.json({ email: user?.email || null, admin: isAdmin(user) });
}
