import "server-only";

export type AICoachDiagnosticStage =
  | "evidence-snapshot"
  | "prompt-construction"
  | "provider-adapter-selection"
  | "gemini-request"
  | "gemini-response"
  | "provider-response"
  | "report-envelope"
  | "report-json-parse"
  | "structured-parsing"
  | "schema-validation"
  | "reference-validation"
  | "grounding-validation"
  | "safety-validation"
  | "recommendation-validation"
  | "priority-action-validation"
  | "report-persistence"
  | "cache-persistence"
  | "response-build";

type AICoachDiagnosticErrorCategory = "configuration" | "provider" | "parsing" | "schema" | "grounding" | "safety" | "unknown";

type AICoachDiagnosticInput = {
  durationMs?: number;
  errorCategory?: AICoachDiagnosticErrorCategory;
  providerStatus?: number;
  providerCode?: string;
  providerMessage?: string;
  providerReason?: string;
  providerDetails?: string;
  geminiErrorCategory?: string;
  retryable?: boolean;
  validationError?: string;
  schemaVersion?: number;
  missingRequiredFieldCount?: number;
  invalidFieldCount?: number;
  unknownEvidenceIdCount?: number;
  unknownSignalIdCount?: number;
  referenceCount?: number;
  validationCategory?: string;
  fieldPath?: string;
  findingCount?: number;
  actionCount?: number;
  fallbackUsed?: boolean;
  candidateCount?: number;
  finishReason?: string;
  outputTokenCount?: number;
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
  maxOutputTokens?: number;
  responseTextPresent?: boolean;
  outerResponseType?: string;
  outerResponseCharacterLength?: number;
  outerParseSuccess?: boolean;
  reportJsonPresent?: boolean;
  reportJsonType?: string;
  reportJsonCharacterLength?: number;
  innerParseSuccess?: boolean;
  jsonParseErrorPosition?: number;
  firstNonWhitespaceCharacter?: string;
  lastNonWhitespaceCharacter?: string;
  markdownFenceDetected?: boolean;
  doubleDecodeRequired?: boolean;
  responseTruncated?: boolean;
  safetyBlocked?: boolean;
};

type AICoachExceptionDiagnosticInput = {
  providerStatus?: number;
  providerCode?: string;
  schemaCategory?: string;
  validationCategory?: string;
  safeMessage?: string;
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

function safeFieldPath(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const candidate = value.trim();
  return /^[A-Za-z0-9._[\]-]{1,180}$/.test(candidate) ? candidate : "unclassified";
}

function safeStructuralValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const candidate = value.trim();
  return /^[A-Za-z0-9._:-]{1,120}$/.test(candidate) ? candidate : "unclassified";
}

function safeBoundaryCharacter(value: string | undefined): string | undefined {
  return value && /^[\[{\}\]"]$/.test(value) ? value : value ? "other" : undefined;
}

function safeProviderText(value: string | undefined): string | undefined {
  if (!value || typeof value !== "string") return undefined;
  const candidate = value
    .replace(/(key|token|secret|authorization)\s*[:=]\s*[^,\s]+/gi, "$1=[redacted]")
    .replace(/data:[^\s]+/gi, "[redacted-data]")
    .replace(/https?:\/\/[^\s]+/gi, "[redacted-url]")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 500);
  return candidate || undefined;
}

function safeExceptionName(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const candidate = value.trim();
  return /^[A-Za-z0-9._:-]{1,120}$/.test(candidate) ? candidate : fallback;
}

const SAFE_EXCEPTION_MESSAGES = new Set([
    "AI Coach is not configured.",
    "The AI provider is not configured.",
    "The AI provider timed out.",
    "The AI provider returned an invalid response.",
    "The AI provider response failed validation.",
    "The selected model is not supported for AI Coach.",
    "The AI provider request failed.",
    "Unhandled AI Coach provider pipeline exception.",
    "Unhandled AI Coach pipeline exception."
]);

function safeExceptionMessage(value: string | undefined): string {
  return value && SAFE_EXCEPTION_MESSAGES.has(value) ? value : "Unhandled AI Coach pipeline exception.";
}

