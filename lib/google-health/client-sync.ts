"use client";

import { createClientId } from "@/lib/client-id";
import { GOOGLE_HEALTH_FRESH_MS, isGoogleHealthFresh } from "./freshness";

export { GOOGLE_HEALTH_FRESH_MS };
export const GOOGLE_HEALTH_FOREGROUND_INTERVAL_MS = GOOGLE_HEALTH_FRESH_MS;
export const GOOGLE_HEALTH_FAILURE_COOLDOWN_MS = 15 * 60_000;
const LOCK_KEY = "tcc-google-health-sync-lock-v1";
const FAILURE_KEY = "tcc-google-health-sync-failure-v1";
const LOCK_TTL_MS = 2 * 60_000;

export type GoogleHealthSyncResponse = { success?: boolean; state?: string; message?: string; syncedAt?: string | null };

let inFlight: Promise<GoogleHealthSyncResponse> | null = null;

function storage() {
  try { return window.localStorage; } catch { return null; }
}

export function shouldAutoSync(lastHealthSyncAt?: string | null, now = Date.now()) {
  return !isGoogleHealthFresh(lastHealthSyncAt, now);
}

function failureCoolingDown() {
  const value = Number(storage()?.getItem(FAILURE_KEY) || 0);
  return Number.isFinite(value) && value > 0 && Date.now() - value < GOOGLE_HEALTH_FAILURE_COOLDOWN_MS;
}

function acquireLock() {
  const store = storage();
  if (!store) return true;
  const now = Date.now();
  try {
    const existing = JSON.parse(store.getItem(LOCK_KEY) || "null") as { expiresAt?: number } | null;
    if (existing?.expiresAt && existing.expiresAt > now) return false;
    store.setItem(LOCK_KEY, JSON.stringify({ expiresAt: now + LOCK_TTL_MS, owner: createClientId() }));
    const confirmed = JSON.parse(store.getItem(LOCK_KEY) || "null") as { expiresAt?: number } | null;
    return Boolean(confirmed?.expiresAt && confirmed.expiresAt > now);
  } catch { return true; }
}

function releaseLock() { try { storage()?.removeItem(LOCK_KEY); } catch { /* storage may be unavailable */ } }

async function performSync(manual: boolean): Promise<GoogleHealthSyncResponse> {
  if (!manual) {
    const statusResponse = await fetch("/api/google-health/status", { cache: "no-store" });
    if (!statusResponse.ok) return { success: false, state: "not-connected" };
    const status = await statusResponse.json() as { state?: string; lastHealthSyncAt?: string | null };
    if (status.state !== "connected" || !shouldAutoSync(status.lastHealthSyncAt) || failureCoolingDown()) return { success: false, state: "skipped" };
  }
  if (!acquireLock()) return { success: false, state: "locked" };
  try {
    const response = await fetch("/api/google-health/sync", { method: "POST", cache: "no-store" });
    const result = await response.json() as GoogleHealthSyncResponse;
    if (!response.ok || result.success === false) {
      storage()?.setItem(FAILURE_KEY, String(Date.now()));
      return result;
    }
    storage()?.removeItem(FAILURE_KEY);
    window.dispatchEvent(new Event("tcc-google-health-sync"));
    return result;
  } catch {
    storage()?.setItem(FAILURE_KEY, String(Date.now()));
    return { success: false, state: "error", message: "Google Health sync could not complete." };
  } finally { releaseLock(); }
}

export function requestGoogleHealthSync(manual = false) {
  if (inFlight) return inFlight;
  inFlight = performSync(manual).finally(() => { inFlight = null; });
  return inFlight;
}
