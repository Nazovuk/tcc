import { AI_COACH_SCHEMA_VERSION, normalizeAICoachState } from "@/lib/ai-coach";
import { normalizeMetricPhotoMetadata } from "@/lib/photo-analysis";
import { AppState } from "@/lib/types";

export function migratePackage2State(state: Partial<AppState>): Partial<AppState> {
  return {
    ...state,
    schemaVersion: AI_COACH_SCHEMA_VERSION,
    metrics: state.metrics?.map(normalizeMetricPhotoMetadata),
    aiCoach: normalizeAICoachState(state.aiCoach)
  };
}
