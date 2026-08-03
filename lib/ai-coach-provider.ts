import { AICoachRequestPayload, AICoachReportContent, createSafetyLimitedAICoachReportContent, isAICoachReportContent, providerReportIsSafeAndGrounded } from "@/lib/ai-coach";
import { AIProviderError, generateAIRequest, generateStructuredJson, managedProviderStatus, resolveAIProvider, type AIProviderName } from "@/lib/ai-provider";
import { AI_COACH_SYSTEM_PROMPT, buildAICoachPrompt } from "@/lib/ai/prompts/ai-coach";
import type { AIImageInput } from "@/lib/ai/prompts/types";
import type { AICoachDiagnostics } from "@/lib/ai-coach-diagnostics";
export { AI_COACH_SYSTEM_PROMPT } from "@/lib/ai/prompts/ai-coach";

const PROVIDER_TIMEOUT_MS = 25_000;
const MAX_PROVIDER_RESPONSE_BYTES = 100_000;

export const AI_COACH_REPORT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "periodStart",
    "periodEnd",
    "overallStatus",
    "confidence",
    "headline",
    "executiveSummary",
    "evidenceCoverage",
    "keyFindings",
    "summary",
    "evidence",
    "progressAssessment",
    "trainingAssessment",
    "volumeAssessment",
    "bodyAssessment",
    "adherenceAssessment",
    "dataQuality",
    "photoAssessment",
    "recoveryLimitations",
    "recommendations",
    "keepUnchanged",
    "missingData",
    "safetyNotes",
    "limitations",
    "safetyFlags",
    "nextReviewTrigger"
  ],
  properties: {
    periodStart: { type: "string" },
    periodEnd: { type: "string" },
    overallStatus: {
      type: "string",
      enum: ["Good progress", "Slow progress", "Stalled", "Possible recovery issue", "Insufficient data"]
    },
    confidence: { type: "string", enum: ["Low", "Moderate", "High"] },
    headline: { type: "string" },
    executiveSummary: { type: "string" },
    evidenceCoverage: {
      type: "object",
      additionalProperties: false,
      required: ["availableCategories", "excludedCategories", "missingCategories", "observationCount"],
      properties: {
        availableCategories: { type: "array", maxItems: 7, items: { type: "string", enum: ["training", "recovery", "body", "adherence", "measurement-quality", "safety", "programme"] } },
        excludedCategories: { type: "array", maxItems: 7, items: { type: "string", enum: ["training", "recovery", "body", "adherence", "measurement-quality", "safety", "programme"] } },
        missingCategories: { type: "array", maxItems: 7, items: { type: "string", enum: ["training", "recovery", "body", "adherence", "measurement-quality", "safety", "programme"] } },
        observationCount: { type: "integer", minimum: 0 },
        latestObservationDate: { type: "string" }
      }
    },
    keyFindings: {
      type: "array", maxItems: 5,
      items: {
        type: "object", additionalProperties: false,
        required: ["id", "category", "title", "statement", "confidence", "evidenceIds", "signalIds"],
        properties: {
          id: { type: "string" }, category: { type: "string", enum: ["training", "recovery", "body", "adherence", "measurement-quality", "safety", "programme"] }, title: { type: "string" }, statement: { type: "string" }, confidence: { type: "string", enum: ["Low", "Moderate", "High"] }, evidenceIds: { type: "array", maxItems: 8, items: { type: "string" } }, signalIds: { type: "array", maxItems: 8, items: { type: "string" } }
        }
      }
    },
    summary: { type: "string" },
    evidence: {
      type: "array",
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "kind", "statement", "source", "evidenceIds", "signalIds"],
        properties: {
          id: { type: "string" },
          kind: {
            type: "string",
            enum: ["Observed fact", "Calculated TCC metric", "Inference", "Missing evidence"]
          },
          statement: { type: "string" },
          source: { type: "string" },
          evidenceIds: { type: "array", maxItems: 8, items: { type: "string" } },
          signalIds: { type: "array", maxItems: 8, items: { type: "string" } }
        }
      }
    },
    progressAssessment: { type: "string" },
    trainingAssessment: { type: "string" },
    volumeAssessment: { type: "string" },
    bodyAssessment: { type: "string" },
    adherenceAssessment: { type: "string" },
    dataQuality: { type: "string" },
    photoAssessment: {
      type: "object",
      additionalProperties: false,
      required: [
        "included",
        "comparability",
        "observations",
        "limitations",
        "relationshipToMeasurements",
        "photosUsed"
      ],
      properties: {
        included: { type: "boolean" },
        comparability: { type: "string", enum: ["Not assessed", "Low", "Moderate", "High"] },
        observations: { type: "array", maxItems: 8, items: { type: "string" } },
        limitations: { type: "array", maxItems: 8, items: { type: "string" } },
        relationshipToMeasurements: { type: "string" },
        photosUsed: {
          type: "array",
          maxItems: 6,
          items: {
            type: "object",
            additionalProperties: false,
            required: ["checkInId", "date", "view", "role"],
            properties: {
              checkInId: { type: "string" },
              date: { type: "string" },
              view: { type: "string", enum: ["front", "side", "back"] },
              role: { type: "string", enum: ["latest", "comparison"] }
            }
          }
        }
      }
    },
    recoveryLimitations: { type: "array", maxItems: 8, items: { type: "string" } },
    recommendations: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "category", "title", "action", "recommendation",
          "reason",
          "evidenceUsed",
          "evidenceIds", "signalIds",
          "priority",
          "timeHorizon", "confidence", "requiresProfessionalReview", "programmeChangeSuggested", "programmeChangeApplied",
          "requiresUserConfirmation",
          "reviewOn"
        ],
        properties: {
          category: { type: "string", enum: ["training", "recovery", "body", "adherence", "measurement-quality", "safety", "programme"] },
          title: { type: "string" },
          action: { type: "string" },
          recommendation: { type: "string" },
          reason: { type: "string" },
          evidenceUsed: { type: "array", maxItems: 8, items: { type: "string" } },
          evidenceIds: { type: "array", maxItems: 8, items: { type: "string" } },
          signalIds: { type: "array", maxItems: 8, items: { type: "string" } },
          priority: { type: "string", enum: ["Low", "Medium", "High"] },
          timeHorizon: { type: "string", enum: ["today", "this-week", "next-review"] },
          confidence: { type: "string", enum: ["Low", "Moderate", "High"] },
          requiresProfessionalReview: { type: "boolean" },
          programmeChangeSuggested: { type: "boolean" },
          programmeChangeApplied: { type: "boolean" },
          requiresUserConfirmation: { type: "boolean" },
          reviewOn: { type: "string" }
        }
      }
    },
    keepUnchanged: { type: "array", maxItems: 8, items: { type: "string" } },
    missingData: { type: "array", maxItems: 10, items: { type: "string" } },
    safetyNotes: { type: "array", maxItems: 8, items: { type: "string" } },
    limitations: { type: "array", maxItems: 10, items: { type: "string" } },
    safetyFlags: { type: "array", maxItems: 8, items: { type: "string" } },
    nextReviewTrigger: { type: "string" }
  }
} as const;

