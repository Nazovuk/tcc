import { NextResponse, type NextRequest } from "next/server";
import { GOOGLE_HEALTH_PROOF_SCOPE } from "@/lib/google-health/client";
import { isGoogleHealthConnectionConfigured } from "@/lib/google-health/connection";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  if (!getSupabaseCapability().configured || !isGoogleHealthConnectionConfigured()) return NextResponse.json({ error: "Google Health server configuration is incomplete." }, { status: 503 });
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Sign in to TCC before connecting Google Health." }, { status: 401 });
  const callback = new URL("/auth/callback", request.url);
  callback.searchParams.set("next", "/?tab=settings");
  callback.searchParams.set("google-health-connect", "1");
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callback.toString(),
      scopes: GOOGLE_HEALTH_PROOF_SCOPE,
      queryParams: { access_type: "offline", include_granted_scopes: "true", prompt: "consent" }
    }
  });
  if (error || !data.url) {
    console.info("[google-health] connection authorization could not start");
    return NextResponse.json({ error: "Google Health authorization could not start." }, { status: 502 });
  }
  console.info("[google-health] connection authorization started");
  return NextResponse.redirect(data.url);
}
