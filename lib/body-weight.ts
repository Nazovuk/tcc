import type { AppState, BodyMeasurement, InitialAssessment } from "@/lib/types";

export type BodyWeightObservation = { id: string; date: string; measuredAt: string; weightKg: number; source: "manual-check-in" | "initial-assessment" | "google-health"; sourceLabel?: string | null };

function finite(value: unknown): value is number { return typeof value === "number" && Number.isFinite(value) && value > 0; }
function validDate(value: unknown): value is string { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T12:00:00Z`)); }

function isSyntheticInitialAssessmentRecord(record: BodyMeasurement, assessment?: InitialAssessment): boolean {
  if (!assessment) return false;
  const source = (record as BodyMeasurement & { source?: unknown }).source;
  return record.id === assessment.id || source === "initial-assessment";
}

export function initialAssessmentNeedsDateConfirmation(state: Pick<AppState, "bodyMeasurements" | "initialAssessment">): boolean {
  const assessment = state.initialAssessment;
  if (!assessment || assessment.measurementDate || assessment.measurementDateNeedsConfirmation) return Boolean(assessment?.measurementDateNeedsConfirmation);
  const createdDate = typeof assessment.createdAt === "string" ? assessment.createdAt.slice(0, 10) : "";
  return validDate(createdDate) && (state.bodyMeasurements || []).some((record) => validDate(record.date) && record.date < createdDate);
}

export function initialAssessmentObservation(state: Pick<AppState, "bodyMeasurements" | "initialAssessment">): BodyWeightObservation | undefined {
  const assessment = state.initialAssessment;
  if (!assessment || !finite(assessment.bodyWeightKg) || initialAssessmentNeedsDateConfirmation(state)) return undefined;
  const date = validDate(assessment.measurementDate) ? assessment.measurementDate : typeof assessment.createdAt === "string" ? assessment.createdAt.slice(0, 10) : "";
  if (!validDate(date)) return undefined;
  const measuredAt = typeof assessment.assessmentCompletedAt === "string" ? assessment.assessmentCompletedAt : assessment.createdAt;
  return { id: assessment.id, date, measuredAt, source: "initial-assessment", weightKg: assessment.bodyWeightKg };
}

export function mergeBodyWeightObservations(state: Pick<AppState, "bodyMeasurements" | "initialAssessment">, google: BodyWeightObservation[] = []): BodyWeightObservation[] {
  const manual = (state.bodyMeasurements || []).flatMap((record: BodyMeasurement) => finite(record.bodyWeightKg) && validDate(record.date) && !isSyntheticInitialAssessmentRecord(record, state.initialAssessment) ? [{ id: record.id, date: record.date, measuredAt: record.updatedAt || record.createdAt, source: "manual-check-in" as const, weightKg: record.bodyWeightKg }] : []);
  const baseline = initialAssessmentObservation(state);
  const all = [...(baseline ? [baseline] : []), ...manual, ...google.filter((item) => finite(item.weightKg) && validDate(item.date))];
  const result: BodyWeightObservation[] = [];
  for (const item of all.sort((a, b) => a.date.localeCompare(b.date) || a.measuredAt.localeCompare(b.measuredAt) || a.id.localeCompare(b.id))) {
    const duplicate = result.find((existing) => existing.date === item.date && Math.abs(Date.parse(existing.measuredAt) - Date.parse(item.measuredAt)) <= 15 * 60_000 && Math.abs(existing.weightKg - item.weightKg) <= 0.01);
    if (!duplicate) result.push(item);
    else if (item.source === "manual-check-in" && duplicate.source === "google-health") Object.assign(duplicate, item);
  }
  return result;
}

/** Returns the latest valid physical observation, never using entry or sync time to move it forward. */
export function latestBodyWeightObservation(
  state: Pick<AppState, "bodyMeasurements" | "initialAssessment">,
  google: BodyWeightObservation[] = [],
  throughDate?: string
): BodyWeightObservation | undefined {
  const observations = mergeBodyWeightObservations(state, google);
  return observations.filter((item) => !throughDate || item.date <= throughDate).at(-1);
}

export function dailyBodyWeight(observations: BodyWeightObservation[]) {
  const byDate = new Map<string, BodyWeightObservation>();
  for (const observation of observations) byDate.set(observation.date, observation);
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}
