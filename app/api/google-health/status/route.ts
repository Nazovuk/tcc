import { NextResponse } from "next/server";
import { isGoogleHealthConnectionConfigured, publicGoogleHealthConnectionStatus, readGoogleHealthConnection } from "@/lib/google-health/connection";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  if (!getSupabaseCapability().configured) return NextResponse.json({ error: "Supabase authentication is not configured." }, { status: 503 });
  const supabase = createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "You must sign in to view Google Health connection status." }, { status: 401 });
  if (!isGoogleHealthConnectionConfigured()) return NextResponse.json(publicGoogleHealthConnectionStatus(null), { headers: { "cache-control": "no-store" } });
  try {
    return NextResponse.json(publicGoogleHealthConnectionStatus(await readGoogleHealthConnection(user.id)), { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Google Health connection status could not be read." }, { status: 502 });
  }
}
