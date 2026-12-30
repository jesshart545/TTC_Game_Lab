const assert = require('node:assert/strict'), fs = require('node:fs'), load = require('./load.cjs');
const { encryptHostKey, decryptHostKey, hostKeyHash, mintHostKey, isHostKeyFormat } = load('lib/live-host-key.ts');

// The published dashboard link must never silently go dead (Jessica,
// 2026-12-29: "that is never ok"). These tests pin the design that
// guarantees it: the key is stored encrypted so the owner can always
// recover the CURRENT link from the builder; recovery never mints;
// the only rotation is the explicit owner reset; and the published
// dashboard takes a mobile format on phones while the desktop
// format and the control wiring stay untouched.
(async () => {
  // 1. Encrypted storage round-trips, and only for the right secret.
  {
    const secret = 'test-secret-that-is-long-enough-for-derivation';
    const key = mintHostKey();
    assert(isHostKeyFormat(key), 'a minted key is 64 hex characters');
    const stored = encryptHostKey(key, secret);
    assert(stored && stored.startsWith('v1:'), 'encryption produces a versioned payload');
    assert(!stored.includes(key), 'the stored payload never contains the plaintext key');
    assert.equal(decryptHostKey(stored, secret), key, 'the owner recovery decrypts back to the current key');
    assert.equal(hostKeyHash(decryptHostKey(stored, secret)), hostKeyHash(key), 'the recovered key matches the stored hash');
    assert.equal(decryptHostKey(stored, 'a-different-secret-altogether'), null, 'a different secret cannot recover the key');
    const tampered = stored.slice(0, -2) + (stored.endsWith('AA') ? 'BB' : 'AA');
    assert.equal(decryptHostKey(tampered, secret), null, 'a tampered payload is rejected, never guessed at');
    assert.equal(decryptHostKey('not-a-real-payload', secret), null, 'a malformed payload is rejected');
    assert.equal(decryptHostKey(null, secret), null, 'a missing payload is not recoverable');
    assert.equal(encryptHostKey(key, ''), null, 'with no secret configured, nothing is encrypted');
    assert.equal(decryptHostKey(stored, ''), null, 'with no secret configured, nothing is recovered');
    assert.equal(encryptHostKey('too-short', secret), null, 'a malformed key is never stored');
    const second = encryptHostKey(key, secret);
    assert.notEqual(second, stored, 'each stored copy uses a fresh IV');
    assert.equal(decryptHostKey(second, secret), key, 'a second stored copy still recovers the same key');
  }

  // 2. The routes: publish stores a recoverable copy without ever
  // rotating; GET recovers; POST resets only on explicit confirmation.
  {
    const projectsRoute = fs.readFileSync('app/api/projects/route.ts', 'utf8');
    assert(projectsRoute.includes('encryptHostKey'), 'publish stores an encrypted copy of the key it knows');
    assert(projectsRoute.includes('token_encrypted'), 'publish writes the encrypted-copy column');
    assert(projectsRoute.includes('COALESCE(EXCLUDED.token_encrypted, live_hosts.token_encrypted)'), 'a republish that retains the key keeps the stored recoverable copy');

    const hostKeyRoute = fs.readFileSync('app/api/projects/[id]/host-key/route.ts', 'utf8');
    const getPart = hostKeyRoute.slice(hostKeyRoute.indexOf('export async function GET'), hostKeyRoute.indexOf('export async function POST'));
    const postPart = hostKeyRoute.slice(hostKeyRoute.indexOf('export async function POST'));
    assert(getPart.includes('decryptHostKey'), 'GET returns the current key by decrypting the stored copy');
    assert(getPart.includes('hostKeyHash'), 'GET verifies the recovered key against the stored hash before handing it back');
    assert(!getPart.includes('mintHostKey'), 'GET never mints — opening the builder can never change the link');
    assert(postPart.includes('body?.reset !== true'), 'POST refuses to mint without the explicit reset confirmation');
    assert(postPart.indexOf('body?.reset !== true') < postPart.indexOf('mintHostKey'), 'the reset confirmation is checked before any key is minted');
    assert(postPart.includes('encryptHostKey'), 'a reset stores the new key encrypted so it stays recoverable');

    const protection = fs.readFileSync('lib/project-protection.ts', 'utf8');
    assert(protection.includes('SELECT project_id, token_hash, token_encrypted FROM live_hosts'), 'backups carry the encrypted copy');
    assert(protection.includes('host.token_encrypted ? String(host.token_encrypted) : null'), 'a restore brings the encrypted copy back when the backup has one');
  }

  // 3. The builder: recovery on load and on demand; the POST exists
  // only inside the labeled reset.
  {
    const builder = fs.readFileSync('app/project/[id]/page.tsx', 'utf8');
    assert(builder.includes('void fetchCurrentHostKey(found.id)'), 'builder load recovers the current key when this browser holds none, so the link it shows is the working one');
    const recoverPart = builder.slice(builder.indexOf('async function fetchCurrentHostKey'), builder.indexOf('async function resetHostKey'));
    assert(!recoverPart.includes('method: "POST"'), 'recovery is a read — it never posts to the host-key route');
    const ensurePart = builder.slice(builder.indexOf('async function ensureHostKey'), builder.indexOf('async function openDashboard'));
    assert(ensurePart.includes('fetchCurrentHostKey'), 'opening or copying the dashboard recovers a missing or dead local key');
    assert(!ensurePart.includes('resetHostKey'), 'opening or copying the dashboard never resets the key');
    assert(!ensurePart.includes('method: "POST"'), 'opening or copying the dashboard never posts to the host-key route');
    const resetPart = builder.slice(builder.indexOf('async function resetHostKey'), builder.indexOf('async function resetDashboardLink'));
    assert(resetPart.includes('method: "POST"') && resetPart.includes('reset: true'), 'the reset is the one POST, and it carries the explicit confirmation');
    assert(builder.includes('Reset dashboard link'), 'the reset action is labeled in plain words');
    assert(builder.includes('every dashboard link you already handed out will stop working'), 'the reset warns the owner in plain words before it happens');
    assert(builder.includes('window.confirm'), 'the reset asks the owner to confirm first');
    assert(!builder.includes('reissueHostKey'), 'the old silent reissue path is gone');
  }

  // 4. The published dashboard's mobile format: phones stack the
  // boxes with finger-sized keys; the desktop format and the
  // control order are untouched.
  {
    const css = fs.readFileSync('components/dashboard-remote.css', 'utf8');
    assert(css.includes('@media (min-width: 1100px)'), 'the desktop side-by-side format is still in place');
    const mobile = css.slice(css.indexOf('@media (max-width: 700px)'));
    assert(mobile.length > 500, 'a mobile format block exists for phone-width screens');
    assert(mobile.includes('.published-dashboard'), 'the mobile format is scoped to the published dashboard page');
    assert(mobile.includes('grid-template-columns: 1fr'), 'on a phone the boxed areas stack in one column');
    assert((mobile.match(/min-height: 48px/g) || []).length >= 6, 'on a phone every key group returns to a finger-sized press height');
    assert(mobile.includes('.sound-pads button'), 'the sound board pads are finger-sized on a phone');
    assert(mobile.includes('.timer-value-picker button'), 'the timer picker buttons are finger-sized on a phone');
    assert(mobile.includes('.published-trivia-grid button'), 'the trivia keys are finger-sized on a phone');
    assert(mobile.includes('main.published-dashboard'), 'the page chrome stops eating the phone screen');

    const page = fs.readFileSync('app/published/[slug]/page.tsx', 'utf8');
    const order = ['published-reset', 'Live controls', 'dash-control-box', 'dash-right-column', '<SoundBoardHostPanel', '<TimerValuePicker', 'published-trivia-grid'];
    for (let i = 1; i < order.length; i++) {
      assert(page.indexOf(order[i - 1]) > -1 && page.indexOf(order[i - 1]) < page.indexOf(order[i]), `the dashboard control order is unchanged (${order[i - 1]} before ${order[i]})`);
    }
  }

  console.log('PASS: the dashboard link is recoverable by the owner at any time, recovery never rotates it, only the confirmed owner reset mints a new one, and the published dashboard takes a finger-sized stacked mobile format on phones with the desktop format and control order untouched.');
})().catch(e => { console.error(e); process.exitCode = 1; });
