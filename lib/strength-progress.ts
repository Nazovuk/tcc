import { canonicalExerciseId, canonicaliseSessions } from "@/lib/history-continuity";
import { attemptedWorkingWeight, completedWorkingWeight, isAutomaticDeloadActive, isWeightProgressionEligible } from "@/lib/training";
import { AppState, Exercise, ExerciseProgressionState, ExerciseSessionResult, WorkoutTemplate } from "@/lib/types";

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
    if (!isWeightProgressionEligible(exercise) || exercise.targetWeightKg <= 0) continue;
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
  const contexts = new Map<string, string>();
  for (const template of templates) for (const exercise of template.exercises) {
    if (eligible.some((item) => item.id === exercise.id)) contexts.set(exercise.id, template.day[0].toUpperCase() + template.day.slice(1));
  }
  const counts = new Map<string, number>();
  eligible.forEach((exercise) => { const key = normalizedExerciseName(exercise.name); counts.set(key, (counts.get(key) || 0) + 1); });
  return eligible.map((exercise) => {
    const repeated = (counts.get(normalizedExerciseName(exercise.name)) || 0) > 1;
    const label = repeated ? `${exercise.name} · ${contexts.get(exercise.id) || "Programme"}` : exercise.name;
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
      if (canonicalExerciseId(result.exerciseId, result.exerciseName, exercises) !== exerciseId) continue;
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
  exercise: Exercise,
  progress: ExerciseProgressionState | undefined,
  today: string
): StrengthStatus {
  if (isAutomaticDeloadActive(progress, today)) return "Deload";
  if (progress?.nextSessionPlan === "retry") return "Recovery";
  if (progress?.nextSessionPlan === "increase" || progress?.newlyIncreased) return "Progressing";
  return "Holding";
}
