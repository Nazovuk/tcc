import "server-only";

import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { getStoredProviderCredential, type AIProviderName } from "@/lib/ai-provider-credentials";
import type { AICoachDiagnostics } from "@/lib/ai-coach-diagnostics";
import { DEFAULT_GEMINI_MODEL, modelDefinition, modelSupportsFeature, type AIModelFeature } from "@/lib/ai/model-registry";
import type { AIRequestContract } from "@/lib/ai/prompts/types";
export type { AIProviderName } from "@/lib/ai-provider-credentials";

export type AIProviderErrorCode = "not-configured" | "timeout" | "provider-error" | "invalid-response" | "unsupported-model";

export type AIProviderDiagnostic = {
  code?: string;
  status?: number;
  message?: string;
  reason?: string;
  details?: string;
  hint?: string;
};

export class AIProviderError extends Error {
  constructor(public readonly code: AIProviderErrorCode, message: string, public readonly diagnostic?: AIProviderDiagnostic) {
    super(message);
  }
}

export type AIProviderImage = { mimeType: "image/jpeg" | "image/png" | "image/webp"; bytes: Buffer };
export type AIProviderResolution = { provider: AIProviderName; model: string; apiKey: string; source: "personal" | "managed" };
export type ManagedAIEligibility = { globallyEnabled: boolean; providerConfigured: boolean; currentUserEntitled: boolean; quotaAvailable: boolean; ready: boolean; reason: "available" | "not-enabled" | "provider-not-configured" | "not-entitled" | "quota-reached" | "needs-attention" };

export type GeminiStructuredResponse = {
  kind: "gemini-structured-response";
  responseText?: string;
  candidateCount: number;
  finishReason?: string;
  outputTokenCount?: number;
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
  safetyBlocked: boolean;
};

const DEFAULT_PROVIDER_TIMEOUT_MS = 25_000;
const GEMINI_PROVIDER_TIMEOUT_MS = 55_000;

function geminiThinkingLevel(level: "minimal" | "low" | "medium"): ThinkingLevel {
  return level === "minimal" ? ThinkingLevel.MINIMAL : level === "low" ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM;
}

function modelFor(provider: AIProviderName, feature: AIModelFeature = "ai-coach"): string {
  if (provider === "gemini") {
    const featureModel = feature === "visual-progress" ? process.env.GEMINI_VISUAL_MODEL : process.env.GEMINI_COACH_MODEL;
    return featureModel?.trim() || process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  }
  return process.env.OPENAI_MODEL?.trim() || process.env.AI_COACH_MODEL?.trim() || "gpt-4.1-mini";
}

function managed(provider: AIProviderName): string | undefined {
  const key = provider === "gemini" ? process.env.GEMINI_API_KEY : process.env.OPENAI_API_KEY || process.env.AI_COACH_API_KEY;
  return key?.trim() || undefined;
}

function managedAIEnabled() { return process.env.TCC_MANAGED_AI_ENABLED?.trim().toLowerCase() === "true"; }
function managedUserEntitled(userId?: string) {
  if (!userId) return false;
  const allowed = (process.env.TCC_MANAGED_AI_USER_IDS || "").split(",").map((value) => value.trim()).filter(Boolean);
  return allowed.includes(userId);
}

export function managedAIEligibility(provider: AIProviderName, userId?: string, visualModel = modelFor(provider, "visual-progress"), coachModel = modelFor(provider, "ai-coach")): ManagedAIEligibility {
  const globallyEnabled = managedAIEnabled();
  const providerConfigured = Boolean(managed(provider));
  const currentUserEntitled = managedUserEntitled(userId);
  const quotaAvailable = true;
  const modelsValid = Boolean(modelDefinition(provider, visualModel) && modelSupportsFeature(provider, visualModel, "visual-progress") && modelDefinition(provider, coachModel) && modelSupportsFeature(provider, coachModel, "ai-coach"));
  const ready = globallyEnabled && providerConfigured && currentUserEntitled && quotaAvailable && modelsValid;
  const reason = ready ? "available" : !globallyEnabled ? "not-enabled" : !providerConfigured ? "provider-not-configured" : !currentUserEntitled ? "not-entitled" : !quotaAvailable ? "quota-reached" : "needs-attention";
  return { globallyEnabled, providerConfigured, currentUserEntitled, quotaAvailable, ready, reason };
}

export function managedProviderStatus() {
  const preferred = (process.env.AI_PROVIDER || process.env.AI_COACH_PROVIDER || "gemini").trim().toLowerCase() === "openai" ? "openai" : "gemini";
  return {
    preferred: preferred as AIProviderName,
    gemini: { configured: Boolean(managed("gemini")), model: modelFor("gemini"), visualModel: modelFor("gemini", "visual-progress"), coachModel: modelFor("gemini", "ai-coach") },
    openai: { configured: Boolean(managed("openai")), model: modelFor("openai") }
  };
}

