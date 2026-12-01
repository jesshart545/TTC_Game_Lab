"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { authClient } from "../lib/auth/client";

/**
 * Presence heartbeat (Jessica, 2026-11-30), mounted from the root
 * layout beside the feedback pill. While a signed-in creator has the
 * site open, it stamps their presence about once a minute through
 * /api/presence — the stamp the owner-only admin users view reads.
 * It renders nothing and knows nothing: presence data is only ever
 * read back server-side, for the site owner's account alone.
 *
 * Same exclusions as FloatingFeedback: published overlays (the
 * overlay shows only what the user put there — no site chrome, ever)
 * and embedded frames.
 */
export default function PresenceHeartbeat() {
  const path = usePathname();
  const { data: session } = authClient.useSession();
  const signedIn = !!session?.user;
  const excluded = path === "/overlay" || (path !== null && path.endsWith("/overlay"));

  useEffect(() => {
    if (!signedIn || excluded) return;
    if (typeof window !== "undefined" && window.self !== window.top) return;
    let stopped = false;
    const ping = () => {
      if (stopped || document.visibilityState === "hidden") return;
      void fetch("/api/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: "ping" }),
        keepalive: true,
      }).catch(() => {});
    };
    ping();
    const timer = window.setInterval(ping, 60 * 1000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [signedIn, excluded]);

  return null;
}
