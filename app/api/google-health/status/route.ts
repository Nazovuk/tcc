import { NextResponse } from "next/server";
import { isGoogleHealthConnectionConfigured, publicGoogleHealthConnectionStatus, readGoogleHealthConnection } from "@/lib/google-health/connection";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { latestGoogleHealthSyncAt } from "@/lib/google-health/snapshots";
import { requireTccOwner } from "@/lib/tcc-owner";

export async function GET() {
  const owner = await requireTccOwner();
  if (!owner.ok) return owner.response;
  if (!getSupabaseCapability().configured) return NextResponse.json({ error: "Supabase authentication is not configured." }, { status: 503 });
  if (!isGoogleHealthConnectionConfigured()) return NextResponse.json(publicGoogleHealthConnectionStatus(null), { headers: { "cache-control": "no-store" } });
  try {
    const [connection, lastHealthSyncAt] = await Promise.all([readGoogleHealthConnection(owner.user.id), latestGoogleHealthSyncAt(owner.user.id)]);
    return NextResponse.json({ ...publicGoogleHealthConnectionStatus(connection), lastHealthSyncAt }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ connected: false, state: "configuration-error", connectedAt: null, lastVerifiedAt: null, grantedScopes: [], missingScopes: [], tokenRefreshAvailable: false, message: "Google Health connection status is temporarily unavailable." }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
