import type { SupabaseClient } from "@supabase/supabase-js";
import { reconcileAllProgrammeProgression } from "@/lib/history-continuity";
import { bodyCheckIns, normalizeBodyCheckIns } from "@/lib/body-checkins";
import { migratePackage2State } from "@/lib/state-migration";
import { normaliseWorkoutReschedules } from "@/lib/workout-reschedule";
import { createClientId } from "@/lib/client-id";
import { compactProgressionUndoMetadata, serialisePersistedAppState } from "@/lib/app-state-persistence";
import type { AppState, BodyMeasurement, ExerciseSessionResult, TccTombstone, WorkoutSession, WorkoutTemplate } from "@/lib/types";
import { visualPhotoCount } from "@/lib/visual-progress";

export type CloudDataStatus = "local-only" | "signed-in-unsynced" | "migration-in-progress" | "synced" | "offline-cached" | "sync-error" | "conflict";
export const CLOUD_SCHEMA_VERSION = 2;
export const CLOUD_QUEUE_DATABASE = "tcc-cloud-sync-v1";
const CLOUD_QUEUE_STORE = "mutations";

/**
 * `cloud_user_state` holds only mutable, non-history state. These narrow
 * domains are the unit of optimistic concurrency; completed history and
 * check-ins retain their own stable server identities.
 */
export type CloudStateDomain =
  | "schema"
  | "programme"
  | "progression"
  | "exercise-notes"
  | "deload-dates"
  | "body-goal"
  | "user-profile"
  | "initial-assessment"
  | "equipment-profiles"
  | "visual-progress"
  | "ai-coach-preferences"
  | "schedule"
  | `settings:${string}`;
export type CloudStateRevisions = Record<string, number>;
export type CloudStatePatch = Record<string, unknown>;
export type CloudStateDomainFingerprints = Record<string, string>;
export type CloudMutationFingerprints = {
  stateDomains: CloudStateDomainFingerprints;
  workoutHistory: string;
  bodyMeasurements: string;
  tombstones: string;
};
export type CloudMutationChanges = {
  stateDomains: string[];
  workoutHistory: boolean;
  bodyMeasurements: boolean;
  tombstones: boolean;
};

export type CloudConflict = {
  category: "cloud-state" | "body-measurement" | "tombstone";
  domain: string;
  staleRevision?: number;
  winningRevision?: number;
  resolution: "server-wins" | "tombstone-wins";
};

export type CloudStateSyncIntent = {
  domains: string[];
  expectedRevisions: CloudStateRevisions;
};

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
  if (value?.code === "42P01" || value?.code === "42703" || value?.code === "PGRST205") return "server-schema-unavailable";
  return "temporarily-unavailable";
}

export async function cloudCapabilityStatus(client: SupabaseClient): Promise<CloudCapability> {
  const indexedDbReady = indexedDbIsAvailable();
  for (const resource of CLOUD_RESOURCES) {
    const { error } = await client.from(resource).select("user_id", { head: true, count: "exact" }).limit(0);
    if (error) return { state: capabilityErrorState(error), serverReady: false, indexedDbReady, failedResource: resource };
  }
  const { error } = await client.from("cloud_user_state").select("user_id,state_domain_revisions", { head: true, count: "exact" }).limit(0);
  if (error) return { state: capabilityErrorState(error), serverReady: false, indexedDbReady, failedResource: "cloud_state_domain_revisions" };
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
  conflicts: CloudConflict[];
  stateRevisions?: CloudStateRevisions;
  appliedStateDomains?: string[];
}

