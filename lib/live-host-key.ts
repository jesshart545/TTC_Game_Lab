import { createHash, randomBytes } from "node:crypto";

/** A host key is the 64-hex-character secret minted at publish time
 *  and carried in the private dashboard link (`?key=...`). The server
 *  stores only its sha256 hash (live_hosts.token_hash) and can never
 *  recover the plaintext key from the hash — it can only mint a new
 *  one. */
export function isHostKeyFormat(key: unknown): key is string {
  return typeof key === "string" && /^[a-f0-9]{64}$/.test(key);
}

export function hostKeyHash(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function mintHostKey(): string {
  return randomBytes(32).toString("hex");
}

/** Decide the publish-time host key from the stored hash and the key
 *  the publishing browser supplied.
 *
 *  The plaintext key lives only in the publishing browser's storage,
 *  so a republish from a browser that lost it (a fresh browser or
 *  device, cleared storage) used to mint a brand-new key and overwrite
 *  live_hosts — silently invalidating every dashboard link already
 *  handed out (phones, tablets, bookmarks) and leaving the published
 *  dashboard sending a dead key that every live route rejects with
 *  "Open the private dashboard from the builder." A republish must
 *  therefore never rotate an existing key:
 *  - no stored hash: mint a fresh key (first publish);
 *  - the supplied key matches the stored hash: keep it;
 *  - a hash is stored but the supplied key is missing or stale: KEEP
 *    the stored hash and return no key (`retained: true`). The
 *    builder reissues a fresh key explicitly when it holds none
 *    (POST /api/projects/[id]/host-key) — rotation is an explicit
 *    owner action, never a side effect of publishing. */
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
