import { AI_COACH_SCHEMA_VERSION, normalizeAICoachState } from "@/lib/ai-coach";
import { normalizeMetricPhotoMetadata } from "@/lib/photo-analysis";
import { AppState, Exercise, Programme } from "@/lib/types";
import { activeProgramme, createDefaultProgramme } from "@/lib/programme";
import { normalizeBodyCheckIns } from "@/lib/body-checkins";
import { normaliseWorkoutReschedules } from "@/lib/workout-reschedule";

export function migratePackage2State(state: Partial<AppState>): Partial<AppState> {
  const { templates: legacyTemplates, programmes: persistedProgrammes, activeProgrammeId: persistedActiveProgrammeId, ...rest } = state;
  const hasCanonicalProgrammes = validProgrammes(persistedProgrammes);
  const programmes = hasCanonicalProgrammes
    ? persistedProgrammes!
    : [createDefaultProgramme(Array.isArray(legacyTemplates) ? legacyTemplates : [])];
  const activeProgrammeId = hasCanonicalProgrammes
    ? activeProgramme({ programmes, activeProgrammeId: persistedActiveProgrammeId })?.id
    : programmes[0]?.id;
  return {
    ...rest,
    schemaVersion: Math.max(AI_COACH_SCHEMA_VERSION, 7),
    programmes: programmes.map(normalizeProgrammeProgression),
    activeProgrammeId,
    metrics: [],
    bodyMeasurements: normalizeBodyCheckIns(
      state.bodyMeasurements,
      state.metrics?.map(normalizeMetricPhotoMetadata)
    ),
    bodyGoal: validBodyGoal(state.bodyGoal),
    visualProgress: state.visualProgress && typeof state.visualProgress === "object"
      ? { baselineCheckInId: typeof state.visualProgress.baselineCheckInId === "string" ? state.visualProgress.baselineCheckInId : null }
      : { baselineCheckInId: null },
    aiCoach: normalizeAICoachState(state.aiCoach),
    userProfile: validProfile(state.userProfile),
    equipmentProfiles: Array.isArray(state.equipmentProfiles) ? state.equipmentProfiles : [],
    workoutReschedules: normaliseWorkoutReschedules(state.workoutReschedules)
  };
}

function validBodyGoal(goal: AppState["bodyGoal"]): AppState["bodyGoal"] {
  if (!goal || typeof goal !== "object") return undefined;
  return {
    targetWeightKg: typeof goal.targetWeightKg === "number" && Number.isFinite(goal.targetWeightKg) && goal.targetWeightKg > 0 ? goal.targetWeightKg : null,
    targetWaistCm: typeof goal.targetWaistCm === "number" && Number.isFinite(goal.targetWaistCm) && goal.targetWaistCm > 0 ? goal.targetWaistCm : null,
    targetBodyFatPercent: typeof goal.targetBodyFatPercent === "number" && Number.isFinite(goal.targetBodyFatPercent) && goal.targetBodyFatPercent > 0 && goal.targetBodyFatPercent <= 75 ? goal.targetBodyFatPercent : null,
    targetDate: typeof goal.targetDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(goal.targetDate) ? goal.targetDate : null,
    updatedAt: typeof goal.updatedAt === "string" && goal.updatedAt ? goal.updatedAt : new Date(0).toISOString()
  };
}

function legacyLoadProgression(exercise: Exercise): boolean {
  if (exercise.type === "cardio" || exercise.muscleGroup === "recovery" || exercise.targetWeightKg <= 0) return false;
  // Saturday's established pump exercises already use an internal quality/load-cap path.
  return exercise.progressionRule.incrementKg > 0 || exercise.id.endsWith("-pump");
}

function normalizeExerciseProgression(exercise: Exercise): Exercise {
  return typeof exercise.loadProgression === "boolean"
    ? exercise
    : { ...exercise, loadProgression: legacyLoadProgression(exercise) };
}

function normalizeProgrammeProgression(programme: Programme): Programme {
  return {
    ...programme,
    trainingMode: programme.trainingMode === "manual" ? "manual" : "progressive",
    templates: programme.templates.map((template) => ({
      ...template,
      equipmentProfileId: typeof template.equipmentProfileId === "string" && template.equipmentProfileId ? template.equipmentProfileId : undefined,
      exercises: template.exercises.map(normalizeExerciseProgression)
    }))
  };
}

function validProgrammes(programmes: Partial<AppState>["programmes"]): programmes is NonNullable<AppState["programmes"]> {
  return Array.isArray(programmes) && programmes.every((programme) =>
    Boolean(
      programme &&
      typeof programme.id === "string" &&
      typeof programme.name === "string" &&
      typeof programme.createdAt === "string" &&
      typeof programme.updatedAt === "string" &&
      typeof programme.version === "number" &&
      typeof programme.archived === "boolean" &&
      Array.isArray(programme.templates)
    )
  );
}

function validProfile(profile: AppState["userProfile"]): AppState["userProfile"] {
  if (!profile || typeof profile !== "object" || !profile.id || !profile.createdAt || !profile.updatedAt) return undefined;
  return { ...profile, preferredWeightUnit: profile.preferredWeightUnit === "lb" ? "lb" : "kg", preferredMeasurementUnit: profile.preferredMeasurementUnit === "in" ? "in" : "cm", setupComplete: Boolean(profile.setupComplete) };
}
