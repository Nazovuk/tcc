import {
  AICoachApiError,
  AICoachRequestPayload,
  AI_COACH_SCHEMA_VERSION,
  createMockAICoachReport,
  isAICoachReport
} from "@/lib/ai-coach";
import type { AICoachReport } from "@/lib/types";
import {
  AICoachProviderError,
  createAICoachProvider,
  getAICoachProviderConfiguration
} from "@/lib/ai-coach-provider";
import { requireAuthenticatedUser } from "@/lib/api-auth";
import { aiRateLimitResponse, consumeAuthenticatedAIRateLimit, recordAISecurityEvent } from "@/lib/ai-request-security";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeVisualPhotos } from "@/lib/visual-progress";
import { createAICoachDiagnostics, type AICoachDiagnostics } from "@/lib/ai-coach-diagnostics";
import { persistAICoachReport } from "@/lib/ai-coach-report-store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_REQUEST_BYTES = 4_500_000;
const MAX_SNAPSHOT_BYTES = 250_000;
const MAX_PHOTO_BYTES = 700_000;
const MAX_PHOTOS = 6;
type GeneratedReport = {
  report: AICoachReport;
  persisted: boolean;
  persistenceFailed: boolean;
};

const inFlightReports = new Map<string, Promise<GeneratedReport>>();

function errorResponse(code: AICoachApiError["code"], message: string, status: number): Response {
  return Response.json(
    { ok: false, code, message } satisfies AICoachApiError,
    { status, headers: { "cache-control": "no-store" } }
  );
}

function safeCoachExceptionDiagnostic(error: unknown) {
  if (!(error instanceof AICoachProviderError)) {
    return { safeMessage: "Unhandled AI Coach pipeline exception." };
  }
  const safeMessage = error.code === "NOT_CONFIGURED"
    ? "AI Coach is not configured."
    : error.code === "PROVIDER_TIMEOUT"
      ? "The AI provider timed out."
      : error.code === "RATE_LIMITED"
        ? "Gemini's usage limit has been reached."
        : error.code === "AUTHENTICATION_REQUIRED"
          ? "The AI connection needs attention."
          : error.code === "PERMISSION_DENIED"
            ? "The AI connection does not have permission for this analysis."
            : error.code === "PROVIDER_UNAVAILABLE"
              ? "The AI provider is temporarily unavailable."
              : error.code === "INVALID_PROVIDER_REQUEST"
                ? "The AI provider rejected the analysis format."
      : error.code === "INVALID_PROVIDER_RESPONSE"
        ? "The AI provider response failed validation."
        : "The AI provider request failed.";
  return {
    safeMessage,
    providerStatus: error.diagnostic?.providerStatus,
    providerCode: error.diagnostic?.providerCode,
    schemaCategory: error.diagnostic?.schemaCategory
  };
}

function validPhoto(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const photo = value as AICoachRequestPayload["photos"][number];
  return Boolean(
    typeof photo.dataUrl === "string" &&
      /^data:image\/(jpeg|png|webp);base64,/.test(photo.dataUrl) &&
      photo.dataUrl.length <= MAX_PHOTO_BYTES &&
      typeof photo.checkInId === "string" &&
      typeof photo.date === "string" &&
      ["front", "side", "back"].includes(photo.view) &&
      ["latest", "comparison"].includes(photo.role) &&
      typeof photo.comparable === "boolean"
  );
}

function validSnapshot(snapshot: unknown): boolean {
  if (!snapshot || typeof snapshot !== "object") return false;
  const value = snapshot as Record<string, unknown>;
  const categories = value.selectedCategories as Record<string, unknown> | undefined;
  const coverage = value.evidenceCoverage as Record<string, unknown> | undefined;
  const evidenceCatalog = value.evidenceCatalog;
  const signals = value.signals;
  return Boolean(
    value.schemaVersion === AI_COACH_SCHEMA_VERSION &&
      typeof value.generatedForDate === "string" &&
      value.currentPeriod && typeof value.currentPeriod === "object" &&
      value.previousPeriod && typeof value.previousPeriod === "object" &&
      categories &&
      ["bodyMeasurements", "workoutHistory", "weeklyVolumeAudit", "checkInNotes", "progressPhotos"].every((key) => typeof categories[key] === "boolean") &&
      Array.isArray(evidenceCatalog) && evidenceCatalog.length <= 32 && evidenceCatalog.every((item) => item && typeof item === "object" && typeof (item as Record<string, unknown>).id === "string") &&
      Array.isArray(signals) && signals.length <= 16 && signals.every((item) => item && typeof item === "object" && typeof (item as Record<string, unknown>).id === "string") &&
      coverage && Array.isArray(coverage.availableCategories) && Array.isArray(coverage.excludedCategories) && Array.isArray(coverage.missingCategories) && typeof coverage.observationCount === "number"
  );
}

