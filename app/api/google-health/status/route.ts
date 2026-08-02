import { NextResponse } from "next/server";
import { isGoogleHealthConnectionConfigured, publicGoogleHealthConnectionStatus, readGoogleHealthConnection } from "@/lib/google-health/connection";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { latestGoogleHealthSyncAt } from "@/lib/google-health/snapshots";

export async function GET() {
  if (!getSupabaseCapability().configured) return NextResponse.json({ error: "Supabase authentication is not configured." }, { status: 503 });
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "You must sign in to view Google Health connection status." }, { status: 401 });
  if (!isGoogleHealthConnectionConfigured()) return NextResponse.json(publicGoogleHealthConnectionStatus(null), { headers: { "cache-control": "no-store" } });
  try {
    const [connection, lastHealthSyncAt] = await Promise.all([readGoogleHealthConnection(user.id), latestGoogleHealthSyncAt(user.id)]);
    return NextResponse.json({ ...publicGoogleHealthConnectionStatus(connection), lastHealthSyncAt }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ connected: false, state: "configuration-error", connectedAt: null, lastVerifiedAt: null, grantedScopes: [], missingScopes: [], tokenRefreshAvailable: false, message: "Google Health connection status is temporarily unavailable." }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
