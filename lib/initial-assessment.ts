import type { AppState } from "@/lib/types";

export function hasEstablishedTrainingHistory(state: Pick<AppState, "programmes" | "sessions" | "bodyMeasurements" | "progression">): boolean {
  return (state.programmes || []).length > 0 || (state.sessions || []).length > 0 || (state.bodyMeasurements || []).length >= 2 || Object.keys(state.progression || {}).length > 0;
}