function validRequest(value: unknown): value is AICoachRequestPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as AICoachRequestPayload;
  if (payload.consent !== true || typeof payload.retainHistory !== "boolean" || !/^tcc-[a-f0-9]{8}$/.test(payload.fingerprint)) return false;
  if (payload.provider !== undefined && payload.provider !== "gemini" && payload.provider !== "openai") return false;
  if (payload.providerMode !== undefined && payload.providerMode !== "managed" && payload.providerMode !== "byok") return false;
  if (payload.model !== undefined && (typeof payload.model !== "string" || payload.model.length > 120)) return false;
  if (!validSnapshot(payload.snapshot)) return false;
  if (!Array.isArray(payload.photos) || payload.photos.length > MAX_PHOTOS || !payload.photos.every(validPhoto)) return false;
  if (JSON.stringify(payload.snapshot).length > MAX_SNAPSHOT_BYTES) return false;
  if (payload.photos.length > 0 && !payload.snapshot.selectedCategories?.progressPhotos) return false;
  return Boolean(
      typeof payload.snapshot.generatedForDate === "string" &&
      typeof payload.snapshot.currentPeriod?.periodStart === "string" &&
      typeof payload.snapshot.currentPeriod?.periodEnd === "string" &&
      payload.snapshot.selectedCategories &&
      typeof payload.snapshot.selectedCategories.bodyMeasurements === "boolean" &&
      typeof payload.snapshot.selectedCategories.workoutHistory === "boolean" &&
      typeof payload.snapshot.selectedCategories.weeklyVolumeAudit === "boolean" &&
      typeof payload.snapshot.selectedCategories.checkInNotes === "boolean" &&
      typeof payload.snapshot.selectedCategories.progressPhotos === "boolean"
  );
}

async function generateReport(
  payload: AICoachRequestPayload,
  userId: string,
  configuration: ReturnType<typeof getAICoachProviderConfiguration>,
  diagnostics: AICoachDiagnostics
): Promise<GeneratedReport> {
  const startedAt = Date.now();
  const generatedAt = new Date().toISOString();
  const report = configuration.mockMode
    ? createMockAICoachReport(payload.snapshot, payload.fingerprint, generatedAt, payload.photos)
    : {
        ...(await createAICoachProvider(diagnostics, payload.provider, payload.model).generate(payload, userId, diagnostics)),
        id: crypto.randomUUID(),
        generatedAt,
        periodStart: payload.snapshot.currentPeriod.periodStart,
        periodEnd: payload.snapshot.currentPeriod.periodEnd,
        inputFingerprint: payload.fingerprint,
        isMock: false
      };
  diagnostics.stageStart("schema-validation");
  if (!isAICoachReport(report)) {
    diagnostics.stageFailed("schema-validation", { durationMs: Date.now() - startedAt, errorCategory: "schema", validationError: "final-report-schema-invalid", schemaVersion: 4, missingRequiredFieldCount: 0, invalidFieldCount: 1 });
    throw new AICoachProviderError("INVALID_PROVIDER_RESPONSE", "The AI provider response did not match the required report schema.", {
      schemaCategory: "final-report-schema-invalid"
    });
  }
  diagnostics.stageSuccess("schema-validation", { durationMs: Date.now() - startedAt });
  try {
    JSON.stringify(report);
  } catch {
    diagnostics.stageFailed("schema-validation", { durationMs: Date.now() - startedAt, errorCategory: "schema", validationCategory: "serialization-failed" });
    throw new AICoachProviderError("INVALID_PROVIDER_RESPONSE", "The AI report was incomplete and could not be used.", {
      schemaCategory: "invalid-type"
    });
  }
  diagnostics.stageStart("report-persistence");
  const shouldPersist = payload.retainHistory && !report.isMock && report.reportOrigin === "provider";
  if (!shouldPersist) {
    diagnostics.stageSuccess("report-persistence", {
      durationMs: Date.now() - startedAt,
      findingCount: report.findings?.length || 0,
      actionCount: report.priorityActions?.length || 0,
      fallbackUsed: report.reportOrigin === "fallback",
      persistenceSkipped: true
    });
    return { report, persisted: false, persistenceFailed: false };
  }
  try {
    await persistAICoachReport(userId, report);
    diagnostics.stageSuccess("report-persistence", {
      durationMs: Date.now() - startedAt,
      findingCount: report.findings?.length || 0,
      actionCount: report.priorityActions?.length || 0,
      fallbackUsed: false,
      persistenceSkipped: false
    });
    return { report, persisted: true, persistenceFailed: false };
  } catch {
    diagnostics.stageFailed("report-persistence", {
      durationMs: Date.now() - startedAt,
      errorCategory: "unknown",
      validationCategory: "canonical-write-failed"
    });
    return { report, persisted: false, persistenceFailed: true };
  }
}

