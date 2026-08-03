import "server-only";

import { GoogleGenAI } from "@google/genai";
import { AI_COACH_GEMINI_ENVELOPE_SCHEMA, AI_COACH_REPORT_SCHEMA, measureGeminiSchemaComplexity } from "@/lib/ai-coach-provider";
import { providerErrorDiagnostic } from "@/lib/ai-provider";

type GeminiSchema = Record<string, unknown>;

export const GEMINI_DIAGNOSTIC_TEST_IDS = [
  "plain-generation",
  "json-mime-only",
  "minimal-schema",
  "minimal-schema-additional-properties",
  "production-schema",
  "schema-isolation-identity",
  "schema-isolation-headline",
  "schema-isolation-evidence-coverage",
  "schema-isolation-key-findings",
  "schema-isolation-recommendations",
  "schema-isolation-training",
  "schema-isolation-body",
  "schema-isolation-adherence",
  "schema-isolation-recovery",
  "schema-isolation-data-quality",
  "schema-isolation-safety",
  "schema-isolation-limitations"
] as const;

export type GeminiDiagnosticTestId = typeof GEMINI_DIAGNOSTIC_TEST_IDS[number];
export type GeminiDiagnosticCategory =
  | "success"
  | "rate-limit"
  | "quota"
  | "invalid-request"
  | "authentication"
  | "permission"
  | "provider-unavailable"
  | "unknown";

export type GeminiDiagnosticResult = {
  testId: GeminiDiagnosticTestId;
  success: boolean;
  durationMs: number;
  providerStatus?: number;
  providerCode?: string;
  providerReason?: string;
  retryAfterSeconds?: number;
  retryable: boolean;
  category: GeminiDiagnosticCategory;
  conclusion: string;
  schema?: { bytes: number; properties: number; required: number; maxDepth: number };
};

const minimalSchema: GeminiSchema = {
  type: "object",
  properties: { status: { type: "string" } },
  required: ["status"]
};

type SchemaIsolationBranch = {
  property: string;
  schema: GeminiSchema;
};

const reportProperties = AI_COACH_REPORT_SCHEMA.properties as Record<string, GeminiSchema>;
const schemaIsolationBranches: Record<Extract<GeminiDiagnosticTestId, `schema-isolation-${string}`>, SchemaIsolationBranch> = {
  "schema-isolation-identity": { property: "identity", schema: { type: "object", additionalProperties: false, required: ["periodStart", "periodEnd", "overallStatus", "confidence"], properties: { periodStart: reportProperties.periodStart, periodEnd: reportProperties.periodEnd, overallStatus: reportProperties.overallStatus, confidence: reportProperties.confidence } } },
  "schema-isolation-headline": { property: "summary", schema: { type: "object", additionalProperties: false, required: ["headline", "executiveSummary"], properties: { headline: reportProperties.headline, executiveSummary: reportProperties.executiveSummary } } },
  "schema-isolation-evidence-coverage": { property: "evidenceCoverage", schema: reportProperties.evidenceCoverage },
  "schema-isolation-key-findings": { property: "keyFindings", schema: reportProperties.keyFindings },
  "schema-isolation-recommendations": { property: "recommendations", schema: reportProperties.recommendations },
  "schema-isolation-training": { property: "training", schema: { type: "object", additionalProperties: false, required: ["progressAssessment", "trainingAssessment", "volumeAssessment"], properties: { progressAssessment: reportProperties.progressAssessment, trainingAssessment: reportProperties.trainingAssessment, volumeAssessment: reportProperties.volumeAssessment } } },
  "schema-isolation-body": { property: "body", schema: { type: "object", additionalProperties: false, required: ["bodyAssessment", "photoAssessment"], properties: { bodyAssessment: reportProperties.bodyAssessment, photoAssessment: reportProperties.photoAssessment } } },
  "schema-isolation-adherence": { property: "adherence", schema: { type: "object", additionalProperties: false, required: ["adherenceAssessment"], properties: { adherenceAssessment: reportProperties.adherenceAssessment } } },
  "schema-isolation-recovery": { property: "recovery", schema: { type: "object", additionalProperties: false, required: ["recoveryLimitations"], properties: { recoveryLimitations: reportProperties.recoveryLimitations } } },
  "schema-isolation-data-quality": { property: "dataQuality", schema: reportProperties.dataQuality },
  "schema-isolation-safety": { property: "safety", schema: { type: "object", additionalProperties: false, required: ["safetyNotes", "safetyFlags"], properties: { safetyNotes: reportProperties.safetyNotes, safetyFlags: reportProperties.safetyFlags } } },
  "schema-isolation-limitations": { property: "limitations", schema: { type: "object", additionalProperties: false, required: ["limitations", "nextReviewTrigger"], properties: { limitations: reportProperties.limitations, nextReviewTrigger: reportProperties.nextReviewTrigger } } }
};

