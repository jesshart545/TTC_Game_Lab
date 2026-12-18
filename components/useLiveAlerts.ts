"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveAlert } from "../lib/live-alerts";

/**
 * The host dashboard's live-alert feed (Jessica, 2026-12-17 20:45
 * CST): failures alert the host on the DASHBOARD first — the host
 * is working here, not watching the overlay. Polls the host-only
 * alerts endpoint; the overlay never asks for this and never
 * renders it.
 */
export function useLiveAlerts(slug: string, hostKey?: string) {
  const [alerts, setAlerts] = useState<LiveAlert[]>([]);
  const [error, setError] = useState("");
  const endpoint = "/api/live/" + encodeURIComponent(slug) + "/alerts";
  useEffect(() => {
    if (!slug || !hostKey) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const response = await fetch(endpoint, { headers: { "x-host-key": hostKey }, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load live alerts.");
        if (!cancelled) {
          setAlerts(previous => {
            const next = (data.alerts || []) as LiveAlert[];
            return JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
          });
          setError("");
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Unable to load live alerts.");
      } finally {
        if (!cancelled) timer = setTimeout(refresh, 2000);
      }
    };
    void refresh();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [endpoint, hostKey, slug]);
  const dismiss = useCallback(async (id: number) => {
    if (!hostKey) return;
    setAlerts(previous => previous.filter(alert => alert.id !== id));
    try {
      await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", "x-host-key": hostKey }, body: JSON.stringify({ dismiss: id }) });
    } catch { /* the banner already hid it; the next poll reconciles */ }
  }, [endpoint, hostKey]);
  return { alerts, error, dismiss };
}

/**
 * Report a failure the dashboard itself saw first-hand (a sequence
 * step that broke in the dashboard). The dashboard posts with its
 * host key; the overlay's own reports go through the same endpoint
 * without a key (validated server-side) — either way the alert lands
 * on the dashboard only, never on the overlay.
 */
export async function reportLiveAlert(
  slug: string,
  hostKey: string,
  alert: { kind: LiveAlert["kind"]; toolId?: string; toolName?: string; message: string; resolve: string },
): Promise<void> {
  await fetch("/api/live/" + encodeURIComponent(slug) + "/alerts", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-host-key": hostKey },
    body: JSON.stringify({ report: alert }),
  }).catch(() => {});
}

/** What the overlay page calls when ITS side sees a failure (audio
 *  blocked, an asset that would not load): the report goes to the
 *  dashboard's alert feed. Nothing is rendered on the overlay for
 *  it — the overlay reverts to the animated background instead. */
export function reportOverlayFailure(
  slug: string,
  alert: { kind: "audio" | "asset" | "draw" | "wheel"; toolId?: string; toolName?: string; message: string; resolve: string },
): void {
  void fetch("/api/live/" + encodeURIComponent(slug) + "/alerts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ report: alert }),
  }).catch(() => {});
}

export type { LiveAlert };
