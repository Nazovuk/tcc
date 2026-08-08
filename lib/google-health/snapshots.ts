import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type GoogleHealthDailySnapshot = {
  date: string;
  timeZone: string;
  steps: number | null;
  sleepMinutes: number | null;
  sleepSessionMinutes: number | null;
  sleepAsleepMinutes: number | null;
  sleepAwakeMinutes: number | null;
  sleepCalculationMethod: "stages" | "session-interval" | "unavailable";
  restingHeartRate: number | null;
  sleepSessionCount: number;
  sleepStagesAvailable: boolean | null;
  syncedAt: string;
};

type SnapshotRow = {
  snapshot_date: string; time_zone: string; steps: number | null; sleep_minutes: number | null; sleep_session_minutes: number | null; sleep_asleep_minutes: number | null; sleep_awake_minutes: number | null; sleep_calculation_method: "stages" | "session-interval" | "unavailable"; resting_heart_rate: number | null; sleep_session_count: number; sleep_stages_available: boolean | null; synced_at: string;
};

function mapped(row: SnapshotRow): GoogleHealthDailySnapshot {
  return { date: row.snapshot_date, timeZone: row.time_zone, steps: row.steps, sleepMinutes: row.sleep_minutes, sleepSessionMinutes: row.sleep_session_minutes, sleepAsleepMinutes: row.sleep_asleep_minutes, sleepAwakeMinutes: row.sleep_awake_minutes, sleepCalculationMethod: row.sleep_calculation_method || (row.sleep_stages_available ? "stages" : "session-interval"), restingHeartRate: row.resting_heart_rate, sleepSessionCount: row.sleep_session_count, sleepStagesAvailable: row.sleep_stages_available, syncedAt: row.synced_at };
}

export async function readGoogleHealthSnapshot(userId: string, date: string) {
  const { data, error } = await createSupabaseAdminClient().from("google_health_daily_snapshots").select("snapshot_date, time_zone, steps, sleep_minutes, sleep_session_minutes, sleep_asleep_minutes, sleep_awake_minutes, sleep_calculation_method, resting_heart_rate, sleep_session_count, sleep_stages_available, synced_at").eq("user_id", userId).eq("snapshot_date", date).maybeSingle();
  if (error) throw new Error("Google Health snapshot could not be read.");
  return data ? mapped(data as SnapshotRow) : null;
}

export async function latestGoogleHealthSnapshotDate(userId: string) {
  const { data, error } = await createSupabaseAdminClient().from("google_health_daily_snapshots").select("snapshot_date").eq("user_id", userId).order("snapshot_date", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("Google Health snapshot range could not be read.");
  return data?.snapshot_date || null;
}

export async function readGoogleHealthSnapshots(userId: string, dates: string[]) {
  if (!dates.length) return new Map<string, GoogleHealthDailySnapshot>();
  const { data, error } = await createSupabaseAdminClient().from("google_health_daily_snapshots").select("snapshot_date, time_zone, steps, sleep_minutes, sleep_session_minutes, sleep_asleep_minutes, sleep_awake_minutes, sleep_calculation_method, resting_heart_rate, sleep_session_count, sleep_stages_available, synced_at").eq("user_id", userId).in("snapshot_date", dates);
  if (error) throw new Error("Google Health snapshots could not be read.");
  return new Map((data || []).map((row) => {
    const snapshot = mapped(row as SnapshotRow);
    return [snapshot.date, snapshot] as const;
  }));
}

export async function latestGoogleHealthSyncAt(userId: string) {
  const { data, error } = await createSupabaseAdminClient().from("google_health_daily_snapshots").select("synced_at").eq("user_id", userId).order("synced_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("Google Health sync time could not be read.");
  return data?.synced_at || null;
}

export async function upsertGoogleHealthSnapshots(userId: string, snapshots: GoogleHealthDailySnapshot[]) {
  if (!snapshots.length) return 0;
  const syncedAt = new Date().toISOString();
  const rows = snapshots.map((snapshot) => ({ user_id: userId, snapshot_date: snapshot.date, time_zone: snapshot.timeZone, steps: snapshot.steps, sleep_minutes: snapshot.sleepMinutes, sleep_session_minutes: snapshot.sleepSessionMinutes, sleep_asleep_minutes: snapshot.sleepAsleepMinutes, sleep_awake_minutes: snapshot.sleepAwakeMinutes, sleep_calculation_method: snapshot.sleepCalculationMethod, resting_heart_rate: snapshot.restingHeartRate, sleep_session_count: snapshot.sleepSessionCount, sleep_stages_available: snapshot.sleepStagesAvailable, source: "google-health", synced_at: syncedAt }));
  const { error } = await createSupabaseAdminClient().from("google_health_daily_snapshots").upsert(rows, { onConflict: "user_id,snapshot_date" });
  if (error) throw new Error("Google Health snapshots could not be saved.");
  return rows.length;
}
