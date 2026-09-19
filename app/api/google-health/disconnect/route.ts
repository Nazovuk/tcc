import { NextResponse } from "next/server";
import { deleteGoogleHealthConnection, isGoogleHealthConnectionConfigured, readGoogleHealthConnection } from "@/lib/google-health/connection";
import { revokeGoogleHealthAuthorization } from "@/lib/google-health/oauth";
import { decryptGoogleHealthRefreshToken } from "@/lib/google-health/token-vault";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { requireTccOwner } from "@/lib/tcc-owner";

export async function POST() {
  const owner = await requireTccOwner();
  if (!owner.ok) return owner.response;
  if (!getSupabaseCapability().configured || !isGoogleHealthConnectionConfigured()) return NextResponse.json({ error: "Google Health server configuration is incomplete." }, { status: 503 });
  const user = owner.user;
  try {
    const connection = await readGoogleHealthConnection(user.id);
    if (connection) {
      try { await revokeGoogleHealthAuthorization(decryptGoogleHealthRefreshToken({ authTag: connection.encryption_auth_tag, ciphertext: connection.encrypted_refresh_token, iv: connection.encryption_iv, version: connection.encryption_version })); } catch { /* Credentials are deleted even if an old record cannot be decrypted. */ }
      await deleteGoogleHealthConnection(user.id);
    }
    console.info("[google-health] connection disconnected");
    return NextResponse.json({ disconnected: true });
  } catch {
    return NextResponse.json({ error: "Google Health could not be disconnected." }, { status: 502 });
  }
}