export interface CloudUserStateRow {
  user_id: string;
  migration_status: "not_started" | "complete";
  cloud_schema_version: number;
  state_payload: Record<string, unknown>;
  state_domain_revisions?: CloudStateRevisions;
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
  measurement_payload?: Partial<BodyMeasurement> | null;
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

function jsonValueEquals(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function revision(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function normaliseCloudStateRevisions(value: unknown): CloudStateRevisions {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => revision(item) > 0)
      .map(([key, item]) => [key, revision(item)])
  );
}

export function cloudStateRevisions(row: CloudUserStateRow | null | undefined): CloudStateRevisions {
  return normaliseCloudStateRevisions(row?.state_domain_revisions);
}

export function fullCloudMigrationIsAllowed(row: Pick<CloudUserStateRow, "migration_status"> | null | undefined) {
  return row?.migration_status !== "complete";
}

function cloudStatePayload(state: AppState) {
  const canonicalState = compactProgressionUndoMetadata(migratePackage2State(state) as AppState);
  const history = reconcileAllProgrammeProgression(canonicalState.progression, canonicalState.sessions, canonicalState.programmes);
  return {
    schemaVersion: canonicalState.schemaVersion,
    programmes: canonicalState.programmes,
    activeProgrammeId: canonicalState.activeProgrammeId || null,
    settings: canonicalState.settings,
    exerciseNotes: canonicalState.exerciseNotes,
    deloadDates: canonicalState.deloadDates,
    progression: history.progression,
    bodyGoal: canonicalState.bodyGoal || null,
    userProfile: canonicalState.userProfile || null,
    initialAssessment: canonicalState.initialAssessment || null,
    equipmentProfiles: canonicalState.equipmentProfiles || [],
    visualProgress: canonicalState.visualProgress || { baselineCheckInId: null },
    aiCoachPreferences: canonicalState.aiCoach.preferences,
    workoutReschedules: normaliseWorkoutReschedules(canonicalState.workoutReschedules)
  };
}

/**
 * The one canonical ownership map for mutable cloud state. Patch generation
 * and browser-side mutation detection must both derive from this shape.
 */
function cloudStateDomainValues(state: AppState, includeEmptyDomains = false): CloudStatePatch {
  const payload = cloudStatePayload(state);
  const domains: CloudStatePatch = {
    schema: payload.schemaVersion,
    programme: { programmes: payload.programmes, activeProgrammeId: payload.activeProgrammeId },
    progression: payload.progression,
    "exercise-notes": payload.exerciseNotes,
    "deload-dates": payload.deloadDates,
    "body-goal": payload.bodyGoal,
    "user-profile": payload.userProfile,
    "visual-progress": payload.visualProgress,
    "ai-coach-preferences": payload.aiCoachPreferences,
    schedule: payload.workoutReschedules
  };

  if (payload.initialAssessment || includeEmptyDomains) domains["initial-assessment"] = payload.initialAssessment;
  if (payload.equipmentProfiles.length || includeEmptyDomains) domains["equipment-profiles"] = payload.equipmentProfiles;

  for (const key of Object.keys(payload.settings).sort()) {
    const value = (payload.settings as unknown as Record<string, unknown>)[key];
    if (typeof value !== "undefined") domains[`settings:${key}`] = value;
  }
  return domains;
}

export function cloudStateDomainFingerprints(state: AppState): CloudStateDomainFingerprints {
  return Object.fromEntries(
    Object.entries(cloudStateDomainValues(state, true)).map(([domain, value]) => [domain, JSON.stringify(value)])
  );
}

export function cloudStateDomainChanges(previous: CloudStateDomainFingerprints, next: CloudStateDomainFingerprints): string[] {
  return Array.from(new Set([...Object.keys(previous), ...Object.keys(next)])).filter((domain) => previous[domain] !== next[domain]);
}

/**
 * Cloud history, check-ins and tombstones are delivered through their own
 * tables. They trigger delivery, while mutable cloud state remains scoped by
 * the canonical domain ownership map above.
 */
export function cloudMutationFingerprints(state: AppState): CloudMutationFingerprints {
  const bodyMeasurements = bodyCheckIns(state).map(({ photoFront: _front, photoSide: _side, photoBack: _back, ...checkIn }) => checkIn);
  const compactedSessions = compactProgressionUndoMetadata(state).sessions;
  return {
    stateDomains: cloudStateDomainFingerprints(state),
    workoutHistory: JSON.stringify(compactedSessions),
    bodyMeasurements: JSON.stringify(bodyMeasurements),
    tombstones: JSON.stringify(state.tombstones || [])
  };
}

export function cloudMutationChanges(previous: CloudMutationFingerprints, next: CloudMutationFingerprints): CloudMutationChanges {
  return {
    stateDomains: cloudStateDomainChanges(previous.stateDomains, next.stateDomains),
    workoutHistory: previous.workoutHistory !== next.workoutHistory,
    bodyMeasurements: previous.bodyMeasurements !== next.bodyMeasurements,
    tombstones: previous.tombstones !== next.tombstones
  };
}

/**
 * Generates only semantically bounded patches. Programme configuration remains
 * one domain because an active-programme reference cannot be merged separately
 * from its programme set. Settings are intentionally field-scoped.
 */
export function createCloudStatePatch(previous: AppState | undefined, next: AppState, includeEmptyDomains = false): CloudStatePatch {
  const before = previous ? cloudStateDomainValues(previous, true) : undefined;
  const after = cloudStateDomainValues(next, includeEmptyDomains || Boolean(previous));
  const patch: CloudStatePatch = {};
  const assignWhenChanged = (domain: string, beforeValue: unknown, afterValue: unknown) => {
    if (!before || !jsonValueEquals(beforeValue, afterValue)) patch[domain] = cloneJson(afterValue);
  };
  for (const [domain, afterValue] of Object.entries(after)) assignWhenChanged(domain, before?.[domain], afterValue);
  return patch;
}

export function createCloudStateSyncIntent(previous: AppState | undefined, next: AppState, revisions: CloudStateRevisions): CloudStateSyncIntent {
  const patch = createCloudStatePatch(previous, next);
  const domains = Object.keys(patch);
  return {
    domains,
    expectedRevisions: Object.fromEntries(domains.map((domain) => [domain, revisions[domain] || 0]))
  };
}

/**
 * Older cloud rows can predate independently owned state domains. Preserve an
 * explicit null/empty value, but deliver meaningful established local state
 * once when the server key is genuinely absent.
 */
export function createCloudStateBackfillIntent(
  localState: AppState,
  cloudState: CloudUserStateRow | null | undefined,
  pendingDomains: Iterable<string> = []
): CloudStateSyncIntent {
  if (!cloudState?.state_payload) return { domains: [], expectedRevisions: {} };
  const payload = cloudState.state_payload;
  const pending = new Set(pendingDomains);
  const domains: CloudStateDomain[] = [];
  const hasAssessment = Boolean(localState.initialAssessment)
    && typeof localState.initialAssessment === "object"
    && !Array.isArray(localState.initialAssessment);

  if (!Object.hasOwn(payload, "initialAssessment") && hasAssessment && !pending.has("initial-assessment")) {
    domains.push("initial-assessment");
  }
  if (!Object.hasOwn(payload, "equipmentProfiles") && Array.isArray(localState.equipmentProfiles) && localState.equipmentProfiles.length > 0 && !pending.has("equipment-profiles")) {
    domains.push("equipment-profiles");
  }
  if (!Object.hasOwn(payload, "workoutReschedules") && Array.isArray(localState.workoutReschedules) && localState.workoutReschedules.length > 0 && !pending.has("schedule")) {
    domains.push("schedule");
  }

  const revisions = cloudStateRevisions(cloudState);
  return {
    domains,
    expectedRevisions: Object.fromEntries(domains.map((domain) => [domain, revisions[domain] || 0]))
  };
}

function applyPatchDomain(payload: Record<string, unknown>, domain: string, value: unknown) {
  const next = cloneJson(payload);
  if (domain === "programme") {
    const programme = value as { programmes?: unknown; activeProgrammeId?: unknown };
    next.programmes = programme.programmes || [];
    next.activeProgrammeId = programme.activeProgrammeId || null;
  } else if (domain.startsWith("settings:")) {
    const key = domain.slice("settings:".length);
    next.settings = { ...(next.settings as Record<string, unknown> || {}), [key]: cloneJson(value) };
  } else if (domain === "schema") {
    next.schemaVersion = value;
  } else if (domain === "progression") {
    next.progression = cloneJson(value);
  } else if (domain === "exercise-notes") {
    next.exerciseNotes = cloneJson(value);
  } else if (domain === "deload-dates") {
    next.deloadDates = cloneJson(value);
  } else if (domain === "body-goal") {
    next.bodyGoal = cloneJson(value);
  } else if (domain === "user-profile") {
    next.userProfile = cloneJson(value);
  } else if (domain === "initial-assessment") {
    next.initialAssessment = cloneJson(value);
  } else if (domain === "equipment-profiles") {
    next.equipmentProfiles = cloneJson(value);
  } else if (domain === "visual-progress") {
    next.visualProgress = cloneJson(value);
  } else if (domain === "ai-coach-preferences") {
    next.aiCoachPreferences = cloneJson(value);
  } else if (domain === "schedule") {
    next.workoutReschedules = normaliseWorkoutReschedules(value);
  }
  return next;
}

/** Mirrors the server compare-and-set policy for deterministic two-client tests. */
export function resolveCloudStatePatch(
  currentPayload: Record<string, unknown>,
  currentRevisions: CloudStateRevisions,
  patch: CloudStatePatch,
  expectedRevisions: CloudStateRevisions
) {
  let payload = cloneJson(currentPayload);
  const revisions = { ...normaliseCloudStateRevisions(currentRevisions) };
  const appliedDomains: string[] = [];
  const conflicts: CloudConflict[] = [];
  for (const [domain, value] of Object.entries(patch)) {
    const currentRevision = revisions[domain] || 0;
    const expectedRevision = expectedRevisions[domain] || 0;
    if (currentRevision !== expectedRevision) {
      conflicts.push({ category: "cloud-state", domain, staleRevision: expectedRevision, winningRevision: currentRevision, resolution: "server-wins" });
      continue;
    }
    payload = applyPatchDomain(payload, domain, value);
    revisions[domain] = currentRevision + 1;
    appliedDomains.push(domain);
  }
  return { payload, revisions, appliedDomains, conflicts };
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
  const reconciledSessions = reconcileAllProgrammeProgression(canonicalState.progression, canonicalState.sessions, canonicalState.programmes).sessions;
  const canonicalSessions = compactProgressionUndoMetadata({ ...canonicalState, sessions: reconciledSessions }).sessions;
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
    visual_photos: metric.visualPhotos || null,
    measurement_payload: (() => {
      const { photoFront: _front, photoSide: _side, photoBack: _back, cloudUpdatedAt: _cloudUpdatedAt, ...payload } = metric;
      return payload;
    })()
  }));
  const cloudState: CloudUserStateRow = {
    user_id: userId,
    migration_status: "complete",
    cloud_schema_version: CLOUD_SCHEMA_VERSION,
    state_payload: cloudStatePayload(canonicalState)
  };
  const tombstones: CloudTombstoneRow[] = (canonicalState.tombstones || []).map((tombstone) => ({
    id: stableCloudId("tombstone", `${tombstone.entityType}:${tombstone.clientEntityId}`),
    user_id: userId,
    entity_type: tombstone.entityType,
    client_entity_id: tombstone.clientEntityId,
    deleted_at: tombstone.deletedAt
  }));
  return { sessions, results, measurements, tombstones, cloudState, report: { ...summary, skippedDuplicates: 0, warnings: summary.progressPhotosKeptLocal ? ["Progress photo files remain on this device; only their metadata is synced."] : [], conflicts: [] } };
}

