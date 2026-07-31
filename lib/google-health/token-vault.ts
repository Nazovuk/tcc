import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ENCRYPTION_VERSION = 1;

export type EncryptedGoogleHealthToken = {
  ciphertext: string;
  iv: string;
  authTag: string;
  version: number;
};

export class GoogleHealthTokenVaultError extends Error {
  constructor(public readonly code: "configuration-error" | "invalid-payload") {
    super(code === "configuration-error" ? "Google Health token encryption is not configured." : "Stored Google Health credentials could not be read.");
  }
}

function encryptionKey() {
  const encoded = process.env.GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY?.trim() || "";
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new GoogleHealthTokenVaultError("configuration-error");
  const decoded = Buffer.from(encoded, "base64");
  if (decoded.length !== 32 || decoded.toString("base64").replace(/=+$/, "") !== encoded.replace(/=+$/, "")) {
    throw new GoogleHealthTokenVaultError("configuration-error");
  }
  return decoded;
}

function decodeBase64(value: string) {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new GoogleHealthTokenVaultError("invalid-payload");
  return Buffer.from(value, "base64");
}

export function isGoogleHealthTokenVaultConfigured() {
  try {
    encryptionKey();
    return true;
  } catch {
    return false;
  }
}

export function encryptGoogleHealthRefreshToken(refreshToken: string): EncryptedGoogleHealthToken {
  if (!refreshToken) throw new GoogleHealthTokenVaultError("invalid-payload");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(refreshToken, "utf8"), cipher.final()]);
  return { authTag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), version: ENCRYPTION_VERSION };
}

export function decryptGoogleHealthRefreshToken(payload: EncryptedGoogleHealthToken) {
  if (payload.version !== ENCRYPTION_VERSION) throw new GoogleHealthTokenVaultError("invalid-payload");
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), decodeBase64(payload.iv));
    decipher.setAuthTag(decodeBase64(payload.authTag));
    return Buffer.concat([decipher.update(decodeBase64(payload.ciphertext)), decipher.final()]).toString("utf8");
  } catch (error) {
    if (error instanceof GoogleHealthTokenVaultError) throw error;
    throw new GoogleHealthTokenVaultError("invalid-payload");
  }
}
