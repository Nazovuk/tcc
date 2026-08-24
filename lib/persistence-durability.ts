export type PersistenceDurabilityState = "saved" | "queued" | "degraded";

export const persistenceDurabilityEvent = "tcc-persistence-durability";

export function publishPersistenceDurability(
  state: PersistenceDurabilityState,
  reason?: string
) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(persistenceDurabilityEvent, { detail: { state, reason } }));
}
