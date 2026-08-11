import { canonicalExerciseId, canonicaliseSessions } from "@/lib/history-continuity";
import { attemptedWorkingWeight, completedWorkingWeight, isAutomaticDeloadActive, isStrengthTrackable } from "@/lib/training";
import { AppState, Exercise, ExerciseProgressionState, ExerciseSessionResult, Programme, TrainingMode, WorkoutTemplate } from "@/lib/types";

export type StrengthStatus = "Progressing" | "Holding" | "Recovery" | "Deload" | "Plateau Watch";

export type StrengthHistoryEntry = {
  date: string;
  completedAt: string;
  result: ExerciseSessionResult;
  attemptedWeightKg: number;
  completedWeightKg: number;
  isSuccessful: boolean;
};

export type StrengthDashboardData = {
  history: StrengthHistoryEntry[];
  successfulHistory: StrengthHistoryEntry[];
  currentWorkingLoadKg?: number;
  startingWorkingLoadKg?: number;
  highestSuccessfulLoadKg?: number;
  firstSuccessfulWorkout?: StrengthHistoryEntry;
  lastSuccessfulWorkout?: StrengthHistoryEntry;
  latestWorkout?: StrengthHistoryEntry;
  totalImprovementKg?: number;
  totalImprovementPercent?: number;
  totalDone: number;
  totalFail: number;
  successRate?: number;
};

