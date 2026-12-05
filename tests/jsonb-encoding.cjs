// jsonb encoding guard (2026-12-04): PR #244 swapped the database driver
// from Neon's to postgres.js. postgres.js serializes a parameter by the
// type Postgres reports for it, so a JS string bound to a jsonb target
// (the `${JSON.stringify(x)}::jsonb` pattern) is JSON-encoded a SECOND
// time and stored as a jsonb string scalar instead of an object —
// backup #49's asset_backup / full_backup / payload came back as
// strings and the Protection page choked on them. The write side now
// passes objects and lets the driver serialize them; the read side
// normalizes stored values through asJsonObject. These tests pin both
// halves so the pattern cannot creep back.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const assert = require('node:assert/strict');

function load(file, requireFn) {
  const exp = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { exports: exp, module: { exports: exp }, require: requireFn, process, console, URL, Date, Math, Set, Map, JSON, Promise, setTimeout, clearTimeout });
  return exp;
}

// ---- (a) The stringify-then-cast write pattern is gone from lib/ + app/ ----
function sourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const root = path.join(__dirname, '..');
const offenders = [];
for (const file of [...sourceFiles(path.join(root, 'lib')), ...sourceFiles(path.join(root, 'app'))]) {
  const rel = path.relative(root, file);
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  // Rule 1: one statement stringifying a value straight into a ::jsonb cast.
  lines.forEach((line, i) => {
    if (line.includes('JSON.stringify(') && line.includes('::jsonb')) offenders.push(`${rel}:${i + 1} stringify-then-cast on one line`);
  });
  // Rule 2: no query parameter is cast to jsonb at all. Passing the object
  // lets the driver serialize it; the only sanctioned ::jsonb left in the
  // codebase is the '{}'::jsonb DDL default literal, which is not a
  // parameter and does not match this shape.
  const castPattern = /\$\{[^}]*\}\s*::jsonb/g;
  for (const match of text.matchAll(castPattern)) offenders.push(`${rel}: parameter cast ${match[0].slice(0, 40)}…`);
  // Rule 3: a variable holding JSON.stringify(...) output is never the
  // parameter of a ::jsonb cast in the same file.
  const stringVars = new Set();
  for (const match of text.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*JSON\.stringify\(/g)) stringVars.add(match[1]);
  for (const name of stringVars) {
    if (new RegExp(`\\$\\{${name}\\}\\s*::jsonb`).test(text)) offenders.push(`${rel}: variable ${name} holds a JSON string and is cast to jsonb`);
  }
}
assert.deepEqual(offenders, [], 'the stringify-then-cast jsonb write pattern is back:\n' + offenders.join('\n'));
console.log('ok (a) no stringify-then-cast jsonb writes in lib/ or app/');

// ---- (b) asJsonObject normalizes every stored shape ----
const protection = load('lib/project-protection.ts', id =>
  id === './db' ? { getDb: () => null, getAuthDb: () => null } :
  id === './object-storage' ? { assetExists: async () => false, deleteAsset: async () => {}, getAssetBytes: async () => null, listAssetKeys: async () => [], putAsset: async () => {} } :
  id === './backup-storage' ? { BACKUP_ASSET_PREFIX: 'backups/', backupAssetKey: k => 'backups/' + k, getBackupMediaStorage: () => null } :
  id === './failure-log' ? { noteOperationSuccess: async () => {}, recordFailure: async () => {} } :
  require(id));

const { asJsonObject } = protection;
assert.equal(typeof asJsonObject, 'function', 'asJsonObject is exported from lib/project-protection');

const obj = { configured: true, copied: 3, failed: [] };
assert.strictEqual(asJsonObject(obj), obj, 'an object input comes back as the same object');
assert.deepEqual(asJsonObject(JSON.stringify(obj)), obj, 'a JSON string input parses to the object');
assert.deepEqual(asJsonObject(JSON.stringify(JSON.stringify(obj))), obj, 'a double-encoded string unwraps to the object');
assert.strictEqual(asJsonObject(null), null, 'null stays null');
assert.strictEqual(asJsonObject(undefined), null, 'undefined becomes null');
assert.strictEqual(asJsonObject('not json at all'), null, 'an unparseable string becomes null');
assert.strictEqual(asJsonObject('42'), null, 'a string holding a non-object becomes null');
console.log('ok (b) asJsonObject: string → object, object → same object, null → null');

// ---- (c) Stored string rows read back as objects through the backup API surface ----
(async () => {
  const summary = { configured: true, status: 'complete', copied: 2, alreadyPresent: 1, total: 3, failed: [], snapshotExported: true };
  const full = { tableCount: 26, totalRows: 2649, tables: { 'public.projects': 40 }, failedTables: [], enumerationError: null, auth: { schema: 'neon_auth', tables: 7, rows: 147, readable: true, error: null } };
  const payload = { version: 2, createdAt: '2026-12-04T00:00:00.000Z', projects: [{ id: 'p1', name: 'Show' }], liveHosts: [], liveCards: [] };
  // Row #49's shape: every jsonb column holds a STRING.
  const stringRow = { id: 49, created_at: new Date(), project_count: 40, export_key: null, exported_at: null, export_error: null, asset_backup: JSON.stringify(summary), full_backup: JSON.stringify(full), payload: JSON.stringify(payload) };
  const db = async (parts, ...values) => {
    const q = parts.join('?').replace(/\s+/g, ' ').trim();
    if (q.startsWith('CREATE') || q.startsWith('ALTER')) return [];
    if (q.includes('FROM project_backups') && q.includes('asset_backup')) return [{ ...stringRow }];
    if (q.includes('FROM project_backups') && q.includes('payload')) return [{ ...stringRow }];
    throw new Error('Unexpected SQL: ' + q);
  };
  const listed = await protection.listBackupSnapshots(db);
  assert.deepEqual(listed[0].asset_backup, summary, 'listBackupSnapshots hands back asset_backup as an object');
  assert.deepEqual(listed[0].full_backup, full, 'listBackupSnapshots hands back full_backup as an object');
  const snap = await protection.getBackupSnapshot(db, 49);
  assert.deepEqual(snap.payload, payload, 'getBackupSnapshot hands back the payload as an object');
  console.log('ok (c) double-encoded stored rows normalize to objects on read');
  console.log('jsonb-encoding: all sections passed');
})().catch(error => { console.error(error); process.exit(1); });
