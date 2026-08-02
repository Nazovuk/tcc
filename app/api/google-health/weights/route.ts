import { NextResponse, type NextRequest } from "next/server";
import { isGoogleHealthConnectionConfigured, readGoogleHealthConnection } from "@/lib/google-health/connection";
import { readGoogleHealthWeightSamples } from "@/lib/google-health/weight-samples";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export async function GET(request: NextRequest) {
  const from = request.nextUrl.searchParams.get("from") || "";
  const to = request.nextUrl.searchParams.get("to") || "";
  if (!DATE.test(from) || !DATE.test(to) || from > to) return NextResponse.json({ error: "A valid weight date range is required." }, { status: 400 });
  if (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) > 90 * 86_400_000) return NextResponse.json({ error: "Weight history can be requested for up to 90 days." }, { status: 400 });
  if (!getSupabaseCapability().configured || !isGoogleHealthConnectionConfigured()) return NextResponse.json({ connected: false, state: "configuration-error", observations: [] }, { headers: { "cache-control": "no-store" } });
  const { data: { user }, error } = await (await createSupabaseServerClient()).auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Sign in to TCC before viewing Google Health weight." }, { status: 401 });
  try {
    const connection = await readGoogleHealthConnection(user.id);
    const observations = await readGoogleHealthWeightSamples(user.id, from, to);
    return NextResponse.json({ connected: Boolean(connection && connection.token_status === "active"), state: connection?.token_status === "reconnect-required" ? "reconnect-required" : connection ? "connected" : "not-connected", from, to, observations: observations.map(({ id, measuredAt, localDate, timeZone, weightKg, sourceLabel }) => ({ id, date: localDate, measuredAt, source: "google-health" as const, timeZone, weightKg, sourceLabel })) }, { headers: { "cache-control": "no-store" } });
  } catch { return NextResponse.json({ error: "Google Health weight could not be read." }, { status: 502 }); }
}
