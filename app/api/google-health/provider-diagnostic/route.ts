import "server-only";

import { NextResponse } from "next/server";
import { isGoogleHealthConnectionConfigured, readGoogleHealthConnection } from "@/lib/google-health/connection";
import { runGoogleHealthDataProof } from "@/lib/google-health/data-proof";
import { refreshGoogleHealthAccessToken } from "@/lib/google-health/oauth";
import { decryptGoogleHealthRefreshToken } from "@/lib/google-health/token-vault";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { summarizeGoogleHealthProviderProof } from "@/lib/google-health/provider-diagnostic";

const PROBE_NOW = new Date("2026-08-24T22:59:59.999Z");
const PROBE_CALENDAR_DAYS = 7;

function safeErrorCategory(code: string | undefined, status: number | undefined) {
  if (code === "invalid_grant" || status === 401 || status === 403) return "permission" as const;
  if (status === 429 || (status !== undefined && status >= 500)) return "transient" as const;
  if (status !== undefined && status >= 400) return "provider" as const;
  return "unknown" as const;
}

export async function GET(request: Request) {
  if (new URL(request.url).search) return NextResponse.json({ error: "A fixed diagnostic range is required." }, { status: 400 });
  if (!getSupabaseCapability().configured || !isGoogleHealthConnectionConfigured()) return NextResponse.json({ error: "Google Health diagnostic is unavailable." }, { status: 503 });
  const { data: { user }, error } = await (await createSupabaseServerClient()).auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Sign in to TCC before running the diagnostic." }, { status: 401 });
  try {
    const connection = await readGoogleHealthConnection(user.id);
    if (!connection) return NextResponse.json({ error: "Google Health is not connected." }, { status: 404 });
    const refreshed = await refreshGoogleHealthAccessToken(decryptGoogleHealthRefreshToken({ authTag: connection.encryption_auth_tag, ciphertext: connection.encrypted_refresh_token, iv: connection.encryption_iv, version: connection.encryption_version }));
    if ("error" in refreshed) return NextResponse.json({ error: { category: safeErrorCategory(refreshed.error.code, refreshed.error.httpStatus) } }, { status: 502 });
    const proof = await runGoogleHealthDataProof(refreshed.accessToken, connection.granted_scopes, fetch, PROBE_NOW, PROBE_CALENDAR_DAYS);
    return NextResponse.json(summarizeGoogleHealthProviderProof(proof), { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: { category: "unknown" } }, { status: 502 });
  }
}
