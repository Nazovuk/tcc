import type { AppState } from "@/lib/types";

export type PersistenceDurabilityState = "committing" | "saved" | "queued" | "degraded";

export const persistenceDurabilityEvent = "tcc-persistence-durability";
export const criticalStateCommitEvent = "tcc-critical-state-commit";

export type CriticalStateCommitDetail = {
  state: AppState;
  accept: (delivery: Promise<boolean>) => void;
};

export function publishPersistenceDurability(
  state: PersistenceDurabilityState,
  reason?: string
) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(persistenceDurabilityEvent, { detail: { state, reason } }));
}

/** Requests an IndexedDB-backed Cloud queue snapshot without coupling the app shell to auth. */
export function requestCriticalStateQueue(state: AppState): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  let delivery: Promise<boolean> | undefined;
  const detail: CriticalStateCommitDetail = {
    state,
    accept(candidate) {
      if (!delivery) delivery = candidate;
    }
  };
  window.dispatchEvent(new CustomEvent<CriticalStateCommitDetail>(criticalStateCommitEvent, { detail }));
  return delivery || Promise.resolve(false);
}
