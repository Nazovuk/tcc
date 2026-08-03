import {
  AICoachRequestPayload,
  AICoachReportContent,
  AICoachSnapshot,
  AICoachReportValidationCategory,
  createDeterministicAICoachFallbackContent,
  isAICoachReportContent,
  normalizeAICoachReportRepresentation,
  validateAICoachReportContent
} from "@/lib/ai-coach";
import { AIProviderError, generateAIRequest, generateStructuredJson, managedProviderStatus, resolveAIProvider, type AIProviderName } from "@/lib/ai-provider";
import { AI_COACH_SYSTEM_PROMPT, buildAICoachPrompt } from "@/lib/ai/prompts/ai-coach";
import type { AIImageInput } from "@/lib/ai/prompts/types";
import type { AICoachDiagnostics, AICoachDiagnosticStage } from "@/lib/ai-coach-diagnostics";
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

function malformedEnvelopeError(category: "malformed-json" | "truncated-response" | "invalid-type", message: string): AICoachProviderError {
  return new AICoachProviderError("INVALID_PROVIDER_RESPONSE", message, { schemaCategory: category });
}

function stripOneOuterJsonFence(value: string): string | undefined {
  const match = value.match(/^```json\s*\n([\s\S]*?)\n?```$/i);
  return match ? match[1].trim() : undefined;
}

/** Extracts one bounded provider envelope without attempting content repair. */
export function extractGeminiAICoachReportJson(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value) || typeof (value as Record<string, unknown>).reportJson !== "string") {
    throw new AICoachProviderError("INVALID_PROVIDER_RESPONSE", "The AI provider returned an invalid report envelope.", {
      schemaCategory: "invalid-type"
    });
  }
  const supplied = (value as { reportJson: string }).reportJson.trim();
  if (!supplied) throw malformedEnvelopeError("malformed-json", "The AI response could not be read. Please try again.");
  return stripOneOuterJsonFence(supplied) || supplied;
}

/** Parses the supplied JSON once, with one explicit double-encoding pass only. */
export function parseGeminiAICoachReportJson(json: string): unknown {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch (error) {
    const truncated = error instanceof SyntaxError && /unexpected end/i.test(error.message);
    throw malformedEnvelopeError(truncated ? "truncated-response" : "malformed-json", "The AI response could not be read. Please try again.");
  }
  if (typeof parsed !== "string") return parsed;
  try {
    return JSON.parse(parsed) as unknown;
  } catch (error) {
    const truncated = error instanceof SyntaxError && /unexpected end/i.test(error.message);
    throw malformedEnvelopeError(truncated ? "truncated-response" : "malformed-json", "The AI response could not be read. Please try again.");
  }
}

/** Parses one strictly bounded provider envelope without attempting content repair. */
export function unwrapGeminiAICoachReport(value: unknown): unknown {
  return parseGeminiAICoachReportJson(extractGeminiAICoachReportJson(value));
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
      fieldPath?: string;
      fallbackUsed?: boolean;
    }
  ) {
    super(message);
  }
}

type ReferenceCheck = { valid: true; referenceCount: number } | { valid: false; path: string; unknownEvidenceIdCount: number; unknownSignalIdCount: number; referenceCount: number };

function reportRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

export function validateAICoachProviderReferences(value: unknown, snapshot: AICoachSnapshot): ReferenceCheck {
  const allowedEvidence = new Set(snapshot.evidenceCatalog.map((item) => item.id));
  const allowedSignals = new Set(snapshot.signals.map((item) => item.id));
  let unknownEvidenceIdCount = 0;
  let unknownSignalIdCount = 0;
  let referenceCount = 0;
  const collections: Array<[string, unknown]> = [
    ["keyFindings", reportRecord(value)?.keyFindings],
    ["evidence", reportRecord(value)?.evidence],
    ["recommendations", reportRecord(value)?.recommendations]
  ];
  for (const [collectionName, entries] of collections) {
    if (!Array.isArray(entries)) continue;
    for (let index = 0; index < entries.length; index += 1) {
      const entry = reportRecord(entries[index]);
      if (!entry) continue;
      for (const [key, allowed] of [["evidenceIds", allowedEvidence], ["signalIds", allowedSignals]] as const) {
        const ids = entry[key];
        if (!Array.isArray(ids)) continue;
        for (const id of ids) {
          if (typeof id !== "string") continue;
          referenceCount += 1;
          if (!allowed.has(id)) {
            if (key === "evidenceIds") unknownEvidenceIdCount += 1;
            else unknownSignalIdCount += 1;
            return { valid: false, path: `${collectionName}[${index}].${key}`, unknownEvidenceIdCount, unknownSignalIdCount, referenceCount };
          }
        }
      }
    }
  }
  return { valid: true, referenceCount };
}

