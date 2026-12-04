import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import postgres from "postgres";

// Stage 2 of the Neon phase-out (design:
// goals/neon-phase-out-for-ttc-game-lab/files/stage-2-database-design.md).
// The app's own data now travels over the standard Postgres wire protocol
// via postgres.js instead of Neon's HTTPS driver. postgres.js speaks the
// same tagged-template language every call site already uses — including
// the .unsafe() fragment the backup export interpolates — so no call site
// had to change. Settings:
// - prepare: false, so the same code is safe behind PgBouncer's
//   transaction pooling when the database moves to ttf-office.
// - SSL is driven by the connection string itself (sslmode), so this one
//   file works against Neon today and ttf-office later unchanged.
// - A small pool (max 5) with a short idle timeout: Vercel functions are
//   short-lived and numerous, and connections must not pile up.
// The old driver was stateless per call; a wire-protocol pool must not be
// rebuilt on every getDb() call, so the instance is cached per URL.
// The connection is typed with the surface every caller was written
// against (the Neon driver's function type): postgres.js implements
// that same runtime surface, and typing the door this way keeps the
// codebase's one shared Db type unchanged by the swap.
let mainCache: { url: string; sql: NeonQueryFunction<false, false> } | null = null;

export function getDb() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (!mainCache || mainCache.url !== url) {
    mainCache = {
      url,
      sql: postgres(url, { prepare: false, max: 5, idle_timeout: 20 }) as unknown as NeonQueryFunction<false, false>,
    };
  }
  return mainCache.sql;
}

// The temporary second door for account data (design section 2.2). Neon
// Auth still owns the accounts in the neon_auth schema until stage 3, so
// the handful of queries that read neon_auth go through here. While
// AUTH_DATABASE_URL is set, they keep using today's Neon connection
// exactly as before; until it is set, this returns the main connection,
// so behaviour is unchanged. Stage 3 removes this door.
let authCache: { url: string; sql: ReturnType<typeof getDb> } | null = null;

export function getAuthDb(): ReturnType<typeof getDb> {
  const url = process.env.AUTH_DATABASE_URL;
  if (!url) return getDb();
  if (!authCache || authCache.url !== url) {
    authCache = { url, sql: neon(url) };
  }
  return authCache.sql;
}
