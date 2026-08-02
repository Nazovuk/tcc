import type { AppState } from "@/lib/types";

export const appStateStorageKeys = {
  state: "tcc-state-v1",
  workoutCursor: "tcc-workout-cursor-v1"
} as const;

export type WorkoutCursor = {
  date: string;
  templateId: string;
  activeIndex: number;
};

export function serialisePersistedAppState(state: AppState): string {
  return JSON.stringify(state);
}

export function hydrateStoredAppState(
  value: string | null,
  normalise: (value: Partial<AppState>) => AppState
): AppState | undefined {
  if (!value) return undefined;
  try {
    return normalise(JSON.parse(value) as Partial<AppState>);
  } catch {
    return undefined;
  }
}

export function parseWorkoutCursor(value: string | null, today: string): WorkoutCursor | undefined {
  if (!value) return undefined;
  try {
    const cursor = JSON.parse(value) as Partial<WorkoutCursor>;
    const activeIndex = cursor.activeIndex;
    return cursor.date === today && typeof cursor.templateId === "string" && typeof activeIndex === "number" && Number.isInteger(activeIndex) && activeIndex >= 0
      ? { date: cursor.date, templateId: cursor.templateId, activeIndex }
      : undefined;
  } catch {
    return undefined;
  }
}

export function shouldPersistAppState(previous: string | undefined, next: string): boolean {
  return previous !== next;
}
