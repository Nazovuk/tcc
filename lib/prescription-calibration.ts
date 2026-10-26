import { activeProgramme, effectiveWorkoutDayEquipmentProfileId, exerciseDraft, validateExerciseDraft } from "@/lib/programme";
import { initialProgressionState } from "@/lib/training";
import { recordMeaningfulChange } from "@/lib/backup-reminders";
import type { AppState } from "@/lib/types";

/** Establish the initial prescription only; never rewrite a result-backed exercise. */
export function calibrateProgrammeExercise(state: AppState, exerciseId: string, targetWeightKg: number, now: string): AppState {
  const programme = activeProgramme(state);
  const day = programme?.templates.find((template) => template.exercises.some((exercise) => exercise.id === exerciseId));
  const exercise = day?.exercises.find((item) => item.id === exerciseId);
  if (!programme || !day || !exercise?.calibrationRequired || exercise.loadKind || !Number.isFinite(targetWeightKg) || targetWeightKg <= 0 || state.sessions.some((session) => session.results.some((result) => result.exerciseId === exerciseId))) return state;
  const calibrated = { ...exercise, targetWeightKg, calibrationRequired: false };
  const environmentId = effectiveWorkoutDayEquipmentProfileId(day, programme);
  if (environmentId && !state.equipmentProfiles?.some((profile) => profile.id === environmentId)) return state;
  const draft = { ...exerciseDraft(calibrated), equipmentProfileId: environmentId || exercise.equipmentProfileId || "" };
  if (Object.keys(validateExerciseDraft(draft, state.equipmentProfiles || [])).length) return state;
  return { ...state, programmes: state.programmes.map((item) => item.id !== programme.id ? item : { ...item, updatedAt: now, templates: item.templates.map((template) => template.id !== day.id ? template : { ...template, exercises: template.exercises.map((movement) => movement.id === exerciseId ? calibrated : movement) }) }), progression: { ...state.progression, [exerciseId]: initialProgressionState(calibrated) }, backup: recordMeaningfulChange(state.backup, now) };
}
