import { getDb } from "./db";
import { liveAlert, mergeLiveAlerts, type LiveAlert } from "./live-alerts";

let schema: Promise<unknown> | null = null;

export async function ensureLiveAlerts(db: NonNullable<ReturnType<typeof getDb>>) {
  if (!schema)
    schema = db`CREATE TABLE IF NOT EXISTS live_alerts (id BIGSERIAL PRIMARY KEY, project_id TEXT NOT NULL, tool_id TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, tool_name TEXT NOT NULL DEFAULT '', message TEXT NOT NULL, resolve TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), cleared_at TIMESTAMPTZ)`.catch(e => { schema = null; throw e; });
  await schema;
}

type AlertRow = { id: number; tool_id: string; kind: string; tool_name: string; message: string; resolve: string; created_at: string; cleared_at: string | null };

function toAlert(row: AlertRow): LiveAlert {
  return {
    id: Number(row.id),
    kind: row.kind as LiveAlert["kind"],
    toolId: row.tool_id || undefined,
    toolName: row.tool_name || undefined,
    message: row.message,
    resolve: row.resolve,
    at: new Date(row.created_at).getTime(),
    clearedAt: row.cleared_at,
  };
}

/**
 * Record one dashboard alert. Never throws — a failure to record a
 * failure must never break the live action itself. An identical
 * open alert (same kind + tool + message) is one line, not a flood:
 * a repeated press of the same broken draw re-records nothing.
 */
export async function recordLiveAlert(
  db: NonNullable<ReturnType<typeof getDb>>,
  projectId: string,
  input: { kind: LiveAlert["kind"]; toolId?: string; toolName?: string; message: string; resolve: string },
): Promise<LiveAlert | null> {
  const alert = liveAlert(input);
  if (!alert) return null;
  try {
    await ensureLiveAlerts(db);
    const open = await db`SELECT id FROM live_alerts WHERE project_id=${projectId} AND cleared_at IS NULL AND kind=${alert.kind} AND tool_id=${alert.toolId || ""} AND message=${alert.message} LIMIT 1`;
    if (open.length) return { ...alert, id: Number(open[0].id) };
    const rows = await db`INSERT INTO live_alerts(project_id,tool_id,kind,tool_name,message,resolve) VALUES(${projectId},${alert.toolId || ""},${alert.kind},${alert.toolName || ""},${alert.message},${alert.resolve}) RETURNING id,tool_id,kind,tool_name,message,resolve,created_at,cleared_at`;
    return rows.length ? toAlert(rows[0] as AlertRow) : alert;
  } catch {
    return null;
  }
}

/** The open alerts the dashboard banner shows, newest first. */
export async function listLiveAlerts(
  db: NonNullable<ReturnType<typeof getDb>>,
  projectId: string,
): Promise<LiveAlert[]> {
  try {
    await ensureLiveAlerts(db);
    const rows = (await db`SELECT id,tool_id,kind,tool_name,message,resolve,created_at,cleared_at FROM live_alerts WHERE project_id=${projectId} AND cleared_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 20`) as AlertRow[];
    return rows.map(toAlert);
  } catch {
    return [];
  }
}

/**
 * Self-resolution: when a later attempt of the same operation
 * succeeds, its open alerts clear on their own — the host never has
 * to dismiss a failure that fixed itself. A draw that works clears
 * the tool's draw alerts; a reset clears every open alert for the
 * show, because the show is back at its opening.
 */
export async function clearLiveAlerts(
  db: NonNullable<ReturnType<typeof getDb>>,
  projectId: string,
  kind?: LiveAlert["kind"],
  toolId?: string,
): Promise<void> {
  try {
    await ensureLiveAlerts(db);
    if (kind && toolId) await db`UPDATE live_alerts SET cleared_at=NOW() WHERE project_id=${projectId} AND cleared_at IS NULL AND kind=${kind} AND tool_id=${toolId}`;
    else if (kind) await db`UPDATE live_alerts SET cleared_at=NOW() WHERE project_id=${projectId} AND cleared_at IS NULL AND kind=${kind}`;
    else await db`UPDATE live_alerts SET cleared_at=NOW() WHERE project_id=${projectId} AND cleared_at IS NULL`;
  } catch { /* clearing must never break the live action */ }
}

/** The host dismissed one alert from the dashboard banner. */
export async function dismissLiveAlert(
  db: NonNullable<ReturnType<typeof getDb>>,
  projectId: string,
  id: number,
): Promise<boolean> {
  try {
    await ensureLiveAlerts(db);
    const rows = await db`UPDATE live_alerts SET cleared_at=NOW() WHERE project_id=${projectId} AND id=${id} AND cleared_at IS NULL RETURNING id`;
    return rows.length > 0;
  } catch {
    return false;
  }
}

export { mergeLiveAlerts };
