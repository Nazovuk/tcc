import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseCapability } from "./config";
import { authorizeTccOwnerId, configuredTccOwnerId } from "../tcc-owner-policy";
import { authFetch, authServiceUnavailable, AuthUnavailableError, withAuthDeadline } from "../auth-deadline";

function privateInstanceRewrite(request: NextRequest, reason: "denied" | "unavailable") {
  const destination = request.nextUrl.clone();
  destination.pathname = "/private-instance";
  destination.search = `?reason=${reason}`;
  return NextResponse.rewrite(destination, { request, ...(reason === "unavailable" ? { status: 503 } : {}), headers: { "cache-control": "private, no-store" } });
}

export async function refreshSupabaseSession(request: NextRequest, timeoutMs?: number) {
  const capability = getSupabaseCapability();
  const gatesApplicationShell = request.nextUrl.pathname === "/";
  if (gatesApplicationShell && !configuredTccOwnerId()) return privateInstanceRewrite(request, "unavailable");
  if (!capability.configured) return NextResponse.next({ request });

  try {
    // Do not apply SDK cookie changes until verification finishes. A temporary
    // transport failure must not clear the browser's existing session.
    return await withAuthDeadline(async (signal) => {
      let response = NextResponse.next({ request });
      const cookieJar = new Map(request.cookies.getAll().map(({ name, value }) => [name, value]));
      const requestCookieUpdates: Array<() => void> = [];
      const responseCookieUpdates: Array<() => void> = [];
      const supabase = createServerClient(capability.url, capability.publishableKey, {
        global: { fetch: authFetch(signal) },
        cookies: {
          getAll() {
            return Array.from(cookieJar, ([name, value]) => ({ name, value }));
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieJar.set(name, value);
              requestCookieUpdates.push(() => { request.cookies.set(name, value); });
              responseCookieUpdates.push(() => { response.cookies.set(name, value, options); });
            });
          }
        }
      });

      if (gatesApplicationShell) {
        const { data, error } = await supabase.auth.getUser();
        if (error && authServiceUnavailable(error)) throw new AuthUnavailableError();
        if (!error && data.user && !authorizeTccOwnerId(data.user.id).allowed) return privateInstanceRewrite(request, "denied");
      } else {
        const { error } = await supabase.auth.getClaims();
        if (error && authServiceUnavailable(error)) throw new AuthUnavailableError();
      }
      if (signal.aborted) throw new AuthUnavailableError();
      requestCookieUpdates.forEach(apply => apply());
      response = NextResponse.next({ request });
      responseCookieUpdates.forEach(apply => apply());
      return response;
    }, timeoutMs);
  } catch {
    // Private API routes still perform their own canonical owner check.
    return gatesApplicationShell ? privateInstanceRewrite(request, "unavailable") : NextResponse.next({ request });
  }
}
