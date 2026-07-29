import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requireSupabaseCapability } from "./config";

export function createSupabaseServerClient() {
  const capability = requireSupabaseCapability();
  const cookieStore = cookies();

  return createServerClient(capability.url, capability.publishableKey, {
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
