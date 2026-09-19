import "server-only";

import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { authorizeTccOwnerId, configuredTccOwnerId } from "@/lib/tcc-owner-policy";

export type TccOwner = Pick<User, "id">;
export type TccOwnerAccess =
  | { ok: true; user: TccOwner }
  | { ok: false; reason: "not-authenticated" | "owner-not-configured" | "not-owner" };

export function tccOwnerDeniedResponse(reason: Exclude<TccOwnerAccess, { ok: true }>['reason']): Response {
  if (reason === "not-authenticated") {
    return Response.json(
      { ok: false, code: reason, message: "Sign in to continue." },
      { status: 401, headers: { "cache-control": "no-store" } }
    );
  }
  if (reason === "owner-not-configured") {
    return Response.json(
      { ok: false, code: reason, message: "This private TCC instance is unavailable." },
      { status: 503, headers: { "cache-control": "no-store" } }
    );
  }
  return Response.json(
    { ok: false, code: reason, message: "This private TCC instance is not available for this account." },
    { status: 403, headers: { "cache-control": "no-store" } }
  );
}

export async function resolveTccOwnerAccess(): Promise<TccOwnerAccess> {
  try {
    const { data, error } = await (await createSupabaseServerClient()).auth.getUser();
    if (error || !data.user) return { ok: false, reason: "not-authenticated" };
    if (!configuredTccOwnerId()) return { ok: false, reason: "owner-not-configured" };
    const decision = authorizeTccOwnerId(data.user.id);
    return decision.allowed ? { ok: true, user: { id: data.user.id } } : { ok: false, reason: decision.reason };
  } catch {
    return { ok: false, reason: "not-authenticated" };
  }
}

export async function requireTccOwner(): Promise<
  | { ok: true; user: TccOwner }
  | { ok: false; response: Response }
> {
  const access = await resolveTccOwnerAccess();
  return access.ok ? access : { ok: false, response: tccOwnerDeniedResponse(access.reason) };
}
