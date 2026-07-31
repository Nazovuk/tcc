import { AI_COACH_SCHEMA_VERSION, normalizeAICoachState } from "@/lib/ai-coach";
import { normalizeMetricPhotoMetadata } from "@/lib/photo-analysis";
import { AppState, Exercise, Programme } from "@/lib/types";
import { activeProgramme, createDefaultProgramme } from "@/lib/programme";
import { normalizeBodyCheckIns } from "@/lib/body-checkins";

export function migratePackage2State(state: Partial<AppState>): Partial<AppState> {
  const { templates: legacyTemplates, programmes: persistedProgrammes, activeProgrammeId: persistedActiveProgrammeId, ...rest } = state;
  const programmes = validProgrammes(persistedProgrammes)
    ? persistedProgrammes!
    : [createDefaultProgramme(Array.isArray(legacyTemplates) ? legacyTemplates : [])];
  const activeProgrammeId = activeProgramme({ programmes, activeProgrammeId: persistedActiveProgrammeId })?.id;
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
    aiCoach: normalizeAICoachState(state.aiCoach),
    userProfile: validProfile(state.userProfile),
    equipmentProfiles: Array.isArray(state.equipmentProfiles) ? state.equipmentProfiles : []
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
    templates: programme.templates.map((template) => ({
      ...template,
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