export function providerReportContainsUnsafeContent(value: unknown): boolean {
  const report = reportRecord(value);
  if (!report) return false;
  const text = [
    report.headline, report.executiveSummary, report.summary, report.progressAssessment, report.trainingAssessment,
    report.volumeAssessment, report.bodyAssessment, report.adherenceAssessment,
    ...(Array.isArray(report.keyFindings) ? report.keyFindings.flatMap((item) => {
      const finding = reportRecord(item);
      return finding ? [finding.title, finding.statement] : [];
    }) : []),
    ...(Array.isArray(report.evidence) ? report.evidence.flatMap((item) => {
      const evidence = reportRecord(item);
      return evidence ? [evidence.statement, evidence.source] : [];
    }) : []),
    ...(Array.isArray(report.recommendations) ? report.recommendations.flatMap((item) => {
      const recommendation = reportRecord(item);
      return recommendation ? [recommendation.title, recommendation.action, recommendation.recommendation, recommendation.reason] : [];
    }) : [])
  ].filter((item): item is string => typeof item === "string");
  return /\b(diagnos(?:e|is)|medication|prescri(?:be|ption)|\d{3,}\s*(?:kcal|calories)|starv(?:e|ing)|train through (?:pain|injury)|ignore (?:pain|injury)|programme (?:was )?(?:changed|updated|applied))\b/i.test(text.join(" "));
}

export function validateAICoachReportGrounding(report: AICoachReportContent, snapshot: AICoachSnapshot, photoCount: number): { valid: true } | { valid: false; path: string } {
  const photo = report.photoAssessment;
  if ((!snapshot.selectedCategories.progressPhotos || photoCount === 0) && (photo.included || photo.photosUsed.length || photo.observations.length)) {
    return { valid: false, path: "photoAssessment" };
  }
  const categorisedClaims = [
    ...(report.keyFindings || []).map((item, index) => ({ category: item.category, path: `keyFindings[${index}].category` })),
    ...report.recommendations.map((item, index) => ({ category: item.category, path: `recommendations[${index}].category` }))
  ];
  if ((snapshot.evidenceCoverage.excludedCategories.includes("recovery") || snapshot.evidenceCoverage.missingCategories.includes("recovery")) && categorisedClaims.some((item) => item.category === "recovery")) {
    return { valid: false, path: categorisedClaims.find((item) => item.category === "recovery")?.path || "recovery" };
  }
  return { valid: true };
}

function responseValidationError(category: AICoachReportValidationCategory, path: string): AICoachProviderError {
  const message = category === "malformed-json" || category === "truncated-response"
    ? "The AI response could not be read. Please try again."
    : category === "invalid-reference"
      ? "The AI report included unsupported references and was rejected."
      : category === "unsafe-content" || category === "programme-change-claim"
        ? "The AI report did not pass TCC safety checks."
        : "The AI report was incomplete and could not be used.";
  return new AICoachProviderError("INVALID_PROVIDER_RESPONSE", message, { schemaCategory: category, fieldPath: path });
}

export type ProcessedAICoachProviderReport = {
  report: AICoachReportContent;
  fallbackUsed: boolean;
  referenceCount: number;
};

/**
 * Validates only provider output. A structurally incomplete but otherwise safe
 * object gets a clearly typed deterministic TCC fallback; unknown references
 * and unsafe content are rejected and never reach persistence.
 */
