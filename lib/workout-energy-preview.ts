import type { Exercise, WorkoutTemplate } from "./types";

type Segment = { minutes: number | null; met: number | null };

// 2024 Adult Compendium: 02054 (multiple resistance exercises); 17352 (flat treadmill at 4.0–4.7 km/h).
const STRENGTH_MET = 3.5;
const LEVEL_TREADMILL_WALK_MET = 3.5;

function positive(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function liftingMinutes(exercise: Exercise): number | null {
  const sets = exercise.targetSets;
  const repetitionRange = exercise.targetReps.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?/);
  const reps = repetitionRange ? (Number(repetitionRange[1]) + Number(repetitionRange[2] ?? repetitionRange[1])) / 2 : 10;
  const rest = Number.isFinite(exercise.restSeconds) && exercise.restSeconds >= 0 ? exercise.restSeconds : 60;
  // Allow setup at each exercise, and count rests between sets only.
  const modeled = Number.isInteger(sets) && sets > 0 && reps > 0 ? (60 + sets * reps * 3 + (sets - 1) * rest) / 60 : null;
  const existing = positive(exercise.durationMinutes) ? exercise.durationMinutes : null;
  return modeled === null && existing === null ? null : Math.max(modeled ?? 0, existing ?? 0);
}

function cardioSegment(exercise: Exercise): Segment {
  const minutes = exercise.prescriptionKind === "duration" ? exercise.targetDurationMinutes : exercise.durationMinutes;
  const builtInWalk = /^incline-walk-(mon|tue|thu|fri)$/.test(exercise.catalogueId ?? exercise.id)
    || /^(?:incline )?treadmill walk$/i.test(exercise.name.trim());
  return {
    minutes: positive(minutes) ? minutes : null,
    met: positive(exercise.met) && exercise.met >= 1 ? exercise.met : builtInWalk ? LEVEL_TREADMILL_WALK_MET : null
  };
}

function summarize(segments: Segment[], bodyweightKg: number) {
  const minutes = segments.every((segment) => segment.minutes !== null)
    ? Math.round(segments.reduce((sum, segment) => sum + (segment.minutes ?? 0), 0)) : null;
  const kcal = segments.length === 0 ? 0 :
    !positive(bodyweightKg) || segments.some((segment) => segment.minutes === null || segment.met === null) ? null :
    Math.round(segments.reduce((sum, segment) => sum + ((segment.met ?? 1) - 1) * bodyweightKg * (segment.minutes ?? 0) / 60, 0));
  return { minutes, kcal };
}

export function plannedWorkoutEnergy(template: WorkoutTemplate, bodyweightKg: number) {
  const strength = summarize(template.exercises.filter((exercise) => exercise.type !== "cardio").map((exercise) =>
    exercise.muscleGroup === "recovery"
      ? { minutes: positive(exercise.durationMinutes) ? exercise.durationMinutes : null, met: positive(exercise.met) && exercise.met >= 1 ? exercise.met : null }
      : { minutes: liftingMinutes(exercise), met: STRENGTH_MET }
  ), bodyweightKg);
  const cardio = summarize(template.exercises.filter((exercise) => exercise.type === "cardio").map(cardioSegment), bodyweightKg);
  const total = strength.kcal === null || cardio.kcal === null ? null : strength.kcal + cardio.kcal;
  return { strength, cardio, total };
}
