import { NextResponse } from "next/server";
import { resolveTccOwnerAccess } from "@/lib/tcc-owner";
import { configuredTccOwnerId } from "@/lib/tcc-owner-policy";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!configuredTccOwnerId()) return NextResponse.json({ state: "unavailable" }, { status: 503, headers: { "cache-control": "private, no-store" } });
  const access = await resolveTccOwnerAccess();
  const headers = { "cache-control": "private, no-store" };
  if (access.ok) return NextResponse.json({ state: "owner" }, { headers });
  if (access.reason === "not-authenticated") return NextResponse.json({ state: "signed-out" }, { headers });
  if (access.reason === "not-owner") return NextResponse.json({ state: "denied" }, { status: 403, headers });
  return NextResponse.json({ state: "unavailable" }, { status: 503, headers });
}
