import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseCapability } from "./config";

export function createSupabaseBrowserClient() {
  const capability = getSupabaseCapability();
  if (!capability.configured) return null;

  return createBrowserClient(capability.url, capability.publishableKey);
}
