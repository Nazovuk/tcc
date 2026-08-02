import {
  AICoachApiError,
  AICoachRequestPayload,
  createMockAICoachReport,
  isAICoachReport
} from "@/lib/ai-coach";
import {
  AICoachProviderError,
  createAICoachProvider,
  getAICoachProviderConfiguration
} from "@/lib/ai-coach-provider";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_REQUEST_BYTES = 4_500_000;
const MAX_SNAPSHOT_BYTES = 250_000;
const MAX_PHOTO_BYTES = 700_000;
const MAX_PHOTOS = 6;

function errorResponse(code: AICoachApiError["code"], message: string, status: number): Response {
  return Response.json({ ok: false, code, message } satisfies AICoachApiError, { status });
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

function validRequest(value: unknown): value is AICoachRequestPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as AICoachRequestPayload;
  if (payload.consent !== true || !/^tcc-[a-f0-9]{8}$/.test(payload.fingerprint)) return false;
  if (payload.provider !== undefined && payload.provider !== "gemini" && payload.provider !== "openai") return false;
  if (payload.providerMode !== undefined && payload.providerMode !== "managed" && payload.providerMode !== "byok") return false;
  if (payload.model !== undefined && (typeof payload.model !== "string" || payload.model.length > 120)) return false;
  if (!payload.snapshot || typeof payload.snapshot !== "object") return false;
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

export async function GET(): Promise<Response> {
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

  const configuration = getAICoachProviderConfiguration();
  if (!configuration.configured) {
    return errorResponse(
      "NOT_CONFIGURED",
      "In-app AI analysis requires a separately configured AI API connection.",
      503
    );
  }

  const startedAt = Date.now();
  try {
    let userId: string | undefined;
    try { userId = (await createSupabaseServerClient().auth.getUser()).data.user?.id; } catch { userId = undefined; }
    const generatedAt = new Date().toISOString();
    const report = configuration.mockMode
      ? createMockAICoachReport(payload.snapshot, payload.fingerprint, generatedAt, payload.photos)
      : {
          ...(await createAICoachProvider().generate(payload, userId)),
          id: crypto.randomUUID(),
          generatedAt,
          periodStart: payload.snapshot.currentPeriod.periodStart,
          periodEnd: payload.snapshot.currentPeriod.periodEnd,
          inputFingerprint: payload.fingerprint,
          isMock: false
        };

    if (!isAICoachReport(report)) {
      return errorResponse("INVALID_PROVIDER_RESPONSE", "The AI provider response did not match the required report schema.", 502);
    }

    console.info("AI Coach request completed", {
      provider: configuration.providerLabel,
      mockMode: configuration.mockMode,
      durationMs: Date.now() - startedAt,
      photoCount: payload.photos.length,
      categories: payload.snapshot.selectedCategories
    });
    return Response.json({ ok: true, report, cached: false });
  } catch (error) {
    if (error instanceof AICoachProviderError) {
      return errorResponse(error.code, error.message, error.code === "PROVIDER_TIMEOUT" ? 504 : 502);
    }
    return errorResponse("PROVIDER_ERROR", "AI analysis failed. Your previous valid report is still available.", 502);
  }
}
