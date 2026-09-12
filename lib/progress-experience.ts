import { bodyMetricTimeline } from "@/lib/body-timeline";
import { localDateKey, parseLocalDate, resolvedProgrammeStartDate } from "@/lib/date-context";
import { buildStrengthDashboardData, strengthActionabilityForExercise, strengthAnalyticsExercises, strengthStatusForExercise, type StrengthActionability } from "@/lib/strength-progress";
import { effectiveOccurrencesForRange, type EffectiveWorkoutOccurrence } from "@/lib/workout-reschedule";
import type { AppState, WorkoutTemplate } from "@/lib/types";

export type BodyTrendMetric = "weight" | "waist" | "bodyFat";
export type BodyMetricDelta = { current?: number; previous?: number; delta?: number; date?: string };

/** Latest and immediately preceding valid value for a canonical body metric. */
export function bodyMetricDelta(state: Pick<AppState, "bodyMeasurements">, metric: BodyTrendMetric): BodyMetricDelta {
  const points = bodyMetricTimeline(state, metric);
  const current = points.at(-1);
  const previous = points.at(-2);
  return { current: current?.value, previous: previous?.value, delta: current && previous ? Number((current.value - previous.value).toFixed(1)) : undefined, date: current?.date };
}

export function formatMetricDelta(delta: number | undefined, unit: string): string {
  if (delta === undefined) return "No previous measurement";
  if (delta === 0) return "No change";
  return `${delta > 0 ? "Up" : "Down"} ${Math.abs(delta)} ${unit}`;
}

export type StrengthOverview = {
  improving: number;
  holding: number;
  attention: number;
  strongestImprovement?: { name: string; changeKg: number };
  attentionExample?: { name: string; actionability: StrengthActionability };
  plannedDeloadExample?: { name: string; actionability: StrengthActionability };
  comparableExercises: number;
};

export function strengthOverview(state: AppState, templates: WorkoutTemplate[], today: string): StrengthOverview {
  const summary: StrengthOverview = { improving: 0, holding: 0, attention: 0, comparableExercises: 0 };
  strengthAnalyticsExercises(state.programmes, state.sessions, templates).forEach((exercise) => {
    const data = buildStrengthDashboardData(state.sessions, templates, exercise.id);
    const latest = data.successfulHistory.at(-1);
    const previous = data.successfulHistory.at(-2);
    if (!latest || !previous) return;
    summary.comparableExercises += 1;
    const changeKg = Number((latest.completedWeightKg - previous.completedWeightKg).toFixed(2));
    const status = strengthStatusForExercise(exercise.canonicalExercise, state.progression[exercise.id], today);
    const actionability = strengthActionabilityForExercise(data, state.progression[exercise.id], today, exercise.trainingMode);
    if (status === "Deload") {
      summary.holding += 1;
      if (!summary.plannedDeloadExample) summary.plannedDeloadExample = { name: exercise.name, actionability };
    } else if (changeKg > 0) {
      summary.improving += 1;
      if (!summary.strongestImprovement || changeKg > summary.strongestImprovement.changeKg) summary.strongestImprovement = { name: exercise.name, changeKg };
    } else if (changeKg < 0 || status === "Recovery" || status === "Plateau Watch") {
      summary.attention += 1;
      if (!summary.attentionExample) summary.attentionExample = { name: exercise.name, actionability };
    } else {
      summary.holding += 1;
    }
  });
  return summary;
}

export type ConsistencyWeek = { start: string; end: string; completedRequired: number; scheduledRequired: number; optionalCompleted: number; percentage?: number; status: "Complete" | "In Progress" | "Partial" | "Missed" };
export type ConsistencyOverview = { current?: ConsistencyWeek; recentCompletedWeeks: ConsistencyWeek[]; fourWeekPercentage?: number; weeks: ConsistencyWeek[]; hasActiveProgramme: boolean; hasStarted: boolean; programmeStartDate?: string };

function mondayFor(date: Date): Date {
  const result = new Date(date);
  result.setHours(12, 0, 0, 0);
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function isScheduledOccurrence(item: EffectiveWorkoutOccurrence): item is Extract<EffectiveWorkoutOccurrence, { kind: "authored" | "moved-in" }> {
  return item.kind === "authored" || item.kind === "moved-in";
}

function weekConsistency(state: AppState, start: string, today: string, programmeStartDate: string): ConsistencyWeek {
  const end = localDateKey(addDays(parseLocalDate(start), 6));
  const dueEnd = end > today ? today : end;
  const occurrences = dueEnd < programmeStartDate ? [] : effectiveOccurrencesForRange(state, start, end)
    .filter((item): item is Extract<EffectiveWorkoutOccurrence, { kind: "authored" | "moved-in" }> => isScheduledOccurrence(item))
    .filter((item) => item.date >= programmeStartDate && item.date <= dueEnd);
  const scheduledRequired = occurrences.filter((item) => !item.optional).length;
  const completedRequired = occurrences.filter((item) => !item.optional && item.completed).length;
  const optionalCompleted = occurrences.filter((item) => item.optional && item.completed).length;
  const percentage = scheduledRequired ? Math.round((completedRequired / scheduledRequired) * 100) : undefined;
  const status = end >= today
    ? "In Progress"
    : completedRequired >= scheduledRequired
      ? "Complete"
      : completedRequired === 0
        ? "Missed"
        : "Partial";
  return { start, end, completedRequired, scheduledRequired, optionalCompleted, percentage, status };
}

/** Consistency uses only an explicitly selected active programme; rest days never create scheduled work. */
export function programmeConsistencyOverview(state: AppState, todayDate = new Date()): ConsistencyOverview {
  const programme = state.programmes.find((item) => item.id === state.activeProgrammeId && !item.archived);
  if (!programme) return { hasActiveProgramme: false, hasStarted: false, recentCompletedWeeks: [], weeks: [] };
  const today = localDateKey(todayDate);
  const programmeStartDate = resolvedProgrammeStartDate(programme);
  const hasStarted = today >= programmeStartDate;
  const currentMonday = mondayFor(todayDate);
  const weeks = Array.from({ length: 8 }, (_, index) => localDateKey(addDays(currentMonday, -7 * index)))
    .filter((start) => localDateKey(addDays(parseLocalDate(start), 6)) >= programmeStartDate)
    .map((start) => weekConsistency(state, start, today, programmeStartDate));
  const completedWeeks = weeks.filter((week) => week.end < today && week.scheduledRequired > 0).slice(0, 4);
  const scheduled = completedWeeks.reduce((total, week) => total + week.scheduledRequired, 0);
  const completed = completedWeeks.reduce((total, week) => total + week.completedRequired, 0);
  return { hasActiveProgramme: true, hasStarted, programmeStartDate, current: hasStarted ? weeks[0] : undefined, recentCompletedWeeks: completedWeeks, fourWeekPercentage: scheduled ? Math.round((completed / scheduled) * 100) : undefined, weeks };
}
