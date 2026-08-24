"use client";

import { useCallback, useEffect, useRef } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  cloudPendingStateDomains,
  cloudQueueTelemetry,
  cloudMutationChanges,
  cloudMutationFingerprints,
  cloudStateRevisions,
  cloudSchemaIsReady,
  createCloudStateBackfillIntent,
  createCloudStateSyncIntent,
  decideCloudBootstrap,
  enqueueCloudMutation,
  fetchCloudState,
  hydrateCloudState,
  processCloudQueue,
  recoverQueuedStateSnapshot,
  retryCloudMutations,
  type CloudStateRevisions,
  type CloudSyncTelemetry
} from "@/lib/cloud-sync";
import type { AppState } from "@/lib/types";
import { bodyCheckIns } from "@/lib/body-checkins";
import { runLegacyCloudQueueMaintenanceFromUrl } from "@/lib/cloud-queue-maintenance";
import { serialisePersistedAppState } from "@/lib/app-state-persistence";
import { publishPersistenceDurability } from "@/lib/persistence-durability";

const TELEMETRY_EVENT = "tcc-cloud-telemetry";
const COMMAND_EVENT = "tcc-cloud-command";
const OWNER_KEY = "tcc-cloud-owner-v1";
const FRESHNESS_KEY = "tcc-cloud-last-refresh-v1";
const REFRESH_INTERVAL_MS = 5 * 60_000;

type CloudCommand = "sync" | "load" | "refresh";

function emit(telemetry: CloudSyncTelemetry) {
  window.dispatchEvent(new CustomEvent<CloudSyncTelemetry>(TELEMETRY_EVENT, { detail: telemetry }));
}

function mutationSummary(state: AppState) {
  return {
    completedSessions: state.sessions.filter((session) => session.completed).length,
    metrics: bodyCheckIns(state).length,
    tombstones: state.tombstones?.length || 0
  };
}

/**
 * A single browser-context coordinator: local state is written first by Home,
 * then this component coalesces an idempotent canonical-state delivery request.
 */
