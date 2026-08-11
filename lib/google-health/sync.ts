import "server-only";

import { readGoogleHealthWeightHistory, runGoogleHealthDataProof, type SleepSession, type SleepStage } from "./data-proof";
import { decryptGoogleHealthRefreshToken } from "./token-vault";
import { readGoogleHealthConnection, markGoogleHealthConnection } from "./connection";
import { refreshGoogleHealthAccessToken } from "./oauth";
import { latestGoogleHealthSnapshotDate, readGoogleHealthSnapshots, upsertGoogleHealthSnapshots, type GoogleHealthDailySnapshot } from "./snapshots";
import { latestGoogleHealthWeightDate, upsertGoogleHealthWeightSamples } from "./weight-samples";

type Category = "success" | "no-data" | "error";
export type SleepCalculationMethod = "stages" | "session-interval" | "unavailable";
export type SleepDailyCalculation = { sessionDurationMinutes: number; asleepMinutes: number; awakeMinutes: number | null; calculationMethod: SleepCalculationMethod; sessionCount: number; stagesAvailable: boolean };
export type GoogleHealthSyncResult = { success: boolean; state: "synced" | "partial" | "no-data" | "reconnect-required" | "configuration-error"; range: { startDate: string; endDate: string; timeZone: string }; records: { processed: number; inserted: number; updated: number; weight: number }; categories: { steps: Category; sleep: Category; restingHeartRate: Category; weight: Category }; syncedAt: string | null; message?: string };
export type GoogleHealthSyncOptions = { weightHistoryFrom?: string };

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

function unionMinutes(intervals: Array<{ start: number; end: number }>) {
  const ordered = intervals.filter((interval) => interval.end > interval.start).sort((left, right) => left.start - right.start);
  let total = 0;
  let current: { start: number; end: number } | undefined;
  for (const interval of ordered) {
    if (!current) { current = { ...interval }; continue; }
    if (interval.start <= current.end) current.end = Math.max(current.end, interval.end);
    else { total += current.end - current.start; current = { ...interval }; }
  }
  return Math.round((total + (current ? current.end - current.start : 0)) / 60_000);
}

function clippedStages(session: SleepSession) {
  const sessionStart = Date.parse(session.startTime);
  const sessionEnd = Date.parse(session.endTime);
  if (!Number.isFinite(sessionStart) || !Number.isFinite(sessionEnd) || sessionEnd <= sessionStart) return { asleep: [], awake: [] };
  const asleepTypes = new Set<SleepStage["type"]>(["LIGHT", "DEEP", "REM", "ASLEEP"]);
  const asleep: Array<{ start: number; end: number }> = [];
  const awake: Array<{ start: number; end: number }> = [];
  for (const stage of session.stages || []) {
    const start = Math.max(sessionStart, Date.parse(stage.startTime));
    const end = Math.min(sessionEnd, Date.parse(stage.endTime));
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    if (asleepTypes.has(stage.type)) asleep.push({ start, end });
    if (stage.type === "AWAKE") awake.push({ start, end });
  }
  return { asleep, awake };
}

export function calculateSleepSession(session: SleepSession) {
  const sessionDurationMinutes = session.durationMinutes ?? Math.max(0, Math.round((Date.parse(session.endTime) - Date.parse(session.startTime)) / 60_000));
  const stages = clippedStages(session);
  if (session.stagesAvailable && (stages.asleep.length || stages.awake.length)) {
    return { sessionDurationMinutes, asleepMinutes: unionMinutes(stages.asleep), awakeMinutes: unionMinutes(stages.awake), calculationMethod: "stages" as const, stagesAvailable: true };
  }
  if (Number.isFinite(sessionDurationMinutes) && sessionDurationMinutes >= 0) {
    return { sessionDurationMinutes, asleepMinutes: sessionDurationMinutes, awakeMinutes: null, calculationMethod: "session-interval" as const, stagesAvailable: false };
  }
  return { sessionDurationMinutes: 0, asleepMinutes: 0, awakeMinutes: null, calculationMethod: "unavailable" as const, stagesAvailable: false };
}

export function aggregateSleepByEndDate(sessions: SleepSession[], timeZone: string) {
  const entries = new Map<string, SleepDailyCalculation>();
  for (const session of sessions) {
    const date = localDate(session.endTime, timeZone);
    const current = entries.get(date);
    const calculated = calculateSleepSession(session);
    if (!current) {
      entries.set(date, { ...calculated, sessionCount: 1 });
      continue;
    }
    entries.set(date, {
      sessionDurationMinutes: current.sessionDurationMinutes + calculated.sessionDurationMinutes,
      asleepMinutes: current.asleepMinutes + calculated.asleepMinutes,
      awakeMinutes: current.awakeMinutes === null || calculated.awakeMinutes === null ? null : current.awakeMinutes + calculated.awakeMinutes,
      calculationMethod: current.calculationMethod === "stages" && calculated.calculationMethod === "stages" ? "stages" : current.calculationMethod === "unavailable" ? calculated.calculationMethod : "session-interval",
      sessionCount: current.sessionCount + 1,
      stagesAvailable: current.stagesAvailable || calculated.stagesAvailable
    });
  }
  return entries;
}

