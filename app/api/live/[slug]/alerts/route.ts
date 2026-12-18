import { NextResponse } from "next/server";
import { getDb } from "../../../../../lib/db";
import type { Project } from "../../../../../lib/project";
import { validLiveHost } from "../../../../../lib/youtube-server";
import { clearLiveAlerts, dismissLiveAlert, listLiveAlerts, recordLiveAlert } from "../../../../../lib/live-alerts-server";
import { mergeLiveAlerts, youtubeFailureAlert, type LiveAlert } from "../../../../../lib/live-alerts";

type Context = { params: Promise<{ slug: string }> };

async function published(slug: string) {
  const db = getDb();
  if (!db) return null;
  const rows = await db`SELECT data FROM projects WHERE slug = ${slug} AND deleted_at IS NULL LIMIT 1`;
  const project = (rows[0]?.data as Project | undefined)?.publishedSnapshot as Project | undefined;
  return project ? { db, project } : null;
}

/**
 * YouTube alerts are DERIVED, not stored: the overlay player already
 * reports every playback state to the youtube-feedback stream
 * (app/api/live/[slug]/youtube/route.ts), and the dashboard reads
 * that same stream — so a clip that errors, stalls, or plays muted
 * alerts the host here, and clears on its own the moment playback
 * recovers. Nothing about it ever renders on the overlay.
 */
async function derivedYoutubeAlerts(db: NonNullable<ReturnType<typeof getDb>>, project: Project): Promise<LiveAlert[]> {
  try {
    const states = await db`SELECT payload FROM live_events WHERE project_id=${project.id} AND event_type='youtube' ORDER BY id DESC LIMIT 1`;
    const state = states[0]?.payload as { playbackId?: string; videoId?: string; title?: string; action?: string } | undefined;
    if (!state?.playbackId || state.action === "stop") return [];
    const reports = await db`SELECT payload FROM live_events WHERE project_id=${project.id} AND event_type='youtube-feedback' AND payload->>'playbackId'=${state.playbackId} ORDER BY id DESC LIMIT 1`;
    const report = reports[0]?.payload as { status?: string; errorCode?: number } | undefined;
    const status = report?.status;
    if (!status || status === "playing" || status === "paused" || status === "ended" || status === "buffering") return [];
    const name = state.title ? `YouTube — ${state.title}` : "YouTube";
    if (status === "error")
      return [{ ...youtubeFailureAlert(name, "This video cannot play on the overlay."), derived: true }];
    if (status === "stalled" || status === "timeout")
      return [{ ...youtubeFailureAlert(name, "The clip has stalled and is not making progress."), derived: true }];
    if (status === "playing-muted" || status === "blocked")
      return [{ ...youtubeFailureAlert(name, "The clip is playing muted on the overlay — the browser blocked its sound."), derived: true }];
    return [];
  } catch {
    return [];
  }
}

export async function GET(request: Request, context: Context) {
  const { slug } = await context.params;
  const live = await published(slug);
  if (!live) return NextResponse.json({ error: "Published project unavailable." }, { status: 404 });
  // Host-only: the alerts are for the person working the dashboard.
  // The overlay never asks for them and never renders them.
  if (!await validLiveHost(live.db, live.project.id, request.headers.get("x-host-key") || ""))
    return NextResponse.json({ error: "Open the private dashboard link from the builder." }, { status: 403 });
  const stored = await listLiveAlerts(live.db, live.project.id);
  const derived = await derivedYoutubeAlerts(live.db, live.project);
  return NextResponse.json({ alerts: mergeLiveAlerts(stored, derived) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request, context: Context) {
  const { slug } = await context.params;
  const live = await published(slug);
  if (!live) return NextResponse.json({ error: "Published project unavailable." }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const key = request.headers.get("x-host-key") || "";
  const host = key ? await validLiveHost(live.db, live.project.id, key) : false;
  if (key && !host) return NextResponse.json({ error: "Open the private dashboard link from the builder." }, { status: 403 });

  // ---- Host dismisses one alert, or clears a kind (self-resolution) ----
  if (host && (typeof body.dismiss === "number" || body.clear !== undefined)) {
    if (typeof body.dismiss === "number") {
      const ok = await dismissLiveAlert(live.db, live.project.id, body.dismiss);
      return NextResponse.json({ ok });
    }
    const kind = typeof body.clear?.kind === "string" ? body.clear.kind : undefined;
    const toolId = typeof body.clear?.toolId === "string" ? body.clear.toolId : undefined;
    await clearLiveAlerts(live.db, live.project.id, kind, toolId);
    return NextResponse.json({ ok: true });
  }

  // ---- Host reports a failure it saw first-hand (a sequence step
  // that broke in the dashboard, a dashboard-side draw error) ----
  if (host && body.report) {
    const report = body.report as { kind?: unknown; toolId?: unknown; toolName?: unknown; message?: unknown; resolve?: unknown };
    const alert = await recordLiveAlert(live.db, live.project.id, {
      kind: report.kind as LiveAlert["kind"],
      toolId: typeof report.toolId === "string" ? report.toolId : undefined,
      toolName: typeof report.toolName === "string" ? report.toolName : undefined,
      message: String(report.message || ""),
      resolve: String(report.resolve || ""),
    });
    if (!alert) return NextResponse.json({ error: "Invalid alert." }, { status: 400 });
    return NextResponse.json({ ok: true, alert });
  }

  // ---- Overlay reports a failure it saw (blocked/muted audio, an
  // asset that would not load). The overlay page is public — the
  // audience's browser source — so this write is deliberately narrow,
  // exactly like the YouTube player-feedback endpoint: only a
  // validated alert for a tool that exists in this published
  // project, never a playback command or a state change. The alert
  // is visible ONLY on the host dashboard; nothing about it renders
  // on the overlay.
  if (body.report) {
    const report = body.report as { kind?: unknown; toolId?: unknown; toolName?: unknown; message?: unknown; resolve?: unknown };
    const kind = String(report.kind || "");
    if (!["audio", "asset", "draw", "wheel"].includes(kind))
      return NextResponse.json({ error: "Invalid alert kind." }, { status: 400 });
    const toolId = typeof report.toolId === "string" ? report.toolId : "";
    const tool = toolId ? live.project.gameTools.find(t => t.id === toolId) : undefined;
    if (toolId && !tool) return NextResponse.json({ error: "Unknown tool." }, { status: 400 });
    const alert = await recordLiveAlert(live.db, live.project.id, {
      kind: kind as LiveAlert["kind"],
      toolId: tool?.id,
      toolName: tool?.name || (typeof report.toolName === "string" ? report.toolName : undefined),
      message: String(report.message || ""),
      resolve: String(report.resolve || ""),
    });
    if (!alert) return NextResponse.json({ error: "Invalid alert." }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Nothing to do." }, { status: 400 });
}
