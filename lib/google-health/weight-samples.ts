import "server-only";

import { createHash } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type StoredGoogleHealthWeightSample = { id: string; measuredAt: string; localDate: string; timeZone: string; weightKg: number; sourceLabel: string | null };
type WeightRow = { source_record_key: string; measured_at: string; local_date: string; time_zone: string; weight_kg: number; source_platform: string | null; source_recording_method: string | null };

function opaqueKey(value: string) { return `ghw-${createHash("sha256").update(value).digest("hex").slice(0, 32)}`; }

export async function upsertGoogleHealthWeightSamples(userId: string, samples: Array<{ measuredAt: string; localDate: string; timeZone: string; weightKg: number; sourceRecordKey: string | null; sourceLabel: string | null }>) {
  const rows = samples.filter((sample): sample is typeof sample & { sourceRecordKey: string } => Boolean(sample.sourceRecordKey)).map((sample) => ({ user_id: userId, source_record_key: opaqueKey(sample.sourceRecordKey), measured_at: sample.measuredAt, local_date: sample.localDate, time_zone: sample.timeZone, weight_kg: sample.weightKg, source_platform: sample.sourceLabel, source_recording_method: null }));
  if (!rows.length) return 0;
  const { error } = await createSupabaseAdminClient().from("google_health_weight_samples").upsert(rows, { onConflict: "user_id,source_record_key" });
  if (error) throw new Error("Google Health weight samples could not be saved.");
  return rows.length;
}

export async function readGoogleHealthWeightSamples(userId: string, from: string, to: string): Promise<StoredGoogleHealthWeightSample[]> {
  const { data, error } = await createSupabaseAdminClient().from("google_health_weight_samples").select("source_record_key, measured_at, local_date, time_zone, weight_kg, source_platform, source_recording_method").eq("user_id", userId).gte("local_date", from).lte("local_date", to).order("measured_at", { ascending: true });
  if (error) throw new Error("Google Health weight samples could not be read.");
  return ((data || []) as WeightRow[]).map((row) => ({ id: opaqueKey(row.source_record_key), measuredAt: row.measured_at, localDate: row.local_date, timeZone: row.time_zone, weightKg: Number(row.weight_kg), sourceLabel: row.source_platform || row.source_recording_method || null })).filter((sample) => Number.isFinite(sample.weightKg) && sample.weightKg > 0);
}

export async function latestGoogleHealthWeightDate(userId: string) {
  const { data, error } = await createSupabaseAdminClient().from("google_health_weight_samples").select("local_date").eq("user_id", userId).order("local_date", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("Google Health weight range could not be read.");
  return data?.local_date || null;
}
