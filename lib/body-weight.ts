import type { AppState, BodyMeasurement, InitialAssessment } from "@/lib/types";

export type BodyWeightObservation = { id: string; date: string; measuredAt: string; weightKg: number; source: "manual-check-in" | "initial-assessment" | "google-health"; sourceLabel?: string | null };

function finite(value: unknown): value is number { return typeof value === "number" && Number.isFinite(value) && value > 0; }
function validDate(value: unknown): value is string { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T12:00:00Z`)); }

export function mergeBodyWeightObservations(state: Pick<AppState, "bodyMeasurements" | "initialAssessment">, google: BodyWeightObservation[] = []): BodyWeightObservation[] {
  const manual = (state.bodyMeasurements || []).flatMap((record: BodyMeasurement) => finite(record.bodyWeightKg) && validDate(record.date) ? [{ id: record.id, date: record.date, measuredAt: record.updatedAt || record.createdAt, source: "manual-check-in" as const, weightKg: record.bodyWeightKg }] : []);
  const baseline = state.initialAssessment && finite(state.initialAssessment.bodyWeightKg) ? [{ id: state.initialAssessment.id, date: state.initialAssessment.createdAt.slice(0, 10), measuredAt: state.initialAssessment.createdAt, source: "initial-assessment" as const, weightKg: state.initialAssessment.bodyWeightKg }] : [];
  const all = [...baseline, ...manual, ...google.filter((item) => finite(item.weightKg) && validDate(item.date))];
  const result: BodyWeightObservation[] = [];
  for (const item of all.sort((a, b) => a.measuredAt.localeCompare(b.measuredAt) || a.id.localeCompare(b.id))) {
    const duplicate = result.find((existing) => existing.date === item.date && Math.abs(Date.parse(existing.measuredAt) - Date.parse(item.measuredAt)) <= 15 * 60_000 && Math.abs(existing.weightKg - item.weightKg) <= 0.01);
    if (!duplicate) result.push(item);
    else if (item.source === "manual-check-in" && duplicate.source === "google-health") Object.assign(duplicate, item);
  }
  return result;
}

export function dailyBodyWeight(observations: BodyWeightObservation[]) {
  const byDate = new Map<string, BodyWeightObservation>();
  for (const observation of observations) byDate.set(observation.date, observation);
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}
