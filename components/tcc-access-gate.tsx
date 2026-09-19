"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import type { AuthChangeEvent } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type AccessState = "checking" | "owner" | "signed-out" | "denied" | "unavailable";

export function TccAccessGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AccessState>("checking");
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/tcc-owner/status", { cache: "no-store", credentials: "same-origin" });
      const body = await response.json() as { state?: AccessState };
      setState(body.state === "owner" || body.state === "signed-out" || body.state === "denied" || body.state === "unavailable" ? body.state : "unavailable");
    } catch {
      setState("unavailable");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const client = createSupabaseBrowserClient();
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((event: AuthChangeEvent) => {
      if (event !== "INITIAL_SESSION") void refresh();
    });
    return () => data.subscription.unsubscribe();
  }, [refresh]);

  if (state === "owner" || state === "signed-out") return children;
  return (
    <main className="app-shell flex min-h-screen items-center justify-center px-4 text-chalk">
      <section className="w-full max-w-md text-center" aria-live="polite">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-aqua/30 bg-aqua/10 text-aqua">
          <ShieldCheck size={22} aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-moss">TCC</h1>
        {state === "checking" ? (
          <p role="status" className="mt-2 text-sm text-white/60">Checking private access…</p>
        ) : (
          <p role="alert" className="mt-2 text-sm text-white/70">
            {state === "denied" ? "This private TCC instance is not available for this account." : "This private TCC instance is unavailable."}
          </p>
        )}
      </section>
    </main>
  );
}
