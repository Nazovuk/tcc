import { attemptedWorkingWeight, completedWorkingWeight, initialProgressionState, isWeightProgressionEligible, progressionThreshold, normalizeProgressionState } from "@/lib/training";
import { AppState, Exercise, ExerciseProgressionState, ExerciseSessionResult, Programme, TrainingMode, WorkoutSession, WorkoutTemplate } from "@/lib/types";

/** Explicit aliases retained from earlier programme naming conventions. */
export const legacyExerciseIdAliases: Record<string, string> = {
  "leg-press-machine": "leg-press",
  "machine-leg-press": "leg-press",
  "leg-press": "leg-press",
  legpress: "leg-press",
  "dumbbell-rdl": "db-rdl-pump",
  "dumbbell-romanian-deadlift": "db-rdl-pump",
  "romanian-deadlift-dumbbell": "db-rdl-pump"
};

function normaliseIdentifier(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export function canonicalExerciseId(value: string, exerciseName: string | undefined, exercises: Exercise[]): string | undefined {
  const exact = exercises.find((exercise) => exercise.id === value);
  if (exact) return exact.id;
  const alias = legacyExerciseIdAliases[normaliseIdentifier(value)];
  if (alias && exercises.some((exercise) => exercise.id === alias)) return alias;
  const byName = exercises.find((exercise) => exercise.historyIdentity !== "instance" && normaliseIdentifier(exercise.name) === normaliseIdentifier(exerciseName || ""));
  return byName?.id;
}

function resultTimestamp(result: ExerciseSessionResult, session: WorkoutSession): string {
  return result.completedAt || `${session.date}T12:00:00.000Z`;
}

function resultWins(candidate: ExerciseSessionResult, existing: ExerciseSessionResult, session: WorkoutSession): boolean {
  const candidateDone = candidate.status === "done";
  const existingDone = existing.status === "done";
  if (candidateDone !== existingDone) return candidateDone;
  return resultTimestamp(candidate, session) > resultTimestamp(existing, session);
}

function repairLegacyImplicitPlateLoadedCap(result: ExerciseSessionResult, exercise: Exercise): ExerciseSessionResult {
  const previous = result.previousProgression;
  const attemptedWeightKg = attemptedWorkingWeight(result);
  const completedWeightKg = completedWorkingWeight(result);
  const requiredSuccesses = previous?.requiredSuccesses || progressionThreshold(exercise);
  const completedThreshold = Boolean(previous && previous.consecutiveDoneCount + 1 >= requiredSuccesses);
  const wasArtificiallyCapped =
    result.status === "done" &&
    isWeightProgressionEligible(exercise) &&
    !exercise.maximumWeightKg &&
    !result.progressionReason &&
    !result.progressionNote?.startsWith("Automatic deload") &&
    attemptedWeightKg === completedWeightKg &&
    completedWeightKg >= 300 &&
    result.nextWeightKg < completedWeightKg &&
    completedThreshold;
  if (!wasArtificiallyCapped) return result;
  const repairedNextWeightKg = Number((completedWeightKg + exercise.progressionRule.incrementKg).toFixed(2));
  return {
    ...result,
    nextWeightKg: repairedNextWeightKg,
    progressionNote: `New load: ${repairedNextWeightKg} kg`,
    progressionReason: "progress_success_threshold"
  };
}

export function canonicaliseSessions(sessions: WorkoutSession[], templates: WorkoutTemplate[]): WorkoutSession[] {
  const exercises = templates.flatMap((template) => template.exercises);
  return sessions.map((session) => {
    const byExercise = new Map<string, ExerciseSessionResult>();
    for (const result of session.results || []) {
      const canonicalId = canonicalExerciseId(result.exerciseId, result.exerciseName, exercises);
      if (!canonicalId) {
        byExercise.set(`unmapped:${result.exerciseId}:${result.completedAt}`, result);
        continue;
      }
      const canonical = canonicalId === result.exerciseId
        ? result
        : { ...result, exerciseId: canonicalId, legacyExerciseId: result.legacyExerciseId || result.exerciseId };
      const exercise = exercises.find((item) => item.id === canonicalId)!;
      const migrated = repairLegacyImplicitPlateLoadedCap(canonical, exercise);
      const prior = byExercise.get(canonicalId);
      if (!prior || resultWins(migrated, prior, session)) byExercise.set(canonicalId, migrated);
    }
    return { ...session, results: Array.from(byExercise.values()).sort((a, b) => resultTimestamp(a, session).localeCompare(resultTimestamp(b, session))) };
  });
}

export function latestCompletedResult(sessions: WorkoutSession[], exerciseId: string): ExerciseSessionResult | undefined {
  return sessions
    .flatMap((session) => session.results.map((result) => ({ result, session })))
    .filter(({ result }) => result.exerciseId === exerciseId && result.status === "done")
    .sort((a, b) => resultTimestamp(b.result, b.session).localeCompare(resultTimestamp(a.result, a.session)))[0]?.result;
}

function latestRecordedResult(sessions: WorkoutSession[], exerciseId: string): ExerciseSessionResult | undefined {
  return sessions
    .flatMap((session) => session.results.map((result) => ({ result, session })))
    .filter(({ result }) => result.exerciseId === exerciseId)
    .sort((a, b) => resultTimestamp(b.result, b.session).localeCompare(resultTimestamp(a.result, a.session)))[0]?.result;
}

function validLoad(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/**
 * History is authoritative for the next prescribed load. A failed target is never
 * treated as a confirmed strength level: the latest recorded recommendation wins,
 * while the latest Done working load remains the confirmed progression baseline.
 */
export function reconcileProgressionFromHistory(
  saved: Record<string, ExerciseProgressionState> | undefined,
  sessions: WorkoutSession[],
  templates: WorkoutTemplate[],
  trainingMode: TrainingMode = "progressive"
): Record<string, ExerciseProgressionState> {
  return Object.fromEntries(templates.flatMap((template) => template.exercises).map((exercise) => {
    const legacyProgression = Object.entries(saved || {}).find(([savedId]) =>
      canonicalExerciseId(savedId, undefined, [exercise]) === exercise.id
    )?.[1];
    const previous = normalizeProgressionState(exercise, saved?.[exercise.id] || legacyProgression || initialProgressionState(exercise));
    const latest = latestRecordedResult(sessions, exercise.id);
    if (!latest) return [exercise.id, previous];
    const historicalTarget = trainingMode === "manual" && validLoad(previous.currentTargetWeightKg)
      ? previous.currentTargetWeightKg
      : validLoad(latest.nextWeightKg) ? latest.nextWeightKg : completedWorkingWeight(latest);
    if (!validLoad(historicalTarget)) return [exercise.id, previous];
    const latestSuccessful = latestCompletedResult(sessions, exercise.id);
    return [exercise.id, {
      ...previous,
      currentTargetWeightKg: historicalTarget,
      lastConfirmedLoadKg: latestSuccessful ? completedWorkingWeight(latestSuccessful) : previous.lastConfirmedLoadKg,
      lastAttemptDate: latest.completedAt
    }];
  }));
}

/**
 * Reconciles every canonical programme while retaining unknown legacy keys.
 * Exercise IDs that collide are left untouched until the authored identity
 * conflict is resolved explicitly.
 */
export function reconcileAllProgrammeProgression(
  saved: Record<string, ExerciseProgressionState> | undefined,
  sessions: WorkoutSession[],
  programmes: Programme[]
): { sessions: WorkoutSession[]; progression: Record<string, ExerciseProgressionState> } {
  const templates = programmes.flatMap((programme) => programme.templates);
  const canonicalSessions = canonicaliseSessions(sessions, templates);
  const counts = new Map<string, number>();
  templates.forEach((template) => template.exercises.forEach((exercise) => counts.set(exercise.id, (counts.get(exercise.id) || 0) + 1)));
  const progression = { ...(saved || {}) };

  programmes.forEach((programme) => {
    const uniqueTemplates = programme.templates.map((template) => ({
      ...template,
      exercises: template.exercises.filter((exercise) => counts.get(exercise.id) === 1)
    }));
    Object.assign(
      progression,
      reconcileProgressionFromHistory(saved, canonicalSessions, uniqueTemplates, programme.trainingMode === "manual" ? "manual" : "progressive")
    );
  });

  return { sessions: canonicalSessions, progression };
}

export function reconcileWorkoutHistory(state: Partial<AppState>, templates: WorkoutTemplate[], trainingMode: TrainingMode = "progressive") {
  const sessions = canonicaliseSessions(state.sessions || [], templates);
  return {
    sessions,
    progression: reconcileProgressionFromHistory(state.progression, sessions, templates, trainingMode)
  };
}
