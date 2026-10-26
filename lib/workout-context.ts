import { displayWeight } from "@/lib/strength-chart";
import {
  attemptedWorkingWeight,
  completedWorkingWeight,
  effectiveTargetWeight,
  isAutomaticDeloadActive,
  isWeightProgressionEligible
} from "@/lib/training";
import { canonicalExerciseId } from "@/lib/history-continuity";
import { Exercise, ExerciseProgressionState, ExerciseSessionResult, TrainingMode, WeightUnit, WorkoutSession } from "@/lib/types";

export function lastHistoricalPerformance(
  sessions: WorkoutSession[],
  exerciseId: string,
  beforeDate: string,
  exercises: Exercise[]
): ExerciseSessionResult & { date: string } | undefined {
  const results = sessions
    .filter((session) => session.date < beforeDate)
    .flatMap((session) => session.results.map((result) => ({ ...result, date: session.date })))
    .filter((result) => result.exerciseId === exerciseId)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  if (results[0]) return results[0];
  return sessions
    .filter((session) => session.date < beforeDate)
    .flatMap((session) => session.results.map((result) => ({ ...result, date: session.date })))
    .filter((result) => canonicalExerciseId(result.exerciseId, result.exerciseName, exercises) === exerciseId)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0];
}

export function lastWorkoutContext(
  exercise: Exercise,
  result: Pick<ExerciseSessionResult, "status" | "attemptedWeightKg" | "completedWeightKg" | "targetWeightKg" | "performedLoadKnown">,
  unit: WeightUnit
): string {
  const status = result.status === "done" ? "Done" : "Failed";
  if (!isWeightProgressionEligible(exercise) || effectiveTargetWeight(exercise, undefined) <= 0) {
    return `Last time · ${status}`;
  }
  const attempted = formatLoad(attemptedWorkingWeight(result), unit);
  if (result.performedLoadKnown === false) return `Last time · ${attempted} attempted · performed load unrecorded · ${status}`;
  const completed = formatLoad(completedWorkingWeight(result), unit);
  return result.status === "done"
    ? `Last time · ${completed} · Done`
    : `Last time · ${attempted} attempted · ${completed} completed · ${status}`;
}

function formatLoad(weightKg: number, unit: WeightUnit): string {
  return `${displayWeight(weightKg, unit)} ${unit}`;
}

export function whyTargetText(
  exercise: Exercise,
  progress: ExerciseProgressionState | undefined,
  trainingMode: TrainingMode,
  date: string
): string | undefined {
  if (!progress) return undefined;
  if (trainingMode === "manual" && isWeightProgressionEligible(exercise)) return "Manual target";
  if (!isWeightProgressionEligible(exercise)) return undefined;
  if (isAutomaticDeloadActive(progress, date)) return "Deload target";

  const reason = progress.outcomeHistory?.at(-1)?.reason;
  switch (reason) {
    case "progress_success_threshold":
      return "Increase earned after completing the success threshold";
    case "explicit_maximum":
      return "Increase earned · adjusted to the next reachable equipment load";
    case "repeat_failed_target":
      return "Holding after a missed target";
    case "reduce_repeated_failures":
    case "deload_exercise_failures":
    case "deload_program_failures":
    case "deload_six_week_decline":
      return "Reduced after repeated missed targets";
    case "active_deload":
      return "Deload target";
    case "hold_first_success":
      return "Holding after the latest completed target";
    case "invalid_explicit_maximum":
      return "Holding while the configured equipment limit is reviewed";
    case "manual_mode":
      return "Manual target";
    default:
      return progress.nextSessionPlan === "increase"
        ? "Increase earned after the success threshold"
        : progress.nextSessionPlan === "deload"
          ? "Deload target"
          : progress.nextSessionPlan === "retry"
            ? "Holding after a missed target"
            : undefined;
  }
}
