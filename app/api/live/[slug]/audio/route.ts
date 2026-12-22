import { NextResponse } from 'next/server';
import { getDb } from '../../../../../lib/db';
import type { Project } from '../../../../../lib/project';
import { validLiveHost } from '../../../../../lib/youtube-server';
import { changeAudio, readAudioStates } from '../../../../../lib/audio-live-server';
type Context = { params: Promise<{ slug: string }> };
async function published(slug: string) { const db = getDb(); if (!db) return null; const rows = await db`SELECT data FROM projects WHERE slug=${slug} LIMIT 1`; const project = (rows[0]?.data as Project | undefined)?.publishedSnapshot; return project ? { db, project } : null; }
export async function GET(request: Request, context: Context) {
  const { slug } = await context.params; const live = await published(slug); if (!live) return NextResponse.json({ error: 'Published project unavailable.' }, { status: 404 });
  const key = request.headers.get('x-host-key'); const privateView = key ? await validLiveHost(live.db, live.project.id, key) : false;
  if (key && !privateView) return NextResponse.json({ error: 'Open the private dashboard from the builder.' }, { status: 403 });
  const states = await readAudioStates(live.db, live.project);
  return NextResponse.json({ decks: states.decks, sounds: states.sounds }, { headers: { 'Cache-Control': 'no-store' } });
}
export async function POST(request: Request, context: Context) {
  const { slug } = await context.params; const live = await published(slug); if (!live) return NextResponse.json({ error: 'Published project unavailable.' }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  // "pad-ended" is the overlay reporting a fact, not a host command
  // (Jessica, 2026-12-21): a pad's clip ended on its own, so the pad
  // must mark itself stopped — otherwise the host's next press stops
  // it instead of playing it. The overlay has no host key, so this
  // one action is public — but it can only ever STOP a playing pad
  // (it maps to the stop-pad transition, which is a no-op unless the
  // pad is playing); it can never start a sound, change the volume,
  // or touch anything else. No version is expected: the overlay
  // reports from its polled state, and a race just retries on the
  // next poll.
  if (body.action === "pad-ended") {
    if (typeof body.toolId !== "string" || typeof body.arg !== "string") return NextResponse.json({ error: 'Invalid action target.' }, { status: 400 });
    try { return NextResponse.json({ state: await changeAudio(live.db, live.project, body.toolId, "stop-pad", undefined, body.arg) }); }
    catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'Audio action failed.' }, { status: 409 }); }
  }
  if (!await validLiveHost(live.db, live.project.id, request.headers.get('x-host-key') || '')) return NextResponse.json({ error: 'Open the private host dashboard from the builder.' }, { status: 403 });
  if (!['play', 'pause', 'stop', 'next', 'previous', 'merge', 'play-track', 'toggle', 'play-pad', 'stop-pad', 'set-volume'].includes(body.action)) return NextResponse.json({ error: 'Invalid audio action.' }, { status: 400 });
  if (body.version !== undefined && (!Number.isSafeInteger(body.version) || body.version < 0)) return NextResponse.json({ error: 'Invalid state version.' }, { status: 400 });
  if (body.arg !== undefined && typeof body.arg !== 'string') return NextResponse.json({ error: 'Invalid action target.' }, { status: 400 });
  try { return NextResponse.json({ state: await changeAudio(live.db, live.project, String(body.toolId), body.action, body.version, body.arg) }); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'Audio action failed.' }, { status: 409 }); }
}
