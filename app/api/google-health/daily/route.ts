import { NextResponse, type NextRequest } from "next/server";
import { isGoogleHealthConnectionConfigured, readGoogleHealthConnection } from "@/lib/google-health/connection";
import { readGoogleHealthSnapshot } from "@/lib/google-health/snapshots";
import { readGoogleHealthWeightSamples } from "@/lib/google-health/weight-samples";
import { isGoogleHealthFresh } from "@/lib/google-health/freshness";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export async function GET(request: NextRequest) {
  const date = request.nextUrl.searchParams.get("date") || "";
  if (!DATE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return NextResponse.json({ error: "A valid date is required." }, { status: 400 });
  if (!getSupabaseCapability().configured || !isGoogleHealthConnectionConfigured()) return NextResponse.json({ error: "Google Health server configuration is incomplete." }, { status: 503 });
  const { data: { user }, error } = await (await createSupabaseServerClient()).auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Sign in to TCC before viewing Google Health." }, { status: 401 });
  try {
    const [connection, snapshot, weights] = await Promise.all([readGoogleHealthConnection(user.id), readGoogleHealthSnapshot(user.id, date), readGoogleHealthWeightSamples(user.id, "1970-01-01", date)]);
    const weight = weights.at(-1) || null;
    const stale = snapshot ? !isGoogleHealthFresh(snapshot.syncedAt) : false;
    return NextResponse.json({ connected: Boolean(connection && connection.token_status === "active"), reconnectRequired: connection?.token_status === "reconnect-required", date, timeZone: snapshot?.timeZone || weight?.timeZone || null, weights: weights.map((item) => ({ id: item.id, date: item.localDate, measuredAt: item.measuredAt, weightKg: item.weightKg, source: "google-health", sourceLabel: item.sourceLabel })), snapshot: snapshot || weight ? { steps: snapshot?.steps ?? null, sleepMinutes: snapshot?.sleepMinutes ?? null, sleepSessionMinutes: snapshot?.sleepSessionMinutes ?? null, sleepAsleepMinutes: snapshot?.sleepAsleepMinutes ?? null, sleepAwakeMinutes: snapshot?.sleepAwakeMinutes ?? null, sleepCalculationMethod: snapshot?.sleepCalculationMethod ?? "unavailable", restingHeartRate: snapshot?.restingHeartRate ?? null, sleepSessionCount: snapshot?.sleepSessionCount ?? 0, sleepStagesAvailable: snapshot?.sleepStagesAvailable ?? null, syncedAt: snapshot?.syncedAt || null, weight: weight ? { measuredAt: weight.measuredAt, weightKg: weight.weightKg, sourceLabel: weight.sourceLabel } : null } : null, freshness: snapshot ? stale ? "stale" : "fresh" : weight ? "fresh" : "missing" }, { headers: { "cache-control": "no-store" } });
  } catch { return NextResponse.json({ error: "Google Health data could not be read." }, { status: 502 }); }
}
