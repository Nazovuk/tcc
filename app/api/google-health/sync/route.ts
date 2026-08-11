import { NextResponse } from "next/server";
import { isGoogleHealthConnectionConfigured } from "@/lib/google-health/connection";
import { syncGoogleHealth } from "@/lib/google-health/sync";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const recentRequests = new Map<string, number>();
const SERVER_THROTTLE_MS = 30_000;

async function requestedWeightHistoryFrom(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) return { value: undefined as string | undefined };
  try {
    const payload: unknown = await request.json();
    const value = payload && typeof payload === "object" && "weightHistoryFrom" in payload ? (payload as { weightHistoryFrom?: unknown }).weightHistoryFrom : undefined;
    if (value === undefined) return { value: undefined as string | undefined };
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return { error: "A valid weight history start date is required." };
    const today = new Date().toISOString().slice(0, 10);
    const age = Date.parse(`${today}T12:00:00Z`) - Date.parse(`${value}T12:00:00Z`);
    if (!Number.isFinite(age) || value > today || age > 366 * 86_400_000) return { error: "Weight history can be requested for up to one year." };
    return { value };
  } catch { return { error: "A valid weight history request is required." }; }
}

export async function POST(request: Request) {
  if (!getSupabaseCapability().configured || !isGoogleHealthConnectionConfigured()) return NextResponse.json({ error: "Google Health server configuration is incomplete." }, { status: 503 });
  const { data: { user }, error } = await (await createSupabaseServerClient()).auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Sign in to TCC before syncing Google Health." }, { status: 401 });
  const now = Date.now();
  const previous = recentRequests.get(user.id) || 0;
  if (now - previous < SERVER_THROTTLE_MS) return NextResponse.json({ success: false, state: "throttled", message: "Google Health sync was requested recently. Try again shortly." }, { status: 429, headers: { "retry-after": String(Math.ceil((SERVER_THROTTLE_MS - (now - previous)) / 1000)) } });
  const history = await requestedWeightHistoryFrom(request);
  if (history.error) return NextResponse.json({ error: history.error }, { status: 400 });
  recentRequests.set(user.id, now);
  try { return NextResponse.json(await syncGoogleHealth(user.id, { weightHistoryFrom: history.value }), { headers: { "cache-control": "no-store" } }); }
  catch { return NextResponse.json({ error: "Google Health sync could not complete." }, { status: 502 }); }
}
