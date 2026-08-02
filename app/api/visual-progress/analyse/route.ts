import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireAuthenticatedUser } from "@/lib/api-auth";
import { aiRateLimitResponse, consumeAuthenticatedAIRateLimit, recordAISecurityEvent } from "@/lib/ai-request-security";
import { normalizeVisualPhotos } from "@/lib/visual-progress";
import { VISUAL_PHOTO_BUCKET } from "@/lib/visual-photo-storage";
import { generateVisualProgressReport, VISUAL_PROGRESS_AI_SCHEMA_VERSION, VisualProgressProviderError, type VisualProgressContext } from "@/lib/visual-progress-ai";
import { VISUAL_PROGRESS_PROMPT_ID, VISUAL_PROGRESS_PROMPT_VERSION } from "@/lib/ai/prompts/visual-progress";
import { resolveAIProvider } from "@/lib/ai-provider";
import type { AIProviderName } from "@/lib/ai-provider-credentials";
import type { ProgressPhotoView, VisualCheckInPhoto } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const views: ProgressPhotoView[] = ["front", "side", "back"];
const MAX_REQUEST_BYTES = 40_000;

function errorResponse(code: string, message: string, status: number) {
  return NextResponse.json({ ok: false, code, message }, { status, headers: { "cache-control": "no-store" } });
}