function chunks<T>(values: T[], size = 100) {
  const output: T[][] = [];
  for (let index = 0; index < values.length; index += size) output.push(values.slice(index, index + size));
  return output;
}

async function upsertBatches(client: SupabaseClient, table: string, rows: object[], conflict: string, ignoreDuplicates = false) {
  for (const batch of chunks(rows)) {
    if (!batch.length) continue;
    const { error } = await client.from(table).upsert(batch, { onConflict: conflict, ...(ignoreDuplicates ? { ignoreDuplicates: true } : {}) });
    if (error) throw error;
  }
}

type CloudStatePatchResponse = {
  applied_domains?: string[];
  conflict_domains?: string[];
  state_domain_revisions?: CloudStateRevisions;
};

function cloudConflictDiagnostic(conflict: CloudConflict) {
  if (typeof window === "undefined") return;
  console.info("[TCC cloud conflict]", {
    category: conflict.category,
    conflictDetected: true,
    staleRevision: conflict.staleRevision,
    winningRevision: conflict.winningRevision,
    resolution: conflict.resolution
  });
}

export function bodyMeasurementSyncDecision({
  tombstoned,
  remoteUpdatedAt,
  localCloudUpdatedAt
}: {
  tombstoned: boolean;
  remoteUpdatedAt?: string;
  localCloudUpdatedAt?: string;
}): "upsert" | "server-wins" | "tombstone-wins" {
  if (tombstoned) return "tombstone-wins";
  if (!remoteUpdatedAt) return "upsert";
  return localCloudUpdatedAt && localCloudUpdatedAt === remoteUpdatedAt ? "upsert" : "server-wins";
}

