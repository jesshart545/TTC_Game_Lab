import { createHash, createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { Buffer } from "node:buffer";

/** A host key is the 64-hex-character secret minted at publish time
 *  and carried in the private dashboard link (`?key=...`). The server
 *  stores its sha256 hash (live_hosts.token_hash) for verification,
 *  plus an encrypted copy (live_hosts.token_encrypted) so the owner
 *  can always be shown the CURRENT working dashboard link from the
 *  builder. The plaintext is never stored in the clear and is only
 *  ever returned by the owner-authenticated host-key endpoint — a
 *  lost browser can never strand a show, and no code path rotates
 *  the key as a side effect (see resolvePublishHostKey and
 *  app/api/projects/[id]/host-key/route.ts). */
export function isHostKeyFormat(key: unknown): key is string {
  return typeof key === "string" && /^[a-f0-9]{64}$/.test(key);
}

export function hostKeyHash(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function mintHostKey(): string {
  return randomBytes(32).toString("hex");
}

/** The secret the host-key encryption key is derived from. A
 *  dedicated HOST_KEY_ENCRYPTION_SECRET wins when set; otherwise the
 *  Neon Auth cookie secret (already required in production) is used
 *  with domain separation, so recovery works with no new deployment
 *  configuration. Returns "" when neither is configured — encryption
 *  then degrades to hash-only storage and recovery is unavailable,
 *  but verification and publishing keep working. */
export function hostKeyEncryptionSecret(): string {
  return (process.env.HOST_KEY_ENCRYPTION_SECRET || process.env.NEON_AUTH_COOKIE_SECRET || "").trim();
}

function deriveHostKeyEncryptionKey(secret: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, "ttc-live-host-key", "host-key-encryption-v1", 32));
}

const ENCRYPTED_PREFIX = "v1";

/** Encrypt a host key for at-rest storage. Returns null when the key
 *  is malformed or no encryption secret is configured. */
export function encryptHostKey(key: string, secret: string = hostKeyEncryptionSecret()): string | null {
  if (!isHostKeyFormat(key) || !secret) return null;
  try {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", deriveHostKeyEncryptionKey(secret), iv);
    const ciphertext = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [ENCRYPTED_PREFIX, iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(":");
  } catch {
    return null;
  }
}

/** Decrypt a stored host key. Returns null for anything malformed,
 *  tampered with, or encrypted under a different secret — callers
 *  treat null as "not recoverable", never as a reason to mint a new
 *  key. */
export function decryptHostKey(payload: unknown, secret: string = hostKeyEncryptionSecret()): string | null {
  if (typeof payload !== "string" || !secret) return null;
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== ENCRYPTED_PREFIX) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", deriveHostKeyEncryptionKey(secret), Buffer.from(parts[1], "base64url"));
    decipher.setAuthTag(Buffer.from(parts[2], "base64url"));
    const key = Buffer.concat([decipher.update(Buffer.from(parts[3], "base64url")), decipher.final()]).toString("utf8");
    return isHostKeyFormat(key) ? key : null;
  } catch {
    return null;
  }
}

/** Decide the publish-time host key from the stored hash and the key
 *  the publishing browser supplied.
 *
 *  A republish from a browser that lost the plaintext key (a fresh
 *  browser or device, cleared storage) used to mint a brand-new key
 *  and overwrite live_hosts — silently invalidating every dashboard
 *  link already handed out (phones, tablets, bookmarks) and leaving
 *  the published dashboard sending a dead key that every live route
 *  rejects with "Open the private dashboard from the builder." A
 *  republish must therefore never rotate an existing key:
 *  - no stored hash: mint a fresh key (first publish);
 *  - the supplied key matches the stored hash: keep it;
 *  - a hash is stored but the supplied key is missing or stale: KEEP
 *    the stored hash and return no key (`retained: true`). The
 *    builder recovers the current key from the server's encrypted
 *    copy (GET /api/projects/[id]/host-key); the key changes only
 *    through the explicit owner reset on that same route. */
export function resolvePublishHostKey(existingHash: string, suppliedKey: string): { hostKey?: string; retained: boolean; hash: string } {
  const stored = /^[a-f0-9]{64}$/.test(existingHash) ? existingHash : "";
  if (!stored) {
    const hostKey = mintHostKey();
    return { hostKey, retained: false, hash: hostKeyHash(hostKey) };
  }
  if (isHostKeyFormat(suppliedKey) && hostKeyHash(suppliedKey) === stored) {
    return { hostKey: suppliedKey, retained: false, hash: stored };
  }
  return { retained: true, hash: stored };
}
