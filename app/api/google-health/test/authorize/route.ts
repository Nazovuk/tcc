import { NextResponse, type NextRequest } from "next/server";
import { GOOGLE_HEALTH_PROOF_SCOPE } from "@/lib/google-health/client";
import { isGoogleHealthProofConfigured } from "@/lib/google-health/proof-session";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  if (!getSupabaseCapability().configured) return NextResponse.json({ error: "Supabase authentication is not configured." }, { status: 503 });
  if (!isGoogleHealthProofConfigured()) return NextResponse.json({ error: "Google Health proof session is not configured." }, { status: 503 });

  const callback = new URL("/auth/callback", request.url);
  callback.searchParams.set("next", "/?tab=settings");
  callback.searchParams.set("google-health-proof", "1");

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callback.toString(),
      scopes: GOOGLE_HEALTH_PROOF_SCOPE,
      queryParams: {
        access_type: "offline",
        include_granted_scopes: "true",
        prompt: "consent"
      }
    }
  });

  if (error || !data.url) {
    console.error("[google-health] proof authorization could not start");
    return NextResponse.json({ error: error?.message || "Google Health authorization could not start." }, { status: 502 });
  }

  return NextResponse.redirect(data.url);
}