function safeStackLocation(error: unknown): { file?: string; line?: number } {
  if (!(error instanceof Error) || typeof error.stack !== "string") return {};
  const location = error.stack.match(/(?:at\s+.*?\()?([^()\s]+):([0-9]+):[0-9]+\)?/);
  if (!location) return {};
  const file = location[1].split(/[\\/]/).pop();
  return file && /^[A-Za-z0-9._-]{1,180}$/.test(file) ? { file, line: Number(location[2]) } : {};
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
  let activeStage: AICoachDiagnosticStage = "evidence-snapshot";
  let exceptionCaptured = false;

  const emitStage = (event: "stage-start" | "stage-success" | "stage-failed", stage: AICoachDiagnosticStage, details: AICoachDiagnosticInput = {}) => {
    console.info("[tcc-ai-coach]", {
      event,
      stage,
      durationMs: Math.max(0, Math.round(details.durationMs || 0)),
      requestId,
      provider,
      model,
      ...(details.errorCategory ? { errorCategory: details.errorCategory } : {}),
      ...(typeof details.providerStatus === "number" ? { providerStatus: details.providerStatus } : {}),
      ...(safeCode(details.providerCode) ? { providerCode: safeCode(details.providerCode) } : {}),
      ...(safeProviderText(details.providerMessage) ? { providerMessage: safeProviderText(details.providerMessage) } : {}),
      ...(safeProviderText(details.providerReason) ? { providerReason: safeProviderText(details.providerReason) } : {}),
      ...(safeProviderText(details.providerDetails) ? { providerDetails: safeProviderText(details.providerDetails) } : {}),
      ...(safeCode(details.geminiErrorCategory) ? { geminiErrorCategory: safeCode(details.geminiErrorCategory) } : {}),
      ...(typeof details.retryable === "boolean" ? { retryable: details.retryable } : {}),
      ...(safeCode(details.validationError) ? { validationError: safeCode(details.validationError) } : {}),
      ...(typeof details.schemaVersion === "number" ? { schemaVersion: details.schemaVersion } : {}),
      ...(typeof details.missingRequiredFieldCount === "number" ? { missingRequiredFieldCount: details.missingRequiredFieldCount } : {}),
      ...(typeof details.invalidFieldCount === "number" ? { invalidFieldCount: details.invalidFieldCount } : {}),
      ...(typeof details.unknownEvidenceIdCount === "number" ? { unknownEvidenceIdCount: details.unknownEvidenceIdCount } : {}),
      ...(typeof details.unknownSignalIdCount === "number" ? { unknownSignalIdCount: details.unknownSignalIdCount } : {}),
      ...(typeof details.referenceCount === "number" ? { referenceCount: details.referenceCount } : {}),
      ...(safeFieldPath(details.fieldPath) ? { fieldPath: safeFieldPath(details.fieldPath) } : {}),
      ...(typeof details.findingCount === "number" ? { findingCount: details.findingCount } : {}),
      ...(typeof details.actionCount === "number" ? { actionCount: details.actionCount } : {}),
      ...(typeof details.fallbackUsed === "boolean" ? { fallbackUsed: details.fallbackUsed } : {}),
      ...(safeCode(details.validationCategory) ? { validationCategory: safeCode(details.validationCategory) } : {}),
      ...(typeof details.candidateCount === "number" ? { candidateCount: details.candidateCount } : {}),
      ...(safeStructuralValue(details.finishReason) ? { finishReason: safeStructuralValue(details.finishReason) } : {}),
      ...(typeof details.outputTokenCount === "number" ? { outputTokenCount: details.outputTokenCount } : {}),
      ...(typeof details.promptTokenCount === "number" ? { promptTokenCount: details.promptTokenCount } : {}),
      ...(typeof details.candidatesTokenCount === "number" ? { candidatesTokenCount: details.candidatesTokenCount } : {}),
      ...(typeof details.thoughtsTokenCount === "number" ? { thoughtsTokenCount: details.thoughtsTokenCount } : {}),
      ...(typeof details.totalTokenCount === "number" ? { totalTokenCount: details.totalTokenCount } : {}),
      ...(typeof details.maxOutputTokens === "number" ? { maxOutputTokens: details.maxOutputTokens } : {}),
      ...(typeof details.responseTextPresent === "boolean" ? { responseTextPresent: details.responseTextPresent } : {}),
      ...(safeStructuralValue(details.outerResponseType) ? { outerResponseType: safeStructuralValue(details.outerResponseType) } : {}),
      ...(typeof details.outerResponseCharacterLength === "number" ? { outerResponseCharacterLength: details.outerResponseCharacterLength } : {}),
      ...(typeof details.outerParseSuccess === "boolean" ? { outerParseSuccess: details.outerParseSuccess } : {}),
      ...(typeof details.reportJsonPresent === "boolean" ? { reportJsonPresent: details.reportJsonPresent } : {}),
      ...(safeStructuralValue(details.reportJsonType) ? { reportJsonType: safeStructuralValue(details.reportJsonType) } : {}),
      ...(typeof details.reportJsonCharacterLength === "number" ? { reportJsonCharacterLength: details.reportJsonCharacterLength } : {}),
      ...(typeof details.innerParseSuccess === "boolean" ? { innerParseSuccess: details.innerParseSuccess } : {}),
      ...(typeof details.jsonParseErrorPosition === "number" ? { jsonParseErrorPosition: details.jsonParseErrorPosition } : {}),
      ...(safeBoundaryCharacter(details.firstNonWhitespaceCharacter) ? { firstNonWhitespaceCharacter: safeBoundaryCharacter(details.firstNonWhitespaceCharacter) } : {}),
      ...(safeBoundaryCharacter(details.lastNonWhitespaceCharacter) ? { lastNonWhitespaceCharacter: safeBoundaryCharacter(details.lastNonWhitespaceCharacter) } : {}),
      ...(typeof details.markdownFenceDetected === "boolean" ? { markdownFenceDetected: details.markdownFenceDetected } : {}),
      ...(typeof details.doubleDecodeRequired === "boolean" ? { doubleDecodeRequired: details.doubleDecodeRequired } : {}),
      ...(typeof details.responseTruncated === "boolean" ? { responseTruncated: details.responseTruncated } : {}),
      ...(typeof details.safetyBlocked === "boolean" ? { safetyBlocked: details.safetyBlocked } : {})
    });
  };

  return {
    requestId,
    stageStart(stage: AICoachDiagnosticStage, options: { track?: boolean } = {}) {
      if (options.track !== false) activeStage = stage;
      emitStage("stage-start", stage);
    },
    stageSuccess(stage: AICoachDiagnosticStage, details: AICoachDiagnosticInput = {}) {
      emitStage("stage-success", stage, details);
    },
    stageFailed(stage: AICoachDiagnosticStage, details: AICoachDiagnosticInput = {}) {
      emitStage("stage-failed", stage, details);
    },
    currentStage() {
      return activeStage;
    },
    log(stage: AICoachDiagnosticStage, details: AICoachDiagnosticInput = {}) {
      emitStage("stage-success", stage, details);
    },
    captureException(error: unknown, details: AICoachExceptionDiagnosticInput = {}) {
      if (exceptionCaptured) return;
      exceptionCaptured = true;
      const exception = error && typeof error === "object" ? error as { constructor?: { name?: unknown }; name?: unknown } : undefined;
      const location = safeStackLocation(error);
      console.error("[tcc-ai-coach-exception]", {
        requestId,
        provider,
        model,
        stage: activeStage,
        exceptionType: safeExceptionName(exception?.constructor?.name, typeof error),
        exceptionName: safeExceptionName(exception?.name, "UnknownError"),
        safeMessage: safeExceptionMessage(details.safeMessage),
        ...(typeof details.providerStatus === "number" ? { providerStatus: details.providerStatus } : {}),
        ...(safeCode(details.providerCode) ? { providerCode: safeCode(details.providerCode) } : {}),
        ...(safeCode(details.schemaCategory) ? { schemaCategory: safeCode(details.schemaCategory) } : {}),
        ...(safeCode(details.validationCategory) ? { validationCategory: safeCode(details.validationCategory) } : {}),
        ...(location.file ? { file: location.file } : {}),
        ...(typeof location.line === "number" ? { line: location.line } : {})
      });
    },
    hasCapturedException() {
      return exceptionCaptured;
    }
  };
}

export type AICoachDiagnostics = ReturnType<typeof createAICoachDiagnostics>;
