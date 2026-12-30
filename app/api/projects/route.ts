import { NextResponse } from "next/server";
import { getAuthDb, getDb } from "../../../lib/db";
import { requireCreator, isAdmin } from "../../../lib/auth/server";
import { getMembership } from "../../../lib/membership-server";
import { SUBSCRIBE_PATH, canCreateProject, canPublish, subscriptionRequiredMessage } from "../../../lib/membership";
import { ensureProtectionSchema } from "../../../lib/project-protection";
import { readCityCrimeSceneConfig, sanitizeCityCrimeSceneForOverlay, canUseCityCrimeScene, stripCityCrimeSceneTools } from "../../../lib/city-crime-scene";
import { scrubQuizQuestionsForPublish, scrubTriviaBoardForPublish } from "../../../lib/quiz";
import { canUseRadioKind } from "../../../lib/project-kinds";
import { creatorEmailForViewer } from "../../../lib/creator-identity";
import { noteOperationSuccess, recordFailure } from "../../../lib/failure-log";
import { healProjectDocument } from "../../../lib/sequence-repair";
import { resolvePublishHostKey, encryptHostKey } from "../../../lib/live-host-key";

export async function GET() {
  const user = await requireCreator();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ configured: false, projects: [] });
  await db`CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Draft', theme TEXT NOT NULL DEFAULT 'cyan', prompt TEXT NOT NULL DEFAULT '', data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await db`ALTER TABLE projects ADD COLUMN IF NOT EXISTS owner_id TEXT`;
  await db`CREATE INDEX IF NOT EXISTS projects_owner_id_idx ON projects(owner_id)`;
  await ensureProtectionSchema(db);
  // Trashed (soft-deleted) projects never appear in the library.
  const admin = isAdmin(user);
  const rows = admin
    ? await db`SELECT id, slug, name, description, status, theme, updated_at, prompt, data, owner_id FROM projects WHERE deleted_at IS NULL ORDER BY updated_at DESC`
    : await db`SELECT id, slug, name, description, status, theme, updated_at, prompt, data, owner_id FROM projects WHERE owner_id = ${user.id} AND deleted_at IS NULL ORDER BY updated_at DESC`;
  // Creator identification is admin-only: for an admin requester, resolve
  // every project's owner_id to the creating account's email in ONE batched
  // lookup. For everyone else the emails are never even queried — the
  // response carries creatorEmail: null — and owner_id itself is stripped
  // from the payload rather than sent to the client.
  let emailByOwnerId = new Map<string, string>();
  if (admin) {
    const ownerIds = [...new Set(rows.map(row => (row as { owner_id?: unknown }).owner_id).filter((id): id is string => typeof id === "string" && !!id))];
    if (ownerIds.length) {
      try {
        const ownerUsers = await (getAuthDb() ?? db)`SELECT id, email FROM neon_auth.user WHERE id = ANY(${ownerIds})`;
        emailByOwnerId = new Map(ownerUsers.map(owner => [String(owner.id), owner.email ? String(owner.email) : ""]));
      } catch { emailByOwnerId = new Map(); }
    }
  }
  const projects = rows.map(row => {
    const { owner_id, ...rest } = row as { owner_id?: string | null } & Record<string, unknown>;
    return { ...rest, creatorEmail: creatorEmailForViewer(admin, owner_id ? emailByOwnerId.get(String(owner_id)) : null) };
  });
  return NextResponse.json({ configured: true, projects, viewerIsAdmin: admin });
}

export async function POST(request: Request) {
  // Save failures are recorded for the admin's 4-hour failure audit
  // (2026-11-30) with the account and project when known; the original
  // failure is always rethrown untouched. The request is cloned up
  // front because the handler consumes the body.
  const peek = request.clone();
  try {
    return await postProjects(request);
  } catch (error) {
    try {
      const user = await requireCreator().catch(() => null);
      const incoming = await peek.json().catch(() => ({} as any));
      const body = (incoming as any)?.project ?? incoming ?? {};
      await recordFailure({ kind: "save", source: "projects/save", message: error instanceof Error ? error.message : String(error), email: user?.email || "", projectId: String(body?.id || ""), projectName: String(body?.name || "") });
    } catch { /* recording a save failure never masks the failure itself */ }
    throw error;
  }
}

async function postProjects(request: Request) {
  const user = await requireCreator();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const db = getDb();
  if (!db) return NextResponse.json({ configured: false, error: "DATABASE_URL is not configured." }, { status: 503 });
  const incoming = await request.json();
  const body = incoming.project ?? incoming;
  await db`CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Draft', theme TEXT NOT NULL DEFAULT 'cyan', prompt TEXT NOT NULL DEFAULT '', data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await db`ALTER TABLE projects ADD COLUMN IF NOT EXISTS owner_id TEXT`;
  await ensureProtectionSchema(db);
  const id = String(body.id);
  const slug = String(body.slug);
  const name = String(body.name);
  const description = String(body.description ?? "");
  const status = String(body.status ?? "Draft");
  const theme = String(body.theme ?? "cyan");
  const prompt = String(body.prompt ?? "");
  // City Crime Scene follows the PROJECT OWNER, not whoever happens to save.
  // The saver's own entitlement is the starting verdict (it is exactly right
  // for a first insert, where the saver becomes the owner, for legacy rows
  // with no recorded owner, and whenever the saver IS the owner). Only a
  // cross-account save re-decides by the stored owner's entitlement — so an
  // entitled admin saving someone else's project cannot leave CCS in it, and
  // a non-entitled admin saving an entitled owner's project cannot strip it.
  // If the owner lookup itself fails, the saver's verdict stands.
  const existingRows = await db`SELECT id, name, owner_id FROM projects WHERE id = ${id} LIMIT 1`;
  const storedOwnerId = existingRows[0]?.owner_id ? String(existingRows[0].owner_id) : null;
  // Paid memberships (Jessica, 2026-12-28): a trial ended unpaid can
  // still open and edit what they already built, but cannot create a
  // NEW project or publish/go live until they subscribe. The gate
  // reads the membership once here: creation is a missing row, and
  // publish is the publish flag on this same save — both are refused
  // before any write, so a refused publish leaves the draft exactly
  // as it was. A lookup failure fails open (status null passes).
  const membership = await getMembership(user.id);
  const membershipStatus = membership?.status ?? null;
  if (existingRows.length === 0 && !canCreateProject(membershipStatus)) {
    return NextResponse.json({ subscriptionRequired: true, subscribeUrl: SUBSCRIBE_PATH, error: subscriptionRequiredMessage("create") }, { status: 402 });
  }
  if (incoming.publish === true && body.publishedSnapshot && !canPublish(membershipStatus)) {
    return NextResponse.json({ subscriptionRequired: true, subscribeUrl: SUBSCRIBE_PATH, error: subscriptionRequiredMessage("publish") }, { status: 402 });
  }
  let keepCcss = canUseCityCrimeScene(user?.email);
  if (storedOwnerId && storedOwnerId !== user.id) {
    try {
      const ownerUsers = await (getAuthDb() ?? db)`SELECT email FROM neon_auth.user WHERE id = ${storedOwnerId} LIMIT 1`;
      keepCcss = canUseCityCrimeScene(ownerUsers[0]?.email ? String(ownerUsers[0].email) : null);
    } catch { /* owner lookup unavailable: keep the saver's own verdict */ }
  }
  // Radio is a pilot kind (Jessica, 2026-11-25): only the two pilot
  // accounts may hold a radio project. The create flow gates it
  // client-side; this is the server backstop — a non-pilot account
  // cannot smuggle a radio project in with a crafted save. The verdict
  // follows the PROJECT OWNER, mirroring the CCS verdict above, so an
  // admin saving a pilot's radio project is not refused for repairing it.
  const incomingKind = (body.data ?? body)?.kind;
  if (incomingKind === "radio") {
    let keepRadio = canUseRadioKind(user?.email);
    if (storedOwnerId && storedOwnerId !== user.id) {
      try {
        const ownerUsers = await (getAuthDb() ?? db)`SELECT email FROM neon_auth.user WHERE id = ${storedOwnerId} LIMIT 1`;
        keepRadio = canUseRadioKind(ownerUsers[0]?.email ? String(ownerUsers[0].email) : null);
      } catch { /* owner lookup unavailable: keep the saver's own verdict */ }
    }
    if (!keepRadio) return NextResponse.json({ error: "Radio shows are limited to pilot accounts." }, { status: 403 });
  }
  const data = (() => {
    // City Crime Scene is restricted to projects owned by select accounts: strip it on save otherwise.
    const payload = keepCcss ? (body.data ?? body) : stripCityCrimeSceneTools(body.data ?? body);
    // Strip host-only City Crime Scene fields (guilt, case truth, twists, detective intel)
    // from the published snapshot BEFORE persisting: the overlay endpoint serves it without auth.
    // The host dashboard fetches the full case file via the host-key-gated live casefile endpoint.
    const snapshot = (payload as { publishedSnapshot?: { gameTools?: Array<{ type?: string; config?: Record<string, unknown> }> } }).publishedSnapshot;
    if (snapshot && Array.isArray(snapshot.gameTools)) {
      for (const t of snapshot.gameTools) {
        if (t?.type === "city-crime-scene" && t.config) {
          t.config = { ...t.config, mystery: sanitizeCityCrimeSceneForOverlay(readCityCrimeSceneConfig(t.config)) };
        }
        // Quiz correctness is host-only too: the snapshot keeps each quiz
        // question and its choices, never which choice is right — the
        // reveal travels through the host-gated live card states.
        if (t?.type === "trivia-list" && t.config && Array.isArray(t.config.questions)) {
          t.config = { ...t.config, questions: scrubQuizQuestionsForPublish(t.config.questions) };
        }
        // Trivia-board answers are host-only too: the snapshot keeps each
        // category, question and value, never the answer — the reveal
        // travels through the host-gated live trivia events, and the live
        // route reads the answer from the draft server-side at reveal
        // time. The draft itself is never scrubbed.
        if (t?.type === "trivia-board" && t.config && Array.isArray(t.config.categories)) {
          t.config = { ...t.config, categories: scrubTriviaBoardForPublish(t.config.categories) };
        }
      }
    }
    return payload;
  })();
  // Heal AFTER the CCS strip and snapshot scrubbing, on the final
  // payload, before the Neon upsert: this is the choke point for
  // EVERY writer (Jewel, the AI, clones, stale bundles) — a
  // dangling Trivia / Pick Five sequence, a wrong wheel order, or
  // the missing Background-only button is repaired here, in the
  // document AND in the published snapshot the live server reads,
  // so the fix reaches the live game on the next save no matter
  // which path saved it (the PR #286 heal ran only in the builder
  // page, and the live game never saw it).
  const healed = healProjectDocument(data);
  const saved = await db`INSERT INTO projects (id, slug, name, description, status, theme, prompt, data, owner_id, updated_at) VALUES (${id}, ${slug}, ${name}, ${description}, ${status}, ${theme}, ${prompt}, ${healed}, ${user.id}, NOW()) ON CONFLICT (id) DO UPDATE SET slug=EXCLUDED.slug, name=EXCLUDED.name, description=EXCLUDED.description, status=EXCLUDED.status, theme=EXCLUDED.theme, prompt=EXCLUDED.prompt, data=EXCLUDED.data, updated_at=NOW() WHERE (projects.owner_id = ${user.id} OR ${isAdmin(user)}) AND projects.deleted_at IS NULL RETURNING id`;
  if (!saved.length) {
    // The upsert refused the save (another account's project, or it is
    // gone): a save failure the creator only sees as "not found" —
    // record it for the failure audit.
    await recordFailure({ kind: "save", source: "projects/save", message: "Project not found, or the save was refused for this account.", email: user.email, projectId: id, projectName: name });
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  // The save worked: earlier unreported save failures for this same
  // project and account are now self-resolved.
  await noteOperationSuccess({ kind: "save", email: user.email, projectId: id });
  if (incoming.publish === true && body.publishedSnapshot) {
    await db`CREATE TABLE IF NOT EXISTS live_hosts (project_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, token_encrypted TEXT)`;
    await db`ALTER TABLE live_hosts ADD COLUMN IF NOT EXISTS token_encrypted TEXT`;
    const existing = await db`SELECT token_hash FROM live_hosts WHERE project_id = ${id}`;
    // Never rotate the host key as a side effect of publishing (see
    // lib/live-host-key resolvePublishHostKey): minting a new key here
    // silently invalidated every dashboard link already handed out
    // and left the published dashboard sending a dead key that every
    // live route rejects. The key changes only through the explicit
    // owner reset (POST /api/projects/[id]/host-key). When this
    // publish knows the plaintext key (first publish, or the supplied
    // key still matches), its encrypted copy is stored or refreshed
    // so the builder can always show the owner the current working
    // dashboard link; a retained key keeps the copy already stored.
    const resolved = resolvePublishHostKey(String(existing[0]?.token_hash || ""), typeof incoming.hostKey === "string" ? incoming.hostKey : "");
    const encrypted = resolved.hostKey ? encryptHostKey(resolved.hostKey) : null;
    await db`INSERT INTO live_hosts (project_id, token_hash, token_encrypted) VALUES (${id}, ${resolved.hash}, ${encrypted}) ON CONFLICT (project_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, token_encrypted = COALESCE(EXCLUDED.token_encrypted, live_hosts.token_encrypted)`;
    return NextResponse.json({ ok: true, id, ...(resolved.hostKey ? { hostKey: resolved.hostKey } : { hostKeyRetained: true }) });
  }
  return NextResponse.json({ ok: true, id });
}

