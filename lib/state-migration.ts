import { AI_COACH_SCHEMA_VERSION, normalizeAICoachState } from "@/lib/ai-coach";
import { normalizeMetricPhotoMetadata } from "@/lib/photo-analysis";
import { AppState } from "@/lib/types";

export function migratePackage2State(state: Partial<AppState>): Partial<AppState> {
  return {
    ...state,
    schemaVersion: Math.max(AI_COACH_SCHEMA_VERSION, 4),
    metrics: state.metrics?.map(normalizeMetricPhotoMetadata),
    aiCoach: normalizeAICoachState(state.aiCoach),
    userProfile: validProfile(state.userProfile),
    equipmentProfiles: Array.isArray(state.equipmentProfiles) ? state.equipmentProfiles : []
  };
}

function validProfile(profile: AppState["userProfile"]): AppState["userProfile"] {
  if (!profile || typeof profile !== "object" || !profile.id || !profile.createdAt || !profile.updatedAt) return undefined;
  return { ...profile, preferredWeightUnit: profile.preferredWeightUnit === "lb" ? "lb" : "kg", preferredMeasurementUnit: profile.preferredMeasurementUnit === "in" ? "in" : "cm", setupComplete: Boolean(profile.setupComplete) };
}
