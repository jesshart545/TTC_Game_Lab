"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

// Site health — the owner's failure rundown (Jessica, 2026-12-02).
// Every failure recorded anywhere on the site lands in the failure log
// (lib/failure-log.ts); this page reads it live through the owner-only
// /api/admin/health route and shows the rundown in the audit's format:
// what happened, where, how many times, and either how it cleared on its
// own or what is needed to resolve it. Unresolved groups come first;
// groups that cleared on their own stay visible for 7 days. Owner only —
// the route refuses everyone else, and this page says so plainly.

type FailureGroupView = {
  kind: string;
  cls: string;
  projectId: string;
  projectName: string;
  email: string;
  plain: string;
  resolve: string;
  detail: string;
  count: number;
  resolved: boolean;
};

function happenedPhrase(count: number): string {
  if (count === 1) return "happened once";
  if (count === 2) return "happened twice";
  return `happened ${count} times`;
}

function GroupCard({ group }: { group: FailureGroupView }) {
  return (
    <article style={{ border: "1px solid #2b2444", borderRadius: 12, padding: "12px 16px", marginBottom: 10 }}>
      <div style={{ fontWeight: 700 }}>{group.plain}</div>
      <div style={{ opacity: 0.8, marginTop: 4 }}>
        {group.projectName}
        {group.projectName && group.email ? <> · </> : null}
        {group.email}
        {(group.projectName || group.email) ? <> · </> : null}
        {happenedPhrase(group.count)}
      </div>
      {group.detail && <div style={{ opacity: 0.65, marginTop: 4 }}>{group.detail}</div>}
      <p style={{ marginTop: 6 }}>
        {group.resolved
          ? "Fixed itself — a later try worked. You don't need to do anything."
          : <>Not fixed yet. {group.resolve}</>}
      </p>
    </article>
  );
}

export default function AdminHealthPage() {
  const [owner, setOwner] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<FailureGroupView[]>([]);
  const [resolved, setResolved] = useState<FailureGroupView[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/admin/health", { cache: "no-store" });
        if (response.status === 403) { if (!cancelled) setOwner(false); return; }
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load the site health list.");
        if (cancelled) return;
        setOwner(true);
        setOpen(Array.isArray(data.open) ? data.open : []);
        setResolved(Array.isArray(data.resolved) ? data.resolved : []);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load the site health list.");
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <main className="help-page">
      <Link href="/admin">← Admin dashboard</Link>
      <h1>Site health</h1>
      {error && <p role="alert">{error}</p>}
      {owner === null && !error && <p>Loading…</p>}
      {owner === false && <p role="alert">This list is the site owner&apos;s alone. No other account — admin or not — can see it.</p>}
      {owner === true && (
        <>
          <section>
            <h2>Needs attention ({open.length})</h2>
            {open.length === 0 && <p>Nothing is waiting. Everything that went wrong has fixed itself.</p>}
            {open.map((group, i) => <GroupCard key={`open-${i}`} group={group} />)}
          </section>
          <section>
            <h2>Fixed themselves — last 7 days ({resolved.length})</h2>
            {resolved.length === 0 && <p>Nothing fixed itself in the last 7 days.</p>}
            {resolved.map((group, i) => <GroupCard key={`resolved-${i}`} group={group} />)}
          </section>
        </>
      )}
    </main>
  );
}