function normalizedExerciseName(name: string | undefined): string {
  return (name || "").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

/** Active programme exercises, deduplicated by canonical ID before using a safe name fallback. */
export function activeProgrammeExercises(templates: WorkoutTemplate[]): Exercise[] {
  const seen = new Set<string>();
  const unique: Exercise[] = [];
  for (const exercise of templates.flatMap((template) => template.exercises)) {
    // A zero-load placeholder is not a valid strength metric, even if an old record exists.
    if (!isStrengthTrackable(exercise)) continue;
    const key = exercise.id?.trim() ? `id:${exercise.id}` : `name:${normalizedExerciseName(exercise.name)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(exercise);
  }
  return unique.sort((a, b) => normalizedExerciseName(a.name).localeCompare(normalizedExerciseName(b.name)));
}

export type StrengthSelectorExercise = { exercise: Exercise; label: string; searchText: string };

export function strengthSelectorExercises(templates: WorkoutTemplate[]): StrengthSelectorExercise[] {
  const eligible = activeProgrammeExercises(templates);
  const counts = new Map<string, number>();
  eligible.forEach((exercise) => { const key = normalizedExerciseName(exercise.name); counts.set(key, (counts.get(key) || 0) + 1); });
  return eligible.map((exercise) => {
    const repeated = (counts.get(normalizedExerciseName(exercise.name)) || 0) > 1;
    const context = exercise.maximumWeightKg !== undefined
      ? `Max ${exercise.maximumWeightKg} kg`
      : exercise.progressionRule.incrementKg > 0
        ? "Load progression"
        : "Quality progression";
    const label = repeated ? `${exercise.name} · ${context}` : exercise.name;
    return { exercise, label, searchText: `${exercise.name} ${label}`.toLocaleLowerCase() };
  });
}

export type StrengthAnalyticsExercise = {
  id: string;
  name: string;
  canonicalExercise?: Exercise;
  contextLabels: string[];
  historicalOnly: boolean;
  trainingMode?: TrainingMode;
};

/**
 * Historical Strength uses every canonical programme, including archived ones,
 * plus stable result identities that outlived their authored programme.
 */
export function strengthAnalyticsExercises(
  programmes: Array<Pick<Programme, "id" | "name" | "templates" | "trainingMode">>,
  sessions: AppState["sessions"],
  fallbackTemplates: WorkoutTemplate[] = []
): StrengthAnalyticsExercise[] {
  const templates = programmes.length ? programmes.flatMap((programme) => programme.templates) : fallbackTemplates;
  const authoredExercises = templates.flatMap((template) => template.exercises);
  const catalogue = new Map<string, StrengthAnalyticsExercise>();
  const ambiguousIds = new Set<string>();

  if (programmes.length) {
    programmes.forEach((programme) => programme.templates.forEach((template) => template.exercises.forEach((exercise) => {
      if (!exercise.id?.trim() || !isStrengthTrackable(exercise)) return;
      if (ambiguousIds.has(exercise.id)) return;
      const existing = catalogue.get(exercise.id);
      if (existing) {
        catalogue.delete(exercise.id);
        ambiguousIds.add(exercise.id);
        return;
      }
      catalogue.set(exercise.id, { id: exercise.id, name: exercise.name, canonicalExercise: exercise, contextLabels: [`${programme.name} · ${template.title}`], historicalOnly: false, trainingMode: programme.trainingMode === "manual" ? "manual" : "progressive" });
    })));
  } else {
    activeProgrammeExercises(templates).forEach((exercise) => {
      catalogue.set(exercise.id, { id: exercise.id, name: exercise.name, canonicalExercise: exercise, contextLabels: [], historicalOnly: false, trainingMode: "progressive" });
    });
  }

  canonicaliseSessions(sessions, templates).forEach((session) => session.results.forEach((result) => {
    const canonicalId = canonicalExerciseId(result.exerciseId, result.exerciseName, authoredExercises);
    const exerciseId = canonicalId || result.exerciseId?.trim();
    const exerciseName = result.exerciseName?.trim();
    if (!exerciseId || !exerciseName || ambiguousIds.has(exerciseId) || catalogue.has(exerciseId)) return;
    if (attemptedWorkingWeight(result) <= 0 && completedWorkingWeight(result) <= 0) return;
    catalogue.set(exerciseId, { id: exerciseId, name: exerciseName, contextLabels: [], historicalOnly: true });
  }));

  return Array.from(catalogue.values()).sort((a, b) => normalizedExerciseName(a.name).localeCompare(normalizedExerciseName(b.name)) || a.id.localeCompare(b.id));
}

export type StrengthAnalyticsSelectorExercise = { exercise: StrengthAnalyticsExercise; label: string; searchText: string };

export function strengthAnalyticsSelectorExercises(exercises: StrengthAnalyticsExercise[]): StrengthAnalyticsSelectorExercise[] {
  const nameCounts = new Map<string, number>();
  exercises.forEach((exercise) => {
    const key = normalizedExerciseName(exercise.name);
    nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
  });
  const baseLabels = exercises.map((exercise) => {
    const repeated = (nameCounts.get(normalizedExerciseName(exercise.name)) || 0) > 1;
    const context = exercise.historicalOnly ? "Historical" : exercise.contextLabels.join(", ");
    return repeated ? `${exercise.name} · ${context || exercise.id}` : exercise.name;
  });
  const labelCounts = new Map<string, number>();
  baseLabels.forEach((label) => labelCounts.set(label, (labelCounts.get(label) || 0) + 1));
  return exercises.map((exercise, index) => {
    const baseLabel = baseLabels[index];
    const label = (labelCounts.get(baseLabel) || 0) > 1 ? `${baseLabel} · ${exercise.id}` : baseLabel;
    return { exercise, label, searchText: `${exercise.name} ${label}`.toLocaleLowerCase() };
  });
}

function isSuccessfulResult(result: ExerciseSessionResult): boolean {
  return result.status === "done" || result.status === "tooEasy";
}

function entryWins(candidate: StrengthHistoryEntry, current: StrengthHistoryEntry): boolean {
  if (candidate.isSuccessful !== current.isSuccessful) return candidate.isSuccessful;
  return candidate.completedAt > current.completedAt;
}

/**
 * Produces one canonical entry per exercise and programme date. This protects
 * progress reporting from duplicate imports while leaving stored history intact.
 */
export function strengthHistoryForExercise(
  sessions: AppState["sessions"],
  templates: WorkoutTemplate[],
  exerciseId: string
): StrengthHistoryEntry[] {
  const exercises = templates.flatMap((template) => template.exercises);
  const bySessionDate = new Map<string, StrengthHistoryEntry>();

  for (const session of canonicaliseSessions(sessions, templates)) {
    for (const result of session.results) {
      const resolvedId = canonicalExerciseId(result.exerciseId, result.exerciseName, exercises) || result.exerciseId?.trim();
      if (resolvedId !== exerciseId) continue;
      const entry: StrengthHistoryEntry = {
        date: session.date,
        completedAt: result.completedAt || `${session.date}T12:00:00.000Z`,
        result,
        attemptedWeightKg: attemptedWorkingWeight(result),
        completedWeightKg: completedWorkingWeight(result),
        isSuccessful: isSuccessfulResult(result)
      };
      const key = `${exerciseId}:${session.date}`;
      const current = bySessionDate.get(key);
      if (!current || entryWins(entry, current)) bySessionDate.set(key, entry);
    }
  }

  return Array.from(bySessionDate.values()).sort((a, b) => a.completedAt.localeCompare(b.completedAt));
}

export function buildStrengthDashboardData(
  sessions: AppState["sessions"],
  templates: WorkoutTemplate[],
  exerciseId: string
): StrengthDashboardData {
  const history = strengthHistoryForExercise(sessions, templates, exerciseId);
  const successfulHistory = history.filter((entry) => entry.isSuccessful && entry.completedWeightKg > 0);
  const firstSuccessfulWorkout = successfulHistory[0];
  const lastSuccessfulWorkout = successfulHistory.at(-1);
  const latestWorkout = history.at(-1);
  const startingWorkingLoadKg = firstSuccessfulWorkout?.completedWeightKg;
  const currentWorkingLoadKg = lastSuccessfulWorkout?.completedWeightKg;
  const highestSuccessfulLoadKg = successfulHistory.length
    ? Math.max(...successfulHistory.map((entry) => entry.completedWeightKg))
    : undefined;
  const totalImprovementKg =
    currentWorkingLoadKg !== undefined && startingWorkingLoadKg !== undefined
      ? Number((currentWorkingLoadKg - startingWorkingLoadKg).toFixed(2))
      : undefined;
  const totalImprovementPercent =
    totalImprovementKg !== undefined && startingWorkingLoadKg && startingWorkingLoadKg > 0
      ? Math.round((totalImprovementKg / startingWorkingLoadKg) * 100)
      : undefined;
  const totalDone = history.filter((entry) => entry.isSuccessful).length;
  const totalFail = history.filter((entry) => !entry.isSuccessful).length;
  const total = totalDone + totalFail;

  return {
    history,
    successfulHistory,
    currentWorkingLoadKg,
    startingWorkingLoadKg,
    highestSuccessfulLoadKg,
    firstSuccessfulWorkout,
    lastSuccessfulWorkout,
    latestWorkout,
    totalImprovementKg,
    totalImprovementPercent,
    totalDone,
    totalFail,
    successRate: total ? Math.round((totalDone / total) * 100) : undefined
  };
}

/** Uses only persisted progression-engine state; no dashboard-specific statuses are invented. */
export function strengthStatusForExercise(
  _exercise: Exercise | undefined,
  progress: ExerciseProgressionState | undefined,
  today: string
): StrengthStatus {
  if (isAutomaticDeloadActive(progress, today)) return "Deload";
  if (progress?.nextSessionPlan === "retry") return "Recovery";
  if (progress?.nextSessionPlan === "increase" || progress?.newlyIncreased) return "Progressing";
  return "Holding";
}

export type StrengthActionability =
  | { kind: "insufficient-data" }
  | { kind: "increased" | "held" | "lower-successful-load"; changeKg: number }
  | { kind: "deload" | "target-reduced" | "retry" | "manual-retry" | "recovered" };

/**
 * Presentation-only context for the most recent canonical strength signal.
 * It never changes the progression decision or rewrites historical outcomes.
 */
export function strengthActionabilityForExercise(
  data: StrengthDashboardData,
  progress: ExerciseProgressionState | undefined,
  today: string,
  trainingMode: TrainingMode | undefined = "progressive"
): StrengthActionability {
  const latestSuccessful = data.successfulHistory.at(-1);
  const previousSuccessful = data.successfulHistory.at(-2);
  if (!latestSuccessful || !previousSuccessful) return { kind: "insufficient-data" };

  const latestOutcome = progress?.outcomeHistory.at(-1);
  const manual = trainingMode === "manual";
  if (!manual && isAutomaticDeloadActive(progress, today)) return { kind: "deload" };
  if (!manual && latestOutcome?.reason === "reduce_repeated_failures") return { kind: "target-reduced" };
  if (!manual && (latestOutcome?.reason === "deload_exercise_failures" || latestOutcome?.reason === "deload_program_failures" || latestOutcome?.reason === "deload_six_week_decline" || latestOutcome?.reason === "active_deload")) return { kind: "deload" };
  if (data.latestWorkout?.isSuccessful && data.history.at(-2)?.isSuccessful === false) return { kind: "recovered" };
  if (manual && latestOutcome?.reason === "manual_mode" && progress?.nextSessionPlan === "retry") return { kind: "manual-retry" };
  if (latestOutcome?.reason === "repeat_failed_target") return { kind: manual ? "manual-retry" : "retry" };

  const changeKg = Number((latestSuccessful.completedWeightKg - previousSuccessful.completedWeightKg).toFixed(2));
  if (changeKg > 0) return { kind: "increased", changeKg };
  if (changeKg < 0) return { kind: "lower-successful-load", changeKg };
  return { kind: "held", changeKg };
}
