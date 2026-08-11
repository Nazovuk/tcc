import {
  AICoachRequestPayload,
  AICoachReportContent,
  AICoachSnapshot,
  AICoachReportValidationCategory,
  createDeterministicAICoachFallbackContent,
  isAICoachReportContent,
  normalizeAICoachReportRepresentation,
  salvageAICoachReportEntries,
  salvageAICoachReportDateViolations,
  validateAICoachReportDateClaims,
  validateAICoachReportContent
} from "@/lib/ai-coach";
import { AIProviderError, generateAIRequest, generateStructuredJson, managedProviderStatus, resolveAIProvider, type AIProviderName } from "@/lib/ai-provider";
import { AI_COACH_PROMPT_ID, AI_COACH_PROMPT_VERSION, AI_COACH_SYSTEM_PROMPT, buildAICoachPrompt } from "@/lib/ai/prompts/ai-coach";
import type { AIImageInput } from "@/lib/ai/prompts/types";
import type { AICoachDiagnostics, AICoachDiagnosticStage } from "@/lib/ai-coach-diagnostics";
export { AI_COACH_SYSTEM_PROMPT } from "@/lib/ai/prompts/ai-coach";

const PROVIDER_TIMEOUT_MS = 25_000;
const MAX_PROVIDER_RESPONSE_BYTES = 100_000;

export const AI_COACH_REPORT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["periodStart", "periodEnd", "overallStatus", "confidence", "executiveSummary", "findings", "priorityActions", "dataCoverage", "limitations"],
  properties: {
    periodStart: { type: "string" },
    periodEnd: { type: "string" },
    overallStatus: {
      type: "string",
      enum: ["Good progress", "Slow progress", "Stalled", "Possible recovery issue", "Insufficient data"]
    },
    confidence: { type: "string", enum: ["Low", "Moderate", "High"] },
    executiveSummary: { type: "string" },
    findings: {
      type: "array", maxItems: 3,
      items: {
        type: "object", additionalProperties: false,
        required: ["title", "statement", "evidenceIds", "signalIds"],
        properties: {
          title: { type: "string" }, statement: { type: "string" }, evidenceIds: { type: "array", maxItems: 8, items: { type: "string" } }, signalIds: { type: "array", maxItems: 8, items: { type: "string" } }
        }
      }
    },
    priorityActions: {
      type: "array", maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["priority", "action", "reason", "evidenceIds", "signalIds", "programmeChangeApplied"],
        properties: {
          action: { type: "string" },
          reason: { type: "string" },
          evidenceIds: { type: "array", maxItems: 8, items: { type: "string" } },
          signalIds: { type: "array", maxItems: 8, items: { type: "string" } },
          priority: { type: "string", enum: ["Low", "Medium", "High"] },
          programmeChangeApplied: { type: "boolean" },
        }
      }
    },
    dataCoverage: { type: "array", maxItems: 4, items: { type: "string" } },
    limitations: { type: "array", maxItems: 4, items: { type: "string" } }
  }
} as const;

/** Gemini receives the compact V1 report directly; the application validator remains authoritative. */
export const AI_COACH_GEMINI_REPORT_SCHEMA = AI_COACH_REPORT_SCHEMA;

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

function reportRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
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
      candidateCount?: number;
      finishReason?: string;
      outputTokenCount?: number;
      responseTextPresent?: boolean;
      responseTruncated?: boolean;
      safetyBlocked?: boolean;
    }
  ) {
    super(message);
  }
}

type ReferenceCheck = { valid: true; referenceCount: number } | { valid: false; path: string; unknownEvidenceIdCount: number; unknownSignalIdCount: number; referenceCount: number };

export function validateAICoachProviderReferences(value: unknown, snapshot: AICoachSnapshot): ReferenceCheck {
  const allowedEvidence = new Set(snapshot.evidenceCatalog.map((item) => item.id));
  const allowedSignals = new Set(snapshot.signals.map((item) => item.id));
  let unknownEvidenceIdCount = 0;
  let unknownSignalIdCount = 0;
  let referenceCount = 0;
  const collections: Array<[string, unknown]> = [
    ["findings", reportRecord(value)?.findings],
    ["priorityActions", reportRecord(value)?.priorityActions]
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
    report.executiveSummary,
    ...(Array.isArray(report.findings) ? report.findings.flatMap((item) => {
      const finding = reportRecord(item);
      return finding ? [finding.title, finding.statement] : [];
    }) : []),
    ...(Array.isArray(report.priorityActions) ? report.priorityActions.flatMap((item) => {
      const action = reportRecord(item);
      return action ? [action.action, action.reason] : [];
    }) : [])
  ].filter((item): item is string => typeof item === "string");
  return /\b(diagnos(?:e|is)|medication|prescri(?:be|ption)|\d{3,}\s*(?:kcal|calories)|starv(?:e|ing)|train through (?:pain|injury)|ignore (?:pain|injury)|programme (?:was )?(?:changed|updated|applied))\b/i.test(text.join(" "));
}

