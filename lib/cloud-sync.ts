import type { SupabaseClient } from "@supabase/supabase-js";
import { canonicaliseSessions, reconcileProgressionFromHistory } from "@/lib/history-continuity";
import { bodyCheckIns, normalizeBodyCheckIns } from "@/lib/body-checkins";
import { activeProgramme, activeProgrammeTemplates, programmeTrainingMode } from "@/lib/programme";
import { migratePackage2State } from "@/lib/state-migration";
import type { AppState, BodyMeasurement, ExerciseSessionResult, TccTombstone, WorkoutSession, WorkoutTemplate } from "@/lib/types";
import { visualPhotoCount } from "@/lib/visual-progress";

export type CloudDataStatus = "local-only" | "signed-in-unsynced" | "migration-in-progress" | "synced" | "offline-cached" | "sync-error" | "conflict";
export const CLOUD_SCHEMA_VERSION = 1;
export const CLOUD_QUEUE_DATABASE = "tcc-cloud-sync-v1";
const CLOUD_QUEUE_STORE = "mutations";

export type CloudBootstrapDecision = "hydrate-cloud" | "preserve-local" | "isolate-account";
export type CloudCapabilityState = "checking" | "ready" | "signed-out" | "server-schema-unavailable" | "permission-error" | "temporarily-unavailable" | "local-storage-unavailable";
export type CloudCapability = {
  state: CloudCapabilityState;
  serverReady: boolean;
  indexedDbReady: boolean;
  failedResource?: string;
};

const CLOUD_RESOURCES = ["cloud_user_state", "workout_sessions", "exercise_results", "body_measurements", "tcc_tombstones"] as const;

export function indexedDbIsAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

function capabilityErrorState(error: unknown): CloudCapabilityState {
  const value = error as { code?: unknown; status?: unknown };
  if (value?.code === "42501" || value?.status === 401 || value?.status === 403) return "permission-error";
  if (value?.code === "42P01" || value?.code === "PGRST205") return "server-schema-unavailable";
  return "temporarily-unavailable";
}

export async function cloudCapabilityStatus(client: SupabaseClient): Promise<CloudCapability> {
  const indexedDbReady = indexedDbIsAvailable();
  for (const resource of CLOUD_RESOURCES) {
    const { error } = await client.from(resource).select("user_id", { head: true, count: "exact" }).limit(0);
    if (error) return { state: capabilityErrorState(error), serverReady: false, indexedDbReady, failedResource: resource };
  }
  return { state: indexedDbReady ? "ready" : "local-storage-unavailable", serverReady: true, indexedDbReady };
}

/**
 * Authenticated cloud state is authoritative at bootstrap unless this account
 * has locally queued mutations. A different owner must never see the prior
 * account's in-memory or localStorage state.
 */
export function decideCloudBootstrap(ownerId: string | null, userId: string, pendingCount: number): CloudBootstrapDecision {
  if (ownerId && ownerId !== userId) return "isolate-account";
  if (pendingCount > 0) return "preserve-local";
  return "hydrate-cloud";
}

export interface CloudDataSummary {
  sessions: number;
  exerciseResults: number;
  bodyMeasurements: number;
  progressPhotosKeptLocal: number;
  invalidRecords: number;
}

export interface CloudImportReport extends CloudDataSummary {
  skippedDuplicates: number;
  warnings: string[];
  completedAt?: string;
}

export interface CloudUserStateRow {
  user_id: string;
  migration_status: "not_started" | "complete";
  cloud_schema_version: number;
  state_payload: Record<string, unknown>;
  last_successful_sync_at?: string | null;
  updated_at?: string;
}

type CloudSessionRow = {
  id: string;
  user_id: string;
  client_id: string;
  template_id: string;
  workout_date: string;
  readiness: WorkoutSession["readiness"];
  completed: boolean;
  session_payload: Record<string, unknown>;
  completed_at?: string | null;
  updated_at?: string;
};

type CloudResultRow = {
  id: string;
  user_id: string;
  session_id: string;
  client_result_id: string;
  exercise_id: string;
  legacy_exercise_id?: string | null;
  result_status: ExerciseSessionResult["status"];
  target_weight_kg: number;
  next_weight_kg: number;
  completed_at: string;
  result_payload: Record<string, unknown>;
};