function finiteOptional(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function contextValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function safeContext(value: unknown): Partial<VisualProgressContext> {
  if (!value || typeof value !== "object") return {};
  const input = value as Record<string, unknown>;
  const baseline = input.baseline && typeof input.baseline === "object" ? input.baseline as Record<string, unknown> : {};
  const comparison = input.comparison && typeof input.comparison === "object" ? input.comparison as Record<string, unknown> : {};
  return {
    baseline: { date: "", weightKg: finiteOptional(baseline.weightKg), waistCm: finiteOptional(baseline.waistCm), chestCm: finiteOptional(baseline.chestCm), neckCm: finiteOptional(baseline.neckCm), thighCm: finiteOptional(baseline.thighCm), bodyFatPct: finiteOptional(baseline.bodyFatPct) },
    comparison: { date: "", weightKg: finiteOptional(comparison.weightKg), waistCm: finiteOptional(comparison.waistCm), chestCm: finiteOptional(comparison.chestCm), neckCm: finiteOptional(comparison.neckCm), thighCm: finiteOptional(comparison.thighCm), bodyFatPct: finiteOptional(comparison.bodyFatPct) },
    weightChangeKg: contextValue(input.weightChangeKg),
    waistChangeCm: contextValue(input.waistChangeCm),
    elapsedDays: 0,
    workoutCompletion: contextValue(input.workoutCompletion),
    strengthTrend: typeof input.strengthTrend === "string" ? input.strengthTrend.slice(0, 160) : undefined,
    sleepSummary: typeof input.sleepSummary === "string" ? input.sleepSummary.slice(0, 160) : undefined,
    stepsSummary: typeof input.stepsSummary === "string" ? input.stepsSummary.slice(0, 160) : undefined
  };
}

export async function POST(request: NextRequest) {
  if (Number(request.headers.get("content-length") || "0") > MAX_REQUEST_BYTES) return errorResponse("invalid-request", "The analysis request is too large.", 413);
  const authenticated = await requireAuthenticatedUser();
  if (!authenticated.ok) {
    recordAISecurityEvent("unauthenticated-attempt", { route: "/api/visual-progress/analyse", request, scope: "visual-progress" });
    return authenticated.response;
  }
  let input: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > MAX_REQUEST_BYTES) return errorResponse("invalid-request", "The analysis request is too large.", 413);
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object") return errorResponse("invalid-request", "The analysis request is not valid.", 400);
    input = parsed as Record<string, unknown>;
  } catch { return errorResponse("invalid-request", "The analysis request is not valid JSON.", 400); }
  if (input.consent !== true || input.visualProgressAiEnabled !== true || input.progressPhotosEnabled !== true) return errorResponse("consent-required", "Explicit Visual Progress AI and photo consent are required.", 400);
  const baselineId = typeof input.baselineCheckInId === "string" ? input.baselineCheckInId : "";
  const comparisonId = typeof input.comparisonCheckInId === "string" ? input.comparisonCheckInId : "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(baselineId) || !/^[A-Za-z0-9_-]{1,128}$/.test(comparisonId) || baselineId === comparisonId) return errorResponse("invalid-comparison", "Choose two different check-ins.", 400);
  const admin = createSupabaseAdminClient();
  const { data: rows, error: lookupError } = await admin.from("body_measurements").select("client_id, local_date, measured_at, weight_kg, waist_cm, neck_cm, chest_cm, thigh_cm, photo_metadata").eq("user_id", authenticated.user.id).in("client_id", [baselineId, comparisonId]);
  if (lookupError) return errorResponse("photo-unavailable", "The selected check-ins could not be verified.", 500);
  const baselineRow = rows?.find((row) => row.client_id === baselineId);
  const comparisonRow = rows?.find((row) => row.client_id === comparisonId);
  if (!baselineRow || !comparisonRow) {
    recordAISecurityEvent("ownership-rejected", { route: "/api/visual-progress/analyse", request, scope: "visual-progress" });
    return errorResponse("photo-unavailable", "The selected check-ins are not available for this account.", 404);
  }
  if (String(baselineRow.local_date) >= String(comparisonRow.local_date)) return errorResponse("invalid-date-order", "The baseline must be earlier than the comparison check-in.", 400);
  const baselinePhotos = normalizeVisualPhotos(baselineRow.photo_metadata && typeof baselineRow.photo_metadata === "object" && "visualPhotos" in baselineRow.photo_metadata ? baselineRow.photo_metadata.visualPhotos : undefined, baselineId, String(baselineRow.local_date)) || {};
  const comparisonPhotos = normalizeVisualPhotos(comparisonRow.photo_metadata && typeof comparisonRow.photo_metadata === "object" && "visualPhotos" in comparisonRow.photo_metadata ? comparisonRow.photo_metadata.visualPhotos : undefined, comparisonId, String(comparisonRow.local_date)) || {};
  const matchedViews = views.filter((view) => Boolean(baselinePhotos[view] && comparisonPhotos[view]));
  if (!matchedViews.length) return errorResponse("insufficient-photo-pairs", "At least one matching photo angle is required.", 400);
  const rateLimit = await consumeAuthenticatedAIRateLimit("visual-progress", authenticated.user.id);
  if (!rateLimit.allowed) {
    recordAISecurityEvent("rate-limit-rejected", { route: "/api/visual-progress/analyse", request, scope: "visual-progress" });
    return aiRateLimitResponse(rateLimit.retryAfterSeconds);
  }
  const force = input.force === true;
  const retainReportHistory = input.retainReportHistory === true;
  const selectedProvider: AIProviderName | undefined = input.provider === "gemini" || input.provider === "openai" ? input.provider : undefined;
  const providerMode = input.providerMode === "byok" ? "byok" : "managed";
  const selectedModel = typeof input.model === "string" ? input.model : undefined;
  let targetProvider: Awaited<ReturnType<typeof resolveAIProvider>>;
  try {
    targetProvider = await resolveAIProvider(authenticated.user.id, selectedProvider, providerMode, selectedModel, "visual-progress");
  } catch (error) {
    if (error instanceof VisualProgressProviderError) return errorResponse(error.code, error.message, 400);
    return errorResponse("provider-error", "The selected AI provider configuration needs attention.", 400);
  }
  if (!targetProvider) return errorResponse("not-configured", "The selected AI provider needs attention.", 503);
  if (retainReportHistory && !force) {
    const existing = await admin.from("visual_progress_ai_reports").select("id, baseline_check_in_id, comparison_check_in_id, analysed_views, provider, model, prompt_id, prompt_version, schema_version, structured_report, created_at").eq("user_id", authenticated.user.id).eq("baseline_check_in_id", baselineId).eq("comparison_check_in_id", comparisonId).eq("analysed_views", matchedViews).eq("provider", targetProvider.provider).eq("model", targetProvider.model).eq("prompt_id", VISUAL_PROGRESS_PROMPT_ID).eq("prompt_version", VISUAL_PROGRESS_PROMPT_VERSION).eq("schema_version", VISUAL_PROGRESS_AI_SCHEMA_VERSION).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (existing.data && !existing.error) return NextResponse.json({ ok: true, cached: true, stored: true, report: existing.data.structured_report, metadata: existing.data }, { headers: { "cache-control": "no-store" } });
  }
  const photos: Array<{ view: ProgressPhotoView; role: "baseline" | "comparison"; mimeType: "image/jpeg" | "image/png" | "image/webp"; bytes: Buffer }> = [];
  const startedAt = Date.now();
  try {
    for (const view of matchedViews) {
      for (const [role, photo] of [["baseline", baselinePhotos[view]], ["comparison", comparisonPhotos[view]]] as const) {
        if (!photo || !photo.storagePath.startsWith(`${authenticated.user.id}/`)) {
          recordAISecurityEvent("ownership-rejected", { route: "/api/visual-progress/analyse", request, scope: "visual-progress" });
          return errorResponse("photo-unavailable", "A selected private photo could not be verified.", 404);
        }
        const downloaded = await admin.storage.from(VISUAL_PHOTO_BUCKET).download(photo.storagePath);
        if (downloaded.error || !downloaded.data) return errorResponse("photo-unavailable", "A selected private photo could not be read.", 502);
        photos.push({ view, role, mimeType: photo.mimeType, bytes: Buffer.from(await downloaded.data.arrayBuffer()) });
      }
    }
    const supplied = safeContext(input.context);
    const baselineContext = supplied.baseline || { date: "" };
    const comparisonContext = supplied.comparison || { date: "" };
    const elapsedDays = Math.max(1, Math.round((Date.parse(`${comparisonRow.local_date}T12:00:00Z`) - Date.parse(`${baselineRow.local_date}T12:00:00Z`)) / 86_400_000));
    const context: VisualProgressContext = {
      ...supplied,
      baseline: { ...baselineContext, date: String(baselineRow.local_date), weightKg: finiteOptional(baselineRow.weight_kg) || baselineContext.weightKg, waistCm: finiteOptional(baselineRow.waist_cm) || baselineContext.waistCm, chestCm: finiteOptional(baselineRow.chest_cm) || baselineContext.chestCm, neckCm: finiteOptional(baselineRow.neck_cm) || baselineContext.neckCm, thighCm: finiteOptional(baselineRow.thigh_cm) || baselineContext.thighCm },
      comparison: { ...comparisonContext, date: String(comparisonRow.local_date), weightKg: finiteOptional(comparisonRow.weight_kg) || comparisonContext.weightKg, waistCm: finiteOptional(comparisonRow.waist_cm) || comparisonContext.waistCm, chestCm: finiteOptional(comparisonRow.chest_cm) || comparisonContext.chestCm, neckCm: finiteOptional(comparisonRow.neck_cm) || comparisonContext.neckCm, thighCm: finiteOptional(comparisonRow.thigh_cm) || comparisonContext.thighCm },
      elapsedDays
    };
    recordAISecurityEvent("provider-started", { route: "/api/visual-progress/analyse", request, provider: targetProvider.provider, scope: "visual-progress" });
    const generated = await generateVisualProgressReport({ userId: authenticated.user.id, provider: targetProvider.provider, providerMode: targetProvider.source === "personal" ? "byok" : "managed", model: targetProvider.model, context, photos, allowedViews: matchedViews });
    const report = generated.report;
    let stored = false;
    if (retainReportHistory) {
      const saved = await admin.from("visual_progress_ai_reports").insert({ user_id: authenticated.user.id, baseline_check_in_id: baselineId, comparison_check_in_id: comparisonId, analysed_views: matchedViews, provider: generated.provider, model: generated.model, prompt_id: generated.promptId, prompt_version: generated.promptVersion, schema_version: VISUAL_PROGRESS_AI_SCHEMA_VERSION, structured_report: report }).select("id, created_at").maybeSingle();
      stored = !saved.error;
    }
    console.info("Visual Progress AI analysis completed", { provider: generated.provider, model: generated.model, durationMs: Date.now() - startedAt, photoCount: photos.length, views: matchedViews.length, stored });
    recordAISecurityEvent("provider-succeeded", { route: "/api/visual-progress/analyse", request, provider: generated.provider, scope: "visual-progress" });
    return NextResponse.json({ ok: true, cached: false, stored, report, metadata: { provider: generated.provider, model: generated.model, promptId: generated.promptId, promptVersion: generated.promptVersion, analysedViews: matchedViews, schemaVersion: VISUAL_PROGRESS_AI_SCHEMA_VERSION } }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    recordAISecurityEvent("provider-failed", { route: "/api/visual-progress/analyse", request, provider: selectedProvider, scope: "visual-progress" });
    if (error instanceof VisualProgressProviderError) return errorResponse(error.code, error.message, error.code === "timeout" ? 504 : error.code === "not-configured" ? 503 : 502);
    return errorResponse("analysis-failed", "Visual progress analysis failed. Your check-ins were not changed.", 502);
  }
}