export async function syncLocalState(client: SupabaseClient, userId: string, state: AppState, intent?: CloudStateSyncIntent): Promise<CloudImportReport> {
  const prepared = prepareCloudImport(state, userId);
  const { data: currentCloudState, error: cloudStateReadError } = await client
    .from("cloud_user_state")
    .select("state_domain_revisions,migration_status")
    .eq("user_id", userId)
    .maybeSingle();
  if (cloudStateReadError) throw cloudStateReadError;
  if (!intent && !fullCloudMigrationIsAllowed(currentCloudState as CloudUserStateRow | null)) {
    throw new Error("Cloud state is already initialised; a full local migration was not applied.");
  }

  const fullPatch = createCloudStatePatch(undefined, state, Boolean(intent));
  const stateIntent = intent || {
    domains: Object.keys(fullPatch),
    expectedRevisions: cloudStateRevisions(currentCloudState as CloudUserStateRow | null)
  };
  const statePatch = Object.fromEntries(
    stateIntent.domains.filter((domain) => Object.hasOwn(fullPatch, domain)).map((domain) => [domain, fullPatch[domain]])
  );
  const conflicts: CloudConflict[] = [];

  await upsertBatches(client, "tcc_tombstones", prepared.tombstones, "user_id,entity_type,client_entity_id");
  const [{ data: tombstones, error: tombstoneError }, { data: cloudMeasurements, error: measurementError }] = await Promise.all([
    client.from("tcc_tombstones").select("client_entity_id,deleted_at").eq("user_id", userId).eq("entity_type", "body_measurement"),
    client.from("body_measurements").select("client_id,updated_at").eq("user_id", userId)
  ]);
  if (tombstoneError || measurementError) throw tombstoneError || measurementError;
  const deletedIds = new Set((tombstones || []).map((row) => row.client_entity_id));
  const cloudUpdatedAt = new Map((cloudMeasurements || []).map((row) => [row.client_id, row.updated_at]));
  const freshMeasurements = prepared.measurements.filter((metric) => {
    const cloudRevisionAtEditStart = bodyCheckIns(state).find((item) => item.id === metric.client_id)?.cloudUpdatedAt;
    const decision = bodyMeasurementSyncDecision({
      tombstoned: deletedIds.has(metric.client_id),
      remoteUpdatedAt: cloudUpdatedAt.get(metric.client_id),
      localCloudUpdatedAt: cloudRevisionAtEditStart
    });
    if (decision === "tombstone-wins") {
      conflicts.push({ category: "tombstone", domain: "body-measurement", resolution: "tombstone-wins" });
      return false;
    }
    if (decision === "upsert") return true;
    conflicts.push({ category: "body-measurement", domain: "body-measurement", resolution: "server-wins" });
    return false;
  });
  // Completed workout history is append-only: stale clients may add records but never rewrite one.
  const { error: historyError } = await client.rpc("append_cloud_workout_history", {
    p_sessions: prepared.sessions,
    p_results: prepared.results
  });
  if (historyError) throw historyError;
  await upsertBatches(client, "body_measurements", freshMeasurements, "user_id,client_id");
  let stateRevisions = cloudStateRevisions(currentCloudState as CloudUserStateRow | null);
  let appliedStateDomains: string[] = [];
  if (Object.keys(statePatch).length) {
    const { data, error } = await client.rpc("apply_cloud_state_patch", {
      p_patch: statePatch,
      p_expected_revisions: stateIntent.expectedRevisions,
      p_last_successful_sync_at: new Date().toISOString()
    });
    if (error) throw error;
    const outcome = (Array.isArray(data) ? data[0] : data) as CloudStatePatchResponse | null;
    if (!outcome) throw new Error("Cloud state patch did not return a revision outcome.");
    stateRevisions = normaliseCloudStateRevisions(outcome.state_domain_revisions);
    appliedStateDomains = outcome.applied_domains || [];
    for (const domain of outcome.conflict_domains || []) {
      conflicts.push({
        category: "cloud-state",
        domain,
        staleRevision: stateIntent.expectedRevisions[domain] || 0,
        winningRevision: stateRevisions[domain] || 0,
        resolution: "server-wins"
      });
    }
  }
  conflicts.forEach(cloudConflictDiagnostic);
  return { ...prepared.report, conflicts, stateRevisions, appliedStateDomains, completedAt: new Date().toISOString() };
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
  const payloadCheckIns = normalizeBodyCheckIns(payload.bodyMeasurements, rawPayload.metrics);
  const payloadCheckInsById = new Map(payloadCheckIns.map((checkIn) => [checkIn.id, checkIn]));
  const cloudCheckInIds = new Set(snapshot.measurements.map((row) => row.client_id));
  const cloudCheckIns: BodyMeasurement[] = snapshot.measurements.filter((row) => !deletedIds.has(row.client_id)).map((row) => {
    const legacyPayload = payloadCheckInsById.get(row.client_id);
    const rowPayload: Partial<BodyMeasurement> = row.measurement_payload && typeof row.measurement_payload === "object" ? row.measurement_payload : {};
    return {
      ...legacyPayload,
      ...rowPayload,
      id: row.client_id,
      date: row.local_date,
      updatedAt: row.updated_at,
      cloudUpdatedAt: row.updated_at,
      bodyWeightKg: row.weight_kg ?? Number.NaN,
      waistCm: row.waist_cm ?? Number.NaN,
      neckCm: row.neck_cm ?? rowPayload.neckCm ?? legacyPayload?.neckCm,
      chestCm: row.chest_cm ?? rowPayload.chestCm ?? legacyPayload?.chestCm,
      leftThighCm: row.thigh_cm ?? rowPayload.leftThighCm ?? legacyPayload?.leftThighCm,
      createdAt: rowPayload.createdAt || legacyPayload?.createdAt || row.updated_at || `${row.local_date}T12:00:00.000Z`,
      notes: row.notes ?? rowPayload.notes ?? legacyPayload?.notes,
      photoMetadata: row.photo_metadata ?? rowPayload.photoMetadata ?? legacyPayload?.photoMetadata,
      visualPhotos: row.visual_photos ?? rowPayload.visualPhotos ?? legacyPayload?.visualPhotos
    };
  });
  const bodyMeasurements = normalizeBodyCheckIns(
    [...payloadCheckIns.filter((checkIn) => !cloudCheckInIds.has(checkIn.id)), ...cloudCheckIns].filter((checkIn) => !deletedIds.has(checkIn.id)),
    []
  );
  const hasProgrammePayload = Array.isArray(rawPayload.programmes) || Array.isArray(rawPayload.templates);
  const hasInitialAssessmentPayload = Object.hasOwn(rawPayload, "initialAssessment");
  const hasEquipmentProfilesPayload = Object.hasOwn(rawPayload, "equipmentProfiles");
  const hasSchedulePayload = Object.hasOwn(rawPayload, "workoutReschedules");
  const programmes = hasProgrammePayload ? payload.programmes || current.programmes : current.programmes;
  const activeProgrammeId = hasProgrammePayload ? payload.activeProgrammeId : current.activeProgrammeId;
  const history = reconcileAllProgrammeProgression(payload.progression, sessions, programmes);
  const canonicalSessions = history.sessions;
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
    settings: { ...current.settings, ...(payload.settings || {}) },
    userProfile: payload.userProfile ?? current.userProfile,
    initialAssessment: hasInitialAssessmentPayload ? payload.initialAssessment || undefined : current.initialAssessment,
    equipmentProfiles: hasEquipmentProfilesPayload ? payload.equipmentProfiles || [] : current.equipmentProfiles,
    workoutReschedules: hasSchedulePayload ? normaliseWorkoutReschedules(payload.workoutReschedules) : normaliseWorkoutReschedules(current.workoutReschedules),
    exerciseNotes: payload.exerciseNotes || {},
    deloadDates: payload.deloadDates || [],
    progression: history.progression,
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
  /** First observed server revisions for the mutable domains in this local batch. */
  stateDomains?: string[];
  expectedRevisions?: CloudStateRevisions;
  /** Compact canonical state needed to recover a local mutation after reload. */
  stateSnapshot?: string;
  /** Browser context that last authored the queued snapshot. */
  snapshotWriter?: string;
  lastError?: string;
}