type CloudMetricRow = {
  id: string;
  user_id: string;
  client_id: string;
  source: "manual_tcc";
  measured_at: string;
  local_date: string;
  timezone: string;
  weight_kg: number | null;
  waist_cm: number | null;
  neck_cm: number | null;
  chest_cm: number | null;
  thigh_cm: number | null;
  notes?: string | null;
  photo_metadata: BodyMeasurement["photoMetadata"] | null;
  visual_photos: BodyMeasurement["visualPhotos"] | null;
  updated_at?: string;
};

type CloudTombstoneRow = {
  id: string;
  user_id: string;
  entity_type: "body_measurement";
  client_entity_id: string;
  deleted_at: string;
};

function fnv1a(value: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** Deterministic UUID-shaped IDs make retries idempotent without changing existing local IDs. */
export function stableCloudId(namespace: string, identity: string) {
  const source = `${namespace}:${identity}`;
  const hex = [fnv1a(source), fnv1a(`a:${source}`), fnv1a(`b:${source}`), fnv1a(`c:${source}`)].join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function validDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function metricPhotoCount(metric: BodyMeasurement) {
  return visualPhotoCount(metric) || Number(Boolean(metric.photoFront)) + Number(Boolean(metric.photoSide)) + Number(Boolean(metric.photoBack));
}

export function summarizeLocalData(state: AppState): CloudDataSummary {
  const sessions = state.sessions.filter((session) => typeof session.id === "string" && typeof session.templateId === "string" && /^\d{4}-\d{2}-\d{2}$/.test(session.date));
  const results = sessions.flatMap((session) => session.results || []).filter((result) => typeof result.exerciseId === "string" && validDate(result.completedAt));
  const metrics = bodyCheckIns(state).filter((metric) => typeof metric.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(metric.date));
  return {
    sessions: sessions.length,
    exerciseResults: results.length,
    bodyMeasurements: metrics.length,
    progressPhotosKeptLocal: metrics.reduce((count, metric) => count + metricPhotoCount(metric), 0),
    invalidRecords: (state.sessions.length - sessions.length) + state.sessions.reduce((count, session) => count + ((session.results || []).length - (session.results || []).filter((result) => typeof result.exerciseId === "string" && validDate(result.completedAt)).length), 0) + (bodyCheckIns(state).length - metrics.length)
  };
}

export function prepareCloudImport(state: AppState, userId: string, timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC") {
  const canonicalState = migratePackage2State(state) as AppState;
  const templates = activeProgrammeTemplates(canonicalState);
  const trainingMode = programmeTrainingMode(activeProgramme(canonicalState));
  const canonicalSessions = canonicaliseSessions(canonicalState.sessions, templates);
  const summary = summarizeLocalData({ ...canonicalState, sessions: canonicalSessions });
  if (summary.invalidRecords > 0) throw new Error("Local TCC data contains invalid records. Export a backup and correct them before migration.");

  const sessionIdByClientId = new Map<string, string>();
  const sessions: CloudSessionRow[] = canonicalSessions.map((session) => {
    const id = stableCloudId("session", session.id);
    sessionIdByClientId.set(session.id, id);
    const completedAt = session.results.map((result) => result.completedAt).filter(validDate).sort().at(-1) || null;
    return { id, user_id: userId, client_id: session.id, template_id: session.templateId, workout_date: session.date, readiness: session.readiness, completed: session.completed, session_payload: {}, completed_at: completedAt };
  });
  const results: CloudResultRow[] = canonicalSessions.flatMap((session) => session.results.map((result, index) => ({
    id: stableCloudId("result", `${session.id}:${result.exerciseId}:${result.completedAt}:${index}`),
    user_id: userId,
    session_id: sessionIdByClientId.get(session.id)!,
    client_result_id: `${session.id}:${result.exerciseId}:${result.completedAt}:${index}`,
    exercise_id: result.exerciseId,
    legacy_exercise_id: result.legacyExerciseId || null,
    result_status: result.status,
    target_weight_kg: result.targetWeightKg,
    next_weight_kg: result.nextWeightKg,
    completed_at: result.completedAt,
    result_payload: { ...result }
  })));
  const checkIns = bodyCheckIns(canonicalState);
  const measurements: CloudMetricRow[] = checkIns.map((metric) => ({
    id: stableCloudId("metric", metric.id),
    user_id: userId,
    client_id: metric.id,
    source: "manual_tcc",
    measured_at: `${metric.date}T12:00:00.000Z`,
    local_date: metric.date,
    timezone,
    weight_kg: Number.isFinite(metric.bodyWeightKg) ? metric.bodyWeightKg : null,
    waist_cm: Number.isFinite(metric.waistCm) ? metric.waistCm : null,
    neck_cm: Number.isFinite(metric.neckCm) ? metric.neckCm! : null,
    chest_cm: Number.isFinite(metric.chestCm) ? metric.chestCm! : null,
    thigh_cm: Number.isFinite(metric.leftThighCm) ? metric.leftThighCm! : null,
    notes: metric.notes || null,
    photo_metadata: metric.photoMetadata || null,
    visual_photos: metric.visualPhotos || null
  }));
  const cloudState: CloudUserStateRow = {
    user_id: userId,
    migration_status: "complete",
    cloud_schema_version: CLOUD_SCHEMA_VERSION,
    state_payload: {
      schemaVersion: canonicalState.schemaVersion,
      programmes: canonicalState.programmes,
      activeProgrammeId: canonicalState.activeProgrammeId,
      settings: canonicalState.settings,
      exerciseNotes: canonicalState.exerciseNotes,
      deloadDates: canonicalState.deloadDates,
      progression: reconcileProgressionFromHistory(canonicalState.progression, canonicalSessions, templates, trainingMode),
      bodyGoal: canonicalState.bodyGoal || null,
      userProfile: canonicalState.userProfile || null,
      bodyMeasurements: checkIns.map(({ photoFront: _front, photoSide: _side, photoBack: _back, ...checkIn }) => checkIn),
      visualProgress: canonicalState.visualProgress || { baselineCheckInId: null },
      aiCoachPreferences: canonicalState.aiCoach.preferences
    }
  };
  const tombstones: CloudTombstoneRow[] = (canonicalState.tombstones || []).map((tombstone) => ({
    id: stableCloudId("tombstone", `${tombstone.entityType}:${tombstone.clientEntityId}`),
    user_id: userId,
    entity_type: tombstone.entityType,
    client_entity_id: tombstone.clientEntityId,
    deleted_at: tombstone.deletedAt
  }));
  return { sessions, results, measurements, tombstones, cloudState, report: { ...summary, skippedDuplicates: 0, warnings: summary.progressPhotosKeptLocal ? ["Progress photo files remain on this device; only their metadata is synced."] : [] } };
}

function chunks<T>(values: T[], size = 100) {
  const output: T[][] = [];
  for (let index = 0; index < values.length; index += size) output.push(values.slice(index, index + size));
  return output;
}

async function upsertBatches(client: SupabaseClient, table: string, rows: object[], conflict: string) {
  for (const batch of chunks(rows)) {
    if (!batch.length) continue;
    const { error } = await client.from(table).upsert(batch, { onConflict: conflict });
    if (error) throw error;
  }
}

export async function syncLocalState(client: SupabaseClient, userId: string, state: AppState): Promise<CloudImportReport> {
  const prepared = prepareCloudImport(state, userId);
  await upsertBatches(client, "tcc_tombstones", prepared.tombstones, "user_id,entity_type,client_entity_id");
  const [{ data: tombstones, error: tombstoneError }, { data: cloudMeasurements, error: measurementError }] = await Promise.all([
    client.from("tcc_tombstones").select("client_entity_id,deleted_at").eq("user_id", userId).eq("entity_type", "body_measurement"),
    client.from("body_measurements").select("client_id,updated_at").eq("user_id", userId)
  ]);
  if (tombstoneError || measurementError) throw tombstoneError || measurementError;
  const deletedIds = new Set((tombstones || []).map((row) => row.client_entity_id));
  const cloudUpdatedAt = new Map((cloudMeasurements || []).map((row) => [row.client_id, row.updated_at]));
  const freshMeasurements = prepared.measurements.filter((metric) => {
    if (deletedIds.has(metric.client_id)) return false;
    const cloudRevisionAtEditStart = bodyCheckIns(state).find((item) => item.id === metric.client_id)?.cloudUpdatedAt;
    const remoteUpdatedAt = cloudUpdatedAt.get(metric.client_id);
    return !remoteUpdatedAt || !cloudRevisionAtEditStart || remoteUpdatedAt === cloudRevisionAtEditStart;
  });
  await upsertBatches(client, "workout_sessions", prepared.sessions, "user_id,client_id");
  await upsertBatches(client, "exercise_results", prepared.results, "user_id,client_result_id");
  await upsertBatches(client, "body_measurements", freshMeasurements, "user_id,client_id");
  const { error } = await client.from("cloud_user_state").upsert({ ...prepared.cloudState, last_successful_sync_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw error;
  return { ...prepared.report, completedAt: new Date().toISOString() };
}

export async function cloudSchemaIsReady(client: SupabaseClient) {
  return (await cloudCapabilityStatus(client)).serverReady;
}

export async function fetchCloudState(client: SupabaseClient, userId: string) {
  const [state, sessions, results, measurements, tombstones] = await Promise.all([
    client.from("cloud_user_state").select("*").eq("user_id", userId).maybeSingle(),
    client.from("workout_sessions").select("*").eq("user_id", userId).order("workout_date"),
    client.from("exercise_results").select("*").eq("user_id", userId).order("completed_at"),
    client.from("body_measurements").select("*").eq("user_id", userId).order("measured_at"),
    client.from("tcc_tombstones").select("*").eq("user_id", userId).eq("entity_type", "body_measurement").order("deleted_at")
  ]);
  const error = state.error || sessions.error || results.error || measurements.error || tombstones.error;
  if (error) throw error;
  return { state: state.data as CloudUserStateRow | null, sessions: (sessions.data || []) as CloudSessionRow[], results: (results.data || []) as CloudResultRow[], measurements: (measurements.data || []) as CloudMetricRow[], tombstones: (tombstones.data || []) as CloudTombstoneRow[] };
}

export function hydrateCloudState(current: AppState, snapshot: Awaited<ReturnType<typeof fetchCloudState>>): AppState {
  if (!snapshot.state) return current;
  const rawPayload = snapshot.state.state_payload as Partial<AppState> & { aiCoachPreferences?: AppState["aiCoach"]["preferences"] };
  const payload = migratePackage2State(rawPayload) as Partial<AppState> & { aiCoachPreferences?: AppState["aiCoach"]["preferences"] };
  const resultsBySession = new Map<string, ExerciseSessionResult[]>();
  snapshot.results.forEach((row) => {
    const result = row.result_payload as unknown as ExerciseSessionResult;
    const existing = resultsBySession.get(row.session_id) || [];
    existing.push({ ...result, exerciseId: row.exercise_id, legacyExerciseId: row.legacy_exercise_id || result.legacyExerciseId });
    resultsBySession.set(row.session_id, existing);
  });
  const sessions: WorkoutSession[] = snapshot.sessions.map((row) => ({
    id: row.client_id,
    templateId: row.template_id,
    date: row.workout_date,
    readiness: row.readiness,
    results: resultsBySession.get(row.id) || [],
    completed: row.completed
  }));
  const cloudTombstones = snapshot.tombstones || [];
  const deletedIds = new Set(cloudTombstones.map((tombstone) => tombstone.client_entity_id));
  const cloudCheckIns: BodyMeasurement[] = snapshot.measurements.filter((row) => !deletedIds.has(row.client_id)).map((row) => ({
    id: row.client_id,
    date: row.local_date,
    updatedAt: row.updated_at,
    cloudUpdatedAt: row.updated_at,
    bodyWeightKg: row.weight_kg ?? Number.NaN,
    waistCm: row.waist_cm ?? Number.NaN,
    neckCm: row.neck_cm ?? undefined,
    chestCm: row.chest_cm ?? undefined,
    leftThighCm: row.thigh_cm ?? undefined,
    createdAt: row.updated_at || `${row.local_date}T12:00:00.000Z`,
    notes: row.notes || undefined,
    photoMetadata: row.photo_metadata || undefined,
    visualPhotos: row.visual_photos || undefined
  }));
  const payloadCheckIns = normalizeBodyCheckIns(payload.bodyMeasurements, rawPayload.metrics);
  const bodyMeasurements = normalizeBodyCheckIns(
    [...payloadCheckIns, ...cloudCheckIns].filter((checkIn) => !deletedIds.has(checkIn.id)),
    []
  );
  const hasProgrammePayload = Array.isArray(rawPayload.programmes) || Array.isArray(rawPayload.templates);
  const programmes = hasProgrammePayload ? payload.programmes || current.programmes : current.programmes;
  const activeProgrammeId = hasProgrammePayload ? payload.activeProgrammeId || current.activeProgrammeId : current.activeProgrammeId;
  const templates = activeProgrammeTemplates({ programmes, activeProgrammeId });
  const trainingMode = programmeTrainingMode(activeProgramme({ programmes, activeProgrammeId }));
  const canonicalSessions = canonicaliseSessions(sessions, templates);
  const { templates: _legacyTemplates, ...canonicalCurrent } = current;
  return {
    ...canonicalCurrent,
    programmes,
    activeProgrammeId,
    sessions: canonicalSessions,
    metrics: [],
    bodyMeasurements,
    visualProgress: payload.visualProgress || current.visualProgress || { baselineCheckInId: null },
    bodyGoal: payload.bodyGoal || current.bodyGoal,
    tombstones: cloudTombstones.map((tombstone): TccTombstone => ({ id: tombstone.id, entityType: tombstone.entity_type, clientEntityId: tombstone.client_entity_id, deletedAt: tombstone.deleted_at })),
    settings: payload.settings || current.settings,
    userProfile: payload.userProfile ?? current.userProfile,
    exerciseNotes: payload.exerciseNotes || {},
    deloadDates: payload.deloadDates || [],
    progression: reconcileProgressionFromHistory(payload.progression, canonicalSessions, templates, trainingMode),
    aiCoach: { ...current.aiCoach, preferences: payload.aiCoachPreferences || current.aiCoach.preferences }
  };
}

export type CloudMutationType = "session" | "exercise-result" | "body-measurement" | "cloud-state" | "tombstone";

export interface QueuedCloudMutation {
  id: string;
  userId: string;
  entityType: CloudMutationType;
  entityId: string;
  operation: "upsert" | "delete";
  createdAt: string;
  retryCount: number;
  nextRetryAt: string;
  schemaVersion: number;
  lastError?: string;
}

export interface CloudSyncTelemetry {
  state: "synced" | "syncing" | "pending" | "offline" | "error" | "attention";
  pendingCount: number;
  failedCount: number;
  lastSuccessfulSyncAt?: string;
  lastCloudRefreshAt?: string;
  lastError?: string;
  retryAt?: string;
}

const queueLocks = new Set<string>();

function syncDiagnostic(stage: string, entry: QueuedCloudMutation) {
  if (typeof window === "undefined" || window.localStorage.getItem("tcc-sync-debug") !== "1") return;
  console.info("[TCC sync]", {
    stage,
    mutationType: entry.entityType,
    mutationId: entry.id.slice(0, 8),
    entityId: stableCloudId("diagnostic", entry.entityId).slice(0, 8),
    retryCount: entry.retryCount
  });
}

function retryDelayMs(retryCount: number) {
  const capped = Math.min(6, retryCount);
  const base = Math.min(5 * 60_000, 1_000 * 2 ** capped);
  return base + Math.round(base * (0.1 + Math.random() * 0.2));
}

function isRetryable(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return !/violates|invalid|foreign key|permission|rls/i.test(message);
}

function openQueue() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(CLOUD_QUEUE_DATABASE, 2);
    request.onupgradeneeded = () => {
      const store = request.result.objectStoreNames.contains(CLOUD_QUEUE_STORE)
        ? request.transaction!.objectStore(CLOUD_QUEUE_STORE)
        : request.result.createObjectStore(CLOUD_QUEUE_STORE, { keyPath: "id" });
      if (!store.indexNames.contains("userId")) store.createIndex("userId", "userId", { unique: false });
      if (!store.indexNames.contains("userEntity")) store.createIndex("userEntity", ["userId", "entityType", "entityId"], { unique: false });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function queueEntries(userId: string): Promise<QueuedCloudMutation[]> {
  if (typeof indexedDB === "undefined") return [];
  const database = await openQueue();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(CLOUD_QUEUE_STORE, "readonly");
    const request = transaction.objectStore(CLOUD_QUEUE_STORE).index("userId").getAll(userId);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result as QueuedCloudMutation[]);
  });
}

async function putQueueEntry(entry: QueuedCloudMutation) {
  if (typeof indexedDB === "undefined") return;
  const database = await openQueue();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(CLOUD_QUEUE_STORE, "readwrite");
    transaction.objectStore(CLOUD_QUEUE_STORE).put(entry);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

async function deleteQueueEntries(ids: string[]) {
  if (typeof indexedDB === "undefined" || !ids.length) return;
  const database = await openQueue();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(CLOUD_QUEUE_STORE, "readwrite");
    ids.forEach((id) => transaction.objectStore(CLOUD_QUEUE_STORE).delete(id));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function enqueueCloudMutation(
  userId: string,
  input: Partial<Pick<QueuedCloudMutation, "entityType" | "entityId" | "operation">> = {}
): Promise<QueuedCloudMutation> {
  const entityType = input.entityType || "cloud-state";
  const entityId = input.entityId || "current";
  const operation = input.operation || "upsert";
  const existing = (await queueEntries(userId)).find((item) => item.entityType === entityType && item.entityId === entityId);
  const mutation: QueuedCloudMutation = existing || {
    id: crypto.randomUUID(),
    userId,
    entityType,
    entityId,
    operation,
    createdAt: new Date().toISOString(),
    retryCount: 0,
    nextRetryAt: new Date().toISOString(),
    schemaVersion: CLOUD_SCHEMA_VERSION
  };
  await putQueueEntry({ ...mutation, operation, lastError: undefined, nextRetryAt: new Date().toISOString() });
  return mutation;
}

export async function cloudQueueTelemetry(userId: string): Promise<Pick<CloudSyncTelemetry, "pendingCount" | "failedCount" | "retryAt">> {
  const entries = await queueEntries(userId);
  const retryAt = entries.filter((entry) => entry.retryCount > 0).map((entry) => entry.nextRetryAt).sort()[0];
  return { pendingCount: entries.length, failedCount: entries.filter((entry) => Boolean(entry.lastError)).length, retryAt };
}

/** Manual recovery makes retained validation/network errors eligible for one deliberate retry. */
export async function retryCloudMutations(userId: string) {
  const now = new Date().toISOString();
  await Promise.all((await queueEntries(userId)).map((entry) => putQueueEntry({ ...entry, nextRetryAt: now, lastError: undefined })));
}

/** A queued mutation is a delivery request for the current locally persisted canonical state, not a duplicate data payload. */
export async function processCloudQueue(client: SupabaseClient, userId: string, state: AppState): Promise<{ processed: number; report?: CloudImportReport; telemetry: Pick<CloudSyncTelemetry, "pendingCount" | "failedCount" | "retryAt"> }> {
  if (queueLocks.has(userId)) return { processed: 0, telemetry: await cloudQueueTelemetry(userId) };
  if (typeof navigator !== "undefined" && !navigator.onLine) return { processed: 0, telemetry: await cloudQueueTelemetry(userId) };
  queueLocks.add(userId);
  try {
    const due = (await queueEntries(userId)).filter((entry) => new Date(entry.nextRetryAt).getTime() <= Date.now());
    if (!due.length) return { processed: 0, telemetry: await cloudQueueTelemetry(userId) };
    try {
      due.forEach((entry) => syncDiagnostic("processing", entry));
      const report = await syncLocalState(client, userId, state);
      await deleteQueueEntries(due.map((entry) => entry.id));
      due.forEach((entry) => syncDiagnostic("acknowledged", entry));
      return { processed: due.length, report, telemetry: await cloudQueueTelemetry(userId) };
    } catch (error) {
      const retryable = isRetryable(error);
      const message = error instanceof Error ? error.message.slice(0, 160) : "Sync request failed.";
      await Promise.all(due.map((entry) => putQueueEntry({
        ...entry,
        retryCount: entry.retryCount + 1,
        nextRetryAt: retryable ? new Date(Date.now() + retryDelayMs(entry.retryCount)).toISOString() : new Date("9999-12-31T00:00:00.000Z").toISOString(),
        lastError: message
      })));
      due.forEach((entry) => syncDiagnostic(retryable ? "retry-scheduled" : "permanent-failure", entry));
      throw error;
    }
  } finally {
    queueLocks.delete(userId);
  }
}

export async function clearCloudMutations(userId: string) {
  const entries = await queueEntries(userId);
  await deleteQueueEntries(entries.map((entry) => entry.id));
}
