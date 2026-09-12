import type { AppState, ExerciseSessionResult, WorkoutSession } from "@/lib/types";

export const appStateStorageKeys = {
  state: "tcc-state-v1",
  workoutCursor: "tcc-workout-cursor-v1",
  pendingWorkoutResult: "tcc-pending-workout-result-v1"
} as const;

export type WorkoutCursor = {
  date: string;
  templateId: string;
  activeIndex: number;
};

function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function resultDate(result: ExerciseSessionResult) {
  return typeof result.completedAt === "string" ? result.completedAt : "";
}

/**
 * Keeps Undo Last useful for the current day's last result while preventing
 * every historical result from carrying a full progression map.
 */
export function compactProgressionUndoMetadata(state: AppState, today = localDateKey()): AppState {
  let currentDayLast: { sessionId: string; resultIndex: number; completedAt: string } | undefined;
  state.sessions.forEach((session) => {
    if (session.date !== today) return;
    session.results.forEach((result, resultIndex) => {
      const candidate = { sessionId: session.id, resultIndex, completedAt: resultDate(result) };
      if (!currentDayLast || candidate.completedAt >= currentDayLast.completedAt) currentDayLast = candidate;
    });
  });
  const sessions = state.sessions.map((session: WorkoutSession) => ({
    ...session,
    results: session.results.map((result, resultIndex) => {
      const keepUndo = currentDayLast?.sessionId === session.id && currentDayLast.resultIndex === resultIndex;
      const compacted = { ...result };
      if (!keepUndo) {
        delete compacted.previousProgressionSnapshot;
        delete compacted.previousProgressionDelta;
      }
      return compacted;
    })
  }));
  return { ...state, sessions };
}

export function serialisePersistedAppState(state: AppState): string {
  return JSON.stringify(compactProgressionUndoMetadata(state));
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