function isDiagnosticTestId(value: unknown): value is GeminiDiagnosticTestId {
  return typeof value === "string" && (GEMINI_DIAGNOSTIC_TEST_IDS as readonly string[]).includes(value);
}

export function parseGeminiDiagnosticTestId(value: unknown): GeminiDiagnosticTestId | undefined {
  return isDiagnosticTestId(value) ? value : undefined;
}

function retryAfterSeconds(error: unknown, diagnostic: ReturnType<typeof providerErrorDiagnostic>): number | undefined {
  const item = error && typeof error === "object" ? error as Record<string, unknown> : undefined;
  const response = item?.response && typeof item.response === "object" ? item.response as Record<string, unknown> : undefined;
  const headers = response?.headers && typeof response.headers === "object" ? response.headers as Record<string, unknown> : undefined;
  const headerValue = response?.headers && typeof (response.headers as { get?: unknown }).get === "function"
    ? (response.headers as { get(name: string): string | null }).get("retry-after")
    : undefined;
  const raw = [item?.retryAfterSeconds, item?.retryAfter, response?.retryAfter, headerValue, headers?.["retry-after"], headers?.["Retry-After"]]
    .find((value) => typeof value === "number" || typeof value === "string");
  const parsed = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN;
  return Number.isFinite(parsed) && parsed > 0 ? Math.ceil(parsed) : undefined;
}

function categoryFor(status: number | undefined, diagnostic: ReturnType<typeof providerErrorDiagnostic>): GeminiDiagnosticCategory {
  const text = `${diagnostic.code || ""} ${diagnostic.reason || ""} ${diagnostic.message || ""}`.toLowerCase();
  if (status === 401) return "authentication";
  if (status === 403) return text.includes("quota") || text.includes("resource_exhausted") ? "quota" : "permission";
  if (status === 429) return text.includes("quota") || text.includes("resource_exhausted") ? "quota" : "rate-limit";
  if (status === 400) return "invalid-request";
  if (status !== undefined && status >= 500) return "provider-unavailable";
  return "unknown";
}

function isRetryable(status: number | undefined, category: GeminiDiagnosticCategory): boolean {
  return category === "rate-limit" || category === "provider-unavailable" || status === 408;
}

function conclusionFor(result: Pick<GeminiDiagnosticResult, "success" | "providerStatus" | "category" | "retryAfterSeconds">): string {
  if (result.success) return "Gemini accepted this compatibility request.";
  if (result.category === "rate-limit" || result.category === "quota") {
    return result.retryAfterSeconds
      ? `Gemini rate limit or quota was reached. Retry after about ${result.retryAfterSeconds} seconds.`
      : "Gemini rate limit or quota was reached. Wait before retrying and check Google AI Studio usage limits.";
  }
  if (result.providerStatus) return `Gemini rejected this compatibility request with HTTP ${result.providerStatus}.`;
  return "Gemini compatibility request failed before a provider status was available.";
}

