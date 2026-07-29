import "server-only";

import { createClient } from "@supabase/supabase-js";
import { requireSupabaseCapability } from "./config";

function getSupabaseServiceRoleKey(): string | null {
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
}

export function isSupabaseAdminConfigured() {
  return Boolean(getSupabaseServiceRoleKey());
}

export function createSupabaseAdminClient() {
  const capability = requireSupabaseCapability();
  const serviceRoleKey = getSupabaseServiceRoleKey();
  if (!serviceRoleKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY is required for account deletion.");

  return createClient(capability.url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}