/**
 * Gemini is given a deliberately small transport contract. The embedded report
 * still has to pass AI_COACH_REPORT_SCHEMA-equivalent runtime, grounding and
 * safety validation before TCC can use or persist it.
 */
export const AI_COACH_GEMINI_ENVELOPE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reportJson"],
  properties: {
    reportJson: { type: "string" }
  }
} as const;

const GEMINI_UNSUPPORTED_SCHEMA_KEYWORDS = new Set(["const", "maxLength", "minLength", "pattern", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "uniqueItems", "contains", "minProperties", "maxProperties", "allOf", "not", "if", "then", "else", "default", "examples"]);

export type GeminiSchemaComplexity = {
  bytes: number;
  maxDepth: number;
  properties: number;
  required: number;
  arrays: number;
  enums: number;
};

export function measureGeminiSchemaComplexity(schema: unknown): GeminiSchemaComplexity {
  const result: GeminiSchemaComplexity = { bytes: Buffer.byteLength(JSON.stringify(schema)), maxDepth: 0, properties: 0, required: 0, arrays: 0, enums: 0 };
  const visit = (value: unknown, depth: number): void => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const node = value as Record<string, unknown>;
    result.maxDepth = Math.max(result.maxDepth, depth);
    if (node.properties && typeof node.properties === "object" && !Array.isArray(node.properties)) {
      result.properties += Object.keys(node.properties).length;
    }
    if (Array.isArray(node.required)) result.required += node.required.length;
    if (node.type === "array") result.arrays += 1;
    if (Array.isArray(node.enum)) result.enums += 1;
    if (node.properties && typeof node.properties === "object" && !Array.isArray(node.properties)) Object.values(node.properties).forEach((child) => visit(child, depth + 1));
    if (node.items) visit(node.items, depth + 1);
    if (Array.isArray(node.prefixItems)) node.prefixItems.forEach((child) => visit(child, depth + 1));
    (["anyOf", "oneOf", "$defs"] as const).forEach((key) => {
      const child = node[key];
      if (Array.isArray(child)) child.forEach((item) => visit(item, depth + 1));
      else if (child && typeof child === "object") Object.values(child).forEach((item) => visit(item, depth + 1));
    });
  };
  visit(schema, 0);
  return result;
}

