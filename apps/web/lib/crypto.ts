import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";

/**
 * App-level symmetric encryption for OAuth tokens stored in Postgres.
 *
 * Wire format (bytea): [12 B nonce][16 B auth tag][ciphertext]. We use
 * AES-256-GCM. Key is `APP_ENCRYPTION_KEY` — 32 raw bytes, provided as 64 hex
 * chars or a passphrase we SHA-256 into a key (dev convenience only).
 */

const ALGO = "aes-256-gcm";
const NONCE_LEN = 12;
const TAG_LEN = 16;

function getKey(): Buffer {
  const raw = process.env.APP_ENCRYPTION_KEY;
  if (!raw) throw new Error("APP_ENCRYPTION_KEY missing");
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  // Dev fallback: SHA-256 of a passphrase. NOT for production.
  return createHash("sha256").update(raw).digest();
}

export function encryptToken(plaintext: string | null | undefined): Buffer | null {
  if (!plaintext) return null;
  const key = getKey();
  const nonce = randomBytes(NONCE_LEN);
  const cipher = createCipheriv(ALGO, key, nonce);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([nonce, tag, ct]);
}

export function decryptToken(blob: Buffer | Uint8Array | null | undefined): string | null {
  if (!blob) return null;
  const buf = Buffer.isBuffer(blob) ? blob : Buffer.from(blob);
  if (buf.length < NONCE_LEN + TAG_LEN) return null;
  const nonce = buf.subarray(0, NONCE_LEN);
  const tag = buf.subarray(NONCE_LEN, NONCE_LEN + TAG_LEN);
  const ct = buf.subarray(NONCE_LEN + TAG_LEN);
  const decipher = createDecipheriv(ALGO, getKey(), nonce);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}
