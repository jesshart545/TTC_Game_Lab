"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

// Site health — the failure rundown (Jessica, 2026-12-02).
// Every failure recorded anywhere on the site lands in the failure log
// (lib/failure-log.ts); this page reads it live through the
// /api/admin/health route and shows the rundown in the audit's format:
// what happened, where, how many times, and either how it cleared on its
// own or what is needed to resolve it. Unresolved groups come first;
// groups that cleared on their own stay visible for 7 days. The owner
// and team admins can see it (Jessica, 2026-12-30) — the route refuses
// everyone else, and this page says so plainly.

type FailureGroupView = {
  signature: string;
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
  firstAt: string | null;
  lastAt: string | null;
  resolvedAt: string | null;
};

/** A log timestamp in plain language, America/Chicago — "Dec 20, 2026".
 * The same wording lib/failure-log.ts uses in the audit text. */
function formatChicagoDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);
}

const resolveButtonStyle: React.CSSProperties = {
  marginTop: 10,
  padding: "8px 14px",
  borderRadius: 10,
  border: "1px solid #4a3f78",
  background: "#241d3f",
  color: "inherit",
  cursor: "pointer",
  fontWeight: 600,
};

function GroupCard({ group, onResolve, resolveBusy, resolveDisabled }: {
  group: FailureGroupView;
  onResolve?: () => void;
  resolveBusy?: boolean;
  resolveDisabled?: boolean;
}) {
  const project = group.projectId || group.projectName
    ? `${group.projectName || "Unnamed project"} (${group.projectId || "no id"})`
    : "not tied to a project";
  const first = formatChicagoDate(group.firstAt);
  const last = formatChicagoDate(group.lastAt);
  const cleared = group.resolved ? formatChicagoDate(group.resolvedAt) : null;
  return (
    <article style={{ border: "1px solid #2b2444", borderRadius: 12, padding: "12px 16px", marginBottom: 10 }}>
      <div style={{ fontWeight: 700 }}>{group.plain}</div>
      <div style={{ opacity: 0.8, marginTop: 4 }}>
        {project}
        {group.email ? <> · {group.email}</> : null}
        {" "}· ×{group.count}
      </div>
      {first && (
        <div style={{ opacity: 0.8, marginTop: 4 }}>
          {last && last !== first
            ? <>First happened {first} · Most recent {last}</>
            : <>Happened {first}</>}
        </div>
      )}
      {cleared && <div style={{ opacity: 0.8, marginTop: 4 }}>Cleared {cleared}</div>}
      {group.detail && <div style={{ opacity: 0.65, marginTop: 4 }}>{group.detail}</div>}
      <p style={{ marginTop: 6 }}>
        {group.resolved
          ? "Cleared on its own — a later try worked."
          : <>Not resolved yet. Needed: {group.resolve}</>}
      </p>
      {!group.resolved && onResolve && (
        <button
          type="button"
          style={{ ...resolveButtonStyle, opacity: resolveDisabled ? 0.6 : 1 }}
          disabled={resolveDisabled}
          onClick={onResolve}
        >
          {resolveBusy ? "Resolving…" : "Resolve this issue"}
        </button>
      )}
    </article>
  );
}

export default function AdminHealthPage() {
  const [owner, setOwner] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<FailureGroupView[]>([]);
  const [resolved, setResolved] = useState<FailureGroupView[]>([]);
  // The resolution request in flight: a group signature, "all", or null.
  const [resolving, setResolving] = useState<string | null>(null);

  const applyListing = (data: { open?: unknown; resolved?: unknown }) => {
    setOwner(true);
    setOpen(Array.isArray(data.open) ? (data.open as FailureGroupView[]) : []);
    setResolved(Array.isArray(data.resolved) ? (data.resolved as FailureGroupView[]) : []);
  };

  const load = async () => {
    try {
      const response = await fetch("/api/admin/health", { cache: "no-store" });
      if (response.status === 403) { setOwner(false); return; }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load the rundown.");
      applyListing(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the rundown.");
    }
  };

  useEffect(() => { void load(); }, []);

  // Resolve one group (by signature) or every open group. The route
  // answers with the fresh rundown, so the lists — and the counts —
  // update from that one response.
  const postResolution = async (body: { signature: string } | { all: true }, busyKey: string) => {
    setResolving(busyKey);
    try {
      const response = await fetch("/api/admin/health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save the resolution.");
      applyListing(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the resolution.");
    } finally {
      setResolving(null);
    }
  };

  return (
    <main className="help-page">
      <Link href="/admin">← Admin dashboard</Link>
      <h1>Site health</h1>
      {error && <p role="alert">{error}</p>}
      {owner === null && !error && <p>Loading…</p>}
      {owner === false && <p role="alert">This rundown is for the site owner and team admins only. Your account cannot see it.</p>}
      {owner === true && (
        <>
          <section>
            <h2>Needs attention ({open.length})</h2>
            {open.length === 0 && <p>Nothing is waiting. Every recorded failure has cleared on its own.</p>}
            {open.length > 0 && (
              <button
                type="button"
                style={{ ...resolveButtonStyle, marginTop: 0, marginBottom: 12, opacity: resolving !== null ? 0.6 : 1 }}
                disabled={resolving !== null}
                onClick={() => void postResolution({ all: true }, "all")}
              >
                {resolving === "all" ? "Resolving…" : "Resolve all"}
              </button>
            )}
            {open.map((group, i) => (
              <GroupCard
                key={`open-${i}`}
                group={group}
                resolveBusy={resolving === group.signature}
                resolveDisabled={resolving !== null}
                onResolve={() => void postResolution({ signature: group.signature }, group.signature)}
              />
            ))}
          </section>
          <section>
            <h2>Cleared — last 7 days ({resolved.length})</h2>
            {resolved.length === 0 && <p>Nothing cleared on its own in the last 7 days.</p>}
            {resolved.map((group, i) => <GroupCard key={`resolved-${i}`} group={group} />)}
          </section>
        </>
      )}
    </main>
  );
}
