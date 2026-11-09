import type { WorkoutTemplate } from "@/lib/types";

export function validExerciseDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Undated legacy prescriptions remain unchanged. Additions cannot rewrite earlier expectations. */
export function workoutTemplateOnDate(template: WorkoutTemplate, date: string): WorkoutTemplate {
  const exercises = template.exercises.filter(({ effectiveFromDate, effectiveUntilDate }) =>
    (!effectiveFromDate || !validExerciseDate(effectiveFromDate) || date >= effectiveFromDate)
    && (!effectiveUntilDate || !validExerciseDate(effectiveUntilDate) || date <= effectiveUntilDate)
  );
  return exercises.length === template.exercises.length ? template : { ...template, exercises };
}
