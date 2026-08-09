import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient, isSupabaseAdminConfigured } from "@/lib/supabase/admin";
import { getSupabaseCapability } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { deleteUserVisualPhotoObjects } from "@/lib/visual-photo-cleanup";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const attempts = new Map<string, { count: number; startedAt: number }>();

function canAttemptDeletion(identity: string) {
  const now = Date.now();
  const previous = attempts.get(identity);
  if (!previous || now - previous.startedAt > WINDOW_MS) {
    attempts.set(identity, { count: 1, startedAt: now });
    return true;
  }
  if (previous.count >= MAX_ATTEMPTS) return false;
  previous.count += 1;
  return true;
}

export async function POST(request: NextRequest) {
  if (!getSupabaseCapability().configured || !isSupabaseAdminConfigured()) {
    return NextResponse.json({ error: "Cloud account deletion is not configured." }, { status: 503 });
  }

  let confirmation = "";
  try {
    confirmation = (await request.json() as { confirmation?: string }).confirmation || "";
  } catch {
    return NextResponse.json({ error: "Invalid deletion request." }, { status: 400 });
  }
  if (confirmation !== "DELETE") return NextResponse.json({ error: "Type DELETE to confirm account deletion." }, { status: 400 });

  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Your session has expired. Sign in again before deleting your account." }, { status: 401 });
    const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!canAttemptDeletion(`${user.id}:${forwardedFor}`)) return NextResponse.json({ error: "Too many deletion attempts. Try again later." }, { status: 429 });

    const admin = createSupabaseAdminClient();
    await deleteUserVisualPhotoObjects(admin, user.id);
    const { error: credentialError } = await admin.from("ai_provider_credentials").delete().eq("user_id", user.id);
    if (credentialError) throw credentialError;
    const { error: reportError } = await admin.from("visual_progress_ai_reports").delete().eq("user_id", user.id);
    if (reportError) throw reportError;
    const { error: coachReportError } = await admin.from("ai_coach_reports").delete().eq("user_id", user.id);
    if (coachReportError) throw coachReportError;
    const { error: profileError } = await admin.from("profiles").delete().eq("user_id", user.id);
    if (profileError) throw profileError;
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) throw deleteError;
    await supabase.auth.signOut();
    return NextResponse.json({ deleted: true }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Account deletion could not complete. Sign in again and retry." }, { status: 500 });
  }
}
