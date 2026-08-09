"use client";

import { useCallback, useEffect, useRef } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  cloudPendingStateDomains,
  cloudQueueTelemetry,
  cloudStateRevisions,
  cloudSchemaIsReady,
  createCloudStateBackfillIntent,
  createCloudStateSyncIntent,
  decideCloudBootstrap,
  enqueueCloudMutation,
  fetchCloudState,
  hydrateCloudState,
  processCloudQueue,
  retryCloudMutations,
  type CloudStateRevisions,
  type CloudSyncTelemetry
} from "@/lib/cloud-sync";
import type { AppState } from "@/lib/types";
import { bodyCheckIns } from "@/lib/body-checkins";
import { runLegacyCloudQueueMaintenanceFromUrl } from "@/lib/cloud-queue-maintenance";

const TELEMETRY_EVENT = "tcc-cloud-telemetry";
const COMMAND_EVENT = "tcc-cloud-command";
const OWNER_KEY = "tcc-cloud-owner-v1";
const FRESHNESS_KEY = "tcc-cloud-last-refresh-v1";
const REFRESH_INTERVAL_MS = 5 * 60_000;

type CloudCommand = "sync" | "load" | "refresh";

function emit(telemetry: CloudSyncTelemetry) {
  window.dispatchEvent(new CustomEvent<CloudSyncTelemetry>(TELEMETRY_EVENT, { detail: telemetry }));
}

function durableFingerprint(state: AppState) {
  return JSON.stringify({
    programmes: state.programmes,
    activeProgrammeId: state.activeProgrammeId,
    sessions: state.sessions,
    bodyMeasurements: bodyCheckIns(state).map(({ photoFront: _front, photoSide: _side, photoBack: _back, ...checkIn }) => checkIn),
    tombstones: state.tombstones || [],
    settings: state.settings,
    exerciseNotes: state.exerciseNotes,
    deloadDates: state.deloadDates,
    progression: state.progression,
    userProfile: state.userProfile || null,
    initialAssessment: state.initialAssessment || null,
    equipmentProfiles: state.equipmentProfiles || [],
    aiCoachPreferences: state.aiCoach.preferences
  });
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
  const initialFingerprint = useRef<string>();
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
    initialFingerprint.current = durableFingerprint(hydrated);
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
      if (mode === "load" || window.localStorage.getItem(OWNER_KEY) === id) {
        hydrateWithoutQueue(snapshot);
      }
      const refreshedAt = new Date().toISOString();
      window.localStorage.setItem(FRESHNESS_KEY, refreshedAt);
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
    } catch (error) {
      await telemetry(id, { state: "error", lastError: error instanceof Error ? error.message.slice(0, 160) : "Cloud sync failed." });
    }
  }, [refresh, telemetry]);

  const queueCurrentState = useCallback(async (important = false, mutation: { entityType?: "tombstone"; entityId?: string; operation?: "delete" } = {}) => {
    const id = userId.current;
    if (!id || !ready.current) return;
    const intent = createCloudStateSyncIntent(cloudBaseline.current, latestState.current, revisions.current);
    if (!mutation.entityType && !intent.domains.length) return;
    await enqueueCloudMutation(id, {
      ...(mutation.entityType ? mutation : { entityType: "cloud-state", entityId: "current", operation: "upsert" }),
      stateDomains: intent.domains,
      expectedRevisions: intent.expectedRevisions
    });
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
        const snapshot = await fetchCloudState(client, id);
        if (!active || snapshot.state?.migration_status !== "complete") return;
        ready.current = true;
        await runLegacyCloudQueueMaintenanceFromUrl(id);
        initialFingerprint.current = durableFingerprint(latestState.current);
        previousSummary.current = mutationSummary(latestState.current);
        const owner = window.localStorage.getItem(OWNER_KEY);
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
          window.localStorage.setItem(OWNER_KEY, id);
        } else if (decision === "preserve-local") {
          cloudBaseline.current = hydrateCloudState(latestState.current, snapshot);
          revisions.current = cloudStateRevisions(snapshot.state);
          window.localStorage.setItem(OWNER_KEY, id);
        }
        if (backfillIntent.domains.length) {
          await enqueueCloudMutation(id, {
            entityType: "cloud-state",
            entityId: "current",
            operation: "upsert",
            stateDomains: backfillIntent.domains,
            expectedRevisions: backfillIntent.expectedRevisions
          });
        }
        const refreshedAt = new Date().toISOString();
        window.localStorage.setItem(FRESHNESS_KEY, refreshedAt);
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
    const next = durableFingerprint(state);
    if (!initialFingerprint.current) {
      initialFingerprint.current = next;
      return;
    }
    if (next === initialFingerprint.current) return;
    const nextSummary = mutationSummary(state);
    const important = nextSummary.completedSessions > previousSummary.current.completedSessions || nextSummary.metrics !== previousSummary.current.metrics || nextSummary.tombstones > previousSummary.current.tombstones;
    const newestTombstone = nextSummary.tombstones > previousSummary.current.tombstones ? state.tombstones?.at(-1) : undefined;
    previousSummary.current = nextSummary;
    initialFingerprint.current = next;
    void queueCurrentState(important, newestTombstone ? { entityType: "tombstone", entityId: newestTombstone.clientEntityId, operation: "delete" } : undefined);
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
      const last = Date.parse(window.localStorage.getItem(FRESHNESS_KEY) || "");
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
