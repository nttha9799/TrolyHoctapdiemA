import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

const VALID_HEX_SECRET =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("crypto (AES-256-GCM)", () => {
  const originalSecret = process.env.APP_ENCRYPTION_SECRET;

  beforeEach(() => {
    process.env.APP_ENCRYPTION_SECRET = VALID_HEX_SECRET;
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.APP_ENCRYPTION_SECRET;
    } else {
      process.env.APP_ENCRYPTION_SECRET = originalSecret;
    }
  });

  it("encrypts and decrypts secrets roundtrip including Vietnamese UTF-8 text", () => {
    const plaintext = "1//0g_refresh_token_GiảiTích1_StudyOS_2026";
    const encrypted = encryptSecret(plaintext);
    const parts = encrypted.split(":");

    expect(parts).toHaveLength(3);
    expect(parts[0]).toMatch(/^[0-9a-f]{24}$/);
    expect(parts[1]).toMatch(/^[0-9a-f]{32}$/);
    expect(parts[2].length).toBeGreaterThan(0);

    expect(decryptSecret(encrypted)).toBe(plaintext);
  });

  it("uses unique random IVs for identical plaintexts", () => {
    const token = "AIzaSyExampleFreeGeminiKey123456";
    const first = encryptSecret(token);
    const second = encryptSecret(token);

    expect(first).not.toBe(second);
    expect(decryptSecret(first)).toBe(token);
    expect(decryptSecret(second)).toBe(token);
  });

  it("supports empty string roundtrip", () => {
    const encrypted = encryptSecret("");
    expect(decryptSecret(encrypted)).toBe("");
  });

  it("derives a valid 32-byte key via SHA-256 when secret is not 64 hex chars", () => {
    process.env.APP_ENCRYPTION_SECRET = "studyos-passphrase-not-64-hex";
    const secret = "google-oauth-refresh-token";
    const encrypted = encryptSecret(secret);
    expect(decryptSecret(encrypted)).toBe(secret);
  });

  it("rejects tampered authTag", () => {
    const encrypted = encryptSecret("sensitive-refresh-token");
    const [ivHex, authTagHex, cipherHex] = encrypted.split(":");

    const flippedChar = authTagHex[0] === "a" ? "b" : "a";
    const tamperedTag = `${flippedChar}${authTagHex.slice(1)}`;

    expect(() => decryptSecret(`${ivHex}:${tamperedTag}:${cipherHex}`)).toThrow();
  });

  it("rejects tampered ciphertext", () => {
    const encrypted = encryptSecret("sensitive-refresh-token");
    const [ivHex, authTagHex, cipherHex] = encrypted.split(":");

    const flippedChar = cipherHex[0] === "0" ? "1" : "0";
    const tamperedCipher = `${flippedChar}${cipherHex.slice(1)}`;

    expect(() => decryptSecret(`${ivHex}:${authTagHex}:${tamperedCipher}`)).toThrow();
  });

  it("rejects malformed ciphertext formats", () => {
    expect(() => decryptSecret("")).toThrow();
    expect(() => decryptSecret("only-two:parts")).toThrow();
    expect(() => decryptSecret("short:tag:abcd")).toThrow();
    expect(() => decryptSecret("zzzzzzzzzzzzzzzzzzzzzzzz:00000000000000000000000000000000:ab")).toThrow();
  });

  it("throws a clear error when APP_ENCRYPTION_SECRET is missing or empty", () => {
    delete process.env.APP_ENCRYPTION_SECRET;
    expect(() => encryptSecret("secret")).toThrow(/APP_ENCRYPTION_SECRET/);

    process.env.APP_ENCRYPTION_SECRET = "   ";
    expect(() => encryptSecret("secret")).toThrow(/APP_ENCRYPTION_SECRET/);
    expect(() =>
      decryptSecret(
        "000000000000000000000000:00000000000000000000000000000000:abcd"
      )
    ).toThrow(/APP_ENCRYPTION_SECRET/);
  });
});
