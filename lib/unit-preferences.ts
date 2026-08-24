import { AppState, MeasurementUnit, UserProfile, WeightUnit } from "@/lib/types";
import { createClientId } from "@/lib/client-id";

export type UnitPreferences = { weightUnit: WeightUnit; measurementUnit: MeasurementUnit };
export function effectiveUnitPreferences(state: Pick<AppState, "userProfile">): UnitPreferences {
  return { weightUnit: state.userProfile?.preferredWeightUnit === "lb" ? "lb" : "kg", measurementUnit: state.userProfile?.preferredMeasurementUnit === "in" ? "in" : "cm" };
}
export function writeUnitPreferences(state: AppState, preferences: UnitPreferences, now = new Date().toISOString()): AppState {
  const existing = state.userProfile;
  const userProfile: UserProfile = { id: existing?.id || createClientId(), preferredWeightUnit: preferences.weightUnit, preferredMeasurementUnit: preferences.measurementUnit, setupComplete: existing?.setupComplete || false, createdAt: existing?.createdAt || now, updatedAt: now, displayName: existing?.displayName, dateOfBirth: existing?.dateOfBirth, sex: existing?.sex, heightCm: existing?.heightCm, primaryGoal: existing?.primaryGoal, experienceLevel: existing?.experienceLevel };
  return { ...state, userProfile };
}
