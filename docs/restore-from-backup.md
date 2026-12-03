# Restoring TTC Game Lab from the off-site backup

This is the rebuild procedure for the worst case: **Neon is gone** — the
database and the live media bucket with it. Everything needed to bring the
site back lives outside Neon, in the off-site backup. The site's code is
safe regardless: it lives in GitHub and runs on Vercel.

## What the backup holds, and where

Every night (and whenever an admin presses "Back up now") the site takes a
snapshot and copies it off-site, to an Oracle Cloud Object Storage bucket
named in the `BACKUP_S3_BUCKET` setting (currently `ttc-gamelab-backups`).
A second copy of the same files is kept on the Oracle VPS's own disk, so
the backup has two homes, neither of them Neon.

In the off-site bucket:

- `backups/snapshot-<id>-<date>.json` — the snapshot data. Version 2
  snapshots hold the whole site:
  - `projects`, `liveHosts`, `liveCards` — every project and its live-game
    state (the sections the in-app single-project restore uses).
  - `tables` — **every table in the database**, each with all of its rows:
    the app's tables from the `public` schema, and the Neon Auth tables
    from the `neon_auth` schema (accounts — see "Accounts" below).
    One exception: `project_backups` appears as metadata only (times,
    counts, export outcomes), never with its payload column — that column
    holds all previous snapshots, and copying it would nest every backup
    inside every newer backup forever.
  - `auth` — whether the Neon Auth tables could be read for this
    snapshot, and if not, the exact error.
- `backups/assets/<original storage key>` — a copy of **every file in the
  live media bucket**, including files no project currently references.
  Media copies are never pruned.
- `backups/manifest.json` — the list of media keys held off-site.

The last 14 snapshots are kept. The Admin → Protection page shows, per
snapshot, the table and row counts, any table that could not be read, the
media mirror counts, and whether the accounts were included.

## The rebuild, step by step

1. **Pick the snapshot.** Use the newest snapshot whose Admin → Protection
   entry shows no failed tables and accounts included (or accept the gap
   knowingly — see "Accounts"). Download its JSON from the off-site bucket
   (or from the VPS disk copy if Oracle's bucket is the thing that died).

2. **Stand up a new Postgres database.** Any Postgres host works — a new
   Neon project is the least-effort choice, but nothing in the export is
   Neon-specific. Keep its connection string for step 5.

3. **Recreate the tables.** Deploy the site once against the new database
   (step 5) and let it boot: the app creates nearly all of its own tables
   lazily, the first time each feature is touched. For any table in the
   export's `tables` section that the app has not created, create it by
   hand with the columns its exported rows show. The `neon_auth` schema is
   the exception — see "Accounts".

4. **Load the rows.** Insert every row from the export's `tables` section
   into its table. Rows are plain JSON: dates are ISO strings, ids are the
   original values, JSON columns (`data`, payloads) go back as JSON. Load
   `projects` before the tables that reference projects. The export's
   top-level `projects` / `liveHosts` / `liveCards` sections hold the same
   rows as their `tables` entries — load from one place, not both.

5. **Repoint the settings.** In Vercel → Project → Settings → Environment
   Variables, update the values (names only here — the values themselves
   live in the password vault, never in this document):
   - `DATABASE_URL` — the new database from step 2.
   - Live media storage: `AWS_ENDPOINT_URL_S3`, `AWS_REGION`,
     `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` — point these at the
     new media bucket from step 6.
   - Off-site backup: `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`,
     `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`,
     `BACKUP_S3_BUCKET` — point these at wherever the backup should live
     going forward.
   - `CRON_SECRET` — keep the same value so the nightly backup cron keeps
     working.
   - Auth: `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` — see
     "Accounts".
   - Everything else keeps its existing value: `ADMIN_EMAILS`,
     `CITY_CRIME_SCENE_EMAILS`, `RADIO_PILOT_EMAILS`,
     `NEXT_PUBLIC_PROJECT_BASE_DOMAIN`, `NEXT_PUBLIC_DONATE_URL`,
     `META_API_KEY`, `META_PLAYGROUND`, `MODEL_API_KEY`, `TTC_AI_API_KEY`,
     `TTC_AI_BASE_URL`, `TTC_AI_MODEL`, `AGNES_API_KEY`, `AGNES_MODEL`,
     `AGNES_VIDEO_RETRY_WAITS_MS`, `FAL_KEY`, `RUNWAYML_API_SECRET`,
     `REPLICATE_API_TOKEN`, `HF_TOKEN`, `QUIZAPI_KEY`, `YOUTUBE_API_KEY`,
     `SEARCH_INTERNAL_URL`, `SEARCH_SERVICE_KEY`.

6. **Restore the media.** Create a new media bucket and copy every file
   from the off-site `backups/assets/` folder into it, at its original
   key (the part after `backups/assets/`). `backups/manifest.json` lists
   the full set to check against. Any S3-compatible copy tool works; the
   files are byte-for-byte copies.

7. **Redeploy and verify.** Redeploy on Vercel, then check: the site
   loads; signing in works; a known project opens with its pictures,
   music, and videos present; the Admin → Protection page loads and a
   manual "Back up now" completes and shows the full-site counts. Only
   then tell users the site is back.

## Accounts — the honest hard part

Account data and the sign-in service are two different things.

- **The data is in the backup** (when it was readable): the `neon_auth`
  tables hold every user's account rows, including their **password
  hashes — never plaintext passwords**. Nobody's password can be read
  out of the backup; the hashes only let a sign-in service *check* a
  password a user types.
- **The service is Neon's.** Neon Auth itself runs on Neon, so a total
  Neon loss takes the sign-in service even though its data survives. To
  bring sign-ins back: create the replacement Neon project, turn on Neon
  Auth there (which creates a fresh `neon_auth` schema), restore the
  exported `neon_auth` rows into it, and point `NEON_AUTH_BASE_URL` at
  the new project. If that transplant does not take, the fallback is to
  rebuild sign-in against the restored account rows — and the worst case
  inside that fallback is that **every user sets a new password** through
  a reset flow. Accounts, projects, and ownership all survive that; only
  the passwords need re-doing.
- **Known gap:** the backup can only export the `neon_auth` tables if the
  site's database role is allowed to read them. When it is not, the
  snapshot still succeeds, the Admin → Protection page says "accounts
  (Neon Auth) NOT fully included" with the exact database error, and the
  snapshot's `auth` field records it. A snapshot with that gap has **no
  account rows at all** — after a total loss, users would need brand-new
  accounts, and project ownership (`owner_id`) would have to be re-linked
  to the new accounts by hand. Prefer the newest snapshot *without* the
  gap whenever one exists.

## The everyday case

Losing one project is not this document. Use Admin → Protection →
Restore this project — it recreates the project (and brings back any of
its media files that are missing from live storage) from any snapshot,
version 1 or 2, without touching anything else.
