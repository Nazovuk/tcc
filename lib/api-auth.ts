import "server-only";

import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AuthenticatedUser = Pick<User, "id">;

export type AuthenticationResult =
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: Response };

export function unauthenticatedResponse(): Response {
  return Response.json(
    { ok: false, code: "not-authenticated", message: "Sign in to continue." },
    { status: 401, headers: { "cache-control": "no-store" } }
  );
}

/**
 * Server-confirmed identity for routes that access private data or external providers.
 * Browser-supplied user identifiers are never accepted as authority.
 */
export async function requireAuthenticatedUser(): Promise<AuthenticationResult> {
  try {
    const { data, error } = await (await createSupabaseServerClient()).auth.getUser();
    if (error || !data.user) return { ok: false, response: unauthenticatedResponse() };
    return { ok: true, user: { id: data.user.id } };
  } catch {
    return { ok: false, response: unauthenticatedResponse() };
  }
}
