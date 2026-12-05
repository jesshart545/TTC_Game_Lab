// Off-site mirror resilience (2026-12-03): the mirror is resumable and
// batched, its outcome is ALWAYS recorded — on the snapshot row and in
// the failure log — even when the storage phase throws, and the manual
// "Back up now" request returns without waiting for the mirror to finish.
// Background: on 2026-12-02 a backup's off-site phase died silently (no
// summary, no log entry, empty bucket) when the request was cut off
// mid-copy; these tests pin the behavior that replaced it.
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

// ---- Fake database (the backup + failure-log surface only) ----
function makeStore() {
  return { projects: new Map(), backups: [], failures: [], backupSeq: 0, clock: 0 };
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
    if (q.includes('information_schema')) return []; // no enumerable tables, no neon_auth: the v2 section degrades to empty
    if (q.includes('SET full_backup')) { const row = store.backups.find(b => b.id === Number(values[1])); if (row) row.full_backup = JSON.parse(JSON.stringify(values[0])); return []; }
    if (q.includes('UPDATE project_backups') && q.includes('asset_backup')) { const row = store.backups.find(b => b.id === Number(values[1])); if (row) row.asset_backup = JSON.parse(JSON.stringify(values[0])); return []; }
    if (q.includes('UPDATE project_backups')) { const row = store.backups.find(b => b.id === Number(values[3])); if (row) { row.export_key = values[0]; row.exported_at = values[1]; row.export_error = values[2]; } return []; }
    if (q.includes('INSERT INTO project_backups')) {
      const row = { id: ++store.backupSeq, created_at: tick(store), project_count: values[0], payload: JSON.parse(JSON.stringify(values[1])), export_key: null, exported_at: null, export_error: null, asset_backup: null, full_backup: null };
      store.backups.push(row);
      return [{ id: row.id, created_at: row.created_at }];
    }
    if (q.includes('DELETE FROM project_backups')) {
      const keep = values[0];
      const sorted = [...store.backups].sort((a, b) => (b.created_at - a.created_at) || (b.id - a.id));
      const keepIds = new Set(sorted.slice(0, keep).map(b => b.id));
      const removed = store.backups.filter(b => !keepIds.has(b.id));
      store.backups = store.backups.filter(b => keepIds.has(b.id));
      return removed.map(b => ({ id: b.id, export_key: b.export_key ?? null }));
    }
    if (q.includes('FROM project_backups')) {
      if (q.includes('payload')) { const row = store.backups.find(b => b.id === Number(values[0])); return row ? [{ ...row }] : []; }
      return [...store.backups].sort((a, b) => (b.created_at - a.created_at) || (b.id - a.id));
    }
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
    if (q.includes('FROM projects')) return [...store.projects.values()];
    if (q.includes('FROM live_hosts') || q.includes('FROM live_cards')) return [];
    return [];
  };
  db.unsafe = s => s;
  return db;
}

// ---- Fake live bucket + switchable fake off-site storage ----
const liveBucket = new Map();
const objectStorageStub = {
  putAsset: async (key, body, contentType) => { liveBucket.set(key, { bytes: Buffer.from(body), contentType }); },
  deleteAsset: async key => { liveBucket.delete(key); },
  getAssetBytes: async key => { const hit = liveBucket.get(key); if (!hit) throw new Error('NoSuchKey'); return { bytes: new Uint8Array(hit.bytes), contentType: hit.contentType }; },
  assetExists: async key => liveBucket.has(key),
  listAssetKeys: async (prefix = '') => [...liveBucket.keys()].filter(k => k.startsWith(prefix)),
  getAssetUrl: async key => 'https://example/' + key,
};
const backupBucket = new Map();
function workingMedia(delayMs = 0) {
  return {
    listKeys: async prefix => [...backupBucket.keys()].filter(k => k.startsWith(prefix)),
    put: async (key, body, contentType) => { if (delayMs) await new Promise(r => setTimeout(r, delayMs)); backupBucket.set(key, { bytes: Buffer.isBuffer(body) || body instanceof Uint8Array ? Buffer.from(body) : Buffer.from(String(body)), contentType }); },
    get: async key => { const hit = backupBucket.get(key); return hit ? { bytes: new Uint8Array(hit.bytes), contentType: hit.contentType } : null; },
  };
}
let currentMedia = workingMedia();
const backupStorageStub = {
  getBackupMediaStorage: () => currentMedia,
  backupAssetKey: k => 'backups/assets/' + k,
  BACKUP_ASSET_PREFIX: 'backups/assets/',
};
const failureLog = load('lib/failure-log.ts', () => ({}));
const protection = load('lib/project-protection.ts', id =>
  id === './db' ? {} :
  id === './object-storage' ? objectStorageStub :
  id === './backup-storage' ? backupStorageStub :
  id === './failure-log' ? failureLog :
  require(id));

