"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  appStateStorageKeys,
  hydrateStoredAppState,
  parseWorkoutCursor,
  serialisePersistedAppState,
  shouldPersistAppState,
  type WorkoutCursor
} from "@/lib/app-state-persistence";
import type { AppState } from "@/lib/types";
import { publishPersistenceDurability } from "@/lib/persistence-durability";

type BrowserStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

type PersistenceOptions = {
  state: AppState;
  cloudIsolated: boolean;
  today: string;
  normaliseState: (value: Partial<AppState>) => AppState;
  onHydrate: (state: AppState) => void;
  onRestoreWorkoutCursor: (cursor: WorkoutCursor) => void;
};

/**
 * Owns the browser-only durable state lifecycle. AppState itself remains owned
 * by the shell so cloud hydration and existing state callbacks keep their shape.
 */
export function useAppStatePersistence({
  state,
  cloudIsolated,
  today,
  normaliseState,
  onHydrate,
  onRestoreWorkoutCursor
}: PersistenceOptions) {
  const [hasHydratedLocalState, setHasHydratedLocalState] = useState(false);
  const lastPersisted = useRef<string>();
  const hydrated = useRef(false);
  const normaliseRef = useRef(normaliseState);
  const hydrateRef = useRef(onHydrate);
  const restoreCursorRef = useRef(onRestoreWorkoutCursor);

  normaliseRef.current = normaliseState;
  hydrateRef.current = onHydrate;
  restoreCursorRef.current = onRestoreWorkoutCursor;

  useEffect(() => {
    if (hydrated.current) return;
    hydrated.current = true;

    let storedState: string | null = null;
    try {
      storedState = window.localStorage.getItem(appStateStorageKeys.state);
    } catch (error) {
      publishPersistenceDurability("degraded", "Local storage is unavailable.");
      throw error;
    }
    const restored = hydrateStoredAppState(storedState, normaliseRef.current);
    if (restored) {
      const serialised = serialisePersistedAppState(restored);
      // A migrated payload is deliberately written once; an unchanged canonical
      // payload establishes the baseline without a redundant storage write.
      lastPersisted.current = storedState === serialised ? serialised : undefined;
      hydrateRef.current(restored);
    }

    let cursorValue: string | null = null;
    try { cursorValue = window.localStorage.getItem(appStateStorageKeys.workoutCursor); } catch { /* optional cursor */ }
    const cursor = parseWorkoutCursor(cursorValue, today);
    if (cursor) restoreCursorRef.current(cursor);
    else if (cursorValue) {
      try { window.localStorage.removeItem(appStateStorageKeys.workoutCursor); } catch { /* optional cursor */ }
    }

    setHasHydratedLocalState(true);
  }, [today]);

  useEffect(() => {
    if (!hasHydratedLocalState || cloudIsolated) return;
    const serialised = serialisePersistedAppState(state);
    if (!shouldPersistAppState(lastPersisted.current, serialised)) return;
    try {
      window.localStorage.setItem(appStateStorageKeys.state, serialised);
      lastPersisted.current = serialised;
      publishPersistenceDurability("saved");
    } catch {
      publishPersistenceDurability("degraded", "This change is not safely saved locally.");
    }
  }, [cloudIsolated, hasHydratedLocalState, state]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      let localStorage: Storage;
      try { localStorage = window.localStorage; } catch { publishPersistenceDurability("degraded", "Local storage is unavailable."); return; }
      if (event.storageArea !== localStorage || cloudIsolated) return;
      if (event.key === appStateStorageKeys.state && event.newValue) {
        if (localStorage.getItem(appStateStorageKeys.pendingWorkoutResult)) return;
        const restored = hydrateStoredAppState(event.newValue, normaliseRef.current);
        if (!restored) return;
        lastPersisted.current = serialisePersistedAppState(restored);
        hydrateRef.current(restored);
      }
      if (event.key === appStateStorageKeys.workoutCursor) {
        const cursor = parseWorkoutCursor(event.newValue, today);
        if (cursor) restoreCursorRef.current(cursor);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [cloudIsolated, today]);

  const replacePersistedState = useCallback((next: AppState): boolean => {
    try {
      const serialised = serialisePersistedAppState(next);
      window.localStorage.setItem(appStateStorageKeys.state, serialised);
      lastPersisted.current = serialised;
      publishPersistenceDurability("saved");
      return true;
    } catch {
      publishPersistenceDurability("degraded", "This change is not safely saved locally.");
      return false;
    }
  }, []);

  const persistWorkoutResultState = useCallback((next: AppState): boolean => {
    let markerWritten = false;
    try {
      const serialised = serialisePersistedAppState(next);
      window.localStorage.setItem(appStateStorageKeys.pendingWorkoutResult, "pending");
      markerWritten = true;
      window.localStorage.setItem(appStateStorageKeys.state, serialised);
      lastPersisted.current = serialised;
      publishPersistenceDurability("saved");
      return true;
    } catch {
      if (markerWritten) {
        try { window.localStorage.removeItem(appStateStorageKeys.pendingWorkoutResult); } catch { /* unavailable storage */ }
      }
      publishPersistenceDurability("degraded", "This workout result is not safely saved locally.");
      return false;
    }
  }, []);

  const saveWorkoutCursor = useCallback((cursor: WorkoutCursor) => {
    if (!hasHydratedLocalState) return;
    try { window.localStorage.setItem(appStateStorageKeys.workoutCursor, JSON.stringify(cursor)); } catch { /* optional cursor */ }
  }, [hasHydratedLocalState]);

  const clearPersistedState = useCallback((storage?: BrowserStorage) => {
    try {
      const target = storage || window.localStorage;
      target.removeItem(appStateStorageKeys.state);
      target.removeItem(appStateStorageKeys.workoutCursor);
    } catch {
      publishPersistenceDurability("degraded", "Local data could not be cleared safely.");
    }
    lastPersisted.current = undefined;
  }, []);

  return { hasHydratedLocalState, replacePersistedState, persistWorkoutResultState, saveWorkoutCursor, clearPersistedState };
}
