import type { AppState, BodyMeasurement, BodyMetric } from "@/lib/types";
import { normalizeVisualComparison, normalizeVisualPhotos } from "@/lib/visual-progress";

function validDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(new Date(`${value}T12:00:00`).getTime());
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function stableLegacyId(metric: Partial<BodyMetric>, index: number) {
  if (typeof metric.id === "string" && metric.id.trim()) return metric.id;
  const source = `${metric.date || "unknown"}:${index}`;
  let hash = 2166136261;
  for (let character = 0; character < source.length; character += 1) hash = Math.imul(hash ^ source.charCodeAt(character), 16777619);
  return `legacy-check-in-${(hash >>> 0).toString(16)}`;
}

/** Converts a legacy metric without discarding valid data because an optional value is malformed. */
export function legacyMetricToCheckIn(metric: Partial<BodyMetric>, index = 0): BodyMeasurement | undefined {
  if (!validDate(metric.date) || !finite(metric.weightKg) || !finite(metric.waistCm)) return undefined;
  const createdAt = metric.updatedAt || `${metric.date}T12:00:00.000Z`;
  return {
    id: stableLegacyId(metric, index),
    date: metric.date,
    bodyWeightKg: metric.weightKg,
    waistCm: metric.waistCm,
    neckCm: finite(metric.neckCm) ? metric.neckCm : undefined,
    chestCm: finite(metric.chestCm) ? metric.chestCm : undefined,
    // Legacy TCC had one thigh value, retained as a left-thigh value rather than guessed as both sides.
    leftThighCm: finite(metric.thighCm) ? metric.thighCm : undefined,
    notes: typeof metric.notes === "string" && metric.notes ? metric.notes : undefined,
    photoFront: metric.photoFront,
    photoSide: metric.photoSide,
    photoBack: metric.photoBack,
    photoMetadata: metric.photoMetadata,
    visualPhotos: normalizeVisualPhotos((metric as Partial<BodyMeasurement>).visualPhotos, stableLegacyId(metric, index), metric.date),
    createdAt,
    updatedAt: metric.updatedAt,
    cloudUpdatedAt: metric.cloudUpdatedAt
  };
}

export function validBodyCheckIn(value: unknown): value is BodyMeasurement {
  if (!value || typeof value !== "object") return false;
  const checkIn = value as Partial<BodyMeasurement>;
  return typeof checkIn.id === "string" && Boolean(checkIn.id) && validDate(checkIn.date) && finite(checkIn.bodyWeightKg) && finite(checkIn.waistCm);
}

function mergeCheckIns(existing: BodyMeasurement, incoming: BodyMeasurement): BodyMeasurement {
  const incomingIsNewer = (incoming.updatedAt || incoming.createdAt) >= (existing.updatedAt || existing.createdAt);
  const preferred = incomingIsNewer ? incoming : existing;
  const other = incomingIsNewer ? existing : incoming;
  const merged: BodyMeasurement = {
    ...other,
    ...preferred,
    id: existing.id,
    createdAt: existing.createdAt || incoming.createdAt,
    neckCm: preferred.neckCm ?? other.neckCm,
    chestCm: preferred.chestCm ?? other.chestCm,
    hipCm: preferred.hipCm ?? other.hipCm,
    leftUpperArmCm: preferred.leftUpperArmCm ?? other.leftUpperArmCm,
    rightUpperArmCm: preferred.rightUpperArmCm ?? other.rightUpperArmCm,
    leftThighCm: preferred.leftThighCm ?? other.leftThighCm,
    rightThighCm: preferred.rightThighCm ?? other.rightThighCm,
    bodyFatPct: preferred.bodyFatPct ?? other.bodyFatPct,
    notes: preferred.notes ?? other.notes,
    photoFront: preferred.photoFront ?? other.photoFront,
    photoSide: preferred.photoSide ?? other.photoSide,
    photoBack: preferred.photoBack ?? other.photoBack,
    photoMetadata: { ...other.photoMetadata, ...preferred.photoMetadata },
    visualPhotos: preferred.visualPhotos || other.visualPhotos,
    visualComparison: preferred.visualComparison || other.visualComparison
  };
  return merged;
}