export const LEGACY_UNSCOPED_QUEUE_ERROR = "Legacy cloud changes need a backup and cloud refresh before they can be safely synchronised.";

export function isObsoleteLegacyCloudStateMutation(entry: QueuedCloudMutation) {
  return entry.entityType === "cloud-state"
    && entry.entityId === "current"
    && entry.operation === "upsert"
    && !Object.hasOwn(entry, "stateDomains")
    && !Object.hasOwn(entry, "expectedRevisions")
    && entry.retryCount === 2
    && entry.lastError === LEGACY_UNSCOPED_QUEUE_ERROR
    && new Date(entry.nextRetryAt).getUTCFullYear() === 9999;
}

export function obsoleteLegacyCloudStateMutations(entries: QueuedCloudMutation[]) {
  return entries.filter(isObsoleteLegacyCloudStateMutation);
}

export function serializeLegacyCloudMutationBackup(entry: QueuedCloudMutation) {
  return `${JSON.stringify(entry, null, 2)}\n`;
}

export interface CloudSyncTelemetry {
  state: "synced" | "syncing" | "pending" | "offline" | "error" | "attention";
  pendingCount: number;
  failedCount: number;
  lastSuccessfulSyncAt?: string;
  lastCloudRefreshAt?: string;
  lastError?: string;
  retryAt?: string;
  conflictCount?: number;
  lastConflictResolution?: "server-wins" | "tombstone-wins";
}

