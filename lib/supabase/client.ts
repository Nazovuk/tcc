import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseCapability } from "./config";

type BrowserClient = ReturnType<typeof createBrowserClient>;

let browserClient: BrowserClient | null = null;
let browserClientConfig: string | null = null;

export function createSupabaseBrowserClient() {
  const capability = getSupabaseCapability();
  if (!capability.configured) return null;

  const configKey = `${capability.url}:${capability.publishableKey}`;
  if (!browserClient || browserClientConfig !== configKey) {
    browserClient = createBrowserClient(capability.url, capability.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
    browserClientConfig = configKey;
  }

  return browserClient;
}
