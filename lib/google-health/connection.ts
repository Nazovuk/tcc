import "server-only";

import { createSupabaseAdminClient, isSupabaseAdminConfigured } from "@/lib/supabase/admin";
import { GOOGLE_HEALTH_PROOF_SCOPES } from "./client";
import { isGoogleHealthOAuthConfigured } from "./oauth";
import { isGoogleHealthTokenVaultConfigured, type EncryptedGoogleHealthToken } from "./token-vault";

export type GoogleHealthConnectionRow = {
  user_id: string;
  encrypted_refresh_token: string;
  encryption_iv: string;
  encryption_auth_tag: string;
  encryption_version: number;
  granted_scopes: string[];
  connected_at: string;
  last_verified_at: string | null;
  token_status: "active" | "reconnect-required";
};

export type GoogleHealthConnectionStatus = {
  connected: boolean;
  state: "not-connected" | "connected" | "reconnect-required" | "configuration-error";
  connectedAt: string | null;
  lastVerifiedAt: string | null;
  grantedScopes: string[];
  missingScopes: string[];
  tokenRefreshAvailable: boolean;
  message?: string;
};

type DatabaseFailure = { code?: unknown; details?: unknown; hint?: unknown; message?: unknown };

function safeDiagnosticValue(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return undefined;
  return value.replace(/[A-Za-z0-9_-]{24,}/g, "[redacted]").replace(/\s+/g, " ").slice(0, 500);
}

function logDatabaseFailure(operation: string, error: DatabaseFailure) {
  console.error("[google-health] connection database failure", {
    operation,
    code: safeDiagnosticValue(error.code),
    message: safeDiagnosticValue(error.message),
    details: safeDiagnosticValue(error.details),
    hint: safeDiagnosticValue(error.hint)
  });
}

export function isGoogleHealthConnectionConfigured() {
  return isSupabaseAdminConfigured() && isGoogleHealthOAuthConfigured() && isGoogleHealthTokenVaultConfigured();
}

function requestedScopes() {
  return Array.from(GOOGLE_HEALTH_PROOF_SCOPES);
}

function cleanScopes(scopes: readonly string[]) {
  return requestedScopes().filter((scope) => scopes.includes(scope));
}

export function missingGoogleHealthScopes(scopes: readonly string[]) {
  return requestedScopes().filter((scope) => !scopes.includes(scope));
}

export async function readGoogleHealthConnection(userId: string): Promise<GoogleHealthConnectionRow | null> {
  const { data, error } = await createSupabaseAdminClient().from("google_health_connections").select("user_id, encrypted_refresh_token, encryption_iv, encryption_auth_tag, encryption_version, granted_scopes, connected_at, last_verified_at, token_status").eq("user_id", userId).maybeSingle();
  if (error) {
    logDatabaseFailure("google_health_connections.select", error);
    throw new Error("Google Health connection could not be read.");
  }
  return data as GoogleHealthConnectionRow | null;
}

export async function upsertGoogleHealthConnection(userId: string, encryptedToken: EncryptedGoogleHealthToken, scopes: readonly string[]) {
  const { error } = await createSupabaseAdminClient().from("google_health_connections").upsert({
    user_id: userId,
    encrypted_refresh_token: encryptedToken.ciphertext,
    encryption_iv: encryptedToken.iv,
    encryption_auth_tag: encryptedToken.authTag,
    encryption_version: encryptedToken.version,
    granted_scopes: cleanScopes(scopes),
    connected_at: new Date().toISOString(),
    last_verified_at: null,
    token_status: "active"
  }, { onConflict: "user_id" });
  if (error) throw new Error("Google Health connection could not be saved.");
}

export async function markGoogleHealthConnection(userId: string, tokenStatus: "active" | "reconnect-required", lastVerifiedAt?: string) {
  const update: { token_status: "active" | "reconnect-required"; last_verified_at?: string } = { token_status: tokenStatus };
  if (lastVerifiedAt) update.last_verified_at = lastVerifiedAt;
  const { error } = await createSupabaseAdminClient().from("google_health_connections").update(update).eq("user_id", userId);
  if (error) throw new Error("Google Health connection could not be updated.");
}

export async function deleteGoogleHealthConnection(userId: string) {
  const { error } = await createSupabaseAdminClient().from("google_health_connections").delete().eq("user_id", userId);
  if (error) throw new Error("Google Health connection could not be removed.");
}

export function publicGoogleHealthConnectionStatus(connection: GoogleHealthConnectionRow | null): GoogleHealthConnectionStatus {
  if (!isGoogleHealthConnectionConfigured()) {
    return { connected: false, state: "configuration-error", connectedAt: null, lastVerifiedAt: null, grantedScopes: [], missingScopes: requestedScopes(), tokenRefreshAvailable: false, message: "Google Health server configuration is incomplete." };
  }
  if (!connection) return { connected: false, state: "not-connected", connectedAt: null, lastVerifiedAt: null, grantedScopes: [], missingScopes: [], tokenRefreshAvailable: false };
  const grantedScopes = cleanScopes(connection.granted_scopes || []);
  const reconnectRequired = connection.token_status === "reconnect-required";
  return {
    connected: !reconnectRequired,
    state: reconnectRequired ? "reconnect-required" : "connected",
    connectedAt: connection.connected_at,
    lastVerifiedAt: connection.last_verified_at,
    grantedScopes,
    missingScopes: missingGoogleHealthScopes(grantedScopes),
    tokenRefreshAvailable: true,
    ...(reconnectRequired ? { message: "Google authorization needs to be reconnected." } : {})
  };
}
