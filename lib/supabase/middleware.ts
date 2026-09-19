import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseCapability } from "./config";
import { authorizeTccOwnerId, configuredTccOwnerId } from "../tcc-owner-policy";

function privateInstanceRewrite(request: NextRequest, reason: "denied" | "unavailable") {
  const destination = request.nextUrl.clone();
  destination.pathname = "/private-instance";
  destination.search = `?reason=${reason}`;
  return NextResponse.rewrite(destination, { request });
}

export async function refreshSupabaseSession(request: NextRequest) {
  const capability = getSupabaseCapability();
  const gatesApplicationShell = request.nextUrl.pathname === "/";
  if (gatesApplicationShell && !configuredTccOwnerId()) return privateInstanceRewrite(request, "unavailable");
  if (!capability.configured) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(capability.url, capability.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      }
    }
  });

  await supabase.auth.getClaims();
  if (gatesApplicationShell) {
    const { data, error } = await supabase.auth.getUser();
    if (!error && data.user && !authorizeTccOwnerId(data.user.id).allowed) return privateInstanceRewrite(request, "denied");
  }
  return response;
}