function putLive(key, text, contentType = 'application/octet-stream') { liveBucket.set(key, { bytes: Buffer.from(text), contentType }); }
function assetKeysInBucket() { return [...backupBucket.keys()].filter(k => k.startsWith('backups/assets/')).sort(); }

(async () => {
  // ---- 1. The off-site phase THROWS: summary + failure log still written ----
  {
    const store = makeStore(); const db = makeDb(store);
    liveBucket.clear(); backupBucket.clear();
    seedProject(store, 't1', ['projects/t1/a.png']);
    putLive('projects/t1/a.png', 'AAA', 'image/png');
    currentMedia = {
      listKeys: async () => { throw new Error('AccessDenied: storage rejected the backup key'); },
      put: async () => {},
      get: async () => null,
    };
    const snap = await protection.createBackupSnapshot(db); // resolves — the snapshot itself stands
    assert.equal(snap.projectCount, 1);
    assert.equal(snap.assetBackup.status, 'failed');
    assert.match(snap.assetBackup.error, /AccessDenied: storage rejected the backup key/);
    const row = store.backups.find(b => b.id === Number(snap.id));
    assert.equal(row.asset_backup.status, 'failed', 'the failed outcome is persisted on the snapshot row');
    assert.match(row.asset_backup.error, /AccessDenied/);
    assert.ok(row.asset_backup.updatedAt, 'the persisted outcome is timestamped');
    const mediaFailures = store.failures.filter(f => f.kind === 'backup-media');
    assert.equal(mediaFailures.length, 1, 'the throw reached the failure log');
    assert.match(mediaFailures[0].detail, /the off-site media copy step failed: AccessDenied: storage rejected the backup key/);

    // The storage recovers: the continuation pass finishes the SAME
    // snapshot's mirror and the earlier failure marks itself resolved.
    currentMedia = workingMedia();
    const advanced = await protection.advanceOffsiteMirror(db);
    assert.equal(advanced.snapshotId, Number(snap.id));
    assert.equal(advanced.summary.status, 'complete');
    assert.deepEqual(assetKeysInBucket(), ['backups/assets/projects/t1/a.png']);
    const listing = await failureLog.listFailureGroups(db);
    assert.ok(!listing.open.some(g => g.kind === 'backup-media'), 'the recovered mirror clears the open failure');
    assert.ok(listing.resolved.some(g => g.kind === 'backup-media' && g.resolved), 'and shows as self-resolved');
    assert.equal(await protection.advanceOffsiteMirror(db), null, 'nothing left to advance');
  }

  // ---- 2. The live-bucket listing fails: recorded, referenced copies still land ----
  {
    const store = makeStore(); const db = makeDb(store);
    liveBucket.clear(); backupBucket.clear();
    seedProject(store, 't2', ['projects/t2/a.png', 'projects/t2/b.png']);
    putLive('projects/t2/a.png', 'AAA'); putLive('projects/t2/b.png', 'BBB');
    currentMedia = workingMedia();
    const brokenSource = {
      read: key => objectStorageStub.getAssetBytes(key),
      exists: key => objectStorageStub.assetExists(key),
      write: (key, bytes, contentType) => objectStorageStub.putAsset(key, bytes, contentType),
      list: async () => { throw new Error('live bucket listing exploded'); },
    };
    const snap = await protection.createBackupSnapshot(db, undefined, currentMedia, brokenSource);
    assert.equal(snap.assetBackup.copied, 2, 'referenced copies still landed');
    assert.equal(snap.assetBackup.status, 'failed');
    assert.match(snap.assetBackup.error, /could not be listed/);
    assert.match(snap.assetBackup.error, /live bucket listing exploded/);
    const row = store.backups.find(b => b.id === Number(snap.id));
    assert.equal(row.asset_backup.status, 'failed');
    assert.equal(store.failures.filter(f => f.kind === 'backup-media').length, 1, 'the listing failure reached the failure log');
  }

  // ---- 3. Batching + resume: a big mirror finishes over several bounded passes ----
  {
    const store = makeStore(); const db = makeDb(store);
    liveBucket.clear(); backupBucket.clear();
    const keys = [];
    for (let i = 0; i < 20; i++) { const k = `projects/big/f${String(i).padStart(2, '0')}.png`; keys.push(k); putLive(k, 'DATA' + i); }
    seedProject(store, 'big', keys);
    currentMedia = workingMedia();
    const snap = await protection.createBackupSnapshot(db);
    const batch = protection.MIRROR_MAX_FILES_PER_PASS;
    assert.equal(snap.assetBackup.total, 20);
    assert.equal(snap.assetBackup.copied, batch, 'the backup request ran ONE bounded pass');
    assert.equal(snap.assetBackup.status, 'in-progress');
    assert.equal(assetKeysInBucket().length, batch);
    const rowMid = store.backups.find(b => b.id === Number(snap.id));
    assert.equal(rowMid.asset_backup.copied, batch, 'progress is persisted on the row, not just returned');
    assert.equal(rowMid.asset_backup.status, 'in-progress');

    const step = await protection.advanceOffsiteMirror(db, currentMedia, undefined, { maxFiles: 2 });
    assert.equal(step.summary.copied, batch + 2, 'a continuation pass is bounded too');
    assert.equal(step.summary.status, 'in-progress');

    const done = await protection.advanceOffsiteMirror(db);
    assert.equal(done.summary.status, 'complete');
    assert.equal(done.summary.copied, 20);
    assert.equal(assetKeysInBucket().length, 20);
    const manifest = JSON.parse(backupBucket.get('backups/manifest.json').bytes.toString());
    assert.deepEqual(manifest.assets, keys);
    const rowDone = store.backups.find(b => b.id === Number(snap.id));
    assert.equal(rowDone.asset_backup.status, 'complete');
  }

  // ---- 4. Not configured: the gap is recorded, not invisible ----
  {
    const store = makeStore(); const db = makeDb(store);
    liveBucket.clear(); backupBucket.clear();
    seedProject(store, 't4', []);
    currentMedia = null;
    const snap = await protection.createBackupSnapshot(db);
    assert.equal(snap.assetBackup.configured, false);
    const row = store.backups.find(b => b.id === Number(snap.id));
    assert.equal(row.asset_backup.status, 'not-configured', 'an unconfigured backup still leaves its record on the row');
    const mediaFailures = store.failures.filter(f => f.kind === 'backup-media');
    assert.equal(mediaFailures.length, 1, 'the missing off-site copy reaches the failure log');
    assert.match(mediaFailures[0].detail, /not configured/);
    currentMedia = workingMedia();
  }

  // ---- 5. The manual "Back up now" route returns JSON without waiting for the mirror ----
  {
    const store = makeStore(); const db = makeDb(store);
    liveBucket.clear(); backupBucket.clear();
    const keys = [];
    for (let i = 0; i < 20; i++) { const k = `projects/slow/f${String(i).padStart(2, '0')}.png`; keys.push(k); putLive(k, 'SLOW' + i); }
    seedProject(store, 'slow', keys);
    currentMedia = workingMedia(25); // every off-site write takes 25ms: an unbounded mirror would copy all 20
    const route = load('app/api/admin/backups/route.ts', id =>
      id === 'next/server' ? { NextResponse: { json: (body, init) => ({ status: init?.status ?? 200, body, json: async () => body }) } } :
      id.endsWith('lib/auth/server') ? { requireCreator: async () => ({ id: 'admin-1', email: 'admin@example.com' }), isAdmin: () => true } :
      id.endsWith('lib/db') ? { getDb: () => db } :
      id.endsWith('lib/project-protection') ? protection :
      require(id));
    const response = await route.POST();
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.snapshot.assetBackup.status, 'in-progress', 'the response reports the mirror as still copying');
    assert.equal(body.snapshot.assetBackup.copied, protection.MIRROR_MAX_FILES_PER_PASS, 'only one bounded pass ran inside the request');
    assert.ok(body.snapshot.assetBackup.copied < body.snapshot.assetBackup.total, 'the request did NOT wait for the whole mirror');
    currentMedia = workingMedia();
  }

  // ---- 6. The middleware lets BOTH cron routes through unauthenticated ----
  // The continuation cron is useless if proxy.ts bounces its ticks to the
  // sign-in page (Vercel cron does not follow the 307): on 2026-12-03 the
  // mirror sat stuck at 30 of 127 because only /api/cron/backup was on the
  // allowlist and /api/cron/backup-mirror was not.
  {
    const proxySource = fs.readFileSync('proxy.ts', 'utf8');
    assert.ok(proxySource.includes('path === "/api/cron/backup"'), 'proxy.ts allowlists the nightly backup cron');
    assert.ok(proxySource.includes('path === "/api/cron/backup-mirror"'), 'proxy.ts allowlists the mirror continuation cron');
  }

  // ---- 7. Referenced files gone from the live bucket are missing, not failed ----
  // Backup #47 (2026-12-03): a trashed project's data pointed at files
  // deleted from the live bucket long ago. Every file that EXISTS was
  // copied (the full mirror stood at 153 of 153), yet the mirror read
  // "failed — 2 file(s) could not be copied" on every pass, forever, and
  // the health entry never cleared. A successful listing proves absence:
  // those keys are missing at source — nothing to copy, nothing failed.
  {
    const store = makeStore(); const db = makeDb(store);
    liveBucket.clear(); backupBucket.clear();
    seedProject(store, 't7', ['projects/t7/here.png', 'projects/t7/gone.png']);
    putLive('projects/t7/here.png', 'HHH', 'image/png');
    // 'projects/t7/gone.png' is never put live: the project references a
    // file the live bucket no longer holds.
    currentMedia = workingMedia();
    const snap = await protection.createBackupSnapshot(db);
    assert.equal(snap.assetBackup.total, 2);
    assert.equal(snap.assetBackup.copied, 1, 'the file that exists was copied');
    assert.deepEqual([...snap.assetBackup.missing], ['projects/t7/gone.png'], 'the absent file is recorded as missing at source');
    assert.deepEqual([...snap.assetBackup.failed], [], 'nothing is recorded as failed');
    assert.equal(snap.assetBackup.status, 'complete', 'missing-at-source files do not block completion');
    assert.equal(snap.assetBackup.alreadyPresent + snap.assetBackup.copied, snap.assetBackup.total - snap.assetBackup.missing.length, 'held = total − missing');
    assert.deepEqual(assetKeysInBucket(), ['backups/assets/projects/t7/here.png']);
    assert.equal(store.failures.filter(f => f.kind === 'backup-media').length, 0, 'no failure reaches the failure log');
    const row = store.backups.find(b => b.id === Number(snap.id));
    assert.equal(row.asset_backup.status, 'complete');
    assert.deepEqual([...row.asset_backup.missing], ['projects/t7/gone.png'], 'the missing record is persisted on the row');
    assert.equal(await protection.advanceOffsiteMirror(db), null, 'a completed mirror has nothing left to advance');
  }

  // ---- 8. A failed listing concludes NOTHING about missing files ----
  // The same ghost reference as case 7, but the live-bucket listing
  // throws: absence cannot be concluded, so the key stays in the queue,
  // its read fails honestly, and the mirror reports the failure exactly
  // as it did before the missing-at-source rule existed.
  {
    const store = makeStore(); const db = makeDb(store);
    liveBucket.clear(); backupBucket.clear();
    seedProject(store, 't8', ['projects/t8/here.png', 'projects/t8/gone.png']);
    putLive('projects/t8/here.png', 'HHH', 'image/png');
    currentMedia = workingMedia();
    const brokenSource = {
      read: key => objectStorageStub.getAssetBytes(key),
      exists: key => objectStorageStub.assetExists(key),
      write: (key, bytes, contentType) => objectStorageStub.putAsset(key, bytes, contentType),
      list: async () => { throw new Error('live bucket listing exploded'); },
    };
    const snap = await protection.createBackupSnapshot(db, undefined, currentMedia, brokenSource);
    assert.equal(snap.assetBackup.copied, 1, 'the existing file still copied');
    assert.deepEqual([...snap.assetBackup.missing], [], 'no missing concluded while the listing is unread');
    assert.deepEqual([...snap.assetBackup.failed], ['projects/t8/gone.png'], 'the ghost key fails honestly, as before');
    assert.equal(snap.assetBackup.status, 'failed');
    assert.equal(store.failures.filter(f => f.kind === 'backup-media').length, 1, 'the failure reached the failure log');
    currentMedia = workingMedia();
  }

  console.log('backup-mirror: all assertions passed');
})().catch(error => { console.error(error); process.exit(1); });
