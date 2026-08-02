import { NextResponse } from "next/server";
import { requestGoogleHealthIdentity } from "@/lib/google-health/client";
import { isGoogleHealthConnectionConfigured, markGoogleHealthConnection, readGoogleHealthConnection } from "@/lib/google-health/connection";
import { refreshGoogleHealthAccessToken } from "@/lib/google-health/oauth";
import { decryptGoogleHealthRefreshToken } from "@/lib/google-health/token-vault";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST() {
  if (!getSupabaseCapability().configured || !isGoogleHealthConnectionConfigured()) return NextResponse.json({ success: false, httpStatus: 503, checkedAt: new Date().toISOString(), reconnectRequired: false, error: { code: "configuration-error", message: "Google Health server configuration is incomplete." } }, { status: 503 });
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ success: false, httpStatus: 401, checkedAt: new Date().toISOString(), reconnectRequired: false, error: { code: "not-authenticated", message: "Sign in to TCC before testing Google Health." } }, { status: 401 });
  try {
    const connection = await readGoogleHealthConnection(user.id);
    if (!connection) return NextResponse.json({ success: false, httpStatus: 404, checkedAt: new Date().toISOString(), reconnectRequired: true, error: { code: "not-connected", message: "Google Health is not connected." } }, { status: 404 });
    const refreshed = await refreshGoogleHealthAccessToken(decryptGoogleHealthRefreshToken({ authTag: connection.encryption_auth_tag, ciphertext: connection.encrypted_refresh_token, iv: connection.encryption_iv, version: connection.encryption_version }));
    if ("error" in refreshed) {
      if (refreshed.error.reconnectRequired) await markGoogleHealthConnection(user.id, "reconnect-required");
      return NextResponse.json({ success: false, httpStatus: refreshed.error.httpStatus, checkedAt: new Date().toISOString(), reconnectRequired: refreshed.error.reconnectRequired, error: { code: refreshed.error.code, message: refreshed.error.message } }, { status: refreshed.error.httpStatus });
    }
    const identity = await requestGoogleHealthIdentity(refreshed.accessToken);
    const checkedAt = new Date().toISOString();
    const success = identity.status >= 200 && identity.status < 300;
    const reconnectRequired = identity.status === 401 || identity.status === 403;
    await markGoogleHealthConnection(user.id, reconnectRequired ? "reconnect-required" : "active", success ? checkedAt : undefined);
    console.info("[google-health] connection verification", { status: identity.status, success });
    return NextResponse.json(success ? { success: true, httpStatus: identity.status, checkedAt, reconnectRequired: false } : { success: false, httpStatus: identity.status, checkedAt, reconnectRequired, error: { code: "verification-failed", message: reconnectRequired ? "Google authorization needs to be reconnected." : "Google Health verification could not complete." } });
  } catch {
    return NextResponse.json({ success: false, httpStatus: 502, checkedAt: new Date().toISOString(), reconnectRequired: false, error: { code: "connection-error", message: "Google Health verification could not complete." } }, { status: 502 });
  }
}