export async function resolveAIProvider(userId?: string, requested?: AIProviderName, mode?: "managed" | "byok", model?: string, feature: AIModelFeature = "ai-coach"): Promise<AIProviderResolution | undefined> {
  const selected = requested || managedProviderStatus().preferred;
  if (userId && mode !== "managed") {
    const personal = await getStoredProviderCredential(userId, selected);
    if (personal) {
      const selectedModel = model || personal.model;
      if (modelDefinition(selected, selectedModel) && !modelSupportsFeature(selected, selectedModel, feature)) throw new AIProviderError("unsupported-model", "This model does not support the selected TCC feature.");
      return { provider: selected, model: selectedModel, apiKey: personal.apiKey, source: "personal" };
    }
  }
  if (mode === "managed" && !managedAIEligibility(selected, userId).ready) return undefined;
  const key = managed(selected);
  if (!key) return undefined;
  const selectedModel = model || modelFor(selected, feature);
  if (modelDefinition(selected, selectedModel) && !modelSupportsFeature(selected, selectedModel, feature)) throw new AIProviderError("unsupported-model", "This model does not support the selected TCC feature.");
  return { provider: selected, model: selectedModel, apiKey: key, source: "managed" };
}

function parseJsonText(text: string): unknown {
  try { return JSON.parse(text); } catch { throw new AIProviderError("invalid-response", "The AI provider returned invalid JSON."); }
}

function objectRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

/**
 * Keeps the SDK response content server-side while preserving only the metadata
 * required for feature-specific structured parsing and safe diagnostics.
 */
export function readGeminiStructuredResponse(value: unknown): GeminiStructuredResponse {
  const response = objectRecord(value);
  const candidates = Array.isArray(response?.candidates) ? response.candidates : [];
  const firstCandidate = objectRecord(candidates[0]);
  const usageMetadata = objectRecord(response?.usageMetadata);
  const promptFeedback = objectRecord(response?.promptFeedback);
  const finishReason = typeof firstCandidate?.finishReason === "string" ? firstCandidate.finishReason : undefined;
  const candidateTokens = typeof firstCandidate?.tokenCount === "number"
    ? firstCandidate.tokenCount
      : typeof usageMetadata?.candidatesTokenCount === "number"
        ? usageMetadata.candidatesTokenCount
        : undefined;
  return {
    kind: "gemini-structured-response",
    responseText: typeof response?.text === "string" ? response.text : undefined,
    candidateCount: candidates.length,
    finishReason,
    outputTokenCount: candidateTokens,
    promptTokenCount: typeof usageMetadata?.promptTokenCount === "number" ? usageMetadata.promptTokenCount : undefined,
    candidatesTokenCount: typeof usageMetadata?.candidatesTokenCount === "number" ? usageMetadata.candidatesTokenCount : undefined,
    thoughtsTokenCount: typeof usageMetadata?.thoughtsTokenCount === "number" ? usageMetadata.thoughtsTokenCount : undefined,
    totalTokenCount: typeof usageMetadata?.totalTokenCount === "number" ? usageMetadata.totalTokenCount : undefined,
    safetyBlocked: Boolean(promptFeedback?.blockReason) || finishReason === "SAFETY"
  };
}

export function isGeminiStructuredResponse(value: unknown): value is GeminiStructuredResponse {
  const response = objectRecord(value);
  return response?.kind === "gemini-structured-response"
    && typeof response.candidateCount === "number"
    && typeof response.safetyBlocked === "boolean";
}

function safeDiagnosticText(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  return value.replace(/(key|token|secret|authorization)\s*[:=]\s*[^,\s]+/gi, "$1=[redacted]").slice(0, 500);
}

function safeProviderExceptionMessage(error: unknown): string {
  if (error instanceof AIProviderError) {
    if (error.code === "timeout") return "The AI provider timed out.";
    if (error.code === "invalid-response") return "The AI provider returned an invalid response.";
    if (error.code === "unsupported-model") return "The selected model is not supported for AI Coach.";
    if (error.code === "not-configured") return "The AI provider is not configured.";
  }
  return "The AI provider request failed.";
}