async function verifyOwnedCoachPhotos(userId: string, photos: AICoachRequestPayload["photos"]): Promise<Response | undefined> {
  if (!photos.length) return undefined;
  const checkInIds = Array.from(new Set(photos.map((photo) => photo.checkInId)));
  if (!checkInIds.every((id) => /^[A-Za-z0-9_-]{1,128}$/.test(id))) {
    return errorResponse("INVALID_REQUEST", "The selected progress photos are not valid.", 400);
  }
  const { data, error } = await createSupabaseAdminClient()
    .from("body_measurements")
    .select("client_id, local_date, photo_metadata")
    .eq("user_id", userId)
    .in("client_id", checkInIds);
  if (error) return errorResponse("PROVIDER_ERROR", "The selected progress photos could not be verified.", 502);
  const records = new Map((data || []).map((record) => [record.client_id, record]));
  const owned = photos.every((photo) => {
    const record = records.get(photo.checkInId);
    if (!record || record.local_date !== photo.date) return false;
    const visualPhotos = normalizeVisualPhotos(
      record.photo_metadata && typeof record.photo_metadata === "object" && "visualPhotos" in record.photo_metadata
        ? record.photo_metadata.visualPhotos
        : undefined,
      record.client_id,
      record.local_date
    );
    const stored = visualPhotos?.[photo.view];
    return Boolean(stored?.storagePath.startsWith(`${userId}/`));
  });
  return owned ? undefined : errorResponse("NOT_FOUND", "The selected progress photos are not available for this account.", 404);
}

export async function GET(request: Request): Promise<Response> {
  const authenticated = await requireAuthenticatedUser();
  if (!authenticated.ok) {
    recordAISecurityEvent("unauthenticated-attempt", { route: "/api/ai-coach", request, scope: "ai-coach" });
    return authenticated.response;
  }
  const configuration = getAICoachProviderConfiguration();
  return Response.json({
    configured: configuration.configured,
    providerLabel: configuration.providerLabel,
    mockMode: configuration.mockMode
  });
}

