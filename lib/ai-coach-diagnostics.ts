import "server-only";

export type AICoachDiagnosticStage =
  | "evidence-snapshot"
  | "prompt-construction"
  | "provider-request"
  | "gemini-response"
  | "structured-parsing"
  | "schema-validation"
  | "grounding-validation"
  | "safety-validation"
  | "cache-write";

type AICoachDiagnosticErrorCategory = "configuration" | "provider" | "parsing" | "schema" | "grounding" | "safety" | "unknown";

type AICoachDiagnosticInput = {
  durationMs?: number;
  errorCategory?: AICoachDiagnosticErrorCategory;
  providerStatusCode?: number;
  providerErrorCode?: string;
  validationError?: string;
};

function safeRequestId(value: string | null): string {
  const candidate = value?.trim() || "";
  return /^[A-Za-z0-9_-]{8,80}$/.test(candidate) ? candidate : crypto.randomUUID();
}

function safeModel(value: string | undefined): string {
  const candidate = value?.trim() || "default";
  return /^[A-Za-z0-9._:-]{1,120}$/.test(candidate) ? candidate : "invalid-model";
}

function safeCode(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const candidate = value.trim();
  return /^[A-Za-z0-9._:-]{1,120}$/.test(candidate) ? candidate : "unclassified";
}

/** Emits categorical pipeline telemetry without keys, prompts, evidence, reports, or user data. */
export function createAICoachDiagnostics(input: {
  request: Request;
  provider?: "gemini" | "openai";
  model?: string;
}) {
  const requestId = safeRequestId(input.request.headers.get("x-request-id"));
  const provider = input.provider || "gemini";
  const model = safeModel(input.model);

  return {
    requestId,
    log(stage: AICoachDiagnosticStage, details: AICoachDiagnosticInput = {}) {
      console.info("[tcc-ai-coach]", {
        stage,
        durationMs: Math.max(0, Math.round(details.durationMs || 0)),
        requestId,
        provider,
        model,
        ...(details.errorCategory ? { errorCategory: details.errorCategory } : {}),
        ...(typeof details.providerStatusCode === "number" ? { providerStatusCode: details.providerStatusCode } : {}),
        ...(safeCode(details.providerErrorCode) ? { providerErrorCode: safeCode(details.providerErrorCode) } : {}),
        ...(safeCode(details.validationError) ? { validationError: safeCode(details.validationError) } : {})
      });
    }
  };
}

export type AICoachDiagnostics = ReturnType<typeof createAICoachDiagnostics>;
