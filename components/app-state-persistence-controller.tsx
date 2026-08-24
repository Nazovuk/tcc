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

    const restored = hydrateStoredAppState(window.localStorage.getItem(appStateStorageKeys.state), normaliseRef.current);
    if (restored) {
      const serialised = serialisePersistedAppState(restored);
      // A migrated payload is deliberately written once; an unchanged canonical
      // payload establishes the baseline without a redundant storage write.
      lastPersisted.current = window.localStorage.getItem(appStateStorageKeys.state) === serialised ? serialised : undefined;
      hydrateRef.current(restored);
    }

    const cursorValue = window.localStorage.getItem(appStateStorageKeys.workoutCursor);
    const cursor = parseWorkoutCursor(cursorValue, today);
    if (cursor) restoreCursorRef.current(cursor);
    else if (cursorValue) window.localStorage.removeItem(appStateStorageKeys.workoutCursor);

    setHasHydratedLocalState(true);
  }, [today]);

  useEffect(() => {
    if (!hasHydratedLocalState || cloudIsolated) return;
    const serialised = serialisePersistedAppState(state);
    if (!shouldPersistAppState(lastPersisted.current, serialised)) return;
    try {
      window.localStorage.setItem(appStateStorageKeys.state, serialised);
      lastPersisted.current = serialised;
    } catch {
      // Local storage quota must not prevent the hydrated in-memory state from rendering.
    }
  }, [cloudIsolated, hasHydratedLocalState, state]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage || cloudIsolated) return;
      if (event.key === appStateStorageKeys.state && event.newValue) {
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
      return true;
    } catch {
      return false;
    }
  }, []);

  const saveWorkoutCursor = useCallback((cursor: WorkoutCursor) => {
    if (!hasHydratedLocalState) return;
    window.localStorage.setItem(appStateStorageKeys.workoutCursor, JSON.stringify(cursor));
  }, [hasHydratedLocalState]);

  const clearPersistedState = useCallback((storage: BrowserStorage = window.localStorage) => {
    storage.removeItem(appStateStorageKeys.state);
    storage.removeItem(appStateStorageKeys.workoutCursor);
    lastPersisted.current = undefined;
  }, []);

  return { hasHydratedLocalState, replacePersistedState, saveWorkoutCursor, clearPersistedState };
}
