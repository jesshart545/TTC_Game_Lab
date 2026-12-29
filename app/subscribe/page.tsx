"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ANNOUNCEMENT_COPY, YEARLY_COPY, daysLeftInTrial } from "../../lib/membership";

type Membership = { status: string | null; trialEndsAt: string | null } | null;

// Subscribe page (Jessica, 2026-12-28): the subscription fee goes
// into effect Jan 1, 2027. Accounts from Jan 1, 2027 pay 8.99 a
// month or 69 a year; earlier accounts keep free Legacy status
// forever. Amounts are plain numbers — the site renders no dollar
// sign. Lifetime and subscribed members never see a payment prompt
// here; a member still in trial is charged only when the trial ends.
export default function SubscribePage() {
  const [membership, setMembership] = useState<Membership>(null);
  const [loaded, setLoaded] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState<"monthly" | "yearly" | "portal" | null>(null);
  const [notice, setNotice] = useState("");
  const [success, setSuccess] = useState(false);
  const [canceled, setCanceled] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("success") === "1") setSuccess(true);
    if (params.get("canceled") === "1") setCanceled(true);
    let cancelled = false;
    void fetch("/api/me", { cache: "no-store" }).then(async response => {
      if (!response.ok) return;
      const data = await response.json();
      if (cancelled) return;
      setSignedIn(typeof data?.email === "string" && !!data.email);
      setMembership(data?.membership ?? null);
      setLoaded(true);
    }).catch(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, []);

  async function startCheckout(plan: "monthly" | "yearly") {
    setBusy(plan);
    setNotice("");
    try {
      const response = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const data = await response.json().catch(() => ({}));
      if (data?.alreadySubscribed) {
        setNotice("You already have an active subscription.");
        return;
      }
      if (!response.ok) throw new Error(typeof data?.error === "string" && data.error ? data.error : "The checkout could not be started. Please try again.");
      if (typeof data?.url === "string" && data.url) {
        window.location.href = data.url;
        return;
      }
      throw new Error("The checkout could not be started. Please try again.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The checkout could not be started. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function openPortal() {
    setBusy("portal");
    setNotice("");
    try {
      const response = await fetch("/api/stripe/portal", { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data?.error === "string" && data.error ? data.error : "The billing page could not be opened. Please try again.");
      if (typeof data?.url === "string" && data.url) {
        window.location.href = data.url;
        return;
      }
      throw new Error("The billing page could not be opened. Please try again.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The billing page could not be opened. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  const status = membership?.status ?? null;
  const daysLeft = status === "trial" && membership?.trialEndsAt
    ? daysLeftInTrial(Date.parse(membership.trialEndsAt), Date.now())
    : null;

  return <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#05060a", color: "white", padding: 24 }}>
    <section style={{ width: "min(560px,100%)", border: "1px solid #262b3b", borderRadius: 20, padding: 32, background: "#0b0d14" }}>
      <Link href="/" style={{ color: "#9aa3b5", textDecoration: "none" }}>← TTCGameLab</Link>
      <h1 style={{ fontSize: 26, margin: "14px 0 6px" }}>Subscribe</h1>
      <p style={{ color: "#c6cddb", lineHeight: 1.6, marginTop: 0 }}>{ANNOUNCEMENT_COPY} {YEARLY_COPY}</p>
      {success && <p role="status" style={{ background: "#12351f", border: "1px solid #2c6b44", borderRadius: 10, padding: 12, lineHeight: 1.5 }}>Welcome aboard — your subscription is active. <Link href="/" style={{ color: "#9fd6ae" }}>Back to your workspace</Link></p>}
      {canceled && <p role="status" style={{ color: "#c6cddb", lineHeight: 1.6 }}>Checkout was cancelled — nothing was charged. Your trial keeps running until its end date.</p>}
      {!loaded && <p style={{ color: "#9aa3b5" }}>Loading…</p>}
      {loaded && !signedIn && <p>Please <Link href="/auth/sign-in" style={{ color: "#8fb8ff" }}>sign in</Link> to subscribe.</p>}
      {loaded && signedIn && status === "lifetime" && <p role="status" style={{ lineHeight: 1.6 }}>Your account already has free Legacy membership — no payment is needed. <Link href="/" style={{ color: "#8fb8ff" }}>Back to your workspace</Link></p>}
      {loaded && signedIn && status === "subscribed" && <>
        <p role="status" style={{ lineHeight: 1.6 }}>You are subscribed. Change your plan, update payment, or cancel from the billing page.</p>
        <button type="button" disabled={busy !== null} onClick={() => void openPortal()} style={{ padding: "12px 20px", borderRadius: 10, border: "1px solid #3a4256", background: "#171b28", color: "white", fontWeight: 700, cursor: "pointer" }}>{busy === "portal" ? "Opening…" : "Manage subscription"}</button>
      </>}
      {loaded && signedIn && (status === "trial" || status === "trial_ended" || status === null) && <>
        {status === "trial" && <p role="status" style={{ lineHeight: 1.6 }}>Your free trial {daysLeft !== null ? <>has <strong>{daysLeft} {daysLeft === 1 ? "day" : "days"}</strong> left</> : "is running"}. Pick a plan below — the first charge lands when your trial ends.</p>}
        {status === "trial_ended" && <p role="status" style={{ lineHeight: 1.6 }}>Your free trial has ended. Subscribe to create new projects, create new generations, and publish and go live. Everything you already built stays yours.</p>}
        <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
          <div style={{ border: "1px solid #3a4256", borderRadius: 14, padding: 18, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div><div style={{ fontWeight: 800, fontSize: 18 }}>Monthly</div><div style={{ color: "#9aa3b5" }}>8.99 a month</div></div>
            <button type="button" disabled={busy !== null} onClick={() => void startCheckout("monthly")} style={{ padding: "12px 20px", borderRadius: 10, border: "none", background: "#e8c33a", color: "#111", fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap" }}>{busy === "monthly" ? "Starting…" : "Choose monthly"}</button>
          </div>
          <div style={{ border: "1px solid #3a4256", borderRadius: 14, padding: 18, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div><div style={{ fontWeight: 800, fontSize: 18 }}>Yearly</div><div style={{ color: "#9aa3b5" }}>69 a year</div></div>
            <button type="button" disabled={busy !== null} onClick={() => void startCheckout("yearly")} style={{ padding: "12px 20px", borderRadius: 10, border: "none", background: "#e8c33a", color: "#111", fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap" }}>{busy === "yearly" ? "Starting…" : "Choose yearly"}</button>
          </div>
        </div>
        <p style={{ color: "#9aa3b5", lineHeight: 1.6, fontSize: 14 }}>Checkout is handled securely by Stripe. You can cancel anytime from the billing page.</p>
      </>}
      {notice && <p role="alert" style={{ color: "#f0b4b4", lineHeight: 1.6 }}>{notice}</p>}
    </section>
  </main>;
}