export function CloudSyncController({ state, onHydrate, onAccountIsolation }: { state: AppState; onHydrate: (state: AppState) => void; onAccountIsolation: () => void }) {
  const latestState = useRef(state);
  const userId = useRef<string>();
  const ready = useRef(false);
  const initialFingerprints = useRef<ReturnType<typeof cloudMutationFingerprints>>();
  const cloudBaseline = useRef<AppState>();
  const revisions = useRef<CloudStateRevisions>({});
  const previousSummary = useRef(mutationSummary(state));
  const timer = useRef<number>();
  const bootstrapping = useRef(false);
  const bootstrap = useRef<() => void>();

  latestState.current = state;

  const telemetry = useCallback(async (id: string, patch: Partial<CloudSyncTelemetry> = {}) => {
    const queue = await cloudQueueTelemetry(id);
    emit({
      state: queue.failedCount ? "error" : queue.pendingCount ? "pending" : "synced",
      pendingCount: queue.pendingCount,
      failedCount: queue.failedCount,
      retryAt: queue.retryAt,
      ...patch
    });
  }, []);

  const hydrateWithoutQueue = useCallback((snapshot: Awaited<ReturnType<typeof fetchCloudState>>) => {
    const hydrated = hydrateCloudState(latestState.current, snapshot);
    cloudBaseline.current = hydrated;
    revisions.current = cloudStateRevisions(snapshot.state);
    initialFingerprints.current = cloudMutationFingerprints(hydrated);
    previousSummary.current = mutationSummary(hydrated);
    latestState.current = hydrated;
    onHydrate(hydrated);
  }, [onHydrate]);

  const refresh = useCallback(async (mode: "load" | "background" = "background") => {
    const client = createSupabaseBrowserClient();
    const id = userId.current;
    if (!client || !id || !ready.current) return;
    const queue = await cloudQueueTelemetry(id);
    if (queue.pendingCount) {
      if (mode === "load") await telemetry(id, { state: "attention", lastError: "Sync pending changes before loading cloud data." });
      return;
    }
    try {
      const snapshot = await fetchCloudState(client, id);
      if (snapshot.state?.migration_status !== "complete") return;
      let owner: string | null = null;
      try { owner = window.localStorage.getItem(OWNER_KEY); } catch { publishPersistenceDurability("degraded", "Local storage is unavailable."); }
      if (mode === "load" || owner === id) {
        hydrateWithoutQueue(snapshot);
      }
      const refreshedAt = new Date().toISOString();
      try { window.localStorage.setItem(FRESHNESS_KEY, refreshedAt); } catch { publishPersistenceDurability("degraded", "Local storage is unavailable."); }
      await telemetry(id, { state: "synced", lastCloudRefreshAt: refreshedAt });
    } catch (error) {
      await telemetry(id, { state: "error", lastError: error instanceof Error ? error.message.slice(0, 160) : "Cloud refresh failed." });
    }
  }, [hydrateWithoutQueue, telemetry]);

  const flush = useCallback(async (forceRetry = false) => {
    const client = createSupabaseBrowserClient();
    const id = userId.current;
    if (!client || !id || !ready.current) return;
    if (!navigator.onLine) {
      await telemetry(id, { state: "offline" });
      return;
    }
    await telemetry(id, { state: "syncing" });
    try {
      if (forceRetry) await retryCloudMutations(id);
      const result = await processCloudQueue(client, id, latestState.current);
      const syncedAt = result.report?.completedAt;
      if (result.processed) await refresh("background");
      const conflict = result.report?.conflicts[0];
      await telemetry(id, {
        state: conflict ? "attention" : result.telemetry.pendingCount ? "pending" : "synced",
        lastSuccessfulSyncAt: syncedAt,
        ...(conflict ? {
          conflictCount: result.report?.conflicts.length,
          lastConflictResolution: conflict.resolution,
          lastError: "A newer change from another device was kept. This device refreshed from cloud."
        } : {})
      });
      publishPersistenceDurability(result.telemetry.pendingCount ? "queued" : "saved");
    } catch (error) {
      await telemetry(id, { state: "error", lastError: error instanceof Error ? error.message.slice(0, 160) : "Cloud sync failed." });
      const queue = await cloudQueueTelemetry(id).catch(() => ({ pendingCount: 0, failedCount: 0, retryAt: undefined }));
      if (queue.pendingCount) publishPersistenceDurability("queued");
    }
  }, [refresh, telemetry]);

  const queueCurrentState = useCallback(async (important = false, mutation: { entityType?: "tombstone"; entityId?: string; operation?: "delete" } = {}, deliveryOnly = false) => {
    const id = userId.current;
    if (!id || !ready.current) return;
    const intent = createCloudStateSyncIntent(cloudBaseline.current, latestState.current, revisions.current);
    if (!mutation.entityType && !intent.domains.length && !deliveryOnly) return;
    try {
      await enqueueCloudMutation(id, {
        ...(mutation.entityType ? mutation : { entityType: "cloud-state", entityId: "current", operation: "upsert" }),
        stateDomains: intent.domains,
        expectedRevisions: intent.expectedRevisions,
        stateSnapshot: serialisePersistedAppState(latestState.current)
      });
      publishPersistenceDurability("queued");
    } catch (error) {
      publishPersistenceDurability("degraded", error instanceof Error ? error.message : "Cloud mutation was not durably queued.");
      throw error;
    }
    await telemetry(id);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void flush(); }, important ? 150 : 1_500);
  }, [flush, telemetry]);

  useEffect(() => {
    const browserClient = createSupabaseBrowserClient();
    if (!browserClient) return;
    let active = true;
    async function start(client: NonNullable<ReturnType<typeof createSupabaseBrowserClient>>) {
      if (bootstrapping.current) return;
      bootstrapping.current = true;
      try {
        ready.current = false;
        const { data, error } = await client.auth.getSession();
        if (!active || error || !data.session?.user) return;
        const id = data.session.user.id;
        userId.current = id;
        const schemaReady = await cloudSchemaIsReady(client);
        if (!active || !schemaReady) return;
        const owner = (() => {
          try { return window.localStorage.getItem(OWNER_KEY); }
          catch { publishPersistenceDurability("degraded", "Local storage is unavailable."); return null; }
        })();
        if (!owner || owner === id) {
          const recovered = await recoverQueuedStateSnapshot(id);
          if (recovered) {
            latestState.current = recovered;
            onHydrate(recovered);
            publishPersistenceDurability("queued");
          }
        }
        const snapshot = await fetchCloudState(client, id);
        if (!active || snapshot.state?.migration_status !== "complete") return;
        ready.current = true;
        await runLegacyCloudQueueMaintenanceFromUrl(id);
        initialFingerprints.current = cloudMutationFingerprints(latestState.current);
        previousSummary.current = mutationSummary(latestState.current);
        const queue = await cloudQueueTelemetry(id);
        const decision = decideCloudBootstrap(owner, id, queue.pendingCount);
        if (decision === "isolate-account") {
          onAccountIsolation();
          await telemetry(id, { state: "attention", lastError: "This device cache belongs to another TCC account. Load cloud only after switching devices or clearing local device data." });
          return;
        }
        const pendingDomains = await cloudPendingStateDomains(id);
        const backfillIntent = createCloudStateBackfillIntent(latestState.current, snapshot.state, pendingDomains);
        if (decision === "hydrate-cloud") {
          hydrateWithoutQueue(snapshot);
          try { window.localStorage.setItem(OWNER_KEY, id); } catch { publishPersistenceDurability("degraded", "Local storage is unavailable."); }
        } else if (decision === "preserve-local") {
          cloudBaseline.current = hydrateCloudState(latestState.current, snapshot);
          revisions.current = cloudStateRevisions(snapshot.state);
          try { window.localStorage.setItem(OWNER_KEY, id); } catch { publishPersistenceDurability("degraded", "Local storage is unavailable."); }
        }
        if (backfillIntent.domains.length) {
          await enqueueCloudMutation(id, {
            entityType: "cloud-state",
            entityId: "current",
            operation: "upsert",
            stateDomains: backfillIntent.domains,
            expectedRevisions: backfillIntent.expectedRevisions,
            stateSnapshot: serialisePersistedAppState(latestState.current)
          });
        }
        const refreshedAt = new Date().toISOString();
        try { window.localStorage.setItem(FRESHNESS_KEY, refreshedAt); } catch { publishPersistenceDurability("degraded", "Local storage is unavailable."); }
        await telemetry(id, { state: "synced", lastCloudRefreshAt: refreshedAt });
        await flush();
      } catch (error) {
        ready.current = false;
        if (active && userId.current) await telemetry(userId.current, { state: "error", lastError: error instanceof Error ? error.message.slice(0, 160) : "Cloud bootstrap failed." });
      } finally {
        bootstrapping.current = false;
      }
    }
    bootstrap.current = () => { void start(browserClient); };
    bootstrap.current();
    const { data: subscription } = browserClient.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
      if (event === "SIGNED_OUT") {
        ready.current = false;
        userId.current = undefined;
        return;
      }
      if (session?.user && session.user.id !== userId.current) void start(browserClient);
    });
    return () => { active = false; bootstrap.current = undefined; subscription.subscription.unsubscribe(); window.clearTimeout(timer.current); };
  }, [flush, hydrateWithoutQueue, onAccountIsolation, telemetry]);

  useEffect(() => {
    if (!ready.current || !userId.current) return;
    const nextFingerprints = cloudMutationFingerprints(state);
    if (!initialFingerprints.current) {
      initialFingerprints.current = nextFingerprints;
      return;
    }
    const changes = cloudMutationChanges(initialFingerprints.current, nextFingerprints);
    const deliveryOnly = changes.workoutHistory || changes.bodyMeasurements || changes.tombstones;
    if (!changes.stateDomains.length && !deliveryOnly) return;
    const nextSummary = mutationSummary(state);
    const important = nextSummary.completedSessions > previousSummary.current.completedSessions || nextSummary.metrics !== previousSummary.current.metrics || nextSummary.tombstones > previousSummary.current.tombstones;
    const newestTombstone = nextSummary.tombstones > previousSummary.current.tombstones ? state.tombstones?.at(-1) : undefined;
    previousSummary.current = nextSummary;
    initialFingerprints.current = nextFingerprints;
    void queueCurrentState(important, newestTombstone ? { entityType: "tombstone", entityId: newestTombstone.clientEntityId, operation: "delete" } : undefined, deliveryOnly).catch(() => undefined);
  }, [queueCurrentState, state]);

  useEffect(() => {
    const resumeOrBootstrap = () => {
      if (!ready.current) {
        bootstrap.current?.();
        return false;
      }
      return true;
    };
    const onOnline = () => {
      if (resumeOrBootstrap()) void flush();
    };
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (!resumeOrBootstrap()) return;
      let freshness: string | null = null;
      try { freshness = window.localStorage.getItem(FRESHNESS_KEY); } catch { publishPersistenceDurability("degraded", "Local storage is unavailable."); }
      const last = Date.parse(freshness || "");
      if (!Number.isFinite(last) || Date.now() - last > REFRESH_INTERVAL_MS) void refresh("background");
      void flush();
    };
    const onCommand = (event: Event) => {
      if (!resumeOrBootstrap()) return;
      const command = (event as CustomEvent<CloudCommand>).detail;
      if (command === "load") void refresh("load");
      else if (command === "refresh") void refresh("background");
      else void flush(true);
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(COMMAND_EVENT, onCommand);
    return () => { window.removeEventListener("online", onOnline); document.removeEventListener("visibilitychange", onVisibility); window.removeEventListener(COMMAND_EVENT, onCommand); };
  }, [flush, refresh]);

  return null;
}

export const cloudSyncEvents = { telemetry: TELEMETRY_EVENT, command: COMMAND_EVENT };
