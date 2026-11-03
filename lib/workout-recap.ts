import { displayWeight, formatChartWeight } from "@/lib/strength-chart";
import { attemptedWorkingWeight, completedWorkingWeight, isStrengthTrackable, workingVolumeKg } from "@/lib/training";
import { ExerciseSessionResult, TrainingMode, WeightUnit, WorkoutSession, WorkoutTemplate } from "@/lib/types";

export type WorkoutRecapRow = {
  exerciseId: string;
  exerciseName: string;
  detail: string;
  nextTarget?: string;
  nextTargetReason?: string;
};

export type WorkoutRecap = {
  doneCount: number;
  failedCount: number;
  otherStatuses: string[];
  summary: string;
  calories: number;
  workingVolume?: string;
  rows: WorkoutRecapRow[];
};

function formatLoad(weightKg: number, unit: WeightUnit): string {
  return formatChartWeight(displayWeight(weightKg, unit), unit);
}

function statusLabel(status: ExerciseSessionResult["status"]): string {
  switch (status) {
    case "done":
      return "Done";
    case "failed":
      return "Fail";
    case "tooEasy":
      return "Too easy";
    case "tooHard":
      return "Too hard";
  }
}

function nextTargetReason(result: ExerciseSessionResult, trainingMode: TrainingMode): string | undefined {
  if (trainingMode === "manual" || result.progressionReason === "manual_mode") return "manual target";
  switch (result.progressionReason) {
    case "progress_success_threshold":
      return "increased";
    case "explicit_maximum":
    case "invalid_explicit_maximum":
    case "hold_first_success":
      return "held";
    case "repeat_failed_target":
      return "retry";
    case "reduce_repeated_failures":
      return "target reduced";
    case "deload_exercise_failures":
    case "deload_program_failures":
    case "deload_six_week_decline":
    case "active_deload":
      return "deload";
    default:
      return undefined;
  }
}

function resultDetail(
  result: ExerciseSessionResult,
  exerciseIsLoadBased: boolean,
  unit: WeightUnit
): string {
  const label = statusLabel(result.status);
  if (result.prescriptionKind === "duration" && result.targetDurationMinutes) return `Target ${result.targetDurationMinutes} min · ${label}`;
  if (!exerciseIsLoadBased) return label;

  const attempted = formatLoad(attemptedWorkingWeight(result), unit);
  if (result.status === "done") return `${formatLoad(completedWorkingWeight(result), unit)} · Done`;
  if (result.status === "failed") {
    const completed = completedWorkingWeight(result);
    return completed > 0 && completed !== attemptedWorkingWeight(result)
      ? `Attempted ${attempted} · completed ${formatLoad(completed, unit)} · Fail`
      : `Attempted ${attempted} · Fail`;
  }
  return `Attempted ${attempted} · ${label}`;
}

function resultRow(
  result: ExerciseSessionResult,
  template: WorkoutTemplate,
  unit: WeightUnit,
  trainingMode: TrainingMode
): WorkoutRecapRow {
  const exercise = template.exercises.find((item) => item.id === result.exerciseId);
  const exerciseIsLoadBased = Boolean(exercise && isStrengthTrackable(exercise));
  const nextWeight = exerciseIsLoadBased && Number.isFinite(result.nextWeightKg) && result.nextWeightKg > 0
    ? formatLoad(result.nextWeightKg, unit)
    : undefined;
  const basis = result.loadBasis === "including-sled" ? " · including sled" : exercise?.loadMetadata?.displayedLoad === "per-dumbbell" ? " · per dumbbell" : "";
  return {
    exerciseId: result.exerciseId,
    exerciseName: exercise?.name || result.exerciseName || "Exercise",
    detail: resultDetail(result, exerciseIsLoadBased, unit) + (exerciseIsLoadBased ? basis : ""),
    nextTarget: nextWeight ? nextWeight + basis : undefined,
    nextTargetReason: nextWeight ? nextTargetReason(result, trainingMode) : undefined
  };
}

export function deriveWorkoutRecap(
  template: WorkoutTemplate,
  session: WorkoutSession,
  unit: WeightUnit,
  trainingMode: TrainingMode = "progressive"
): WorkoutRecap {
  const doneCount = session.results.filter((result) => result.status === "done").length;
  const failedCount = session.results.filter((result) => result.status === "failed").length;
  const otherStatuses = session.results
    .filter((result) => result.status !== "done" && result.status !== "failed")
    .map((result) => statusLabel(result.status));
  const statusSummary = [`${doneCount} Done`, `${failedCount} Fail`];
  if (otherStatuses.length) {
    const counts = otherStatuses.reduce<Record<string, number>>((result, status) => ({ ...result, [status]: (result[status] || 0) + 1 }), {});
    statusSummary.push(...Object.entries(counts).map(([status, count]) => `${count} ${status}`));
  }
  const workingVolumeKg = session.results.reduce((sum, result) => {
    const exercise = template.exercises.find((item) => item.id === result.exerciseId);
    return sum + (exercise ? workingVolumeKgForResult(exercise, result) : 0);
  }, 0);
  return {
    doneCount,
    failedCount,
    otherStatuses,
    summary: statusSummary.join(" · "),
    calories: session.results.reduce((sum, result) => sum + result.calories, 0),
    workingVolume: workingVolumeKg > 0 ? formatLoad(workingVolumeKg, unit) : undefined,
    rows: session.results.map((result) => resultRow(result, template, unit, trainingMode))
  };
}

function workingVolumeKgForResult(exercise: WorkoutTemplate["exercises"][number], result: ExerciseSessionResult): number {
  return workingVolumeKg(exercise, result);
}
