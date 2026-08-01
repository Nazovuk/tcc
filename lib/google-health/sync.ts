import "server-only";

import { runGoogleHealthDataProof, type SleepSession } from "./data-proof";
import { decryptGoogleHealthRefreshToken } from "./token-vault";
import { readGoogleHealthConnection, markGoogleHealthConnection } from "./connection";
import { refreshGoogleHealthAccessToken } from "./oauth";
import { latestGoogleHealthSnapshotDate, upsertGoogleHealthSnapshots, type GoogleHealthDailySnapshot } from "./snapshots";
import { latestGoogleHealthWeightDate, upsertGoogleHealthWeightSamples } from "./weight-samples";

type Category = "success" | "no-data" | "error";
export type GoogleHealthSyncResult = { success: boolean; state: "synced" | "partial" | "no-data" | "reconnect-required" | "configuration-error"; range: { startDate: string; endDate: string; timeZone: string }; records: { processed: number; inserted: number; updated: number; weight: number }; categories: { steps: Category; sleep: Category; restingHeartRate: Category; weight: Category }; syncedAt: string | null; message?: string };

function localDate(instant: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(instant));
}

function daysSince(date: string, today: string) {
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000);
}

export function syncDaysForLatestSnapshot(latestDate: string | null, today: string) {
  if (!latestDate) return 90;
  return Math.min(90, Math.max(8, daysSince(latestDate, today) + 1));
}

export function syncDaysForLatestData(latestSnapshotDate: string | null, latestWeightDate: string | null, today: string) {
  const dates = [latestSnapshotDate, latestWeightDate].filter((date): date is string => Boolean(date));
  return syncDaysForLatestSnapshot(dates.length ? dates.sort()[0] : null, today);
}

export function aggregateSleepByEndDate(sessions: SleepSession[], timeZone: string) {
  const entries = new Map<string, { minutes: number; sessions: number; stages: boolean }>();
  for (const session of sessions) {
    const date = localDate(session.endTime, timeZone);
    const current = entries.get(date) || { minutes: 0, sessions: 0, stages: false };
    entries.set(date, { minutes: current.minutes + (session.durationMinutes || 0), sessions: current.sessions + 1, stages: current.stages || session.stagesAvailable });
  }
  return entries;
}

export async function syncGoogleHealth(userId: string): Promise<GoogleHealthSyncResult> {
  const connection = await readGoogleHealthConnection(userId);
  if (!connection) return { success: false, state: "configuration-error", range: { startDate: "", endDate: "", timeZone: "UTC" }, records: { processed: 0, inserted: 0, updated: 0, weight: 0 }, categories: { steps: "error", sleep: "error", restingHeartRate: "error", weight: "error" }, syncedAt: null, message: "Google Health is not connected." };
  const refreshed = await refreshGoogleHealthAccessToken(decryptGoogleHealthRefreshToken({ ciphertext: connection.encrypted_refresh_token, iv: connection.encryption_iv, authTag: connection.encryption_auth_tag, version: connection.encryption_version }));
  if ("error" in refreshed) {
    if (refreshed.error.reconnectRequired) await markGoogleHealthConnection(userId, "reconnect-required");
    return { success: false, state: refreshed.error.reconnectRequired ? "reconnect-required" : "configuration-error", range: { startDate: "", endDate: "", timeZone: "UTC" }, records: { processed: 0, inserted: 0, updated: 0, weight: 0 }, categories: { steps: "error", sleep: "error", restingHeartRate: "error", weight: "error" }, syncedAt: null, message: refreshed.error.message };
  }
  const today = new Date().toISOString().slice(0, 10);
  const days = syncDaysForLatestData(await latestGoogleHealthSnapshotDate(userId), await latestGoogleHealthWeightDate(userId), today);
  const proof = await runGoogleHealthDataProof(refreshed.accessToken, connection.granted_scopes, fetch, new Date(), days);
  const sleep = aggregateSleepByEndDate(proof.sleep.data, proof.query.timeZone);
  const steps = new Map(proof.steps.data.map((entry) => [entry.date, entry.steps]));
  const heartRate = new Map(proof.restingHeartRate.data.map((entry) => [entry.date, entry.beatsPerMinute]));
  const dates = new Set([...Array.from(steps.keys()), ...Array.from(sleep.keys()), ...Array.from(heartRate.keys())]);
  const snapshots: GoogleHealthDailySnapshot[] = Array.from(dates).map((date) => ({ date, timeZone: proof.query.timeZone, steps: steps.get(date) ?? null, sleepMinutes: sleep.get(date)?.minutes ?? null, restingHeartRate: heartRate.get(date) ?? null, sleepSessionCount: sleep.get(date)?.sessions || 0, sleepStagesAvailable: sleep.has(date) ? sleep.get(date)!.stages : null, syncedAt: new Date().toISOString() })).filter((snapshot) => snapshot.steps !== null || snapshot.sleepMinutes !== null || snapshot.restingHeartRate !== null);
  const categories = { steps: proof.steps.status === "error" ? "error" : proof.steps.status === "no-data" ? "no-data" : "success", sleep: proof.sleep.status === "error" ? "error" : proof.sleep.status === "no-data" ? "no-data" : "success", restingHeartRate: proof.restingHeartRate.status === "error" ? "error" : proof.restingHeartRate.status === "no-data" ? "no-data" : "success", weight: proof.weight.status === "error" ? "error" : proof.weight.status === "no-data" ? "no-data" : "success" } as const;
  const anySuccess = Object.values(categories).includes("success");
  const anyError = Object.values(categories).includes("error");
  const count = await upsertGoogleHealthSnapshots(userId, snapshots);
  const weightCount = await upsertGoogleHealthWeightSamples(userId, proof.weight.data.map((sample) => ({ ...sample, timeZone: proof.query.timeZone })));
  const state = !anySuccess ? "no-data" : anyError ? "partial" : "synced";
  console.info("[google-health] sync completed", { categories, days, records: count, state });
  return { success: anySuccess, state, range: { startDate: proof.query.startTime.slice(0, 10), endDate: proof.query.endTime.slice(0, 10), timeZone: proof.query.timeZone }, records: { processed: snapshots.length, inserted: count, updated: 0, weight: weightCount }, categories, syncedAt: snapshots.length || weightCount ? new Date().toISOString() : null };
}
