import { AI_COACH_SCHEMA_VERSION, normalizeAICoachState } from "@/lib/ai-coach";
import { normalizeMetricPhotoMetadata } from "@/lib/photo-analysis";
import { AppState } from "@/lib/types";
import { activeProgramme, createDefaultProgramme, DEFAULT_PROGRAMME_ID } from "@/lib/programme";

export function migratePackage2State(state: Partial<AppState>): Partial<AppState> {
  const { templates: legacyTemplates, programmes: persistedProgrammes, activeProgrammeId: persistedActiveProgrammeId, ...rest } = state;
  const programmes = validProgrammes(persistedProgrammes)
    ? persistedProgrammes!
    : [createDefaultProgramme(Array.isArray(legacyTemplates) ? legacyTemplates : [])];
  const activeProgrammeId = activeProgramme({ programmes, activeProgrammeId: persistedActiveProgrammeId })?.id || DEFAULT_PROGRAMME_ID;
  return {
    ...rest,
    schemaVersion: Math.max(AI_COACH_SCHEMA_VERSION, 5),
    programmes,
    activeProgrammeId,
    metrics: state.metrics?.map(normalizeMetricPhotoMetadata),
    aiCoach: normalizeAICoachState(state.aiCoach),
    userProfile: validProfile(state.userProfile),
    equipmentProfiles: Array.isArray(state.equipmentProfiles) ? state.equipmentProfiles : []
  };
}

function validProgrammes(programmes: Partial<AppState>["programmes"]): programmes is NonNullable<AppState["programmes"]> {
  return Array.isArray(programmes) && programmes.length > 0 && programmes.every((programme) =>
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
