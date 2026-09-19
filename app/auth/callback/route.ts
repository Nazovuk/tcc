import { NextResponse, type NextRequest } from "next/server";
import { safeAuthRedirectPath } from "@/lib/auth";
import { getGoogleGrantedScopes, requestGoogleHealthIdentity } from "@/lib/google-health/client";
import { isGoogleHealthConnectionConfigured, markGoogleHealthConnection, missingGoogleHealthScopes, upsertGoogleHealthConnection } from "@/lib/google-health/connection";
import { encryptGoogleHealthRefreshToken } from "@/lib/google-health/token-vault";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { authorizeTccOwnerId } from "@/lib/tcc-owner-policy";

function redirectWithStatus(request: NextRequest, next: string, status: string) {
  const url = new URL(next, request.url);
  url.searchParams.set("auth", status);
  return NextResponse.redirect(url);
}

function sanitizeDiagnosticValue(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;
  return value
    .replace(/[A-Za-z0-9_-]{24,}/g, "[redacted]")
    .replace(/\s+/g, " ")
    .slice(0, 500);
}

function profileUpsertDiagnostic(error: { code?: unknown; details?: unknown; hint?: unknown; message?: unknown }) {
  return {
    code: sanitizeDiagnosticValue(error.code),
    details: sanitizeDiagnosticValue(error.details),
    hint: sanitizeDiagnosticValue(error.hint),
    message: sanitizeDiagnosticValue(error.message),
    operation: "profiles.upsert"
  };
}

export async function GET(request: NextRequest) {
  const capability = getSupabaseCapability();
  const next = safeAuthRedirectPath(request.nextUrl.searchParams.get("next"));
  const googleHealthConnect = request.nextUrl.searchParams.get("google-health-connect") === "1";
  if (!capability.configured) return redirectWithStatus(request, next, "unavailable");
  if (request.nextUrl.searchParams.get("error")) return redirectWithStatus(request, next, "error");

  const code = request.nextUrl.searchParams.get("code");
  if (!code) return redirectWithStatus(request, next, "missing-code");

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) return redirectWithStatus(request, next, "error");
    const ownerDecision = authorizeTccOwnerId(data.user.id);
    if (!ownerDecision.allowed) {
      return redirectWithStatus(request, next, ownerDecision.reason === "owner-not-configured" ? "private-instance-unavailable" : "private-instance-denied");
    }

    const displayName = typeof data.user.user_metadata?.full_name === "string" ? data.user.user_metadata.full_name : null;
    const avatarUrl = typeof data.user.user_metadata?.avatar_url === "string" ? data.user.user_metadata.avatar_url : null;
    const { error: profileError } = await supabase.from("profiles").upsert(
      { user_id: data.user.id, display_name: displayName, avatar_url: avatarUrl },
      { onConflict: "user_id", ignoreDuplicates: true }
    );
    if (profileError) {
      if (!googleHealthConnect) return redirectWithStatus(request, next, "profile-error");
      console.error(
        "[google-health] profile upsert failed during connection",
        profileUpsertDiagnostic(profileError)
      );
    }
    if (googleHealthConnect) {
      if (!isGoogleHealthConnectionConfigured()) return redirectWithStatus(request, next, "google-health-configuration-error");
      if (!data.session?.provider_token || !data.session.provider_refresh_token) {
        console.info("[google-health] connection authorization requires a new Google refresh token");
        return redirectWithStatus(request, next, "google-health-reconnect-required");
      }
      const grantedScopes = await getGoogleGrantedScopes(data.session.provider_token);
      if (missingGoogleHealthScopes(grantedScopes).length > 0) {
        console.info("[google-health] connection authorization was missing required scopes");
        return redirectWithStatus(request, next, "google-health-missing-permissions");
      }
      await upsertGoogleHealthConnection(data.user.id, encryptGoogleHealthRefreshToken(data.session.provider_refresh_token), grantedScopes);
      const identity = await requestGoogleHealthIdentity(data.session.provider_token);
      if (identity.status < 200 || identity.status >= 300) {
        await markGoogleHealthConnection(data.user.id, identity.status === 401 || identity.status === 403 ? "reconnect-required" : "active");
        console.info("[google-health] connection verification failed", { status: identity.status });
        return redirectWithStatus(request, next, "google-health-connection-error");
      }
      await markGoogleHealthConnection(data.user.id, "active", new Date().toISOString());
      console.info("[google-health] connection completed");
      const connected = new URL(next, request.url);
      connected.searchParams.set("google-health", "connected");
      return NextResponse.redirect(connected);
    }
    return NextResponse.redirect(new URL(next, request.url));
  } catch {
    return redirectWithStatus(request, next, "error");
  }
}
