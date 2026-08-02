import { NextResponse } from "next/server";
import { isGoogleHealthConnectionConfigured } from "@/lib/google-health/connection";
import { syncGoogleHealth } from "@/lib/google-health/sync";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const recentRequests = new Map<string, number>();
const SERVER_THROTTLE_MS = 30_000;

export async function POST() {
  if (!getSupabaseCapability().configured || !isGoogleHealthConnectionConfigured()) return NextResponse.json({ error: "Google Health server configuration is incomplete." }, { status: 503 });
  const { data: { user }, error } = await (await createSupabaseServerClient()).auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Sign in to TCC before syncing Google Health." }, { status: 401 });
  const now = Date.now();
  const previous = recentRequests.get(user.id) || 0;
  if (now - previous < SERVER_THROTTLE_MS) return NextResponse.json({ success: false, state: "throttled", message: "Google Health sync was requested recently. Try again shortly." }, { status: 429, headers: { "retry-after": String(Math.ceil((SERVER_THROTTLE_MS - (now - previous)) / 1000)) } });
  recentRequests.set(user.id, now);
  try { return NextResponse.json(await syncGoogleHealth(user.id), { headers: { "cache-control": "no-store" } }); }
  catch { return NextResponse.json({ error: "Google Health sync could not complete." }, { status: 502 }); }
}
