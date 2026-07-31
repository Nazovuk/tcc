import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "tcc-google-health-proof";
const COOKIE_PATH = "/api/google-health/test";
const PROOF_SESSION_SECONDS = 10 * 60;

type ProofSession = {
  accessToken: string;
  issuedAt: number;
  userId: string;
};

function proofSecret() {
  const secret = process.env.GOOGLE_HEALTH_PROOF_COOKIE_SECRET;
  if (!secret || secret.trim().length < 32) throw new Error("Google Health proof session is not configured.");
  return createHash("sha256").update(secret).digest();
}

function isProofSession(value: unknown): value is ProofSession {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.accessToken === "string"
    && typeof candidate.userId === "string"
    && typeof candidate.issuedAt === "number";
}

function encrypt(value: ProofSession) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", proofSecret(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

function decrypt(value: string): ProofSession | null {
  const [ivPart, tagPart, encryptedPart] = value.split(".");
  if (!ivPart || !tagPart || !encryptedPart) return null;

  try {
    const decipher = createDecipheriv("aes-256-gcm", proofSecret(), Buffer.from(ivPart, "base64url"));
    decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(encryptedPart, "base64url")), decipher.final()]).toString("utf8");
    const parsed: unknown = JSON.parse(decrypted);
    return isProofSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function isGoogleHealthProofConfigured() {
  try {
    proofSecret();
    return true;
  } catch {
    return false;
  }
}

export function storeGoogleHealthProofSession(userId: string, accessToken: string) {
  const value = encrypt({ accessToken, issuedAt: Date.now(), userId });
  cookies().set(COOKIE_NAME, value, {
    httpOnly: true,
    maxAge: PROOF_SESSION_SECONDS,
    path: COOKIE_PATH,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production"
  });
}

export function consumeGoogleHealthProofSession(userId: string): string | null {
  const cookieStore = cookies();
  const encryptedSession = cookieStore.get(COOKIE_NAME)?.value;
  cookieStore.set(COOKIE_NAME, "", { httpOnly: true, maxAge: 0, path: COOKIE_PATH, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  if (!encryptedSession) return null;

  const session = decrypt(encryptedSession);
  if (!session || session.userId !== userId || Date.now() - session.issuedAt > PROOF_SESSION_SECONDS * 1000) return null;
  return session.accessToken;
}