export function providerErrorDiagnostic(error: unknown): AIProviderDiagnostic {
  if (!error || typeof error !== "object") return {};
  const item = error as Record<string, unknown>;
  const nested = item.error && typeof item.error === "object" ? item.error as Record<string, unknown> : undefined;
  const response = item.response && typeof item.response === "object" ? item.response as Record<string, unknown> : undefined;
  const status = [item.status, nested?.status, response?.status].find((value): value is number => typeof value === "number");
  const diagnostic: AIProviderDiagnostic = {};
  const code = [item.code, nested?.code, item.statusText].find((value): value is string => typeof value === "string");
  const message = safeDiagnosticText([item.message, nested?.message, response?.message].find((value): value is string => typeof value === "string"));
  const reason = safeDiagnosticText([nested?.reason, item.reason, response?.reason].find((value): value is string => typeof value === "string"));
  const details = safeDiagnosticText([nested?.details, item.details, response?.details].find((value): value is string => typeof value === "string"));
  const hint = safeDiagnosticText([nested?.hint, item.hint, response?.hint].find((value): value is string => typeof value === "string"));
  if (code) diagnostic.code = code;
  if (status !== undefined) diagnostic.status = status;
  if (message) diagnostic.message = message;
  if (reason) diagnostic.reason = reason;
  if (details) diagnostic.details = details;
  if (hint) diagnostic.hint = hint;
  return diagnostic;
}

