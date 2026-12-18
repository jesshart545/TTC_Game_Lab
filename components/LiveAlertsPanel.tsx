"use client";
import type { LiveAlert } from "../lib/live-alerts";

/**
 * The dashboard's failure banner (Jessica, 2026-12-17 20:45 CST):
 * failures alert the host HERE first — the host is working in the
 * dashboard, not watching the overlay. Prominent and persistent:
 * it stays up at the top of the live controls until the failure is
 * fixed (a later success clears it on its own) or the host
 * dismisses that one alert. Each alert names what failed, which
 * tool, and what to do. Derived alerts (YouTube playback) clear on
 * their own when playback recovers, so they carry no dismiss
 * button. Nothing in this panel ever reaches the overlay.
 */
export default function LiveAlertsPanel({ alerts, onDismiss }: { alerts: LiveAlert[]; onDismiss: (id: number) => void }) {
  if (!alerts.length) return null;
  return (
    <section role="alert" aria-label="Live alerts — things that need the host" className="dash-alerts">
      <h2>Live alerts — needs you</h2>
      <p>Something failed during the show. The audience saw nothing wrong — the overlay stayed on the animated background. Fix it here.</p>
      <ul>
        {alerts.map(alert => (
          <li key={alert.derived ? `derived-${alert.kind}-${alert.toolId || ""}` : alert.id}>
            <strong>{alert.toolName ? `${alert.toolName}: ` : ""}{alert.message}</strong>
            <span>{alert.resolve}</span>
            {alert.derived
              ? <small>Clears on its own when the clip plays again.</small>
              : typeof alert.id === "number" && <button type="button" onClick={() => onDismiss(alert.id!)}>Dismiss</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}