export async function syncGoogleHealth(userId: string, options: GoogleHealthSyncOptions = {}): Promise<GoogleHealthSyncResult> {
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
  const requestedWeightHistory = options.weightHistoryFrom && options.weightHistoryFrom < proof.query.startTime.slice(0, 10)
    ? await readGoogleHealthWeightHistory(refreshed.accessToken, connection.granted_scopes, options.weightHistoryFrom)
    : undefined;
  const effectiveWeight = requestedWeightHistory?.weight.status === "success" ? requestedWeightHistory.weight : proof.weight;
  const sleep = aggregateSleepByEndDate(proof.sleep.data, proof.query.timeZone);
  const steps = new Map(proof.steps.data.map((entry) => [entry.date, entry.steps]));
  const heartRate = new Map(proof.restingHeartRate.data.map((entry) => [entry.date, entry.beatsPerMinute]));
  const dates = new Set([...Array.from(steps.keys()), ...Array.from(sleep.keys()), ...Array.from(heartRate.keys())]);
  const categories = { steps: proof.steps.status === "error" ? "error" : proof.steps.status === "no-data" ? "no-data" : "success", sleep: proof.sleep.status === "error" ? "error" : proof.sleep.status === "no-data" ? "no-data" : "success", restingHeartRate: proof.restingHeartRate.status === "error" ? "error" : proof.restingHeartRate.status === "no-data" ? "no-data" : "success", weight: effectiveWeight.status === "error" ? "error" : effectiveWeight.status === "no-data" ? "no-data" : "success" } as const;
  const anySuccess = Object.values(categories).includes("success");
  const anyError = Object.values(categories).includes("error");
  const existingSnapshots = await readGoogleHealthSnapshots(userId, Array.from(dates));
  const snapshots: GoogleHealthDailySnapshot[] = Array.from(dates).map((date) => {
    const existing = existingSnapshots.get(date);
    const snapshot = sleep.get(date);
    return {
      date,
      timeZone: proof.query.timeZone,
      steps: categories.steps === "error" ? existing?.steps ?? null : steps.get(date) ?? null,
      sleepMinutes: categories.sleep === "error" ? existing?.sleepMinutes ?? null : snapshot?.asleepMinutes ?? null,
      sleepSessionMinutes: categories.sleep === "error" ? existing?.sleepSessionMinutes ?? null : snapshot?.sessionDurationMinutes ?? null,
      sleepAsleepMinutes: categories.sleep === "error" ? existing?.sleepAsleepMinutes ?? null : snapshot?.asleepMinutes ?? null,
      sleepAwakeMinutes: categories.sleep === "error" ? existing?.sleepAwakeMinutes ?? null : snapshot?.awakeMinutes ?? null,
      sleepCalculationMethod: categories.sleep === "error" ? existing?.sleepCalculationMethod || "unavailable" : snapshot?.calculationMethod ?? "unavailable",
      restingHeartRate: categories.restingHeartRate === "error" ? existing?.restingHeartRate ?? null : heartRate.get(date) ?? null,
      sleepSessionCount: categories.sleep === "error" ? existing?.sleepSessionCount || 0 : snapshot?.sessionCount || 0,
      sleepStagesAvailable: categories.sleep === "error" ? existing?.sleepStagesAvailable ?? null : sleep.has(date) ? snapshot!.stagesAvailable : null,
      syncedAt: new Date().toISOString()
    };
  }).filter((snapshot) => snapshot.steps !== null || snapshot.sleepMinutes !== null || snapshot.restingHeartRate !== null);
  const count = anySuccess ? await upsertGoogleHealthSnapshots(userId, snapshots) : 0;
  const weightSamples = effectiveWeight.data;
  const weightTimeZone = requestedWeightHistory?.weight.status === "success" ? requestedWeightHistory.query.timeZone : proof.query.timeZone;
  const weightCount = await upsertGoogleHealthWeightSamples(userId, weightSamples.map((sample) => ({ ...sample, timeZone: weightTimeZone })));
  const state = !anySuccess ? "no-data" : anyError ? "partial" : "synced";
  console.info("[google-health] sync completed", { categories, days, records: count, state });
  return { success: anySuccess, state, range: { startDate: proof.query.startTime.slice(0, 10), endDate: proof.query.endTime.slice(0, 10), timeZone: proof.query.timeZone }, records: { processed: snapshots.length, inserted: count, updated: 0, weight: weightCount }, categories, syncedAt: snapshots.length || weightCount ? new Date().toISOString() : null };
}
