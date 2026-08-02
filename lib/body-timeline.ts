import { canonicalBodyCheckIns } from "@/lib/body-checkins";
import {
  dailyBodyWeight,
  initialAssessmentObservation,
  mergeBodyWeightObservations,
  type BodyWeightObservation
} from "@/lib/body-weight";
import type { AppState, BodyMeasurement } from "@/lib/types";

export type CanonicalBodyMetric =
  | "weight"
  | "waist"
  | "bodyFat"
  | "neck"
  | "chest"
  | "hip"
  | "leftUpperArm"
  | "rightUpperArm"
  | "leftThigh"
  | "rightThigh";

export type BodyMetricTimelinePoint = { id: string; date: string; value: number; source: "check-in" };

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function bodyMeasurementMetricValue(record: BodyMeasurement, metric: CanonicalBodyMetric): number | undefined {
  const value = metric === "weight" ? record.bodyWeightKg
    : metric === "waist" ? record.waistCm
    : metric === "bodyFat" ? record.bodyFatPct
    : metric === "neck" ? record.neckCm
    : metric === "chest" ? record.chestCm
    : metric === "hip" ? record.hipCm
    : metric === "leftUpperArm" ? record.leftUpperArmCm
    : metric === "rightUpperArm" ? record.rightUpperArmCm
    : metric === "leftThigh" ? record.leftThighCm
    : record.rightThighCm;
  return finite(value) ? value : undefined;
}

/** Canonical check-in-only metric timeline. Legacy metrics remain migration input, never a trend source. */
export function bodyMetricTimeline(
  state: Pick<AppState, "bodyMeasurements">,
  metric: CanonicalBodyMetric
): BodyMetricTimelinePoint[] {
  return canonicalBodyCheckIns(state)
    .flatMap((record) => {
      const value = bodyMeasurementMetricValue(record, metric);
      return value === undefined ? [] : [{ id: record.id, date: record.date, value, source: "check-in" as const }];
    })
    .sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id));
}

export type UnifiedWeightTimeline = {
  observations: BodyWeightObservation[];
  daily: BodyWeightObservation[];
  latest?: BodyWeightObservation;
  initialAssessment?: BodyWeightObservation;
};

/**
 * The single source for current weight consumers. Ordering always follows the
 * physical observation date, with source-aware same-sample deduplication.
 */
export function unifiedWeightTimeline(
  state: Pick<AppState, "bodyMeasurements" | "initialAssessment">,
  google: BodyWeightObservation[] = [],
  throughDate?: string
): UnifiedWeightTimeline {
  const observations = mergeBodyWeightObservations(state, google)
    .filter((item) => !throughDate || item.date <= throughDate);
  const daily = dailyBodyWeight(observations);
  return {
    observations,
    daily,
    latest: observations.at(-1),
    initialAssessment: initialAssessmentObservation(state)
  };
}
