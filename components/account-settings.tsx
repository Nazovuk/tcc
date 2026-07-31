"use client";

import { Cloud, Download, ExternalLink, Loader2, LogIn, LogOut, RefreshCcw, ShieldAlert, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cloudSyncEvents } from "@/components/cloud-sync-controller";
import { GoogleHealthSettingsPanel } from "@/components/google-health-settings";
import { getSupabaseCapability } from "@/lib/supabase/config";
import type { AuthViewState } from "@/lib/auth";
import { clearCloudMutations, cloudSchemaIsReady, fetchCloudState, hydrateCloudState, summarizeLocalData, syncLocalState, type CloudDataStatus, type CloudImportReport, type CloudSyncTelemetry } from "@/lib/cloud-sync";
import type { AppState } from "@/lib/types";

function userLabel(user: User) {
  const metadataName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "";
  return metadataName || user.email || "TCC member";
}

export function AccountSettingsPanel({ state, onHydrate, onExportBackup }: { state: AppState; onHydrate: (state: AppState) => void; onExportBackup: () => void }) {
  const capability = getSupabaseCapability();
  const [viewState, setViewState] = useState<AuthViewState>(capability.configured ? "loading" : "unavailable");
  const [user, setUser] = useState<User | null>(null);
  const [message, setMessage] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [clearLocalOpen, setClearLocalOpen] = useState(false);
  const [clearLocalConfirmation, setClearLocalConfirmation] = useState("");

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    let active = true;

    supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setViewState("signed-out");
        setMessage("Your previous session has expired. Sign in again when cloud features are configured.");
        return;
      }
      setUser(data.user);
      setViewState(data.user ? "signed-in" : "signed-out");
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      setViewState(session?.user ? "signed-in" : "signed-out");
    });
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  async function signIn() {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    setMessage("");
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent("/?tab=settings")}`;
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
    if (error) {
      setViewState("error");
      setMessage("Google sign-in could not start. Check the Supabase provider and redirect URL setup.");
    }
  }

  async function signOut() {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    setMessage("");
    const { error } = await supabase.auth.signOut();
    if (error) {
      setMessage("Sign-out could not complete. Refresh this page and try again.");
      return;
    }
    if (user) await clearCloudMutations(user.id);
    setUser(null);
    setViewState("signed-out");
  }

  async function deleteAccount() {
    if (deleteConfirmation !== "DELETE") return;
    const cloudUserId = user?.id;
    setDeleting(true);
    setMessage("");
    try {
      const response = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmation: deleteConfirmation }),
        cache: "no-store"
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Account deletion could not complete.");
      if (cloudUserId) await clearCloudMutations(cloudUserId);
      await createSupabaseBrowserClient()?.auth.signOut();
      setUser(null);
      setViewState("signed-out");
      setDeleteOpen(false);
      setDeleteConfirmation("");
      setMessage("Your cloud account was deleted. This device's local TCC data was not changed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Account deletion could not complete.");
    } finally {
      setDeleting(false);
    }
  }

  async function clearLocalDeviceData() {
    if (clearLocalConfirmation !== "CLEAR LOCAL") return;
    if (user) await clearCloudMutations(user.id);
    window.localStorage.removeItem("tcc-state-v1");
    window.localStorage.removeItem("tcc-workout-cursor-v1");
    window.location.reload();
  }

  return (
    <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-white">Account</h3>
          <p className="mt-1 text-xs text-white/60">Sign-in is separate from future Google Health consent.</p>
        </div>
        <Cloud size={19} className="shrink-0 text-aqua" aria-hidden="true" />
      </div>

      {!capability.configured && (
        <div className="mt-3 space-y-2 text-white/65">
          <p className="font-semibold text-white">Local-only mode</p>
          <p className="text-xs">Your TCC workout and body data stays in this browser. Cloud sign-in is unavailable until the owner completes Supabase setup.</p>
        </div>
      )}

      {capability.configured && viewState === "loading" && (
        <div className="mt-3 flex items-center gap-2 text-white/65"><Loader2 size={16} className="animate-spin" /> Checking account session</div>
      )}

      {capability.configured && (viewState === "signed-out" || viewState === "error") && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-white/65">Sign in to establish your TCC identity. Existing workout and body data remains only on this device until Phase B cloud migration is enabled.</p>
          <button type="button" onClick={signIn} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-aqua px-3 font-bold text-night">
            <LogIn size={17} /> Sign in with Google
          </button>
        </div>
      )}

      {capability.configured && viewState === "signed-in" && user && (
        <div className="mt-3 space-y-3">
          <div className="flex items-center gap-3 rounded-md bg-night/55 p-3">
            {typeof user.user_metadata?.avatar_url === "string" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.user_metadata.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
            ) : <div className="flex h-9 w-9 items-center justify-center rounded-full bg-aqua/15 font-bold text-aqua">{userLabel(user).slice(0, 1).toUpperCase()}</div>}
            <div className="min-w-0"><p className="truncate font-semibold text-white">{userLabel(user)}</p><p className="truncate text-xs text-white/55">{user.email}</p></div>
          </div>
          <CloudMigrationPanel user={user} state={state} onHydrate={onHydrate} onExportBackup={onExportBackup} />
          <GoogleHealthSettingsPanel />
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={signOut} className="flex h-11 items-center justify-center gap-2 rounded-lg bg-white/[0.08] font-bold text-white"><LogOut size={16} /> Sign out</button>
            <a href="https://myaccount.google.com/" target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-lg bg-white/[0.08] font-bold text-white"><ExternalLink size={16} /> Google account</a>
          </div>
          <button type="button" onClick={() => setDeleteOpen((open) => !open)} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-ember/40 bg-ember/10 font-bold text-ember"><Trash2 size={16} /> Delete TCC cloud account</button>
          {deleteOpen && (
            <div className="space-y-3 rounded-md border border-ember/35 bg-night/70 p-3">
              <p className="flex gap-2 text-xs text-white/70"><ShieldAlert size={16} className="shrink-0 text-ember" />This deletes your Supabase profile and TCC authentication account. It does not delete this browser's local TCC data.</p>
              <label className="block text-xs text-white/65">Type DELETE to confirm<input value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} className="mt-1 h-10 w-full rounded-md border border-white/10 bg-night px-3 text-white outline-none focus:border-ember" /></label>
              <button type="button" disabled={deleteConfirmation !== "DELETE" || deleting} onClick={deleteAccount} className="flex h-10 w-full items-center justify-center rounded-md bg-ember font-bold text-night disabled:opacity-40">{deleting ? "Deleting..." : "Confirm deletion"}</button>
            </div>
          )}
          <button type="button" onClick={() => setClearLocalOpen((open) => !open)} className="h-10 w-full rounded-lg border border-white/15 bg-white/[0.04] font-bold text-white/80">Clear local device data</button>
          {clearLocalOpen && <div className="space-y-2 rounded-md border border-white/15 bg-night/70 p-3"><p className="text-xs text-white/65">This only clears this browser&apos;s TCC state and pending sync markers. It does not delete your cloud account or cloud data.</p><label className="block text-xs text-white/65">Type CLEAR LOCAL to confirm<input value={clearLocalConfirmation} onChange={(event) => setClearLocalConfirmation(event.target.value)} className="mt-1 h-10 w-full rounded-md border border-white/10 bg-night px-3 text-white outline-none focus:border-ember" /></label><button type="button" disabled={clearLocalConfirmation !== "CLEAR LOCAL"} onClick={clearLocalDeviceData} className="h-10 w-full rounded-md bg-white/[0.12] font-bold text-white disabled:opacity-40">Clear this device</button></div>}
        </div>
      )}

      {message && <p role="status" className="mt-3 text-xs text-white/70">{message}</p>}
      <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-xs text-aqua underline-offset-2">
        <Link href="/privacy" className="underline">Privacy</Link><Link href="/terms" className="underline">Terms</Link><Link href="/deletion" className="underline">Deletion instructions</Link>
      </div>
    </section>
  );
}

function CloudMigrationPanel({ user, state, onHydrate, onExportBackup }: { user: User; state: AppState; onHydrate: (state: AppState) => void; onExportBackup: () => void }) {
  const [ready, setReady] = useState<boolean | null>(null);
  const [status, setStatus] = useState<CloudDataStatus>("signed-in-unsynced");
  const [report, setReport] = useState<CloudImportReport | null>(null);
  const [message, setMessage] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const [telemetry, setTelemetry] = useState<CloudSyncTelemetry | null>(null);
  const summary = summarizeLocalData(state);

  useEffect(() => {
    const client = createSupabaseBrowserClient();
    if (!client) return;
    let active = true;
    cloudSchemaIsReady(client).then(async (schemaReady) => {
      if (!active) return;
      setReady(schemaReady);
      if (!schemaReady) return;
      try {
        const snapshot = await fetchCloudState(client, user.id);
        if (!active) return;
        setStatus(snapshot.state?.migration_status === "complete" ? "synced" : "signed-in-unsynced");
      } catch {
        if (active) setStatus("sync-error");
      }
    });
    return () => { active = false; };
  }, [user.id]);

  useEffect(() => {
    const receiveTelemetry = (event: Event) => setTelemetry((event as CustomEvent<CloudSyncTelemetry>).detail);
    window.addEventListener(cloudSyncEvents.telemetry, receiveTelemetry);
    return () => window.removeEventListener(cloudSyncEvents.telemetry, receiveTelemetry);
  }, []);

  function command(command: "sync" | "load" | "refresh") {
    window.dispatchEvent(new CustomEvent(cloudSyncEvents.command, { detail: command }));
  }

  async function migrateOrSync() {
    const client = createSupabaseBrowserClient();
    if (!client) return;
    setWorking(true);
    setStatus("migration-in-progress");
    setMessage("");
    try {
      const nextReport = await syncLocalState(client, user.id, state);
      setReport(nextReport);
      setStatus("synced");
      setMessage("Cloud migration completed. Local TCC data remains on this device.");
      command("refresh");
    } catch {
      setStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline-cached" : "sync-error");
      setMessage("Cloud migration did not complete. Nothing was cleared; review the backup and retry when connected.");
    } finally {
      setWorking(false);
      setConfirming(false);
    }
  }

  async function hydrate() {
    const client = createSupabaseBrowserClient();
    if (!client) return;
    setWorking(true);
    try {
      const snapshot = await fetchCloudState(client, user.id);
      if (!snapshot.state) throw new Error("No cloud state");
      onHydrate(hydrateCloudState(state, snapshot));
      setStatus("synced");
      setMessage("Cloud data loaded into this device cache. Photos remain local to their original device.");
    } catch {
      setStatus("sync-error");
      setMessage("Cloud data could not be loaded. Your current device data is unchanged.");
    } finally { setWorking(false); }
  }

  if (ready === false) return <p className="rounded-md border border-white/10 bg-night/50 p-3 text-xs text-white/60">Cloud migration is prepared but unavailable until the Phase B Supabase migration is applied.</p>;
  if (ready === null) return <p className="text-xs text-white/55">Checking cloud migration availability...</p>;

  return <div className="space-y-3 rounded-md border border-aqua/20 bg-night/45 p-3 text-xs">
    {status === "synced" ? <>
      <p className="font-semibold text-aqua">Cloud synchronisation: Active</p>
      <p className="text-white/65">Cloud data is available for this account. This device retains a local offline cache.</p>
      <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => command("load")} disabled={working} className="flex h-10 items-center justify-center gap-2 rounded-md bg-white/[0.08] font-bold text-white"><RefreshCcw size={15} /> Load cloud</button><button type="button" onClick={() => command("sync")} disabled={working} className="flex h-10 items-center justify-center gap-2 rounded-md bg-aqua font-bold text-night"><RefreshCcw size={15} /> Sync now</button></div>
    </> : <>
      <p className="rounded-md border border-aqua/20 bg-aqua/5 p-3 text-xs text-white/70"><strong className="text-aqua">Cloud synchronisation: Not enabled yet.</strong> Your TCC workout and body data are still stored only on this device.</p>
      <p className="font-semibold text-white">Cloud migration is not started</p>
      <p className="text-white/65">Detected on this device: {summary.sessions} sessions, {summary.exerciseResults} exercise results, and {summary.bodyMeasurements} body measurements. Existing browser data will remain available.</p>
      <p className="text-white/55">Progress photographs ({summary.progressPhotosKeptLocal}) remain local; only safe metadata can be synced.</p>
      <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setReviewing((value) => !value)} className="h-10 rounded-md bg-white/[0.08] font-bold text-white">Review local data</button><button type="button" onClick={onExportBackup} className="flex h-10 items-center justify-center gap-2 rounded-md bg-white/[0.08] font-bold text-white"><Download size={15} /> Export backup</button></div>
      {reviewing && <p className="rounded-md bg-white/[0.05] p-2 text-white/65">Only durable sessions/results, measurements, settings, programme/progression, notes, deload history, AI Coach preferences, and photo metadata will be uploaded. No Google Health data is involved.</p>}
      {!confirming ? <button type="button" onClick={() => setConfirming(true)} className="h-10 w-full rounded-md bg-aqua font-bold text-night">Migrate to cloud</button> : <div className="space-y-2 rounded-md border border-aqua/30 p-2"><p className="text-white/70">Confirm migration. This uploads the reviewed local data but does not clear this device.</p><button type="button" onClick={migrateOrSync} disabled={working} className="h-10 w-full rounded-md bg-aqua font-bold text-night">{working ? "Migrating..." : "Confirm cloud migration"}</button></div>}
    </>}
    {report && <p className="text-white/60">Imported {report.sessions} sessions, {report.exerciseResults} results, and {report.bodyMeasurements} measurements. Skipped duplicates: {report.skippedDuplicates}. Invalid: {report.invalidRecords}.</p>}
    {status === "synced" && telemetry && <div className="space-y-1 rounded-md bg-white/[0.05] p-2 text-white/60"><p>Offline cache: available</p><p>{telemetry.state === "offline" ? "Sync paused while offline." : telemetry.state === "syncing" ? "Synchronising changes..." : telemetry.pendingCount ? `${telemetry.pendingCount} pending change${telemetry.pendingCount === 1 ? "" : "s"}.` : telemetry.lastSuccessfulSyncAt ? `Last synced: ${new Date(telemetry.lastSuccessfulSyncAt).toLocaleString()}` : "Changes sync automatically when available."}</p>{telemetry.failedCount > 0 && <p className="text-ember">{telemetry.failedCount} change${telemetry.failedCount === 1 ? "" : "s"} need attention. {telemetry.lastError || "Try Sync now."}</p>}</div>}
    {message && <p role="status" className="text-white/70">{message}</p>}
  </div>;
}
