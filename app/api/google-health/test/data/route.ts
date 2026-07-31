import { NextResponse } from "next/server";
import { getGoogleGrantedScopes } from "@/lib/google-health/client";
import { runGoogleHealthDataProof } from "@/lib/google-health/data-proof";
import { consumeGoogleHealthProofSession, isGoogleHealthProofConfigured } from "@/lib/google-health/proof-session";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  if (!getSupabaseCapability().configured) return NextResponse.json({ error: "Supabase authentication is not configured." }, { status: 503 });
  if (!isGoogleHealthProofConfigured()) return NextResponse.json({ error: "Google Health proof session is not configured." }, { status: 503 });

  const supabase = createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "You must authenticate with Google before running this proof." }, { status: 401 });

  const accessToken = consumeGoogleHealthProofSession(user.id);
  if (!accessToken) return NextResponse.json({ error: "No short-lived Google Health token is available. Start the authorization proof again." }, { status: 401 });

  try {
    const grantedScopes = await getGoogleGrantedScopes(accessToken);
    return NextResponse.json(await runGoogleHealthDataProof(accessToken, grantedScopes), { headers: { "cache-control": "no-store" } });
  } catch {
    console.error("[google-health] data proof failed");
    return NextResponse.json({ error: "Google Health data proof could not complete." }, { status: 502 });
  }
}
