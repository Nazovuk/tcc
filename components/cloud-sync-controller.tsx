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
import { appStateStorageKeys, serialisePersistedAppState } from "@/lib/app-state-persistence";
import { criticalStateCommitEvent, publishPersistenceDurability, type CriticalStateCommitDetail } from "@/lib/persistence-durability";

const TELEMETRY_EVENT = "tcc-cloud-telemetry";
const COMMAND_EVENT = "tcc-cloud-command";
const OWNER_KEY = "tcc-cloud-owner-v1";
const FRESHNESS_KEY = "tcc-cloud-last-refresh-v1";
const REFRESH_INTERVAL_MS = 5 * 60_000;
const COMMIT_READBACK_DELAYS_MS = [1_500, 3_000, 6_000, 12_000, 30_000] as const;

export type CloudCommand = "sync" | "load" | "refresh";
export type CloudCommandRequest = {
  command: CloudCommand;
  respond: (result: Promise<string>) => void;
};

const cloudNotReady = "Cloud Sync is getting ready. Try again in a moment.";
const cloudPending = "Device changes are pending. Use Sync now before loading cloud data.";
const cloudChanged = "Device data changed during the load. Try again.";

function containsWorkoutHistory(candidate: AppState, expected: AppState) {
  return expected.sessions.every((expectedSession) => {
    const session = candidate.sessions.find((item) => item.id === expectedSession.id);
    if (!session || (expectedSession.completed && !session.completed)) return false;
    return expectedSession.results.every((expectedResult) => session.results.some((result) =>
      result.exerciseId === expectedResult.exerciseId
      && result.completedAt === expectedResult.completedAt
      && result.status === expectedResult.status
    ));
  });
}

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
  const localMutationVersion = useRef(0);
  const unacknowledgedWorkoutResult = useRef(false);
  const criticalQueueEnqueued = useRef(false);
  const pendingCriticalState = useRef<AppState>();
  const commitReadbackAttempt = useRef(0);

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

  const refresh = useCallback(async (mode: "load" | "background" | "commit" = "background") => {
    const client = createSupabaseBrowserClient();
    const id = userId.current;
    if (!client || !id || !ready.current) return cloudNotReady;
    const refreshMutationVersion = localMutationVersion.current;
    const refreshState = latestState.current;
    let pendingWorkoutResult = false;
    try { pendingWorkoutResult = Boolean(window.localStorage.getItem(appStateStorageKeys.pendingWorkoutResult)); } catch { /* IndexedDB recovery remains available */ }
    if (mode !== "commit" && (unacknowledgedWorkoutResult.current || pendingWorkoutResult)) return cloudPending;
    try {
      if (!navigator.onLine) return "You’re offline. Connect to load cloud data.";
      const queue = await cloudQueueTelemetry(id);
      if (queue.pendingCount) return cloudPending;
      const snapshot = await fetchCloudState(client, id);
      if (snapshot.state?.migration_status !== "complete") return "No cloud backup is available to load.";
      const remaining = await cloudQueueTelemetry(id);
      if (remaining.pendingCount || userId.current !== id || latestState.current !== refreshState
        || localMutationVersion.current !== refreshMutationVersion
        || (mode !== "commit" && unacknowledgedWorkoutResult.current)) return cloudChanged;
      const hydrated = hydrateCloudState(latestState.current, snapshot);
      if (mode === "commit") {
        const expected = pendingCriticalState.current;
        if (!expected || !containsWorkoutHistory(hydrated, expected)) {
          const delay = COMMIT_READBACK_DELAYS_MS[Math.min(commitReadbackAttempt.current, COMMIT_READBACK_DELAYS_MS.length - 1)];
          commitReadbackAttempt.current += 1;
          publishPersistenceDurability("queued");
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => { void refresh("commit"); }, delay);
          return;
        }
        commitReadbackAttempt.current = 0;
        criticalQueueEnqueued.current = false;
        unacknowledgedWorkoutResult.current = false;
        pendingCriticalState.current = undefined;
        try { window.localStorage.removeItem(appStateStorageKeys.pendingWorkoutResult); } catch { /* durability notice already reports unavailable storage */ }
      }
      let owner: string | null = null;
      try { owner = window.localStorage.getItem(OWNER_KEY); } catch { publishPersistenceDurability("degraded", "Local storage is unavailable."); }
      if (mode === "load" || owner === id) {
        hydrateWithoutQueue(snapshot);
      } else {
        return "Use Load cloud to load the cloud data for this account.";
      }
      const refreshedAt = new Date().toISOString();
      try { window.localStorage.setItem(FRESHNESS_KEY, refreshedAt); } catch { publishPersistenceDurability("degraded", "Local storage is unavailable."); }
      await telemetry(id, { state: "synced", lastCloudRefreshAt: refreshedAt });
      return "Cloud data loaded on this device.";
    } catch (error) {
      await telemetry(id, { state: "error", lastError: error instanceof Error ? error.message.slice(0, 160) : "Cloud refresh failed." });
      return "Couldn’t load cloud data. Try again.";
    }
  }, [hydrateWithoutQueue, telemetry]);

  const flush = useCallback(async (forceRetry = false) => {
    const client = createSupabaseBrowserClient();
    const id = userId.current;
    if (!client || !id || !ready.current) return cloudNotReady;
    if (!navigator.onLine) {
      await telemetry(id, { state: "offline" });
      return "You’re offline. Connect to sync.";
    }
    await telemetry(id, { state: "syncing" });
    try {
      if (forceRetry) await retryCloudMutations(id);
      const result = await processCloudQueue(client, id, latestState.current);
      const syncedAt = result.report?.completedAt;
      if (result.processed && result.telemetry.pendingCount && !result.telemetry.retryAt) {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => { void flush(); }, 150);
      } else if (result.processed) {
        await refresh(criticalQueueEnqueued.current ? "commit" : "background");
      }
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
      publishPersistenceDurability(result.telemetry.pendingCount || criticalQueueEnqueued.current ? "queued" : "saved");
      if (conflict) return "Cloud kept a newer change from another device. Review your data before editing.";
      if (result.telemetry.pendingCount || criticalQueueEnqueued.current) return "Changes are still waiting to sync.";
      return result.processed ? "Changes synced." : "No device changes to sync.";
    } catch (error) {
      await telemetry(id, { state: "error", lastError: error instanceof Error ? error.message.slice(0, 160) : "Cloud sync failed." });
      const queue = await cloudQueueTelemetry(id).catch(() => ({ pendingCount: 0, failedCount: 0, retryAt: undefined }));
      if (queue.pendingCount) publishPersistenceDurability("queued");
      return "Couldn’t sync device changes. Try again.";
    }
  }, [refresh, telemetry]);

  const queueCurrentState = useCallback(async (important = false, mutation: { entityType?: "tombstone"; entityId?: string; operation?: "delete" } = {}, deliveryOnly = false, snapshot = latestState.current) => {
    const id = userId.current;
    if (!id) return false;
    const intent = createCloudStateSyncIntent(cloudBaseline.current, snapshot, revisions.current);
    if (!mutation.entityType && !intent.domains.length && !deliveryOnly) return false;
    try {
      await enqueueCloudMutation(id, {
        ...(mutation.entityType ? mutation : { entityType: "cloud-state", entityId: "current", operation: "upsert" }),
        stateDomains: intent.domains,
        expectedRevisions: intent.expectedRevisions,
        stateSnapshot: serialisePersistedAppState(snapshot)
      });
      publishPersistenceDurability("queued");
    } catch (error) {
      publishPersistenceDurability("degraded", error instanceof Error ? error.message : "Cloud mutation was not durably queued.");
      throw error;
    }
    await telemetry(id);
    window.clearTimeout(timer.current);
    if (ready.current) timer.current = window.setTimeout(() => { void flush(); }, important ? 150 : 1_500);
    return true;
  }, [flush, telemetry]);

  useEffect(() => {
    const onCriticalCommit = (event: Event) => {
      const detail = (event as CustomEvent<CriticalStateCommitDetail>).detail;
      if (!detail?.state || typeof detail.accept !== "function") return;
      localMutationVersion.current += 1;
      unacknowledgedWorkoutResult.current = true;
      pendingCriticalState.current = detail.state;
      commitReadbackAttempt.current = 0;
      const delivery = queueCurrentState(true, {}, true, detail.state)
        .then((queued) => {
          criticalQueueEnqueued.current = Boolean(queued);
          return Boolean(queued);
        })
        .catch(() => false);
      detail.accept(delivery);
    };
    window.addEventListener(criticalStateCommitEvent, onCriticalCommit);
    return () => window.removeEventListener(criticalStateCommitEvent, onCriticalCommit);
  }, [queueCurrentState]);

  useEffect(() => {
    const browserClient = createSupabaseBrowserClient();
    if (!browserClient) return;
    let active = true;
    async function start(client: NonNullable<ReturnType<typeof createSupabaseBrowserClient>>) {
      if (bootstrapping.current) return;
      bootstrapping.current = true;
      const bootstrapMutationVersion = localMutationVersion.current;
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
        let pendingWorkoutResult = false;
        try { pendingWorkoutResult = Boolean(window.localStorage.getItem(appStateStorageKeys.pendingWorkoutResult)); } catch { /* IndexedDB recovery remains available */ }
        const criticalMutationPending = unacknowledgedWorkoutResult.current || pendingWorkoutResult || localMutationVersion.current !== bootstrapMutationVersion;
        const decision = criticalMutationPending ? "preserve-local" : decideCloudBootstrap(owner, id, queue.pendingCount);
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
        if (criticalMutationPending && !queue.pendingCount) {
          pendingCriticalState.current = latestState.current;
          const queued = await queueCurrentState(true, {}, true, latestState.current);
          criticalQueueEnqueued.current = Boolean(queued);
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
  }, [flush, hydrateWithoutQueue, onAccountIsolation, queueCurrentState, telemetry]);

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
      const { command, respond } = (event as CustomEvent<CloudCommandRequest>).detail;
      if (!resumeOrBootstrap()) {
        respond(Promise.resolve(cloudNotReady));
        return;
      }
      respond((command === "sync" ? flush(true) : refresh(command === "load" ? "load" : "background"))
        .then(message => message ?? cloudNotReady));
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(COMMAND_EVENT, onCommand);
    return () => { window.removeEventListener("online", onOnline); document.removeEventListener("visibilitychange", onVisibility); window.removeEventListener(COMMAND_EVENT, onCommand); };
  }, [flush, refresh]);

  return null;
}

export const cloudSyncEvents = { telemetry: TELEMETRY_EVENT, command: COMMAND_EVENT };
