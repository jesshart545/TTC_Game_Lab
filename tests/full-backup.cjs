// Full backup: when off-site backup storage is configured, every snapshot
// also copies the snapshot data and every media file to that storage (each
// file once), records what it held, and a restore brings missing media
// files back. Without the configuration, snapshots behave exactly as before.
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const assert = require('node:assert/strict');

function load(file, requireFn) {
  const exp = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { exports: exp, module: { exports: exp }, require: requireFn, process, console, URL, Date, Math, Set, Map, JSON, Promise, setTimeout, clearTimeout });
  return exp;
}

// ---- Fake database (only the backup/restore surface) ----
function makeStore() {
  return {
    projects: new Map(), backups: [], audit: [], backupSeq: 0, clock: 0,
    // Failure log rows (lib/failure-log.ts writes via the same fake db).
    failures: [], failSnapshot: false,
    // Full-site (v2) fixtures: the schemas and tables the fake database owns.
    schemas: ['public', 'neon_auth'],
    tableNames: {
      public: ['live_cards', 'live_hosts', 'project_backups', 'project_deletion_audit', 'projects', 'support_messages'],
      neon_auth: ['accounts', 'sessions', 'users'],
    },
    tableData: {
      'public.support_messages': [
        { id: 1, user_id: 'user-1', topic: 'Site issue', body: 'The DJ deck is locked' },
        { id: 2, user_id: 'system', topic: 'Site issue', body: 'Failure audit from Jewel' },
      ],
      'neon_auth.users': [{ id: 'u1', email: 'lady@example.com', password_hash: 'scrypt:deadbeef' }],
      'neon_auth.accounts': [{ id: 'a1', user_id: 'u1', provider: 'email' }],
      'neon_auth.sessions': [{ id: 's1', user_id: 'u1', token: 'tok-1' }],
    },
    authDenied: false,
  };
}
function tick(store) { return new Date(1700000000000 + (++store.clock) * 60000); }
function seedProject(store, id, assetKeys) {
  store.projects.set(id, {
    id, slug: id + '-slug', name: 'Project ' + id, description: '', status: 'Draft', theme: 'cyan', prompt: '',
    owner_id: 'user-1', updated_at: tick(store), deleted_at: null, deleted_by: null,
    data: { id, assets: assetKeys.map(k => ({ name: k.split('/').pop(), storageKey: k })), gameTools: [], controls: [] },
  });
}
function makeDb(store) {
  const db = async function (parts, ...values) {
    const q = parts.join('?').replace(/\s+/g, ' ').trim();
    if (q.startsWith('ALTER TABLE') || q.startsWith('CREATE TABLE') || q.startsWith('CREATE INDEX')) return [];
    // Full-site (v2) export surface: schema probe, table enumeration,
    // whole-table reads, snapshot-metadata read, full_backup bookkeeping.
    if (q.includes('information_schema.schemata')) return store.schemas.filter(s => s === 'neon_auth').map(schema_name => ({ schema_name }));
    if (q.includes('information_schema.tables')) return (store.tableNames[values[0]] ?? []).map(table_name => ({ table_name }));
    if (q.includes('SET full_backup')) { const row = store.backups.find(b => b.id === Number(values[1])); if (row) row.full_backup = JSON.parse(JSON.stringify(values[0])); return []; }
    if (q.includes('SELECT id, created_at, project_count, export_key') && !q.includes('asset_backup')) return store.backups.map(b => ({ id: b.id, created_at: b.created_at, project_count: b.project_count, export_key: b.export_key ?? null, exported_at: b.exported_at ?? null, export_error: b.export_error ?? null }));
    if (q.startsWith('SELECT * FROM ?')) {
      const [schema, name] = String(values[0]).replace(/"/g, '').split('.');
      if (store.authDenied && schema === 'neon_auth') throw new Error('permission denied for schema neon_auth');
      if (schema === 'public' && name === 'projects') return [...store.projects.values()];
      if (schema === 'public' && name === 'project_deletion_audit') return store.audit;
      return store.tableData[schema + '.' + name] ?? [];
    }
    if (q.includes('INSERT INTO project_deletion_audit')) { store.audit.push({ action: values[5] }); return []; }
    if (q.includes('DELETE FROM project_backups')) {
      const keep = values[0];
      const sorted = [...store.backups].sort((a, b) => (b.created_at - a.created_at) || (b.id - a.id));
      const keepIds = new Set(sorted.slice(0, keep).map(b => b.id));
      const removed = store.backups.filter(b => !keepIds.has(b.id));
      store.backups = store.backups.filter(b => keepIds.has(b.id));
      return removed.map(b => ({ id: b.id, export_key: b.export_key ?? null }));
    }
    if (q.includes('INSERT INTO project_backups')) {
      if (store.failSnapshot) throw new Error('database on fire');
      const row = { id: ++store.backupSeq, created_at: tick(store), project_count: values[0], payload: JSON.parse(JSON.stringify(values[1])), export_key: null, exported_at: null, export_error: null, asset_backup: null };
      store.backups.push(row);
      return [{ id: row.id, created_at: row.created_at }];
    }
    // Failure log surface (lib/failure-log.ts): inserts, self-resolution
    // updates, and the live rundown's two reads.
    if (q.includes('INSERT INTO jewel_failure_log')) {
      const [kind, source, account_email, project_id, project_name, cls, summary, resolve, detail, signature] = values;
      const row = { id: store.failures.length + 1, kind, source, account_email, project_id, project_name, cls, summary, resolve, detail, signature, self_resolved_at: null, reported_at: null, created_at: new Date().toISOString() };
      store.failures.push(row);
      return [{ id: row.id }];
    }
    if (q.includes('UPDATE jewel_failure_log SET self_resolved_at')) {
      for (const row of store.failures) if (!row.reported_at && !row.self_resolved_at && row.signature === values[0]) row.self_resolved_at = new Date().toISOString();
      return [];
    }
    if (q.includes('FROM jewel_failure_log')) {
      if (q.includes('self_resolved_at IS NULL')) return store.failures.filter(r => !r.self_resolved_at).map(r => ({ ...r }));
      if (q.includes('self_resolved_at IS NOT NULL')) return store.failures.filter(r => r.self_resolved_at && r.self_resolved_at >= String(values[0])).map(r => ({ ...r }));
      return store.failures.map(r => ({ ...r }));
    }
    if (q.includes('UPDATE project_backups') && q.includes('asset_backup')) {
      const row = store.backups.find(b => b.id === Number(values[1]));
      if (row) row.asset_backup = JSON.parse(JSON.stringify(values[0]));
      return [];
    }
    if (q.includes('UPDATE project_backups')) {
      const row = store.backups.find(b => b.id === Number(values[3]));
      if (row) { row.export_key = values[0]; row.exported_at = values[1]; row.export_error = values[2]; }
      return [];
    }
    if (q.includes('FROM project_backups')) {
      if (q.includes('payload')) { const row = store.backups.find(b => b.id === Number(values[0])); return row ? [{ ...row }] : []; }
      return [...store.backups].sort((a, b) => (b.created_at - a.created_at) || (b.id - a.id));
    }
    if (q.includes('INSERT INTO projects')) {
      store.projects.set(values[0], { id: values[0], slug: values[1], name: values[2], description: values[3], status: values[4], theme: values[5], prompt: values[6], data: JSON.parse(JSON.stringify(values[7])), owner_id: values[8], updated_at: tick(store), deleted_at: null, deleted_by: null });
      return [];
    }
    if (q.includes('FROM projects') && q.includes('WHERE')) {
      const row = [...store.projects.values()].find(p => p.id === values[0] || p.slug === values[1]);
      return row ? [{ id: row.id }] : [];
    }
    if (q.includes('FROM projects')) return [...store.projects.values()];
    return [];
  };
  db.unsafe = s => s; // the module only ever interpolates validated plain identifiers; the fake takes them verbatim
  return db;
}

// ---- Fake live bucket (via the object-storage module stub) ----
const liveBucket = new Map();
const objectStorageStub = {
  putAsset: async (key, body, contentType) => { liveBucket.set(key, { bytes: Buffer.from(body), contentType }); },
  deleteAsset: async key => { liveBucket.delete(key); },
  getAssetBytes: async key => { const hit = liveBucket.get(key); if (!hit) throw new Error('NoSuchKey'); return { bytes: new Uint8Array(hit.bytes), contentType: hit.contentType }; },
  assetExists: async key => liveBucket.has(key),
  listAssetKeys: async (prefix = '') => [...liveBucket.keys()].filter(k => k.startsWith(prefix)),
  getAssetUrl: async key => 'https://example/' + key,
};

// ---- Fake off-site backup bucket (via the backup-storage module stub) ----
const backupBucket = new Map();
const media = {
  listKeys: async prefix => [...backupBucket.keys()].filter(k => k.startsWith(prefix)),
  put: async (key, body, contentType) => { backupBucket.set(key, { bytes: Buffer.isBuffer(body) || body instanceof Uint8Array ? Buffer.from(body) : Buffer.from(String(body)), contentType }); },
  get: async key => { const hit = backupBucket.get(key); return hit ? { bytes: new Uint8Array(hit.bytes), contentType: hit.contentType } : null; },
};
let mediaConfigured = true;
const backupStorageStub = {
  getBackupMediaStorage: () => (mediaConfigured ? media : null),
  backupAssetKey: k => 'backups/assets/' + k,
  BACKUP_ASSET_PREFIX: 'backups/assets/',
};

// The REAL failure log, so the backup-outcome wiring is exercised end to
// end against the same fake database (recordFailure gets the fake db as
// its override, so its lazy ./db import never runs).
const failureLog = load('lib/failure-log.ts', () => ({}));

const protection = load('lib/project-protection.ts', id =>
  id === './db' ? { getAuthDb: () => null } :
  id === './object-storage' ? objectStorageStub :
  id === './backup-storage' ? backupStorageStub :
  id === './failure-log' ? failureLog :
  require(id));

// Same module with a failure log that always throws: a failure-log outage
// must never change backup behavior.
const protectionLogDown = load('lib/project-protection.ts', id =>
  id === './db' ? { getAuthDb: () => null } :
  id === './object-storage' ? objectStorageStub :
  id === './backup-storage' ? backupStorageStub :
  id === './failure-log' ? { recordFailure: async () => { throw new Error('failure log down'); }, noteOperationSuccess: async () => { throw new Error('failure log down'); } } :
  require(id));

const admin = { id: 'admin-1', email: 'admin@example.com' };
function putLive(key, text, contentType = 'application/octet-stream') { liveBucket.set(key, { bytes: Buffer.from(text), contentType }); }

(async () => {
  const store = makeStore();
  const db = makeDb(store);
  seedProject(store, 'p1', ['projects/p1/bg.png', 'projects/p1/song.mp3']);
  seedProject(store, 'p2', ['projects/p2/clip.mp4']);
  putLive('projects/p1/bg.png', 'PNGDATA', 'image/png');
  putLive('projects/p1/song.mp3', 'MP3DATA', 'audio/mpeg');
  putLive('projects/p2/clip.mp4', 'MP4DATA', 'video/mp4');
  putLive('projects/p9/orphan.png', 'ORPHAN', 'image/png'); // in the bucket, referenced by no project — only the mirror can save it

  // First full backup: everything is copied off-site, once.
  const snap1 = await protection.createBackupSnapshot(db);
  assert.equal(snap1.assetBackup.configured, true);
  assert.equal(snap1.assetBackup.total, 3);
  assert.equal(snap1.assetBackup.copied, 3);
  assert.equal(snap1.assetBackup.alreadyPresent, 0);
  assert.deepEqual([...snap1.assetBackup.failed], []);
  assert.equal(snap1.assetBackup.snapshotExported, true);
  assert.equal(backupBucket.get('backups/assets/projects/p1/bg.png').bytes.toString(), 'PNGDATA');
  assert.equal(backupBucket.get('backups/assets/projects/p2/clip.mp4').bytes.toString(), 'MP4DATA');
  assert.ok(backupBucket.has(snap1.exportKey), 'snapshot JSON is in the off-site bucket too');
  // Full media mirror: the unreferenced orphan was copied too, and the
  // live bucket's own backups/ exports were not mirrored into themselves.
  assert.equal(snap1.assetBackup.mirrorTotal, 4);
  assert.equal(snap1.assetBackup.mirrorCopied, 1);
  assert.equal(snap1.assetBackup.mirrorAlreadyPresent, 3);
  assert.equal(backupBucket.get('backups/assets/projects/p9/orphan.png').bytes.toString(), 'ORPHAN');
  const manifest = JSON.parse(backupBucket.get('backups/manifest.json').bytes.toString());
  assert.deepEqual(manifest.assets, ['projects/p1/bg.png', 'projects/p1/song.mp3', 'projects/p2/clip.mp4', 'projects/p9/orphan.png']);
  const row1 = store.backups.find(b => b.id === Number(snap1.id));
  assert.equal(row1.asset_backup.copied, 3, 'the summary is recorded on the snapshot row');

  // Full-site data (v2): every table rides in the payload — a non-project
  // table's rows, the Neon Auth account rows (hashes, never plaintext), and
  // project_backups as metadata only, with no payload inside the payload.
  assert.equal(row1.payload.version, 2);
  const tablesByKey = Object.fromEntries(row1.payload.tables.map(t => [t.schema + '.' + t.name, t]));
  assert.equal(tablesByKey['public.support_messages'].rowCount, 2);
  assert.equal(tablesByKey['public.support_messages'].rows[1].body, 'Failure audit from Jewel');
  assert.equal(tablesByKey['neon_auth.users'].rows[0].password_hash, 'scrypt:deadbeef');
  assert.equal(tablesByKey['public.projects'].rowCount, 2);
  assert.ok(!('payload' in (tablesByKey['public.project_backups'].rows[0] ?? {})), 'project_backups is metadata-only in the export');
  assert.equal(row1.full_backup.tables['public.support_messages'], 2);
  assert.equal(row1.full_backup.tables['neon_auth.users'], 1);
  assert.deepEqual(row1.full_backup.failedTables, []);
  assert.equal(row1.full_backup.auth.readable, true);
  assert.equal(row1.full_backup.auth.rows, 3);

  // Second backup: nothing new to copy.
  const snap2 = await protection.createBackupSnapshot(db);
  assert.equal(snap2.assetBackup.copied, 0);
  assert.equal(snap2.assetBackup.alreadyPresent, 3);
  assert.equal(snap2.assetBackup.mirrorCopied, 0);
  assert.equal(snap2.assetBackup.mirrorAlreadyPresent, 4);

  // A media file missing from live storage is missing at source, never
  // fatal — and NOT a failure: the successful listing proves there is
  // nothing to copy, so the key is recorded as missing and the mirror
  // completes. (This pin used to expect a failure here; that was the
  // false failure Backup #47 reported nightly over a trashed project's
  // long-deleted files — see tests/backup-mirror.cjs case 7.)
  seedProject(store, 'p3', ['projects/p3/ghost.png']);
  const snap3 = await protection.createBackupSnapshot(db);
  assert.deepEqual([...snap3.assetBackup.failed], []);
  assert.deepEqual([...snap3.assetBackup.missing], ['projects/p3/ghost.png']);
  assert.equal(snap3.assetBackup.status, 'complete');
  assert.equal(snap3.assetBackup.total, 4);
  assert.equal(store.failures.length, 0, 'missing-at-source records no failure, and clean runs record none either');

  // Restore brings a lost media file back from the off-site copy.
  liveBucket.delete('projects/p2/clip.mp4');
  store.projects.delete('p2');
  const restored = await protection.restoreProjectFromBackup(db, Number(snap2.id), 'p2', admin);
  assert.equal(restored.ok, true);
  assert.equal(restored.assetsRestored, 1);
  assert.deepEqual([...restored.assetsMissing], []);
  assert.equal(liveBucket.get('projects/p2/clip.mp4').bytes.toString(), 'MP4DATA');
  assert.equal(store.projects.get('p2').name, 'Project p2');

  // A version-1 snapshot (taken before the full-site widening) still
  // restores: the restore path reads only the sections v1 already had.
  const v1Payload = {
    version: 1, createdAt: new Date().toISOString(),
    projects: [{ id: 'old1', slug: 'old1-slug', name: 'Old One', description: '', status: 'Draft', theme: 'cyan', prompt: '', data: { id: 'old1', assets: [], gameTools: [], controls: [] }, owner_id: 'user-1', updated_at: tick(store), deleted_at: null, deleted_by: null }],
    liveHosts: [], liveCards: [],
  };
  const v1Row = { id: ++store.backupSeq, created_at: tick(store), project_count: 1, payload: v1Payload, export_key: null, exported_at: null, export_error: null, asset_backup: null };
  store.backups.push(v1Row);
  const restoredV1 = await protection.restoreProjectFromBackup(db, v1Row.id, 'old1', admin);
  assert.equal(restoredV1.ok, true);
  assert.equal(store.projects.get('old1').name, 'Old One');

  // Neon Auth unreadable (the site's database role has no access): the
  // backup still succeeds, and the gap is recorded with its exact error —
  // in the payload's table entries and in the snapshot summary.
  const deniedStore = makeStore();
  deniedStore.authDenied = true;
  const deniedDb = makeDb(deniedStore);
  seedProject(deniedStore, 'q1', []);
  backupBucket.clear();
  const deniedSnap = await protection.createBackupSnapshot(deniedDb);
  assert.equal(deniedSnap.projectCount, 1, 'the backup itself did not fail');
  const deniedRow = deniedStore.backups.find(b => b.id === Number(deniedSnap.id));
  const deniedAuthEntries = deniedRow.payload.tables.filter(t => t.schema === 'neon_auth');
  assert.equal(deniedAuthEntries.length, 3);
  assert.ok(deniedAuthEntries.every(t => t.error === 'permission denied for schema neon_auth'));
  assert.equal(deniedRow.full_backup.auth.readable, false);
  assert.equal(deniedRow.full_backup.auth.error, 'permission denied for schema neon_auth');
  assert.deepEqual([...deniedRow.full_backup.failedTables].sort(), ['neon_auth.accounts', 'neon_auth.sessions', 'neon_auth.users']);
  assert.equal(deniedRow.full_backup.tables['public.support_messages'], 2, 'the public tables still exported in full');
  // The accounts gap ALSO reaches the failure log: one backup-accounts
  // entry saying plainly the account data was NOT fully included and
  // why — and no backup-data entry double-reporting the same tables.
  const deniedAccounts = deniedStore.failures.filter(f => f.kind === 'backup-accounts');
  assert.equal(deniedAccounts.length, 1, 'the accounts gap reached the failure log');
  assert.match(deniedAccounts[0].summary, /not fully included/);
  assert.equal(deniedAccounts[0].detail, 'the account list could not be read, so accounts are missing from this backup');
  assert.equal(deniedStore.failures.filter(f => f.kind === 'backup-data').length, 0, 'auth tables are not double-reported as a data failure');
  const deniedListing = await failureLog.listFailureGroups(deniedDb);
  assert.ok(deniedListing.open.some(g => g.kind === 'backup-accounts' && g.count === 1 && !g.resolved), 'the rundown shows the accounts gap as open');

  // ---- Backup outcomes in the failure rundown (Jessica, 2026-12-02) ----
  // A media-copy failure lands in the failure log as ONE grouped entry;
  // the rundown (listFailureGroups — the admin Health page's data path)
  // shows it as open; a later clean run marks it self-resolved; an
  // export failure and a snapshot failure each land as their own kind;
  // and a failure-log outage changes none of it.
  const logStore = makeStore();
  const logDb = makeDb(logStore);
  seedProject(logStore, 'm1', ['projects/m1/gone.png']);
  backupBucket.clear(); liveBucket.clear();
  putLive('projects/m1/kept.png', 'KEPT', 'image/png'); // unreferenced: mirror-only, copies fine
  putLive('projects/m1/gone.png', 'GONE', 'image/png'); // referenced AND present at the source
  // A genuine media-copy failure: the file exists in the live bucket
  // (so it is not missing at source) but the off-site write for it
  // throws. (A referenced file simply ABSENT from the live bucket is
  // the missing-at-source case above — not a failure.)
  const flakyMedia = {
    listKeys: media.listKeys,
    get: media.get,
    put: async (key, body, contentType) => {
      if (key === 'backups/assets/projects/m1/gone.png') throw new Error('off-site write exploded');
      return media.put(key, body, contentType);
    },
  };
  const mediaSnap = await protection.createBackupSnapshot(logDb, undefined, flakyMedia);
  assert.deepEqual([...mediaSnap.assetBackup.failed], ['projects/m1/gone.png']);
  const mediaEntries = logStore.failures.filter(f => f.kind === 'backup-media');
  assert.equal(mediaEntries.length, 1, 'one grouped media entry per run, never one per file');
  assert.match(mediaEntries[0].summary, /could not be copied into the backup/);
  assert.match(mediaEntries[0].detail, /1 file could not be copied/);
  assert.ok(!mediaEntries[0].detail.includes('projects/m1/gone.png'), 'the recorded detail names no file path — the rundown speaks in counts and project names');
  let listing = await failureLog.listFailureGroups(logDb);
  assert.ok(listing.open.some(g => g.kind === 'backup-media' && g.count === 1 && !g.resolved), 'the rundown shows the media failure as open');
  assert.equal(listing.resolved.length, 0);

  // With healthy off-site storage again, the next run copies the file;
  // the run is clean and the earlier failure shows as self-resolved.
  putLive('projects/m1/gone.png', 'FOUND', 'image/png');
  await protection.createBackupSnapshot(logDb);
  listing = await failureLog.listFailureGroups(logDb);
  assert.ok(!listing.open.some(g => g.kind === 'backup-media'), 'a clean run clears the media failure from the open list');
  assert.ok(listing.resolved.some(g => g.kind === 'backup-media' && g.resolved), 'and shows it as cleared on its own');

  // Export failure: its own kind, and the snapshot itself still stands.
  const exportSnap = await protection.createBackupSnapshot(logDb, { put: async () => { throw new Error('bucket gone'); }, remove: async () => {} });
  assert.equal(exportSnap.exportError, 'bucket gone');
  assert.equal(logStore.failures.filter(f => f.kind === 'backup-export').length, 1, 'the export failure reached the failure log');

  // Snapshot failure: recorded as its own kind, and the backup still
  // fails exactly as before (the caller sees the throw).
  logStore.failSnapshot = true;
  await assert.rejects(() => protection.createBackupSnapshot(logDb), /database on fire/);
  logStore.failSnapshot = false;
  assert.equal(logStore.failures.filter(f => f.kind === 'backup').length, 1, 'the snapshot failure reached the failure log');

  // Failure-log outage: the backup succeeds exactly as before.
  const downSnap = await protectionLogDown.createBackupSnapshot(logDb);
  assert.equal(downSnap.projectCount, 1, 'a failure-log outage does not fail the backup');
  assert.deepEqual([...downSnap.assetBackup.failed], []);

  // Without the off-site configuration, snapshots and restores work as before.
  mediaConfigured = false;
  backupBucket.clear();
  const snap4 = await protection.createBackupSnapshot(db);
  assert.equal(snap4.assetBackup.configured, false);
  assert.equal(backupBucket.size, 0);
  store.projects.delete('p1');
  const restoredPlain = await protection.restoreProjectFromBackup(db, Number(snap4.id), 'p1', admin);
  assert.equal(restoredPlain.ok, true);
  assert.equal(restoredPlain.assetsRestored, 0);

  console.log('full-backup: all assertions passed');
})().catch(error => { console.error(error); process.exit(1); });