/**
 * Merges only stable-ID matches. Same-day records with different identities are
 * intentionally preserved because date alone is not reliable enough to discard data.
 */
export function normalizeBodyCheckIns(measurements: unknown, legacyMetrics: unknown): BodyMeasurement[] {
  const byId = new Map<string, BodyMeasurement>();
  const add = (candidate: unknown) => {
    if (!validBodyCheckIn(candidate)) return;
    const checkIn = candidate as BodyMeasurement;
    const existing = byId.get(checkIn.id);
    byId.set(checkIn.id, existing ? mergeCheckIns(existing, checkIn) : {
      ...checkIn,
      photoMetadata: checkIn.photoMetadata ? { ...checkIn.photoMetadata } : undefined,
      visualPhotos: normalizeVisualPhotos(checkIn.visualPhotos, checkIn.id, checkIn.date),
      visualComparison: normalizeVisualComparison(checkIn.visualComparison)
    });
  };
  if (Array.isArray(measurements)) measurements.forEach(add);
  if (Array.isArray(legacyMetrics)) legacyMetrics.forEach((metric, index) => add(legacyMetricToCheckIn(metric as Partial<BodyMetric>, index)));
  return Array.from(byId.values()).sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id));
}

export function bodyCheckIns(state: Pick<AppState, "bodyMeasurements" | "metrics">): BodyMeasurement[] {
  return normalizeBodyCheckIns(state.bodyMeasurements, state.metrics);
}

/** Canonical-only read path for screens that must never consider legacy migration input. */
export function canonicalBodyCheckIns(state: Pick<AppState, "bodyMeasurements">): BodyMeasurement[] {
  return normalizeBodyCheckIns(state.bodyMeasurements, []);
}

/** Removes one canonical check-in locally and records the tombstone Cloud Sync uses to prevent resurrection. */
export function removeBodyCheckIn(state: AppState, checkInId: string, deletedAt: string, tombstoneId: string): AppState {
  return {
    ...state,
    metrics: [],
    bodyMeasurements: (state.bodyMeasurements || []).filter((checkIn) => checkIn.id !== checkInId),
    tombstones: [
      ...(state.tombstones || []).filter((tombstone) => tombstone.clientEntityId !== checkInId),
      { id: tombstoneId, entityType: "body_measurement", clientEntityId: checkInId, deletedAt }
    ],
    visualProgress: state.visualProgress?.baselineCheckInId === checkInId ? { baselineCheckInId: null } : state.visualProgress
  };
}

/** Compatibility adapter for legacy visual helpers while reads move to canonical check-ins. */
export function checkInAsLegacyMetric(checkIn: BodyMeasurement): BodyMetric {
  return {
    id: checkIn.id,
    date: checkIn.date,
    updatedAt: checkIn.updatedAt,
    cloudUpdatedAt: checkIn.cloudUpdatedAt,
    weightKg: checkIn.bodyWeightKg,
    waistCm: checkIn.waistCm,
    neckCm: checkIn.neckCm,
    chestCm: checkIn.chestCm,
    thighCm: checkIn.leftThighCm ?? checkIn.rightThighCm,
    notes: checkIn.notes,
    photoFront: checkIn.photoFront,
    photoSide: checkIn.photoSide,
    photoBack: checkIn.photoBack,
    photoMetadata: checkIn.photoMetadata
  };
}

export function checkInsAsLegacyMetrics(checkIns: BodyMeasurement[]): BodyMetric[] {
  return checkIns.map(checkInAsLegacyMetric);
}

export function bodyTrendValues(checkIns: BodyMeasurement[], trend: "weight" | "waist" | "bodyFat") {
  return [...checkIns]
    .sort((left, right) => left.date.localeCompare(right.date))
    .map((checkIn) => ({ date: checkIn.date, value: trend === "weight" ? checkIn.bodyWeightKg : trend === "waist" ? checkIn.waistCm : checkIn.bodyFatPct }))
    .filter((point): point is { date: string; value: number } => finite(point.value));
}