function schemaForIsolation(testId: Extract<GeminiDiagnosticTestId, `schema-isolation-${string}`>): GeminiSchema {
  const branch = schemaIsolationBranches[testId];
  return {
    type: "object",
    additionalProperties: false,
    required: ["status", branch.property],
    properties: {
      status: { type: "string" },
      [branch.property]: branch.schema
    }
  };
}

export function schemaForGeminiDiagnostic(testId: GeminiDiagnosticTestId): GeminiSchema | undefined {
  if (testId === "plain-generation") return undefined;
  if (testId === "json-mime-only") return { responseMimeType: "application/json" };
  if (testId === "minimal-schema") return { responseMimeType: "application/json", responseJsonSchema: minimalSchema };
  if (testId === "minimal-schema-additional-properties") return { responseMimeType: "application/json", responseJsonSchema: { ...minimalSchema, additionalProperties: false } };
  if (testId === "production-schema") return { responseMimeType: "application/json", responseJsonSchema: AI_COACH_GEMINI_ENVELOPE_SCHEMA };
  return { responseMimeType: "application/json", responseJsonSchema: schemaForIsolation(testId) };
}

function configFor(testId: GeminiDiagnosticTestId): Record<string, unknown> | undefined {
  return schemaForGeminiDiagnostic(testId);
}

/** Provider-free request inspection used by compatibility tests and diagnostics. */
export function buildGeminiDiagnosticRequest(testId: GeminiDiagnosticTestId): { contents: string; config?: Record<string, unknown> } {
  const config = configFor(testId);
  return {
    contents: "Return a short synthetic compatibility response.",
    ...(config ? { config } : {})
  };
}

function schemaSummary(config: Record<string, unknown> | undefined): GeminiDiagnosticResult["schema"] | undefined {
  const schema = config?.responseJsonSchema;
  if (!schema) return undefined;
  const complexity = measureGeminiSchemaComplexity(schema);
  return { bytes: complexity.bytes, properties: complexity.properties, required: complexity.required, maxDepth: complexity.maxDepth };
}

export async function runGeminiCompatibilityTest(input: { apiKey: string; model: string; testId: GeminiDiagnosticTestId }): Promise<GeminiDiagnosticResult> {
  const startedAt = Date.now();
  try {
    const ai = new GoogleGenAI({ apiKey: input.apiKey });
    const request = buildGeminiDiagnosticRequest(input.testId);
    await ai.models.generateContent({
      model: input.model,
      ...request
    });
    return {
      testId: input.testId,
      success: true,
      durationMs: Date.now() - startedAt,
      retryable: false,
      category: "success",
      conclusion: "Gemini accepted this compatibility request.",
      ...(schemaSummary(request.config) ? { schema: schemaSummary(request.config) } : {})
    };
  } catch (error) {
    const diagnostic = providerErrorDiagnostic(error);
    const category = categoryFor(diagnostic.status, diagnostic);
    const retryAfter = retryAfterSeconds(error, diagnostic);
    const retryable = isRetryable(diagnostic.status, category);
    const result: GeminiDiagnosticResult = {
      testId: input.testId,
      success: false,
      durationMs: Date.now() - startedAt,
      ...(diagnostic.status !== undefined ? { providerStatus: diagnostic.status } : {}),
      ...(diagnostic.code ? { providerCode: diagnostic.code } : {}),
      ...(diagnostic.reason ? { providerReason: diagnostic.reason } : {}),
      ...(retryAfter ? { retryAfterSeconds: retryAfter } : {}),
      retryable,
      category,
      conclusion: conclusionFor({ success: false, providerStatus: diagnostic.status, category, retryAfterSeconds: retryAfter }),
      ...(schemaSummary(configFor(input.testId)) ? { schema: schemaSummary(configFor(input.testId)) } : {})
    };
    return result;
  }
}
