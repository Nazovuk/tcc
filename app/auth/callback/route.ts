import { NextResponse, type NextRequest } from "next/server";
import { safeAuthRedirectPath } from "@/lib/auth";
import { isGoogleHealthProofConfigured, storeGoogleHealthProofSession } from "@/lib/google-health/proof-session";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function redirectWithStatus(request: NextRequest, next: string, status: string) {
  const url = new URL(next, request.url);
  url.searchParams.set("auth", status);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const capability = getSupabaseCapability();
  const next = safeAuthRedirectPath(request.nextUrl.searchParams.get("next"));
  const googleHealthProof = request.nextUrl.searchParams.get("google-health-proof") === "1";
  if (!capability.configured) return redirectWithStatus(request, next, "unavailable");
  if (request.nextUrl.searchParams.get("error")) return redirectWithStatus(request, next, "error");

  const code = request.nextUrl.searchParams.get("code");
  if (!code) return redirectWithStatus(request, next, "missing-code");

  try {
    const supabase = createSupabaseServerClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) return redirectWithStatus(request, next, "error");

    const displayName = typeof data.user.user_metadata?.full_name === "string" ? data.user.user_metadata.full_name : null;
    const avatarUrl = typeof data.user.user_metadata?.avatar_url === "string" ? data.user.user_metadata.avatar_url : null;
    const { error: profileError } = await supabase.from("profiles").upsert(
      { user_id: data.user.id, display_name: displayName, avatar_url: avatarUrl },
      { onConflict: "user_id", ignoreDuplicates: true }
    );
    if (profileError) return redirectWithStatus(request, next, "profile-error");
    if (googleHealthProof) {
      if (!isGoogleHealthProofConfigured() || !data.session?.provider_token) {
        console.error("[google-health] proof authorization did not return a usable provider token");
        return redirectWithStatus(request, next, "google-health-proof-error");
      }
      storeGoogleHealthProofSession(data.user.id, data.session.provider_token);
      console.info("[google-health] proof authorization completed");
      return NextResponse.redirect(new URL("/api/google-health/test", request.url));
    }
    return NextResponse.redirect(new URL(next, request.url));
  } catch {
    return redirectWithStatus(request, next, "error");
  }
}
