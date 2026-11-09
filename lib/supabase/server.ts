import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requireSupabaseCapability } from "./config";
import { authFetch } from "../auth-deadline";

export async function createSupabaseServerClient(authSignal?: AbortSignal) {
  const capability = requireSupabaseCapability();
  const cookieStore = await cookies();

  return createServerClient(capability.url, capability.publishableKey, {
    ...(authSignal ? { global: { fetch: authFetch(authSignal) } } : {}),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Components cannot write cookies; middleware refreshes them instead.
        }
      }
    }
  });
}