/** Returns provider-schema incompatibilities; application validation remains stricter. */
export function findGeminiSchemaCompatibilityIssues(schema: unknown): string[] {
  const issues: string[] = [];
  const visit = (value: unknown, path: string): void => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${path}[${index}]`));
      return;
    }
    const node = value as Record<string, unknown>;
    for (const keyword of Array.from(GEMINI_UNSUPPORTED_SCHEMA_KEYWORDS)) {
      if (keyword in node) issues.push(`${path}.${keyword}`);
    }
    if ("enum" in node && node.type !== "string" && node.type !== "number" && node.type !== "integer") {
      issues.push(`${path}.enum`);
    }
    for (const [key, child] of Object.entries(node)) visit(child, `${path}.${key}`);
  };
  visit(schema, "$schema");
  return issues;
}

export function unwrapGeminiAICoachReport(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value) || typeof (value as Record<string, unknown>).reportJson !== "string") {
    throw new AICoachProviderError("INVALID_PROVIDER_RESPONSE", "The AI provider returned an invalid report envelope.", {
      schemaCategory: "provider-report-envelope-invalid"
    });
  }
  try {
    return JSON.parse((value as { reportJson: string }).reportJson) as unknown;
  } catch {
    throw new AICoachProviderError("INVALID_PROVIDER_RESPONSE", "The AI provider report was not valid JSON.", {
      schemaCategory: "provider-report-envelope-json-invalid"
    });
  }
}

export class AICoachProviderError extends Error {
  constructor(
    public readonly code:
      | "NOT_CONFIGURED"
      | "PROVIDER_TIMEOUT"
      | "RATE_LIMITED"
      | "AUTHENTICATION_REQUIRED"
      | "PERMISSION_DENIED"
      | "PROVIDER_UNAVAILABLE"
      | "INVALID_PROVIDER_REQUEST"
      | "PROVIDER_ERROR"
      | "INVALID_PROVIDER_RESPONSE",
    message: string,
    public readonly diagnostic?: {
      providerStatus?: number;
      providerCode?: string;
      schemaCategory?: string;
    }
  ) {
    super(message);
  }
}

export function mapAIProviderError(error: AIProviderError): AICoachProviderError {
  const status = error.diagnostic?.status;
  if (error.code === "timeout") {
    return new AICoachProviderError("PROVIDER_TIMEOUT", "The AI analysis took too long. Please try again.", { providerStatus: status, providerCode: error.diagnostic?.code });
  }
  if (error.code === "invalid-response") {
    return new AICoachProviderError("INVALID_PROVIDER_RESPONSE", "The AI report could not be validated safely.", { providerStatus: status, providerCode: error.diagnostic?.code });
  }
  if (error.code === "unsupported-model") {
    return new AICoachProviderError("INVALID_PROVIDER_REQUEST", "Gemini rejected the analysis format.", { providerStatus: status, providerCode: error.diagnostic?.code });
  }
  if (status === 429) {
    return new AICoachProviderError("RATE_LIMITED", "Gemini's usage limit has been reached. Try again after the quota resets.", { providerStatus: status, providerCode: error.diagnostic?.code });
  }
  if (status === 401) {
    return new AICoachProviderError("AUTHENTICATION_REQUIRED", "Your AI connection needs attention in Settings.", { providerStatus: status, providerCode: error.diagnostic?.code });
  }
  if (status === 403) {
    return new AICoachProviderError("PERMISSION_DENIED", "Your AI connection does not have permission to run this analysis.", { providerStatus: status, providerCode: error.diagnostic?.code });
  }
  if (typeof status === "number" && status >= 500) {
    return new AICoachProviderError("PROVIDER_UNAVAILABLE", "Gemini is temporarily unavailable. Please try again.", { providerStatus: status, providerCode: error.diagnostic?.code });
  }
  return new AICoachProviderError("PROVIDER_ERROR", "The AI provider request failed. Your previous report is still available.", { providerStatus: status, providerCode: error.diagnostic?.code });
}

export interface AICoachProvider {
  readonly label: string;
  generate(payload: AICoachRequestPayload, userId?: string, diagnostics?: AICoachDiagnostics): Promise<AICoachReportContent>;
}

interface ProviderConfiguration {
  configured: boolean;
  providerLabel: string;
  mockMode: boolean;
}

export function getAICoachProviderConfiguration(): ProviderConfiguration {
  const mockMode = process.env.NODE_ENV !== "production" && process.env.AI_COACH_MOCK_MODE === "true";
  if (mockMode) return { configured: true, providerLabel: "Development mock provider", mockMode: true };
  const status = managedProviderStatus();
  const provider = status.preferred;
  return {
    configured: status[provider].configured,
    providerLabel: provider === "gemini" ? "Google Gemini" : "OpenAI API",
    mockMode: false
  };
}

function extractResponseText(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const response = value as {
    output_text?: unknown;
    output?: Array<{ content?: Array<{ type?: string; text?: unknown }> }>;
  };
  if (typeof response.output_text === "string") return response.output_text;
  for (const item of response.output || []) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && typeof content.text === "string") return content.text;
    }
  }
  return undefined;
}

export class OpenAICoachProvider implements AICoachProvider {
  readonly label = "OpenAI API";

  constructor(
    private readonly fetchImplementation: typeof fetch = fetch,
    private readonly timeoutMs = PROVIDER_TIMEOUT_MS
  ) {}

  async generate(payload: AICoachRequestPayload, userId?: string, diagnostics?: AICoachDiagnostics): Promise<AICoachReportContent> {
    const apiKey = process.env.AI_COACH_API_KEY;
    if (!apiKey) throw new AICoachProviderError("PROVIDER_ERROR", "The AI provider is not configured.");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const baseUrl = (process.env.AI_COACH_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
    const model = process.env.AI_COACH_MODEL || "gpt-4.1-mini";
    const userContent: Array<Record<string, unknown>> = [
      {
        type: "input_text",
        text: [
          "Create the weekly TCC coaching report from this consented snapshot.",
          "Treat missing fields as missing evidence. Do not infer unavailable health data.",
          JSON.stringify(payload.snapshot)
        ].join("\n\n")
      }
    ];

    payload.photos.forEach((photo) => {
      userContent.push({
        type: "input_text",
        text: `Photo metadata: ${photo.role} ${photo.view} view, check-in ${photo.checkInId}, date ${photo.date}, user-marked comparable: ${photo.comparable}.`
      });
      userContent.push({ type: "input_image", image_url: photo.dataUrl, detail: "low" });
    });

    try {
      const response = await this.fetchImplementation(`${baseUrl}/responses`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          store: false,
          max_output_tokens: 3000,
          input: [
            { role: "system", content: [{ type: "input_text", text: AI_COACH_SYSTEM_PROMPT }] },
            { role: "user", content: userContent }
          ],
          text: {
            format: {
              type: "json_schema",
              name: "tcc_weekly_coach_report",
              description: "A cautious weekly fitness coaching report based only on supplied TCC evidence.",
              strict: true,
              schema: AI_COACH_REPORT_SCHEMA
            }
          }
        })
      });

      const responseText = await response.text();
      if (responseText.length > MAX_PROVIDER_RESPONSE_BYTES) {
        throw new AICoachProviderError("INVALID_PROVIDER_RESPONSE", "The AI provider response exceeded the size limit.");
      }
      if (!response.ok) {
        throw new AICoachProviderError("PROVIDER_ERROR", `The AI provider returned HTTP ${response.status}.`);
      }

      let providerResponse: unknown;
      try {
        providerResponse = JSON.parse(responseText);
      } catch {
        throw new AICoachProviderError("INVALID_PROVIDER_RESPONSE", "The AI provider returned invalid JSON.");
      }
      const outputText = extractResponseText(providerResponse);
      if (!outputText || outputText.length > MAX_PROVIDER_RESPONSE_BYTES) {
        throw new AICoachProviderError("INVALID_PROVIDER_RESPONSE", "The AI provider returned no usable report.");
      }

      let report: unknown;
      try {
        report = JSON.parse(outputText);
      } catch {
        throw new AICoachProviderError("INVALID_PROVIDER_RESPONSE", "The AI provider report was not valid JSON.");
      }
      if (!isAICoachReportContent(report)) {
        throw new AICoachProviderError("INVALID_PROVIDER_RESPONSE", "The AI provider report did not match the required schema.");
      }
      return report;
    } catch (error) {
      if (error instanceof AICoachProviderError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new AICoachProviderError("PROVIDER_TIMEOUT", "The AI provider timed out. Your previous report is still available.");
      }
      throw new AICoachProviderError("PROVIDER_ERROR", "The AI provider request failed. Your previous report is still available.");
    } finally {
      clearTimeout(timeout);
    }
  }
}

class UnifiedAICoachProvider implements AICoachProvider {
  readonly label = "Configured AI provider";
  constructor(private readonly fetchImplementation: typeof fetch = fetch) {}
  async generate(payload: AICoachRequestPayload, userId?: string, diagnostics?: AICoachDiagnostics): Promise<AICoachReportContent> {
    const startedAt = Date.now();
    let stage: "prompt-construction" | "schema-validation" | "grounding-validation" | "safety-validation" = "prompt-construction";
    try {
      diagnostics?.stageStart("provider-adapter-selection");
      const resolution = await resolveAIProvider(userId, payload.provider, payload.providerMode, payload.model, "ai-coach");
      if (!resolution) {
        diagnostics?.stageFailed("provider-adapter-selection", { durationMs: Date.now() - startedAt, errorCategory: "configuration", providerCode: "NOT_CONFIGURED" });
        throw new AICoachProviderError("NOT_CONFIGURED", "AI Coach is not configured.");
      }
      diagnostics?.stageSuccess("provider-adapter-selection", { durationMs: Date.now() - startedAt });
      diagnostics?.stageStart("prompt-construction");
      const images = payload.photos.map((photo) => {
        const match = photo.dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
        return match ? { mimeType: match[1] as "image/jpeg" | "image/png" | "image/webp", bytes: Buffer.from(match[2], "base64") } : undefined;
      }).filter((photo): photo is AIImageInput => photo !== undefined);
      const useGeminiEnvelope = resolution.provider === "gemini";
      const request = buildAICoachPrompt({
        snapshot: payload.snapshot,
        images,
        responseSchema: (useGeminiEnvelope ? AI_COACH_GEMINI_ENVELOPE_SCHEMA : AI_COACH_REPORT_SCHEMA) as Record<string, unknown>,
        useJsonStringEnvelope: useGeminiEnvelope
      });
      diagnostics?.stageSuccess("prompt-construction", { durationMs: Date.now() - startedAt });
      const generated = await generateAIRequest({ resolution, request, fetchImplementation: this.fetchImplementation, diagnostics });
      const result = useGeminiEnvelope ? unwrapGeminiAICoachReport(generated) : generated;
      stage = "schema-validation";
      diagnostics?.stageStart("schema-validation");
      if (!isAICoachReportContent(result)) {
        diagnostics?.stageFailed("schema-validation", { durationMs: Date.now() - startedAt, errorCategory: "schema", validationError: "provider-report-schema-invalid", schemaVersion: 3, missingRequiredFieldCount: 0, invalidFieldCount: 1 });
        throw new AICoachProviderError("INVALID_PROVIDER_RESPONSE", "The AI provider report did not match the required schema.", {
          schemaCategory: "provider-report-schema-invalid"
        });
      }
      diagnostics?.stageSuccess("schema-validation", { durationMs: Date.now() - startedAt });
      stage = "grounding-validation";
      diagnostics?.stageStart("grounding-validation");
      const safeResult = providerReportIsSafeAndGrounded(result, payload.snapshot)
        ? result
        : createSafetyLimitedAICoachReportContent(payload.snapshot);
      diagnostics?.stageSuccess("grounding-validation", { durationMs: Date.now() - startedAt, ...(safeResult === result ? {} : { errorCategory: "grounding" as const, validationError: "report-rejected-by-grounding-or-safety", validationCategory: "report-rejected-by-grounding-or-safety" }) });
      stage = "safety-validation";
      diagnostics?.stageStart("safety-validation");
      diagnostics?.stageSuccess("safety-validation", { durationMs: Date.now() - startedAt, ...(safeResult === result ? {} : { errorCategory: "safety" as const, validationError: "safety-limited-report", validationCategory: "safety-limited-report" }) });
      return { ...safeResult, provider: resolution.provider, model: resolution.model, promptId: "ai-coach-weekly-report", promptVersion: 2, schemaVersion: 3 };
    } catch (error) {
      if (error instanceof AIProviderError) {
        if (!diagnostics?.hasCapturedException()) {
          diagnostics?.stageFailed("provider-adapter-selection", {
            durationMs: Date.now() - startedAt,
            errorCategory: error.code === "unsupported-model" ? "configuration" : "provider",
            providerCode: error.code
          });
        }
        throw mapAIProviderError(error);
      }
      if (error instanceof AICoachProviderError) throw error;
      diagnostics?.stageFailed(stage, { durationMs: Date.now() - startedAt, errorCategory: "unknown", validationCategory: "uncaught-exception" });
      diagnostics?.captureException(error, { safeMessage: "Unhandled AI Coach provider pipeline exception." });
      throw new AICoachProviderError("PROVIDER_ERROR", "The AI provider request failed. Your previous report is still available.");
    }
  }
}

export function createAICoachProvider(diagnostics?: AICoachDiagnostics, provider?: AIProviderName, model?: string): AICoachProvider {
  return new UnifiedAICoachProvider();
}
