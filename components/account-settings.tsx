"use client";

import { Cloud, ExternalLink, Loader2, LogIn, LogOut, ShieldAlert, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getSupabaseCapability } from "@/lib/supabase/config";
import type { AuthViewState } from "@/lib/auth";

function userLabel(user: User) {
  const metadataName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "";
  return metadataName || user.email || "TCC member";
}

export function AccountSettingsPanel() {
  const capability = getSupabaseCapability();
  const [viewState, setViewState] = useState<AuthViewState>(capability.configured ? "loading" : "unavailable");
  const [user, setUser] = useState<User | null>(null);
  const [message, setMessage] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);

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
    setUser(null);
    setViewState("signed-out");
  }

  async function deleteAccount() {
    if (deleteConfirmation !== "DELETE") return;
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
          <p className="rounded-md border border-aqua/20 bg-aqua/5 p-3 text-xs text-white/70"><strong className="text-aqua">Cloud synchronisation: Not enabled yet.</strong> Your TCC workout and body data are still stored only on this device.</p>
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
        </div>
      )}

      {message && <p role="status" className="mt-3 text-xs text-white/70">{message}</p>}
      <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-xs text-aqua underline-offset-2">
        <Link href="/privacy" className="underline">Privacy</Link><Link href="/terms" className="underline">Terms</Link><Link href="/deletion" className="underline">Deletion instructions</Link>
      </div>
    </section>
  );
}
