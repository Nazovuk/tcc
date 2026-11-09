"use client";

import { ChevronRight, Cloud, Download, ExternalLink, HeartPulse, Loader2, LogIn, LogOut, RefreshCcw, ShieldAlert, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { AuthChangeEvent, AuthError, Session, User } from "@supabase/supabase-js";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { TccBadge, TccNotice } from "@/components/tcc-ui";
import { AccountAvatar } from "@/components/account-avatar";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cloudSyncEvents, type CloudCommand, type CloudCommandRequest } from "@/components/cloud-sync-controller";
import { GoogleHealthSettingsPanel } from "@/components/google-health-settings";
import { getSupabaseCapability } from "@/lib/supabase/config";
import type { AuthViewState } from "@/lib/auth";
import { clearCloudMutations, cloudCapabilityStatus, fetchCloudState, fullCloudMigrationIsAllowed, hydrateCloudState, indexedDbIsAvailable, summarizeLocalData, syncLocalState, type CloudCapability, type CloudDataStatus, type CloudImportReport, type CloudSyncTelemetry } from "@/lib/cloud-sync";
import { publishPersistenceDurability } from "@/lib/persistence-durability";
import type { AppState } from "@/lib/types";

function userLabel(user: User) {
  return userDisplayName(user) || user.email || "TCC member";
}

function userDisplayName(user: User) {
  return typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name.trim()
    ? user.user_metadata.full_name.trim()
    : null;
}

