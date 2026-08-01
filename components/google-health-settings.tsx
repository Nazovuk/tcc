"use client";

import { CheckCircle2, HeartPulse, Loader2, RefreshCcw, Unplug } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ResponsiveDialog } from "@/components/responsive-dialog";

type ConnectionStatus = {
  connected: boolean;
  state: "not-connected" | "connected" | "reconnect-required" | "configuration-error";
  connectedAt: string | null;
  lastVerifiedAt: string | null;
  grantedScopes: string[];
  missingScopes: string[];
  tokenRefreshAvailable: boolean;
  lastHealthSyncAt?: string | null;
  message?: string;
};

const categories = [
  ["https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly", "Activity and fitness"],
  ["https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly", "Health measurements"],
  ["https://www.googleapis.com/auth/googlehealth.sleep.readonly", "Sleep"]
] as const;

function dateLabel(value: string | null) {
  return value ? new Date(value).toLocaleString() : "Not yet verified";
}

export function GoogleHealthSettingsPanel() {
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState<"connect" | "sync" | "verify" | "disconnect" | null>(null);
  const verificationAttempted = useRef(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const requestId = useRef(0);
  const statusController = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    statusController.current?.abort();
    const controller = new AbortController();
    statusController.current = controller;
    const currentRequest = requestId.current + 1;
    requestId.current = currentRequest;
    setLoadingStatus(true);
    try {
      const response = await fetch("/api/google-health/status", { cache: "no-store", signal: controller.signal });
      const payload: unknown = await response.json();
      if (!response.ok && (!payload || typeof payload !== "object" || !("state" in payload))) throw new Error();
      if (requestId.current === currentRequest) setStatus(payload as ConnectionStatus);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (requestId.current === currentRequest) {
        setStatus({ connected: false, state: "configuration-error", connectedAt: null, lastVerifiedAt: null, grantedScopes: [], missingScopes: [], tokenRefreshAvailable: false, message: "Google Health status could not be loaded. Try again shortly." });
      }
    } finally {
      if (requestId.current === currentRequest) setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("google-health");
    const messages: Record<string, string> = {
      "configuration-error": "Google Health server configuration is incomplete.",
      "connection-error": "Google Health was not verified. You can reconnect and try again.",
      connected: "Google Health connected successfully.",
      "missing-permissions": "Google Health permission was not completed. Reconnect and approve all requested categories.",
      "reconnect-required": "Google did not provide a refresh token. Reconnect Google Health and approve the request."
    };
    if (result && messages[result]) setMessage(messages[result]);
    void refresh();
    return () => statusController.current?.abort();
  }, [refresh]);

  useEffect(() => {
    if (status?.state !== "connected") { verificationAttempted.current = false; return; }
    if (verificationAttempted.current) return;
    const stale = !status.lastVerifiedAt || Date.now() - Date.parse(status.lastVerifiedAt) > 6 * 60 * 60 * 1000;
    if (!stale) return;
    verificationAttempted.current = true;
    setWorking("verify");
    void fetch("/api/google-health/test-connection", { cache: "no-store", method: "POST" })
      .then(async (response) => { if (!response.ok) setMessage("Google Health verification could not complete. Reconnect to try again."); await refresh(); })
      .catch(() => { setMessage("Google Health verification could not complete. Reconnect to try again."); setStatus((current) => current ? { ...current, state: "reconnect-required" } : current); })
      .finally(() => setWorking(null));
  }, [refresh, status]);

  function connect() {
    setWorking("connect");
    window.location.assign("/api/google-health/connect");
  }

  async function syncHealth() {
    setWorking("sync"); setMessage("");
    try { const response = await fetch("/api/google-health/sync", { method: "POST", cache: "no-store" }); const result = await response.json() as { success?: boolean; message?: string }; if (result.success) window.dispatchEvent(new Event("tcc-google-health-sync")); setMessage(result.success ? "Google Health data synced." : result.message || "Google Health sync could not complete."); await refresh(); }
    catch { setMessage("Google Health sync could not complete."); }
    finally { setWorking(null); }
  }

  async function disconnect() {
    setWorking("disconnect");
    setMessage("");
    try {
      const response = await fetch("/api/google-health/disconnect", { cache: "no-store", method: "POST" });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Google Health could not be disconnected.");
      setDisconnectOpen(false);
      setMessage("Google Health was disconnected. Your TCC account remains signed in.");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Google Health could not be disconnected.");
    } finally { setWorking(null); }
  }

  const configurationError = status?.state === "configuration-error";
  const reconnectRequired = status?.state === "reconnect-required";
  const connected = status?.state === "connected";

  return <section className="tcc-card text-sm">
    <div className="flex items-start justify-between gap-3"><div><h3 className="font-bold text-white">Google Health</h3><p className="mt-1 text-xs text-white/60">Health data updates automatically when synced.</p></div><HeartPulse size={19} className="shrink-0 text-aqua" aria-hidden="true" /></div>
    {loadingStatus ? <p className="mt-3 flex items-center gap-2 text-xs text-white/60"><Loader2 size={15} className="animate-spin" />Checking Google Health connection</p> : null}
    {configurationError ? <div className="mt-3 space-y-2 rounded-md border border-ember/35 bg-ember/10 p-3 text-xs text-white/75"><p>{status?.message || "Google Health server configuration is incomplete."}</p><button type="button" onClick={() => void refresh()} disabled={loadingStatus} className="flex h-9 items-center gap-2 rounded-md bg-white/[0.10] px-3 font-bold text-white disabled:opacity-60"><RefreshCcw size={14} />Retry status</button></div> : null}
    {status?.state === "not-connected" ? <div className="mt-3 space-y-3"><p className="text-xs text-white/65">TCC will request Google Health permission separately from your TCC sign-in. No health data is imported yet.</p><button type="button" onClick={connect} disabled={working !== null} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-aqua px-3 font-bold text-night disabled:opacity-60">{working === "connect" ? <><Loader2 size={16} className="animate-spin" />Connecting...</> : <><HeartPulse size={16} />Connect Google Health</>}</button></div> : null}
    {reconnectRequired ? <div className="mt-3 space-y-3"><p className="rounded-md border border-ember/35 bg-ember/10 p-3 text-xs text-white/75">Google authorization has expired or was revoked. Reconnect to continue using Google Health.</p><button type="button" onClick={connect} disabled={working !== null} className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-aqua px-3 font-bold text-night disabled:opacity-60">{working === "connect" ? <><Loader2 size={16} className="animate-spin" />Connecting...</> : <><RefreshCcw size={16} />Reconnect Google Health</>}</button></div> : null}
    {connected ? <div className="mt-3 space-y-3"><p className="flex items-center gap-2 font-semibold text-aqua"><CheckCircle2 size={16} />Connected</p><dl className="grid gap-2 rounded-md bg-night/45 p-3 text-xs"><div className="flex justify-between gap-3"><dt className="text-white/55">Connected</dt><dd className="text-right text-white">{dateLabel(status.connectedAt)}</dd></div>{status.lastVerifiedAt ? <div className="flex justify-between gap-3"><dt className="text-white/55">Last verified</dt><dd className="text-right text-white">{dateLabel(status.lastVerifiedAt)}</dd></div> : null}<div className="flex justify-between gap-3"><dt className="text-white/55">Last health sync</dt><dd className="text-right text-white">{dateLabel(status.lastHealthSyncAt || null)}</dd></div></dl><div><p className="text-xs font-semibold text-white">Enabled categories</p><ul className="mt-2 space-y-1 text-xs text-white/65">{categories.filter(([scope]) => status.grantedScopes.includes(scope)).map(([, label]) => <li key={label}>{label}</li>)}</ul></div><div className="grid grid-cols-1 gap-2 sm:grid-cols-2"><button type="button" onClick={syncHealth} disabled={working !== null} className="flex h-10 items-center justify-center gap-1 rounded-md bg-aqua font-bold text-night disabled:opacity-60">{working === "sync" || working === "verify" ? <Loader2 size={15} className="animate-spin" /> : <RefreshCcw size={15} />}Sync now</button><button type="button" onClick={() => setDisconnectOpen(true)} disabled={working !== null} className="flex h-10 items-center justify-center gap-1 rounded-md border border-ember/40 bg-ember/10 font-bold text-ember disabled:opacity-60"><Unplug size={15} />Disconnect</button></div></div> : null}
    {message ? <p role="status" className="mt-3 text-xs text-white/70">{message}</p> : null}
    {disconnectOpen ? <ResponsiveDialog title="Disconnect Google Health" description="This removes TCC's encrypted Google Health authorization. Your TCC account stays signed in." onClose={() => !working && setDisconnectOpen(false)} footer={<div className="grid grid-cols-2 gap-2"><button type="button" disabled={working !== null} onClick={() => setDisconnectOpen(false)} className="h-11 rounded-md bg-white/[0.08] font-bold">Cancel</button><button type="button" disabled={working !== null} onClick={disconnect} className="h-11 rounded-md bg-ember font-bold text-night">{working === "disconnect" ? "Disconnecting..." : "Disconnect"}</button></div>}><p className="text-sm text-white/70">You can reconnect later. Google Health data is not stored by this action.</p></ResponsiveDialog> : null}
  </section>;
}
