export type SupabaseCapability =
  | { configured: true; url: string; publishableKey: string }
  | { configured: false; missing: Array<"NEXT_PUBLIC_SUPABASE_URL" | "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"> };

type PublicSupabaseEnvironment = Partial<Record<"NEXT_PUBLIC_SUPABASE_URL" | "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", string | undefined>>;

function publicEnvironmentFromProcess(): PublicSupabaseEnvironment {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  };
}

export function getSupabaseCapability(environment: PublicSupabaseEnvironment = publicEnvironmentFromProcess()): SupabaseCapability {
  const url = environment.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const publishableKey = environment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || "";
  const missing: Array<"NEXT_PUBLIC_SUPABASE_URL" | "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"> = [];

  try {
    if (!url || !/^https:\/\//.test(url)) throw new Error("Invalid URL");
    new URL(url);
  } catch {
    missing.push("NEXT_PUBLIC_SUPABASE_URL");
  }

  if (!publishableKey) missing.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

  return missing.length > 0 ? { configured: false, missing } : { configured: true, url, publishableKey };
}

export function requireSupabaseCapability(environment?: PublicSupabaseEnvironment): Extract<SupabaseCapability, { configured: true }> {
  const capability = getSupabaseCapability(environment);
  if (!capability.configured) {
    throw new Error(`Supabase is not configured: ${capability.missing.join(", ")}`);
  }
  return capability;
}

function serverEnvironmentFromProcess(): Partial<Record<"SUPABASE_SERVICE_ROLE_KEY", string | undefined>> {
  return { SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY };
}

export function getSupabaseServiceRoleKey(environment: Partial<Record<"SUPABASE_SERVICE_ROLE_KEY", string | undefined>> = serverEnvironmentFromProcess()): string | null {
  return environment.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
}