export async function GET(request: NextRequest) {
  const authenticated = await requireAuthenticatedUser();
  if (!authenticated.ok) {
    recordAISecurityEvent("unauthenticated-attempt", { route: "/api/visual-progress/analyse", request, scope: "visual-progress" });
    return authenticated.response;
  }
  const baselineId = request.nextUrl.searchParams.get("baseline") || "";
  const comparisonId = request.nextUrl.searchParams.get("comparison") || "";
  if (!baselineId || !comparisonId) return errorResponse("invalid-request", "A comparison pair is required.", 400);
  const admin = createSupabaseAdminClient();
  const result = await admin.from("visual_progress_ai_reports").select("id, baseline_check_in_id, comparison_check_in_id, analysed_views, provider, model, prompt_id, prompt_version, schema_version, structured_report, created_at").eq("user_id", authenticated.user.id).eq("baseline_check_in_id", baselineId).eq("comparison_check_in_id", comparisonId).eq("schema_version", VISUAL_PROGRESS_AI_SCHEMA_VERSION).maybeSingle();
  if (result.error) return errorResponse("report-unavailable", "The saved Visual Progress report could not be loaded.", 500);
  if (!result.data) return NextResponse.json({ ok: true, report: null }, { headers: { "cache-control": "no-store" } });
  return NextResponse.json({ ok: true, report: result.data.structured_report, metadata: result.data }, { headers: { "cache-control": "no-store" } });
}

export async function DELETE(request: NextRequest) {
  const authenticated = await requireAuthenticatedUser();
  if (!authenticated.ok) {
    recordAISecurityEvent("unauthenticated-attempt", { route: "/api/visual-progress/analyse", request, scope: "visual-progress" });
    return authenticated.response;
  }
  const admin = createSupabaseAdminClient();
  const result = await admin.from("visual_progress_ai_reports").delete().eq("user_id", authenticated.user.id);
  if (result.error) return errorResponse("delete-failed", "Visual Progress reports could not be deleted.", 500);
  return NextResponse.json({ ok: true, deleted: true }, { headers: { "cache-control": "no-store" } });
}
