"use client";
import { authClient } from "../lib/auth/client";
export default function SignOutButton() {
  return <button type="button" onClick={async()=>{
    // Stamp the sign-out first, while the session is still valid, so
    // the account reads as logged out at once (presence, 2026-11-30)
    // instead of waiting out the idle clock. Best-effort: a failed
    // stamp never blocks signing out.
    try {
      await fetch("/api/presence", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: "sign-out" }), keepalive: true });
    } catch { /* presence is bookkeeping; sign-out proceeds regardless */ }
    await authClient.signOut(); window.location.href="/auth/sign-in";
  }}>Sign out</button>;
}