export function AccountSettingsPanel({ state, onHydrate, onExportBackup, compact = false }: { state: AppState; onHydrate: (state: AppState) => void; onExportBackup: () => void; compact?: boolean }) {
  const capability = getSupabaseCapability();
  const [viewState, setViewState] = useState<AuthViewState>(capability.configured ? "loading" : "unavailable");
  const [user, setUser] = useState<User | null>(null);
  const [message, setMessage] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [clearLocalOpen, setClearLocalOpen] = useState(false);
  const [clearLocalConfirmation, setClearLocalConfirmation] = useState("");
  const [activeDialog, setActiveDialog] = useState<"account" | "cloud" | "health" | null>(null);
  const [cloudReady, setCloudReady] = useState<CloudCapability | null>(null);
  const [healthStatus, setHealthStatus] = useState<{ state: "not-connected" | "connected" | "reconnect-required" | "configuration-error"; lastHealthSyncAt?: string | null } | null>(null);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    let active = true;
    let bootstrapComplete = false;

    const { data: subscription } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
      if (!active) return;
      if (event === "SIGNED_OUT") {
        setUser(null);
        setViewState("signed-out");
        return;
      }
      if (session?.user) {
        setUser(session.user);
        setViewState("signed-in");
        return;
      }
      if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        setViewState("refreshing");
      }
      // INITIAL_SESSION may arrive with null before storage restoration has
      // completed. Only the bootstrap result or an explicit SIGNED_OUT event
      // is allowed to switch the account to signed out.
      if (event === "INITIAL_SESSION" && bootstrapComplete) setViewState("signed-out");
    });

    supabase.auth.getSession().then(({ data, error }: { data: { session: Session | null }; error: AuthError | null }) => {
      if (!active) return;
      bootstrapComplete = true;
      if (error) {
        setViewState("error");
        setMessage("TCC could not verify the current session. Your local data is unchanged.");
        return;
      }
      setUser(data.session?.user ?? null);
      setViewState(data.session?.user ? "signed-in" : "signed-out");
    }).catch(() => {
      if (!active) return;
      bootstrapComplete = true;
      setViewState("error");
      setMessage("TCC could not verify the current session. Your local data is unchanged.");
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!compact || !user) { setCloudReady(null); return; }
    const client = createSupabaseBrowserClient();
    if (!client) { setCloudReady({ state: "temporarily-unavailable", serverReady: false, indexedDbReady: indexedDbIsAvailable() }); return; }
    let active = true;
    void cloudCapabilityStatus(client).then((status) => { if (active) setCloudReady(status); });
    return () => { active = false; };
  }, [compact, user]);

  useEffect(() => {
    if (!compact || !user) { setHealthStatus(null); return; }
    let active = true;
    void fetch("/api/google-health/status", { cache: "no-store" }).then(async (response) => {
      const payload = await response.json() as { state?: "not-connected" | "connected" | "reconnect-required" | "configuration-error"; lastHealthSyncAt?: string | null };
      if (active && payload.state) setHealthStatus({ state: payload.state, lastHealthSyncAt: payload.lastHealthSyncAt });
    }).catch(() => { if (active) setHealthStatus({ state: "configuration-error" }); });
    return () => { active = false; };
  }, [compact, user]);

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
    try {
      if (user) await clearCloudMutations(user.id);
      window.localStorage.removeItem("tcc-state-v1");
      window.localStorage.removeItem("tcc-workout-cursor-v1");
      window.location.reload();
    } catch (error) {
      publishPersistenceDurability("degraded", "Local TCC data could not be cleared safely.");
      setMessage(error instanceof Error ? error.message : "Local TCC data could not be cleared safely.");
    }
  }

  if (compact) {
    const accountLabel = !capability.configured ? "Cloud sign-in unavailable" : viewState === "signed-in" && user ? `Signed in as ${userLabel(user)}` : viewState === "loading" || viewState === "refreshing" ? "Checking account" : "Sign in to TCC";
    const accountStatus = !capability.configured || viewState === "signed-out" ? "Off" : viewState === "error" ? "Needs attention" : viewState === "signed-in" ? "On" : "Loading";
    const cloudStatus = !user ? "Off" : cloudReady === null ? "Loading" : cloudReady.serverReady ? "On" : "Needs attention";
    const healthStatusLabel = !user || !healthStatus || healthStatus.state === "not-connected" ? "Off" : healthStatus.state === "connected" ? "On" : "Needs attention";
    const badge = (value: string) => value === "On" ? <TccBadge tone="success">On</TccBadge> : value === "Needs attention" ? <TccBadge tone="attention">Needs attention</TccBadge> : value === "Loading" ? <span className="text-xs text-white/55">Loading</span> : <TccBadge tone="neutral">Off</TccBadge>;
    return <>
      <section className="rounded-md border border-white/10 bg-white/[0.045] px-2" aria-labelledby="accounts-connections-title">
        <div className="flex items-start justify-between gap-3 px-1.5 pb-2 pt-3"><div><h3 id="accounts-connections-title" className="text-sm font-bold text-white sm:text-base">Accounts &amp; Connections</h3><p className="mt-0.5 text-xs text-white/55">Sign-in, cloud durability and health access.</p></div><Cloud size={18} className="shrink-0 text-aqua" aria-hidden="true" /></div>
        <div className="divide-y divide-white/10 border-t border-white/10">
          <button type="button" onClick={() => setActiveDialog("account")} className="tcc-focus tcc-row-interactive flex min-h-14 w-full items-center gap-2.5 rounded-md px-1.5 py-2 text-left" aria-label="Open TCC Account details"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-aqua/10 text-aqua"><Cloud size={16} aria-hidden="true" /></div><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-white sm:text-base">TCC Account</span><span className="block truncate text-xs text-white/55">{accountLabel}</span></span>{badge(accountStatus)}<ChevronRight size={17} className="shrink-0 text-white/40" aria-hidden="true" /></button>
          <button type="button" onClick={() => setActiveDialog("cloud")} className="tcc-focus tcc-row-interactive flex min-h-14 w-full items-center gap-2.5 rounded-md px-1.5 py-2 text-left" aria-label="Open Cloud Sync details"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-aqua/10 text-aqua"><RefreshCcw size={16} aria-hidden="true" /></div><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-white sm:text-base">Cloud Sync</span><span className="block truncate text-xs text-white/55">{cloudReady?.serverReady ? "Your TCC data is synchronised" : "Available after sign-in"}</span></span>{badge(cloudStatus)}<ChevronRight size={17} className="shrink-0 text-white/40" aria-hidden="true" /></button>
          <button type="button" onClick={() => setActiveDialog("health")} className="tcc-focus tcc-row-interactive flex min-h-14 w-full items-center gap-2.5 rounded-md px-1.5 py-2 text-left" aria-label="Open Google Health details"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-aqua/10 text-aqua"><HeartPulse size={16} aria-hidden="true" /></div><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-white sm:text-base">Google Health</span><span className="block truncate text-xs text-white/55">{healthStatus?.lastHealthSyncAt ? `Last synced ${new Date(healthStatus.lastHealthSyncAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Health data updates automatically when synced"}</span></span>{badge(healthStatusLabel)}<ChevronRight size={17} className="shrink-0 text-white/40" aria-hidden="true" /></button>
        </div>
      </section>
      {activeDialog === "account" ? <ResponsiveDialog title="TCC Account" description="Your account details and sign-in controls." onClose={() => setActiveDialog(null)}><div className="space-y-4">{!capability.configured ? <TccNotice>Cloud sign-in is unavailable. Your local TCC data remains on this device.</TccNotice> : viewState === "signed-in" && user ? <><div className="flex items-center gap-3 rounded-md bg-night/55 p-3"><AccountAvatar avatarUrl={typeof user.user_metadata?.avatar_url === "string" ? user.user_metadata.avatar_url : null} fallbackImageSrc={state.userProfile?.avatarDataUrl} displayName={userDisplayName(user)} className="h-10 w-10 shrink-0" /><div className="min-w-0"><p className="truncate font-semibold text-white">{userLabel(user)}</p><p className="truncate text-xs text-white/55">{user.email}</p></div></div><p className="text-sm text-white/70">Signed in to TCC.</p><div className="grid gap-2 sm:grid-cols-2"><button type="button" onClick={signOut} className="flex h-11 items-center justify-center gap-2 rounded-md bg-white/[0.08] font-bold text-white"><LogOut size={16} />Sign out</button><a href="https://myaccount.google.com/" target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-md bg-white/[0.08] font-bold text-white"><ExternalLink size={16} />Google account</a></div><div className="border-t border-ember/25 pt-4"><p className="font-semibold text-ember">Delete TCC cloud account</p><p className="mt-1 text-xs text-white/60">This removes the cloud account but does not clear this browser&apos;s local TCC data.</p>{!deleteOpen ? <button type="button" onClick={() => setDeleteOpen(true)} className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-md border border-ember/40 bg-ember/10 font-bold text-ember"><Trash2 size={16} />Delete account</button> : <div className="mt-3 space-y-3"><label className="block text-xs text-white/65">Type DELETE to confirm<input value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} className="tcc-input mt-1 w-full" /></label><button type="button" disabled={deleteConfirmation !== "DELETE" || deleting} onClick={deleteAccount} className="flex h-10 w-full items-center justify-center rounded-md bg-ember font-bold text-night disabled:opacity-40">{deleting ? "Deleting..." : "Confirm deletion"}</button></div>}</div></> : viewState === "loading" || viewState === "refreshing" ? <TccNotice>Checking your TCC session. Your local data remains available.</TccNotice> : <><p className="text-sm text-white/70">Sign in to manage your TCC account and cloud connections.</p><button type="button" onClick={signIn} className="flex h-11 w-full items-center justify-center gap-2 rounded-md bg-aqua font-bold text-night"><LogIn size={17} />Sign in with Google</button></>}</div>{message ? <p role="status" className="mt-4 text-xs text-white/70">{message}</p> : null}</ResponsiveDialog> : null}
      {activeDialog === "cloud" ? <ResponsiveDialog title="Cloud Sync" description="Your TCC data synchronises when cloud access is available." onClose={() => setActiveDialog(null)}>{user ? <CloudMigrationPanel user={user} state={state} onHydrate={onHydrate} onExportBackup={onExportBackup} /> : <TccNotice>Sign in to manage Cloud Sync.</TccNotice>}</ResponsiveDialog> : null}
      {activeDialog === "health" ? <ResponsiveDialog title="Google Health" description="Health data updates automatically when synced." onClose={() => setActiveDialog(null)}><GoogleHealthSettingsPanel /></ResponsiveDialog> : null}
    </>;
  }

  return (
    <section className="tcc-card text-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-white">Account</h3>
          <p className="mt-1 text-xs text-white/60">Sign-in and Google Health authorization are managed separately.</p>
        </div>
        <Cloud size={19} className="shrink-0 text-aqua" aria-hidden="true" />
      </div>

      {!capability.configured && (
        <div className="mt-3 space-y-2 text-white/65">
          <p className="font-semibold text-white">Local-only mode</p>
          <p className="text-xs">Your TCC workout and body data stays in this browser. Cloud sign-in is unavailable until the owner completes Supabase setup.</p>
        </div>
      )}

      {capability.configured && (viewState === "loading" || viewState === "refreshing") && (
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
            <AccountAvatar avatarUrl={typeof user.user_metadata?.avatar_url === "string" ? user.user_metadata.avatar_url : null} fallbackImageSrc={state.userProfile?.avatarDataUrl} displayName={userDisplayName(user)} className="h-9 w-9 shrink-0" />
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
  const [ready, setReady] = useState<CloudCapability | null>(null);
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
    cloudCapabilityStatus(client).then(async (capabilityStatus) => {
      if (!active) return;
      if (!capabilityStatus.serverReady) {
        setReady(capabilityStatus);
        return;
      }
      try {
        const snapshot = await fetchCloudState(client, user.id);
        if (!active) return;
        setStatus(snapshot.state?.migration_status === "complete" ? "synced" : "signed-in-unsynced");
      } catch {
        if (active) setStatus("sync-error");
      } finally {
        if (active) setReady(capabilityStatus);
      }
    });
    return () => { active = false; };
  }, [user.id]);

  useEffect(() => {
    const receiveTelemetry = (event: Event) => {
      const detail = (event as CustomEvent<CloudSyncTelemetry>).detail;
      setTelemetry(detail);
      if (detail.state === "error") setStatus("sync-error");
      else if (detail.state === "offline") setStatus("offline-cached");
      else if (detail.state === "synced") setStatus("synced");
    };
    window.addEventListener(cloudSyncEvents.telemetry, receiveTelemetry);
    return () => window.removeEventListener(cloudSyncEvents.telemetry, receiveTelemetry);
  }, []);

  const [pendingCommand, setPendingCommand] = useState<CloudCommand | null>(null);
  const [commandResult, setCommandResult] = useState("");

  async function command(command: CloudCommand) {
    if (pendingCommand) return;
    setPendingCommand(command);
    setCommandResult("");
    let response: Promise<string> | undefined;
    window.dispatchEvent(new CustomEvent<CloudCommandRequest>(cloudSyncEvents.command, {
      detail: { command, respond: result => { response = result; } }
    }));
    try {
      setCommandResult(await (response ?? "Cloud Sync is unavailable. Reopen TCC and try again."));
    } catch {
      setCommandResult("Cloud Sync couldn’t complete the request. Try again.");
    } finally {
      setPendingCommand(null);
    }
  }

  async function migrateOrSync() {
    const client = createSupabaseBrowserClient();
    if (!client) return;
    setWorking(true);
    setStatus("migration-in-progress");
    setMessage("");
    try {
      const snapshot = await fetchCloudState(client, user.id);
      if (!fullCloudMigrationIsAllowed(snapshot.state)) {
        setStatus("synced");
        setMessage("Cloud Sync is already active. No local data was uploaded.");
        return;
      }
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

  if (ready && !ready.serverReady) return <p className="rounded-md border border-ember/25 bg-ember/10 p-3 text-xs text-ember">Cloud Sync is temporarily unavailable ({ready.state}). Your local data is unchanged.</p>;
  if (ready === null) return <p className="text-xs text-white/55">Checking cloud migration availability...</p>;

  return <div className="space-y-3 rounded-md border border-aqua/20 bg-night/45 p-3 text-xs">
    {status === "synced" ? <>
      <p className="font-semibold text-aqua">Cloud synchronisation: Active</p>
      <p className="text-white/65">Cloud data is available for this account. This device retains a local offline cache.</p>
      <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => command("load")} disabled={working || pendingCommand !== null} className="flex min-h-11 items-center justify-center gap-2 rounded-md bg-white/[0.08] px-2 font-bold text-white disabled:opacity-60"><RefreshCcw size={15} aria-hidden="true" /> {pendingCommand === "load" ? "Loading…" : "Load cloud"}</button><button type="button" onClick={() => command("sync")} disabled={working || pendingCommand !== null} className="flex min-h-11 items-center justify-center gap-2 rounded-md bg-aqua px-2 font-bold text-night disabled:opacity-60"><RefreshCcw size={15} aria-hidden="true" /> {pendingCommand === "sync" ? "Syncing…" : "Sync now"}</button></div>
    </> : status === "sync-error" ? <>
      <p className="font-semibold text-ember">Cloud synchronisation: Connection problem</p>
      <p className="text-white/65">Cloud data could not be checked. Your current device data is unchanged.</p>
      <button type="button" onClick={() => command("refresh")} disabled={working || pendingCommand !== null} className="flex h-10 w-full items-center justify-center gap-2 rounded-md bg-white/[0.08] font-bold text-white"><RefreshCcw size={15} /> Retry cloud sync</button>
    </> : status === "offline-cached" ? <>
      <p className="font-semibold text-white">Cloud synchronisation: Offline</p>
      <p className="text-white/65">Cloud Sync is paused. Your current device data remains available and unchanged.</p>
    </> : status === "migration-in-progress" ? <>
      <p className="font-semibold text-aqua">Cloud synchronisation: Migrating</p>
      <p className="text-white/65">Uploading the reviewed local data without clearing this device.</p>
    </> : <>
      <p className="rounded-md border border-aqua/20 bg-aqua/5 p-3 text-xs text-white/70"><strong className="text-aqua">Cloud synchronisation: Not enabled yet.</strong> Your TCC workout and body data are still stored only on this device.</p>
      <p className="font-semibold text-white">Cloud migration is not started</p>
      <p className="text-white/65">Detected on this device: {summary.sessions} sessions, {summary.exerciseResults} exercise results, and {summary.bodyMeasurements} body measurements. Existing browser data will remain available.</p>
      <p className="text-white/55">Progress photographs ({summary.progressPhotosKeptLocal}) stay private; only safe metadata is included in cloud sync.</p>
      <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setReviewing((value) => !value)} className="h-10 rounded-md bg-white/[0.08] font-bold text-white">Review local data</button><button type="button" onClick={onExportBackup} className="flex h-10 items-center justify-center gap-2 rounded-md bg-white/[0.08] font-bold text-white"><Download size={15} /> Export backup</button></div>
      {reviewing && <p className="rounded-md bg-white/[0.05] p-2 text-white/65">Only durable sessions/results, measurements, settings, programme/progression, notes, deload history, AI Coach preferences, and photo metadata will be uploaded. No Google Health data is involved.</p>}
      {!confirming ? <button type="button" onClick={() => setConfirming(true)} className="h-10 w-full rounded-md bg-aqua font-bold text-night">Migrate to cloud</button> : <div className="space-y-2 rounded-md border border-aqua/30 p-2"><p className="text-white/70">Confirm migration. This uploads the reviewed local data but does not clear this device.</p><button type="button" onClick={migrateOrSync} disabled={working} className="h-10 w-full rounded-md bg-aqua font-bold text-night">{working ? "Migrating..." : "Confirm cloud migration"}</button></div>}
    </>}
    {report && <p className="text-white/60">Imported {report.sessions} sessions, {report.exerciseResults} results, and {report.bodyMeasurements} measurements. Skipped duplicates: {report.skippedDuplicates}. Invalid: {report.invalidRecords}.</p>}
    {status === "synced" && telemetry && <div className="space-y-1 rounded-md bg-white/[0.05] p-2 text-white/60"><p>Offline cache: available</p><p>{telemetry.state === "offline" ? "Sync paused while offline." : telemetry.state === "syncing" ? "Synchronising changes..." : telemetry.pendingCount ? `${telemetry.pendingCount} pending change${telemetry.pendingCount === 1 ? "" : "s"}.` : telemetry.lastSuccessfulSyncAt ? `Last synced: ${new Date(telemetry.lastSuccessfulSyncAt).toLocaleString()}` : "Changes sync automatically when available."}</p>{telemetry.failedCount > 0 && <p className="text-ember">{telemetry.failedCount} change${telemetry.failedCount === 1 ? "" : "s"} need attention. {telemetry.lastError || "Try Sync now."}</p>}</div>}
    <p role="status" className="text-white/80">{pendingCommand ? (pendingCommand === "sync" ? "Syncing device changes…" : "Loading cloud data…") : commandResult}</p>
    {message && <p role="status" className="text-white/70">{message}</p>}
  </div>;
}