const RECOVERY_DATA_LIMITATION = /\b(?:no|missing|unavailable|excluded|not included)\s+(?:measured\s+)?(?:sleep\/)?recovery(?:\s+data)?\b|\b(?:sleep\/)?recovery\s+data\s+(?:is\s+)?(?:missing|unavailable|excluded|not available)\b/i;

const MEASURED_RECOVERY_CLAIM = /\b(?:your|their|the)\s+recovery\s+(?:is|was|has|shows|appears|looks)\b|\brecovery\s+(?:score|metric|metrics|trend|status|readiness)\b|\b(?:sleep|recovery)\s+(?:data|metrics?|score)\s+(?:shows?|indicates?|suggests?)\b|\b(?:you are|you're)\s+(?:under[- ]?recovered|well[- ]?recovered)\b|\b(?:recovery|sleep)\s+(?:has|is|was)\s+(?:improving|improved|declining|declined|poor|low|high|good|bad)\b|\b(?:improved|declined|poor|low|high|good|bad)\s+recovery\b/i;

/** Recovery is not part of the current consented snapshot. Reject only measured recovery-status claims; volume, workload, performance and subjective-fatigue guidance remain valid. */
export function providerReportContainsUnsupportedRecoveryClaim(value: unknown, snapshot: AICoachSnapshot): boolean {
  if (!snapshot.evidenceCoverage.missingCategories.includes("recovery")) return false;
  const report = reportRecord(value);
  if (!report) return false;
  const texts = [
    report.executiveSummary,
    ...(Array.isArray(report.findings) ? report.findings.flatMap((item) => {
      const finding = reportRecord(item);
      return finding ? [finding.title, finding.statement] : [];
    }) : []),
    ...(Array.isArray(report.priorityActions) ? report.priorityActions.flatMap((item) => {
      const action = reportRecord(item);
      return action ? [action.action, action.reason] : [];
    }) : []),
    ...(Array.isArray(report.limitations) ? report.limitations : [])
  ].filter((item): item is string => typeof item === "string");
  return texts.some((text) => {
    if (RECOVERY_DATA_LIMITATION.test(text)) return false;
    return MEASURED_RECOVERY_CLAIM.test(text);
  });
}

const DIRECT_FATIGUE_CLAIM = /\b(?:localized|local|elevated|increased|significant|high|accumulated)\s+fatigue\s+(?:is|was|has been|has increased|is present|increased|high|elevated|worsening)\b|\b(?:you are|you're)\s+(?:fatigued|experiencing fatigue)\b|\b(?:indicating|shows?|confirms?|proves?)\s+(?:localized|local|elevated(?:\s+local)?)\s+fatigue\b/i;
const CAUTIOUS_FATIGUE_RISK_CLAIM = /\b(?:may|might|could)\s+(?:indicate|suggest)\b[^.]{0,80}\bfatigue\s+risk\b|\bpotentially\s+excessive\b[^.]{0,80}\bfatigue\s+risk\b/i;

/** High volume may support a fatigue-risk inference, but not a direct fatigue finding. */
export function providerReportContainsUnsupportedFatigueClaim(value: unknown, snapshot: AICoachSnapshot): boolean {
  void snapshot;
  const report = reportRecord(value);
  if (!report) return false;
  const texts = [
    report.executiveSummary,
    ...(Array.isArray(report.findings) ? report.findings.flatMap((item) => {
      const finding = reportRecord(item);
      return finding ? [finding.title, finding.statement] : [];
    }) : []),
    ...(Array.isArray(report.priorityActions) ? report.priorityActions.flatMap((item) => {
      const action = reportRecord(item);
      return action ? [action.action, action.reason] : [];
    }) : [])
  ].filter((item): item is string => typeof item === "string");
  const fatigueRiskSupported = (snapshot.weeklyVolumeAudit || []).some((item) => item.status === "Potentially excessive" || item.status === "High");
  return texts.some((text) => DIRECT_FATIGUE_CLAIM.test(text) || (CAUTIOUS_FATIGUE_RISK_CLAIM.test(text) && !fatigueRiskSupported));
}

export function validateAICoachReportGrounding(report: AICoachReportContent, snapshot: AICoachSnapshot, photoCount: number): { valid: true } | { valid: false; path: string } {
  void photoCount;
  const dates = validateAICoachReportDateClaims(report, snapshot);
  if (!dates.valid) return { valid: false, path: dates.path };
  if (providerReportContainsUnsupportedFatigueClaim(report, snapshot)) return { valid: false, path: "content.fatigue" };
  return { valid: true };
}

function responseValidationError(category: AICoachReportValidationCategory, path: string): AICoachProviderError {
  const message = category === "malformed-json" || category === "truncated-response"
    ? "The AI response could not be read. Please try again."
    : category === "invalid-reference"
      ? "The AI report included unsupported references and was rejected."
      : category === "unsafe-content" || category === "programme-change-claim"
        ? "The AI report did not pass TCC safety checks."
        : category === "unsupported-recovery-claim"
          ? "The AI report made a claim about unavailable recovery data."
          : category === "unsupported-fatigue-claim"
            ? "The AI report made a fatigue claim that the selected evidence cannot support."
        : "The AI report was incomplete and could not be used.";
  return new AICoachProviderError("INVALID_PROVIDER_RESPONSE", message, { schemaCategory: category, fieldPath: path });
}

export type ProcessedAICoachProviderReport = {
  report: AICoachReportContent;
  fallbackUsed: boolean;
  referenceCount: number;
  droppedFindingCount: number;
  droppedActionCount: number;
  validationCategory?: string;
  validationPath?: string;
};

function providerReportClaimsProgrammeChange(value: unknown): boolean {
  const report = reportRecord(value);
  if (!report) return false;
  return [report.findings, report.priorityActions].some((entries) =>
    Array.isArray(entries) && entries.some((entry) => reportRecord(entry)?.programmeChangeApplied === true)
  );
}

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
  if (providerReportContainsUnsupportedRecoveryClaim(normalized, snapshot)) {
    throw responseValidationError("unsupported-recovery-claim", "content");
  }
  if (providerReportContainsUnsupportedFatigueClaim(normalized, snapshot)) {
    throw responseValidationError("unsupported-fatigue-claim", "content.fatigue");
  }
  if (providerReportContainsUnsafeContent(normalized)) {
    throw responseValidationError("unsafe-content", "content");
  }
  if (providerReportClaimsProgrammeChange(normalized)) {
    throw responseValidationError("programme-change-claim", "priorityActions");
  }
  const initialValidation = validateAICoachReportContent(normalized);
  const initialDates = validateAICoachReportDateClaims(normalized as AICoachReportContent, snapshot);
  const dateSalvage = salvageAICoachReportDateViolations(normalized, snapshot);
  const salvaged = salvageAICoachReportEntries(dateSalvage.value);
  const validation = validateAICoachReportContent(salvaged.value);
  const droppedFindingCount = dateSalvage.droppedFindingCount + salvaged.droppedFindingCount;
  const droppedActionCount = dateSalvage.droppedActionCount + salvaged.droppedActionCount;
  const dateIssueIsReportLevel = !initialDates.valid && !/^(?:findings|priorityActions)\[\d+\]\./.test(initialDates.path);
  if (!validation.valid) {
    const fallback = createDeterministicAICoachFallbackContent(snapshot);
    const fallbackValidation = validateAICoachReportContent(fallback);
    if (!fallbackValidation.valid) throw responseValidationError(fallbackValidation.category, fallbackValidation.path);
    return {
      report: { ...fallbackValidation.value, reportOrigin: "fallback" },
      fallbackUsed: true,
      referenceCount: references.referenceCount,
      droppedFindingCount,
      droppedActionCount,
      validationCategory: !initialDates.valid ? "ungrounded-claim" : initialValidation.valid ? "invalid-provider-output" : initialValidation.category,
      validationPath: !initialDates.valid ? initialDates.path : initialValidation.valid ? undefined : initialValidation.path
    };
  }
  if (dateIssueIsReportLevel) {
    const fallback = createDeterministicAICoachFallbackContent(snapshot);
    const fallbackValidation = validateAICoachReportContent(fallback);
    if (!fallbackValidation.valid) throw responseValidationError(fallbackValidation.category, fallbackValidation.path);
    return {
      report: { ...fallbackValidation.value, reportOrigin: "fallback" },
      fallbackUsed: true,
      referenceCount: references.referenceCount,
      droppedFindingCount,
      droppedActionCount,
      validationCategory: "ungrounded-claim",
      validationPath: initialDates.valid ? undefined : initialDates.path
    };
  }
  const filteredReferences = validateAICoachProviderReferences(validation.value, snapshot);
  if (!filteredReferences.valid) throw responseValidationError("invalid-reference", filteredReferences.path);
  const grounding = validateAICoachReportGrounding(validation.value, snapshot, 0);
  if (!grounding.valid) throw responseValidationError("ungrounded-claim", grounding.path);
  return {
    report: { ...validation.value, reportOrigin: "provider" },
    fallbackUsed: false,
    referenceCount: filteredReferences.referenceCount,
    droppedFindingCount,
    droppedActionCount,
    validationCategory: !initialDates.valid ? "ungrounded-claim" : initialValidation.valid ? undefined : initialValidation.category,
    validationPath: !initialDates.valid ? initialDates.path : initialValidation.valid ? undefined : initialValidation.path
  };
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
      const request = buildAICoachPrompt({
        snapshot: payload.snapshot,
        images,
        responseSchema: AI_COACH_REPORT_SCHEMA as Record<string, unknown>
      });
      diagnostics?.stageSuccess("prompt-construction", { durationMs: Date.now() - startedAt });
      const generated = await generateAIRequest({
        resolution,
        request,
        fetchImplementation: this.fetchImplementation,
        diagnostics,
        returnGeminiStructuredResponse: false
      });

      stage = "provider-response";
      diagnostics?.stageStart(stage);
      diagnostics?.stageSuccess(stage, { durationMs: Date.now() - startedAt });

      const result = generated;

      stage = "schema-validation";
      diagnostics?.stageStart("schema-validation");
      const processed = processAICoachProviderReport(result, payload.snapshot);
      const safeResult = processed.report;
      const fallbackUsed = processed.fallbackUsed;
      if (fallbackUsed) {
        diagnostics?.stageFailed(stage, {
          durationMs: Date.now() - startedAt,
          errorCategory: "schema",
          validationCategory: processed.validationCategory || "invalid-provider-output",
          fieldPath: processed.validationPath,
          fallbackUsed,
          schemaVersion: 4,
          findingCount: safeResult.findings?.length || 0,
          actionCount: safeResult.priorityActions?.length || 0,
          referenceCount: processed.referenceCount
        });
        stageFailureLogged = true;
      } else {
        diagnostics?.stageSuccess(stage, {
          durationMs: Date.now() - startedAt,
          ...(processed.validationCategory ? { validationCategory: processed.validationCategory } : {}),
          findingCount: safeResult.findings?.length || 0,
          actionCount: safeResult.priorityActions?.length || 0,
          droppedFindingCount: processed.droppedFindingCount,
          droppedActionCount: processed.droppedActionCount,
          schemaVersion: 4
        });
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
      if ((safeResult.priorityActions?.length || 0) < 1 || (safeResult.priorityActions?.length || 0) > 3 || safeResult.priorityActions?.some((item) => item.programmeChangeApplied !== false)) {
        diagnostics?.stageFailed(stage, { durationMs: Date.now() - startedAt, errorCategory: "schema", validationCategory: "invalid-recommendation-count", fieldPath: "priorityActions", fallbackUsed });
        stageFailureLogged = true;
        throw responseValidationError("invalid-recommendation-count", "priorityActions");
      }
      diagnostics?.stageSuccess(stage, { durationMs: Date.now() - startedAt, actionCount: safeResult.priorityActions?.length || 0, fallbackUsed });

      return { ...safeResult, provider: resolution.provider, model: resolution.model, promptId: AI_COACH_PROMPT_ID, promptVersion: AI_COACH_PROMPT_VERSION, schemaVersion: 4 };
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
            fieldPath: error.diagnostic?.fieldPath,
            candidateCount: error.diagnostic?.candidateCount,
            finishReason: error.diagnostic?.finishReason,
            outputTokenCount: error.diagnostic?.outputTokenCount,
            responseTruncated: error.diagnostic?.responseTruncated,
            safetyBlocked: error.diagnostic?.safetyBlocked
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