const queueLocks = new Set<string>();
let snapshotWriter: string | undefined;

function syncDiagnostic(stage: string, entry: QueuedCloudMutation) {
  let debug = false;
  try { debug = typeof window !== "undefined" && window.localStorage.getItem("tcc-sync-debug") === "1"; } catch { return; }
  if (!debug) return;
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

export function isRetryableCloudSyncError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return !/violates|invalid|foreign key|permission|rls|legacy cloud changes need/i.test(message);
}

function openQueue() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(CLOUD_QUEUE_DATABASE, 3);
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

export async function cloudPendingStateDomains(userId: string): Promise<string[]> {
  const entries = (await queueEntries(userId)).filter((entry) => entry.entityType === "cloud-state");
  if (entries.some((entry) => !entry.stateDomains || !entry.expectedRevisions)) {
    return ["initial-assessment", "equipment-profiles"];
  }
  return Array.from(new Set(
    entries
      .flatMap((entry) => entry.stateDomains || [])
  ));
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

export async function inspectObsoleteLegacyCloudStateMutation(userId: string) {
  const entries = await queueEntries(userId);
  const matches = obsoleteLegacyCloudStateMutations(entries);
  return { entries, matches };
}

export async function retireObsoleteLegacyCloudStateMutationFromEntries(
  entries: QueuedCloudMutation[],
  markerId: string,
  backup: (entry: QueuedCloudMutation) => Promise<void>,
  remove: (id: string) => Promise<void>
) {
  const matches = obsoleteLegacyCloudStateMutations(entries);
  if (matches.length !== 1) throw new Error(`Expected one obsolete legacy cloud marker; found ${matches.length}.`);
  const marker = matches[0];
  if (marker.id !== markerId) throw new Error("The obsolete legacy cloud marker identity changed.");
  await backup(JSON.parse(JSON.stringify(marker)) as QueuedCloudMutation);
  await remove(marker.id);
  return marker;
}

export async function retireObsoleteLegacyCloudStateMutation(
  userId: string,
  markerId: string,
  backup: (entry: QueuedCloudMutation) => Promise<void>
) {
  const before = await queueEntries(userId);
  const marker = await retireObsoleteLegacyCloudStateMutationFromEntries(
    before,
    markerId,
    backup,
    async (id) => deleteQueueEntries([id])
  );

  const after = await queueEntries(userId);
  if (after.some((entry) => entry.id === marker.id)) throw new Error("The obsolete legacy cloud marker was not removed.");
  const expectedRemainingIds = before.filter((entry) => entry.id !== marker.id).map((entry) => entry.id).sort();
  const remainingIds = after.map((entry) => entry.id).sort();
  if (JSON.stringify(remainingIds) !== JSON.stringify(expectedRemainingIds)) {
    throw new Error("Cloud queue contents changed outside the obsolete marker.");
  }
  return { marker, remainingCount: after.length };
}

// Read and write in the same IndexedDB transaction so two tabs cannot replace
// one another's queue changes between separate read and write operations.
async function editQueue<T>(userId: string, edit: (store: IDBObjectStore, entries: QueuedCloudMutation[]) => T): Promise<T> {
  if (typeof indexedDB === "undefined") throw new Error("IndexedDB is unavailable; the local cloud mutation is not durably queued.");
  const database = await openQueue();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(CLOUD_QUEUE_STORE, "readwrite");
      const store = transaction.objectStore(CLOUD_QUEUE_STORE);
      const request = store.index("userId").getAll(userId);
      let result: T;
      request.onsuccess = () => { result = edit(store, request.result as QueuedCloudMutation[]); };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export function reconcileDeliveredQueueEntry(current: QueuedCloudMutation, sent: QueuedCloudMutation, report: CloudImportReport, expected: CloudStateRevisions): QueuedCloudMutation | undefined {
  if (jsonValueEquals(current, sent)) return undefined;
  // A different tab may have edited a stale programme. Keep its conflict check.
  if (!sent.snapshotWriter || current.snapshotWriter !== sent.snapshotWriter) return current;
  const revisions = { ...current.expectedRevisions };
  for (const domain of current.stateDomains || []) {
    const previous = expected[domain];
    if (previous !== undefined
      && revisions[domain] === previous
      && report.appliedStateDomains?.includes(domain)
      && report.stateRevisions?.[domain] === previous + 1) {
      revisions[domain] = previous + 1;
    }
  }
  return { ...current, ...(current.expectedRevisions ? { expectedRevisions: revisions } : {}) };
}

export async function enqueueCloudMutation(
  userId: string,
  input: Partial<Pick<QueuedCloudMutation, "entityType" | "entityId" | "operation" | "stateDomains" | "expectedRevisions" | "stateSnapshot">> = {}
): Promise<QueuedCloudMutation> {
  const entityType = input.entityType || "cloud-state";
  const entityId = input.entityId || "current";
  const operation = input.operation || "upsert";
  return editQueue(userId, (store, entries) => {
    const existing = entries.find((item) => item.entityType === entityType && item.entityId === entityId);
    const mutation: QueuedCloudMutation = existing || {
      id: createClientId(),
      userId,
      entityType,
      entityId,
      operation,
      createdAt: new Date().toISOString(),
      retryCount: 0,
      nextRetryAt: new Date().toISOString(),
      schemaVersion: CLOUD_SCHEMA_VERSION
    };
    const hasStateIntent = Object.hasOwn(mutation, "stateDomains") || Object.hasOwn(input, "stateDomains");
    const stateDomains = Array.from(new Set([...(mutation.stateDomains || []), ...(input.stateDomains || [])]));
    const expectedRevisions = { ...(mutation.expectedRevisions || {}) };
    for (const domain of input.stateDomains || []) {
      if (!Object.hasOwn(expectedRevisions, domain)) expectedRevisions[domain] = input.expectedRevisions?.[domain] || 0;
    }
    const nextMutation = {
      ...mutation,
      operation,
      ...(hasStateIntent ? { stateDomains, expectedRevisions } : {}),
      ...(input.stateSnapshot !== undefined ? { stateSnapshot: input.stateSnapshot, snapshotWriter: snapshotWriter ??= createClientId() } : {}),
      lastError: undefined,
      nextRetryAt: new Date().toISOString()
    };
    store.put(nextMutation);
    return nextMutation;
  });
}

export async function recoverQueuedStateSnapshot(userId: string): Promise<AppState | undefined> {
  const entry = (await queueEntries(userId))
    .filter((item) => item.entityType === "cloud-state" && typeof item.stateSnapshot === "string")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!entry?.stateSnapshot) return undefined;
  try {
    return migratePackage2State(JSON.parse(entry.stateSnapshot) as Partial<AppState>) as AppState;
  } catch {
    return undefined;
  }
}

export async function cloudQueueTelemetry(userId: string): Promise<Pick<CloudSyncTelemetry, "pendingCount" | "failedCount" | "retryAt">> {
  const entries = await queueEntries(userId);
  const retryAt = entries.filter((entry) => entry.retryCount > 0).map((entry) => entry.nextRetryAt).sort()[0];
  return { pendingCount: entries.length, failedCount: entries.filter((entry) => Boolean(entry.lastError)).length, retryAt };
}

/** Manual recovery makes retained validation/network errors eligible for one deliberate retry. */
export async function retryCloudMutations(userId: string) {
  const now = new Date().toISOString();
  await editQueue(userId, (store, entries) => {
    for (const entry of entries) store.put({ ...entry, nextRetryAt: now, lastError: undefined });
  });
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
      const stateMutations = due.filter((entry) => entry.entityType === "cloud-state");
      if (stateMutations.some((entry) => !entry.stateDomains || !entry.expectedRevisions)) {
        throw new Error(LEGACY_UNSCOPED_QUEUE_ERROR);
      }
      const domains = Array.from(new Set(stateMutations.flatMap((entry) => entry.stateDomains || [])));
      const expectedRevisions: CloudStateRevisions = {};
      for (const entry of stateMutations) {
        for (const domain of entry.stateDomains || []) {
          if (!Object.hasOwn(expectedRevisions, domain)) expectedRevisions[domain] = entry.expectedRevisions?.[domain] || 0;
        }
      }
      const snapshotEntry = stateMutations.findLast((entry) => typeof entry.stateSnapshot === "string");
      const syncState = snapshotEntry?.stateSnapshot
        ? migratePackage2State(JSON.parse(snapshotEntry.stateSnapshot) as Partial<AppState>) as AppState
        : state;
      const report = await syncLocalState(client, userId, syncState, { domains, expectedRevisions });
      await editQueue(userId, (store, entries) => {
        for (const sent of due) {
          const current = entries.find((entry) => entry.id === sent.id);
          if (!current) continue;
          const remaining = reconcileDeliveredQueueEntry(current, sent, report, expectedRevisions);
          if (remaining) store.put(remaining);
          else store.delete(sent.id);
        }
      });
      due.forEach((entry) => syncDiagnostic("acknowledged", entry));
      return { processed: due.length, report, telemetry: await cloudQueueTelemetry(userId) };
    } catch (error) {
      const retryable = isRetryableCloudSyncError(error);
      const message = error instanceof Error ? error.message.slice(0, 160) : "Sync request failed.";
      await editQueue(userId, (store, entries) => {
        for (const entry of due) {
          const current = entries.find((item) => item.id === entry.id);
          if (!current || !jsonValueEquals(current, entry)) continue;
          store.put({
            ...entry,
            retryCount: entry.retryCount + 1,
            nextRetryAt: retryable ? new Date(Date.now() + retryDelayMs(entry.retryCount)).toISOString() : new Date("9999-12-31T00:00:00.000Z").toISOString(),
            lastError: message
          });
        }
      });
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
