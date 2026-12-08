import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;
const HEX_REGEX = /^[0-9a-fA-F]*$/;

/**
 * Resolves a 32-byte AES-256 key from `process.env.APP_ENCRYPTION_SECRET`.
 * Accepts a 64-character hex string directly or derives a 32-byte digest via SHA-256.
 */
function resolveEncryptionKey(): Buffer {
  const rawSecret = process.env.APP_ENCRYPTION_SECRET?.trim();
  if (!rawSecret) {
    throw new Error(
      "APP_ENCRYPTION_SECRET is not configured. Set a 64-character hex secret in environment variables."
    );
  }

  if (HEX_64_REGEX.test(rawSecret)) {
    return Buffer.from(rawSecret, "hex");
  }

  return crypto.createHash("sha256").update(rawSecret, "utf8").digest();
}

/**
 * Encrypts a sensitive plaintext string (e.g., OAuth refresh token or Gemini API key)
 * using AES-256-GCM and returns `ivHex:authTagHex:cipherHex`.
 */
export function encryptSecret(plaintext: string): string {
  if (typeof plaintext !== "string") {
    throw new TypeError("plaintext must be a string.");
  }

  const key = resolveEncryptionKey();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Decrypts an AES-256-GCM payload formatted as `ivHex:authTagHex:cipherHex`.
 * Throws if the format is invalid, authentication tag verification fails, or key is missing.
 */
export function decryptSecret(ciphertext: string): string {
  if (typeof ciphertext !== "string" || ciphertext.length === 0) {
    throw new Error("Invalid encrypted payload: ciphertext must be a non-empty string.");
  }

  const parts = ciphertext.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted payload format: expected ivHex:authTagHex:cipherHex.");
  }

  const [ivHex, authTagHex, cipherHex] = parts;
  if (
    ivHex.length !== IV_BYTES * 2 ||
    authTagHex.length !== AUTH_TAG_BYTES * 2 ||
    !HEX_REGEX.test(ivHex) ||
    !HEX_REGEX.test(authTagHex) ||
    !HEX_REGEX.test(cipherHex) ||
    cipherHex.length % 2 !== 0
  ) {
    throw new Error("Invalid encrypted payload: malformed hex components.");
  }

  const key = resolveEncryptionKey();
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const encrypted = Buffer.from(cipherHex, "hex");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}
