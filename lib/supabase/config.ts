export type SupabaseCapability =
  | { configured: true; url: string; publishableKey: string; keySource: "publishable" | "legacy-anon" }
  | { configured: false; missing: Array<"NEXT_PUBLIC_SUPABASE_URL" | "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"> };

type PublicSupabaseEnvironment = Partial<Record<
  "NEXT_PUBLIC_SUPABASE_URL" | "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" | "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  string | undefined
>>;

function publicEnvironmentFromProcess(): PublicSupabaseEnvironment {
  return {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  };
}

function isLegacyAnonJwt(value: string) {
  const parts = value.split(".");
  if (parts.length !== 3) return false;
  try {
    const encodedPayload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(encodedPayload)) as { role?: unknown };
    return payload.role === "anon";
  } catch {
    return false;
  }
}

function isBrowserSafeSupabaseKey(value: string) {
  return /^sb_publishable_[A-Za-z0-9_-]+$/.test(value) || isLegacyAnonJwt(value);
}

export function getSupabaseCapability(environment: PublicSupabaseEnvironment = publicEnvironmentFromProcess()): SupabaseCapability {
  const url = environment.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const canonicalKey = environment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || "";
  const legacyAnonKey = environment.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
  const missing: Array<"NEXT_PUBLIC_SUPABASE_URL" | "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"> = [];

  try {
    if (!url || !/^https:\/\//.test(url)) throw new Error("Invalid URL");
    new URL(url);
  } catch {
    missing.push("NEXT_PUBLIC_SUPABASE_URL");
  }

  const browserKey = isBrowserSafeSupabaseKey(canonicalKey)
    ? { value: canonicalKey, source: "publishable" as const }
    : isBrowserSafeSupabaseKey(legacyAnonKey)
      ? { value: legacyAnonKey, source: "legacy-anon" as const }
      : null;
  if (!browserKey) missing.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

  if (!browserKey || missing.length > 0) return { configured: false, missing };
  return { configured: true, url, publishableKey: browserKey.value, keySource: browserKey.source };
}

export function requireSupabaseCapability(environment?: PublicSupabaseEnvironment): Extract<SupabaseCapability, { configured: true }> {
  const capability = getSupabaseCapability(environment);
  if (!capability.configured) {
    throw new Error(`Supabase is not configured: ${capability.missing.join(", ")}`);
  }
  return capability;
}