export async function POST(request: Request): Promise<Response> {
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > MAX_REQUEST_BYTES) {
    return errorResponse("REQUEST_TOO_LARGE", "The selected AI Coach data exceeds the request-size limit.", 413);
  }

  const authenticated = await requireAuthenticatedUser();
  if (!authenticated.ok) {
    recordAISecurityEvent("unauthenticated-attempt", { route: "/api/ai-coach", request, scope: "ai-coach" });
    return authenticated.response;
  }
  let bodyText: string;
  try {
    bodyText = await request.text();
  } catch {
    return errorResponse("INVALID_REQUEST", "The AI Coach request could not be read.", 400);
  }
  if (bodyText.length > MAX_REQUEST_BYTES) {
    return errorResponse("REQUEST_TOO_LARGE", "The selected AI Coach data exceeds the request-size limit.", 413);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(bodyText);
  } catch {
    return errorResponse("INVALID_REQUEST", "The AI Coach request was not valid JSON.", 400);
  }
  if (!validRequest(payload)) {
    return errorResponse("CONSENT_REQUIRED", "Explicit consent and a valid selected-data package are required.", 400);
  }

  const photoOwnershipError = await verifyOwnedCoachPhotos(authenticated.user.id, payload.photos);
  if (photoOwnershipError) {
    recordAISecurityEvent("ownership-rejected", { route: "/api/ai-coach", request, scope: "ai-coach" });
    return photoOwnershipError;
  }

  const rateLimit = await consumeAuthenticatedAIRateLimit("ai-coach", authenticated.user.id);
  if (!rateLimit.allowed) {
    recordAISecurityEvent("rate-limit-rejected", { route: "/api/ai-coach", request, scope: "ai-coach" });
    return aiRateLimitResponse(rateLimit.retryAfterSeconds);
  }

  const configuration = getAICoachProviderConfiguration();

  const startedAt = Date.now();
  const diagnostics = createAICoachDiagnostics({ request, provider: payload.provider, model: payload.model });
  try {
    recordAISecurityEvent("provider-started", { route: "/api/ai-coach", request, provider: payload.provider, scope: "ai-coach" });
    diagnostics.stageStart("evidence-snapshot");
    diagnostics.stageSuccess("evidence-snapshot", { durationMs: Date.now() - startedAt });
    const inFlightKey = [authenticated.user.id, payload.fingerprint, payload.provider || "default", payload.model || "default", payload.retainHistory ? "retain" : "transient"].join(":");
    let pending = inFlightReports.get(inFlightKey);
    if (!pending) {
      pending = generateReport(payload, authenticated.user.id, configuration, diagnostics);
      diagnostics.stageStart("cache-persistence", { track: false });
      inFlightReports.set(inFlightKey, pending);
      diagnostics.stageSuccess("cache-persistence", { durationMs: Date.now() - startedAt });
      void pending.then(
        () => inFlightReports.delete(inFlightKey),
        () => inFlightReports.delete(inFlightKey)
      );
    }
    const { report, persisted, persistenceFailed } = await pending;

    if (report.reportOrigin === "fallback") {
      recordAISecurityEvent("provider-output-rejected", { route: "/api/ai-coach", request, provider: payload.provider, scope: "ai-coach" });
      recordAISecurityEvent("fallback-served", { route: "/api/ai-coach", request, provider: payload.provider, scope: "ai-coach" });
    } else {
      recordAISecurityEvent("provider-succeeded", { route: "/api/ai-coach", request, provider: payload.provider, scope: "ai-coach" });
    }
    diagnostics.stageStart("response-build");
    const response = Response.json({ ok: true, report, cached: false, persisted, ...(persistenceFailed ? { persistenceFailed: true } : {}) });
    diagnostics.stageSuccess("response-build", {
      durationMs: Date.now() - startedAt,
      findingCount: report.findings?.length || 0,
      actionCount: report.priorityActions?.length || 0,
      fallbackUsed: report.reportOrigin === "fallback"
    });
    return response;
  } catch (error) {
    recordAISecurityEvent("provider-failed", { route: "/api/ai-coach", request, provider: payload.provider, scope: "ai-coach" });
    diagnostics.stageFailed(diagnostics.currentStage(), { errorCategory: "unknown", validationCategory: "uncaught-exception" });
    if (!diagnostics.hasCapturedException()) {
      diagnostics.captureException(error, safeCoachExceptionDiagnostic(error));
    }
    if (error instanceof AICoachProviderError) {
      return errorResponse(
        error.code,
        error.message,
        error.code === "NOT_CONFIGURED" || error.code === "PROVIDER_UNAVAILABLE" ? 503
          : error.code === "PROVIDER_TIMEOUT" ? 504
            : error.code === "RATE_LIMITED" ? 429
              : error.code === "AUTHENTICATION_REQUIRED" ? 401
                : error.code === "PERMISSION_DENIED" ? 403
                  : error.code === "INVALID_PROVIDER_REQUEST" ? 400
                    : 502
      );
    }
    return errorResponse("PROVIDER_ERROR", "AI analysis failed. Your previous valid report is still available.", 502);
  }
}
