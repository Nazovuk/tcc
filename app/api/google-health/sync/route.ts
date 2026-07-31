import { NextResponse } from "next/server";
import { isGoogleHealthConnectionConfigured } from "@/lib/google-health/connection";
import { syncGoogleHealth } from "@/lib/google-health/sync";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST() {
  if (!getSupabaseCapability().configured || !isGoogleHealthConnectionConfigured()) return NextResponse.json({ error: "Google Health server configuration is incomplete." }, { status: 503 });
  const { data: { user }, error } = await createSupabaseServerClient().auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Sign in to TCC before syncing Google Health." }, { status: 401 });
  try { return NextResponse.json(await syncGoogleHealth(user.id), { headers: { "cache-control": "no-store" } }); }
  catch { return NextResponse.json({ error: "Google Health sync could not complete." }, { status: 502 }); }
}