export async function generateStructuredJson(input: { resolution: AIProviderResolution; system: string; prompt: string; schema: Record<string, unknown>; images?: AIProviderImage[]; fetchImplementation?: typeof fetch; diagnostics?: AICoachDiagnostics; maxOutputTokens?: number; thinkingLevel?: "minimal" | "low" | "medium"; returnGeminiStructuredResponse?: boolean }): Promise<unknown> {
  const controller = new AbortController();
  const timeoutMs = input.resolution.provider === "gemini" ? GEMINI_PROVIDER_TIMEOUT_MS : DEFAULT_PROVIDER_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  let stage: "gemini-request" | "gemini-response" | "structured-parsing" = "gemini-request";
  try {
    if (input.resolution.provider === "gemini") {
      input.diagnostics?.stageStart("gemini-request");
      const ai = new GoogleGenAI({ apiKey: input.resolution.apiKey });
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [{ text: input.prompt }];
      for (const image of input.images || []) parts.push({ inlineData: { mimeType: image.mimeType, data: image.bytes.toString("base64") } });
      const response = await ai.models.generateContent({
        model: input.resolution.model,
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: input.system,
          responseMimeType: "application/json",
          responseJsonSchema: input.schema,
          maxOutputTokens: input.maxOutputTokens || 3000,
          ...(input.thinkingLevel ? { thinkingConfig: { thinkingLevel: geminiThinkingLevel(input.thinkingLevel) } } : {}),
          abortSignal: controller.signal
        }
      });
      const structuredResponse = readGeminiStructuredResponse(response);
      stage = "gemini-response";
      input.diagnostics?.stageSuccess("gemini-request", { durationMs: Date.now() - startedAt });
      input.diagnostics?.stageStart("gemini-response");
      input.diagnostics?.stageSuccess("gemini-response", {
        durationMs: Date.now() - startedAt,
        candidateCount: structuredResponse.candidateCount,
        finishReason: structuredResponse.finishReason,
        outputTokenCount: structuredResponse.outputTokenCount,
        promptTokenCount: structuredResponse.promptTokenCount,
        candidatesTokenCount: structuredResponse.candidatesTokenCount,
        thoughtsTokenCount: structuredResponse.thoughtsTokenCount,
        totalTokenCount: structuredResponse.totalTokenCount,
        maxOutputTokens: input.maxOutputTokens || 3000,
        responseTextPresent: typeof structuredResponse.responseText === "string",
        outerResponseCharacterLength: structuredResponse.responseText?.length,
        safetyBlocked: structuredResponse.safetyBlocked
      });
      if (input.returnGeminiStructuredResponse) return structuredResponse;
      stage = "structured-parsing";
      input.diagnostics?.stageStart("structured-parsing");
      const parsed = parseJsonText(structuredResponse.responseText || "");
      input.diagnostics?.stageSuccess("structured-parsing", { durationMs: Date.now() - startedAt, schemaVersion: 3 });
      return parsed;
    }
    const fetcher = input.fetchImplementation || fetch;
    input.diagnostics?.stageStart("gemini-request", { track: false });
    const response = await fetcher(`${(process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "")}/responses`, {
      method: "POST", headers: { Authorization: `Bearer ${input.resolution.apiKey}`, "Content-Type": "application/json" }, signal: controller.signal,
      body: JSON.stringify({ model: input.resolution.model, store: false, max_output_tokens: 3000, input: [{ role: "system", content: [{ type: "input_text", text: input.system }] }, { role: "user", content: [{ type: "input_text", text: input.prompt }, ...(input.images || []).map((image) => ({ type: "input_image", image_url: `data:${image.mimeType};base64,${image.bytes.toString("base64")}`, detail: "low" }))] }], text: { format: { type: "json_schema", name: "tcc_structured_report", strict: true, schema: input.schema } } })
    });
    const raw = await response.text();
    input.diagnostics?.stageSuccess("gemini-request", { durationMs: Date.now() - startedAt, providerStatus: response.status });
    stage = "gemini-response";
    input.diagnostics?.stageStart("gemini-response");
    input.diagnostics?.stageSuccess("gemini-response", { durationMs: Date.now() - startedAt, providerStatus: response.status });
    if (!response.ok) {
      let bodyDiagnostic: AIProviderDiagnostic = {};
      try {
        const body = JSON.parse(raw) as unknown;
        bodyDiagnostic = providerErrorDiagnostic(body);
      } catch {
        // Keep the provider body out of logs and browser responses when it is not JSON.
      }
      throw new AIProviderError("provider-error", `The AI provider returned HTTP ${response.status}.`, {
        ...bodyDiagnostic,
        status: response.status
      });
    }
    stage = "structured-parsing";
    input.diagnostics?.stageStart("structured-parsing");
    const parsed = parseJsonText(raw) as { output_text?: unknown; output?: Array<{ content?: Array<{ type?: string; text?: unknown }> }> };
    const output = typeof parsed.output_text === "string" ? parsed.output_text : parsed.output?.flatMap((item) => item.content || []).find((item) => item.type === "output_text")?.text;
    if (typeof output !== "string") throw new AIProviderError("invalid-response", "The AI provider returned no structured result.");
    const result = parseJsonText(output);
    input.diagnostics?.stageSuccess("structured-parsing", { durationMs: Date.now() - startedAt, schemaVersion: 3 });
    return result;
  } catch (error) {
    const diagnostic = providerErrorDiagnostic(error);
    const retryable = error instanceof Error && error.name === "AbortError" || diagnostic.status === 408 || diagnostic.status === 429 || (diagnostic.status !== undefined && diagnostic.status >= 500);
    const geminiErrorCategory = diagnostic.status === 401 || diagnostic.status === 403 ? "authentication" : diagnostic.status === 429 ? "rate-limit" : diagnostic.status !== undefined && diagnostic.status >= 500 ? "server" : error instanceof Error && error.name === "AbortError" ? "timeout" : diagnostic.status === undefined ? "network-or-runtime" : "provider";
    input.diagnostics?.stageFailed(stage, {
      durationMs: Date.now() - startedAt,
      errorCategory: stage === "structured-parsing" ? "parsing" : "provider",
      providerStatus: diagnostic.status,
      providerCode: diagnostic.code,
      providerMessage: diagnostic.message,
      providerReason: diagnostic.reason,
      providerDetails: diagnostic.details,
      geminiErrorCategory,
      retryable,
      ...(stage === "structured-parsing" ? { schemaVersion: 3, missingRequiredFieldCount: 0, invalidFieldCount: 1 } : {})
    });
    input.diagnostics?.captureException(error, {
      providerStatus: diagnostic.status,
      providerCode: diagnostic.code,
      safeMessage: safeProviderExceptionMessage(error)
    });
    if (error instanceof AIProviderError) throw error;
    if (error instanceof Error && error.name === "AbortError") throw new AIProviderError("timeout", "The AI provider timed out.", diagnostic);
    throw new AIProviderError("provider-error", "The AI provider request failed.", diagnostic);
  } finally { clearTimeout(timer); }
}

export function generateAIRequest(input: { resolution: AIProviderResolution; request: AIRequestContract; fetchImplementation?: typeof fetch; diagnostics?: AICoachDiagnostics; returnGeminiStructuredResponse?: boolean }): Promise<unknown> {
  return generateStructuredJson({ resolution: input.resolution, system: input.request.systemInstruction, prompt: input.request.userContent, schema: input.request.responseSchema, images: input.request.images, fetchImplementation: input.fetchImplementation, diagnostics: input.diagnostics, maxOutputTokens: input.request.maxOutputTokens, thinkingLevel: input.request.feature === "ai-coach" ? input.request.thinkingLevel : undefined, returnGeminiStructuredResponse: input.returnGeminiStructuredResponse });
}

export async function validateProviderCredential(provider: AIProviderName, apiKey: string, model: string): Promise<void> {
  const resolution: AIProviderResolution = { provider, apiKey, model, source: "personal" };
  await generateStructuredJson({ resolution, system: "Return JSON only.", prompt: "Return {\"ok\":true}.", schema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false } });
}
