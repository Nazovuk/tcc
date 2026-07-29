import "server-only";

import { createClient } from "@supabase/supabase-js";
import { getSupabaseServiceRoleKey, requireSupabaseCapability } from "./config";

export function createSupabaseAdminClient() {
  const capability = requireSupabaseCapability();
  const serviceRoleKey = getSupabaseServiceRoleKey();
  if (!serviceRoleKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY is required for account deletion.");

  return createClient(capability.url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}