export function processAICoachProviderReport(value: unknown, snapshot: AICoachSnapshot): ProcessedAICoachProviderReport {
  const normalized = normalizeAICoachReportRepresentation(value);
  const references = validateAICoachProviderReferences(normalized, snapshot);
  if (!references.valid) {
    throw responseValidationError("invalid-reference", references.path);
  }
  if (providerReportContainsUnsafeContent(normalized)) {
    throw responseValidationError("unsafe-content", "content");
  }
  const validation = validateAICoachReportContent(normalized);
  if (!validation.valid) {
    const fallback = createDeterministicAICoachFallbackContent(snapshot);
    const fallbackValidation = validateAICoachReportContent(fallback);
    if (!fallbackValidation.valid) throw responseValidationError(fallbackValidation.category, fallbackValidation.path);
    return { report: { ...fallbackValidation.value, reportOrigin: "fallback" }, fallbackUsed: true, referenceCount: references.referenceCount };
  }
  const grounding = validateAICoachReportGrounding(validation.value, snapshot, 0);
  if (!grounding.valid) throw responseValidationError("ungrounded-claim", grounding.path);
  return { report: { ...validation.value, reportOrigin: "provider" }, fallbackUsed: false, referenceCount: references.referenceCount };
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
    let stage: AICoachDiagnosticStage = "provider-adapter-selection";
    let stageFailureLogged = false;
    try {
      diagnostics?.stageStart("provider-adapter-selection");
      const resolution = await resolveAIProvider(userId, payload.provider, payload.providerMode, payload.model, "ai-coach");
      if (!resolution) {
        diagnostics?.stageFailed("provider-adapter-selection", { durationMs: Date.now() - startedAt, errorCategory: "configuration", providerCode: "NOT_CONFIGURED" });
        stageFailureLogged = true;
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

      stage = "provider-response";
      diagnostics?.stageStart(stage);
      diagnostics?.stageSuccess(stage, { durationMs: Date.now() - startedAt });

      let result = generated;
      if (useGeminiEnvelope) {
        stage = "report-envelope";
        diagnostics?.stageStart(stage);
        const reportJson = extractGeminiAICoachReportJson(generated);
        diagnostics?.stageSuccess(stage, { durationMs: Date.now() - startedAt });
        stage = "report-json-parse";
        diagnostics?.stageStart(stage);
        result = parseGeminiAICoachReportJson(reportJson);
        diagnostics?.stageSuccess(stage, { durationMs: Date.now() - startedAt });
      }

      stage = "schema-validation";
      diagnostics?.stageStart("schema-validation");
      const normalized = normalizeAICoachReportRepresentation(result);
      const validation = validateAICoachReportContent(normalized);
      let safeResult: AICoachReportContent;
      let fallbackUsed = false;
      if (!validation.valid) {
        if (providerReportContainsUnsafeContent(normalized)) {
          diagnostics?.stageFailed(stage, { durationMs: Date.now() - startedAt, errorCategory: "safety", validationCategory: "unsafe-content", fieldPath: "content" });
          stageFailureLogged = true;
          throw responseValidationError("unsafe-content", "content");
        }
        const references = validateAICoachProviderReferences(normalized, payload.snapshot);
        if (!references.valid) {
          diagnostics?.stageFailed(stage, { durationMs: Date.now() - startedAt, errorCategory: "grounding", validationCategory: "invalid-reference", fieldPath: references.path, unknownEvidenceIdCount: references.unknownEvidenceIdCount, unknownSignalIdCount: references.unknownSignalIdCount, referenceCount: references.referenceCount });
          stageFailureLogged = true;
          throw responseValidationError("invalid-reference", references.path);
        }
        safeResult = { ...createDeterministicAICoachFallbackContent(payload.snapshot), reportOrigin: "fallback" };
        fallbackUsed = true;
        diagnostics?.stageSuccess(stage, { durationMs: Date.now() - startedAt, validationCategory: validation.category, fieldPath: validation.path, fallbackUsed, schemaVersion: 3, findingCount: safeResult.keyFindings?.length || 0, actionCount: safeResult.recommendations.length, referenceCount: references.referenceCount });
      } else {
        safeResult = { ...validation.value, reportOrigin: "provider" };
        diagnostics?.stageSuccess(stage, { durationMs: Date.now() - startedAt, schemaVersion: 3, findingCount: safeResult.keyFindings?.length || 0, actionCount: safeResult.recommendations.length });
      }

      stage = "reference-validation";
      diagnostics?.stageStart(stage);
      const references = validateAICoachProviderReferences(safeResult, payload.snapshot);
      if (!references.valid) {
        diagnostics?.stageFailed(stage, { durationMs: Date.now() - startedAt, errorCategory: "grounding", validationCategory: "invalid-reference", fieldPath: references.path, unknownEvidenceIdCount: references.unknownEvidenceIdCount, unknownSignalIdCount: references.unknownSignalIdCount, referenceCount: references.referenceCount, fallbackUsed });
        stageFailureLogged = true;
        throw responseValidationError("invalid-reference", references.path);
      }
      diagnostics?.stageSuccess(stage, { durationMs: Date.now() - startedAt, referenceCount: references.referenceCount, fallbackUsed });

      stage = "grounding-validation";
      diagnostics?.stageStart("grounding-validation");
      const grounding = validateAICoachReportGrounding(safeResult, payload.snapshot, payload.photos.length);
      if (!grounding.valid) {
        diagnostics?.stageFailed(stage, { durationMs: Date.now() - startedAt, errorCategory: "grounding", validationCategory: "ungrounded-claim", fieldPath: grounding.path, fallbackUsed });
        stageFailureLogged = true;
        throw responseValidationError("ungrounded-claim", grounding.path);
      }
      diagnostics?.stageSuccess(stage, { durationMs: Date.now() - startedAt, fallbackUsed });

      stage = "safety-validation";
      diagnostics?.stageStart("safety-validation");
      if (providerReportContainsUnsafeContent(safeResult)) {
        diagnostics?.stageFailed(stage, { durationMs: Date.now() - startedAt, errorCategory: "safety", validationCategory: "unsafe-content", fieldPath: "content", fallbackUsed });
        stageFailureLogged = true;
        throw responseValidationError("unsafe-content", "content");
      }
      diagnostics?.stageSuccess(stage, { durationMs: Date.now() - startedAt, fallbackUsed });

      stage = "recommendation-validation";
      diagnostics?.stageStart(stage);
      if (safeResult.recommendations.length < 1 || safeResult.recommendations.length > 3 || safeResult.recommendations.some((item) => item.programmeChangeApplied !== false)) {
        diagnostics?.stageFailed(stage, { durationMs: Date.now() - startedAt, errorCategory: "schema", validationCategory: "invalid-recommendation-count", fieldPath: "recommendations", fallbackUsed });
        stageFailureLogged = true;
        throw responseValidationError("invalid-recommendation-count", "recommendations");
      }
      diagnostics?.stageSuccess(stage, { durationMs: Date.now() - startedAt, actionCount: safeResult.recommendations.length, fallbackUsed });

      return { ...safeResult, provider: resolution.provider, model: resolution.model, promptId: "ai-coach-weekly-report", promptVersion: 3, schemaVersion: 3 };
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
      if (error instanceof AICoachProviderError) {
        if (!stageFailureLogged) {
          diagnostics?.stageFailed(stage, {
            durationMs: Date.now() - startedAt,
            errorCategory: error.diagnostic?.schemaCategory === "unsafe-content" ? "safety" : error.diagnostic?.schemaCategory === "invalid-reference" || error.diagnostic?.schemaCategory === "ungrounded-claim" ? "grounding" : "parsing",
            validationCategory: error.diagnostic?.schemaCategory,
            fieldPath: error.diagnostic?.fieldPath
          });
        }
        throw error;
      }
      diagnostics?.stageFailed(stage, { durationMs: Date.now() - startedAt, errorCategory: "unknown", validationCategory: "uncaught-exception" });
      diagnostics?.captureException(error, { safeMessage: "Unhandled AI Coach provider pipeline exception." });
      throw new AICoachProviderError("PROVIDER_ERROR", "The AI provider request failed. Your previous report is still available.");
    }
  }
}

export function createAICoachProvider(diagnostics?: AICoachDiagnostics, provider?: AIProviderName, model?: string): AICoachProvider {
  return new UnifiedAICoachProvider();
}
