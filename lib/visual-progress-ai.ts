import "server-only";

import type { ProgressPhotoView } from "@/lib/types";
import { generateAIRequest, resolveAIProvider, AIProviderError, type AIProviderImage, type AIProviderName } from "@/lib/ai-provider";
import { buildVisualProgressPrompt, VISUAL_PROGRESS_PROMPT_ID, VISUAL_PROGRESS_PROMPT_VERSION } from "@/lib/ai/prompts/visual-progress";

export const VISUAL_PROGRESS_AI_SCHEMA_VERSION = 1;
export const VISUAL_PROGRESS_AI_PROMPT_ID = VISUAL_PROGRESS_PROMPT_ID;
export const VISUAL_PROGRESS_AI_PROMPT_VERSION = VISUAL_PROGRESS_PROMPT_VERSION;

export type VisualProgressConfidence = "low" | "moderate" | "high";
export type VisualProgressDirection = "improved" | "stable" | "attention" | "unclear";

export interface VisualProgressObservation {
  area: string;
  direction: VisualProgressDirection;
  observation: string;
  confidence: VisualProgressConfidence;
  evidenceViews: ProgressPhotoView[];
}

export interface VisualProgressReport {
  summary: string;
  confidence: VisualProgressConfidence;
  viewsAnalysed: ProgressPhotoView[];
  visibleChanges: VisualProgressObservation[];
  areasImproved: VisualProgressObservation[];
  areasStable: VisualProgressObservation[];
  areasNeedingAttention: VisualProgressObservation[];
  postureObservations: VisualProgressObservation[];
  compositionObservations: VisualProgressObservation[];
  limitations: string[];
  recommendations: string[];
  safetyFlags: string[];
}

export interface VisualProgressContext {
  baseline: { date: string; weightKg?: number; waistCm?: number; chestCm?: number; neckCm?: number; thighCm?: number; bodyFatPct?: number };
  comparison: { date: string; weightKg?: number; waistCm?: number; chestCm?: number; neckCm?: number; thighCm?: number; bodyFatPct?: number };
  weightChangeKg?: number;
  waistChangeCm?: number;
  elapsedDays: number;
  workoutCompletion?: number;
  strengthTrend?: string;
  sleepSummary?: string;
  stepsSummary?: string;
}

export interface VisualProgressProviderPhoto {
  view: ProgressPhotoView;
  role: "baseline" | "comparison";
  mimeType: AIProviderImage["mimeType"];
  bytes: Buffer;
}

const observationSchema = {
  type: "object",
  additionalProperties: false,
  required: ["area", "direction", "observation", "confidence", "evidenceViews"],
  properties: {
    area: { type: "string", minLength: 1, maxLength: 80 },
    direction: { type: "string", enum: ["improved", "stable", "attention", "unclear"] },
    observation: { type: "string", minLength: 1, maxLength: 500 },
    confidence: { type: "string", enum: ["low", "moderate", "high"] },
    evidenceViews: { type: "array", maxItems: 3, items: { type: "string", enum: ["front", "side", "back"] } }
  }
} as const;

export const VISUAL_PROGRESS_REPORT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "confidence", "viewsAnalysed", "visibleChanges", "areasImproved", "areasStable", "areasNeedingAttention", "postureObservations", "compositionObservations", "limitations", "recommendations", "safetyFlags"],
  properties: {
    summary: { type: "string", minLength: 1, maxLength: 600 },
    confidence: { type: "string", enum: ["low", "moderate", "high"] },
    viewsAnalysed: { type: "array", maxItems: 3, items: { type: "string", enum: ["front", "side", "back"] } },
    visibleChanges: { type: "array", maxItems: 8, items: observationSchema },
    areasImproved: { type: "array", maxItems: 8, items: observationSchema },
    areasStable: { type: "array", maxItems: 8, items: observationSchema },
    areasNeedingAttention: { type: "array", maxItems: 8, items: observationSchema },
    postureObservations: { type: "array", maxItems: 8, items: observationSchema },
    compositionObservations: { type: "array", maxItems: 8, items: observationSchema },
    limitations: { type: "array", maxItems: 8, items: { type: "string", maxLength: 300 } },
    recommendations: { type: "array", maxItems: 6, items: { type: "string", maxLength: 300 } },
    safetyFlags: { type: "array", maxItems: 8, items: { type: "string", maxLength: 300 } }
  }
} as const;

export { AIProviderError as VisualProgressProviderError };

function isPhotoView(value: unknown): value is ProgressPhotoView {
  return value === "front" || value === "side" || value === "back";
}

function isObservation(value: unknown, allowedViews?: ProgressPhotoView[]): value is VisualProgressObservation {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.area === "string" && typeof item.observation === "string" &&
    ["improved", "stable", "attention", "unclear"].includes(String(item.direction)) &&
    ["low", "moderate", "high"].includes(String(item.confidence)) &&
    Array.isArray(item.evidenceViews) && item.evidenceViews.every(isPhotoView) &&
    (!allowedViews || item.evidenceViews.every((view) => allowedViews.includes(view)));
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function containsForbiddenMeasurementClaim(value: string): boolean {
  return /(?:exact|precise|is|at|changed to|decreased to|increased to)\s+\d+(?:\.\d+)?\s*(?:kg|kilograms?|cm|centimet(?:re|er)s?|%|percent)/i.test(value) ||
    /(?:body\s*fat|waist|muscle\s*mass).{0,40}\d+(?:\.\d+)?\s*(?:kg|cm|%|percent)/i.test(value);
}

export function normalizeVisualProgressReport(value: unknown, allowedViews: ProgressPhotoView[]): VisualProgressReport | undefined {
  if (!value || typeof value !== "object") return undefined;
  const report = value as Record<string, unknown>;
  const observationFields = ["visibleChanges", "areasImproved", "areasStable", "areasNeedingAttention", "postureObservations", "compositionObservations"];
  if (typeof report.summary !== "string" || !["low", "moderate", "high"].includes(String(report.confidence))) return undefined;
  if (!Array.isArray(report.viewsAnalysed) || !report.viewsAnalysed.every(isPhotoView) || report.viewsAnalysed.some((view) => !allowedViews.includes(view))) return undefined;
  if (!observationFields.every((field) => Array.isArray(report[field]) && (report[field] as unknown[]).every((item) => isObservation(item, allowedViews)))) return undefined;
  if (!isStringArray(report.limitations) || !isStringArray(report.recommendations) || !isStringArray(report.safetyFlags)) return undefined;
  const strings = [report.summary, ...report.limitations, ...report.recommendations, ...report.safetyFlags, ...observationFields.flatMap((field) => (report[field] as VisualProgressObservation[]).map((item) => item.observation))];
  if (strings.some((text) => containsForbiddenMeasurementClaim(text))) return undefined;
  return {
    summary: report.summary,
    confidence: report.confidence as VisualProgressConfidence,
    viewsAnalysed: report.viewsAnalysed as ProgressPhotoView[],
    visibleChanges: report.visibleChanges as VisualProgressObservation[],
    areasImproved: report.areasImproved as VisualProgressObservation[],
    areasStable: report.areasStable as VisualProgressObservation[],
    areasNeedingAttention: report.areasNeedingAttention as VisualProgressObservation[],
    postureObservations: report.postureObservations as VisualProgressObservation[],
    compositionObservations: report.compositionObservations as VisualProgressObservation[],
    limitations: report.limitations,
    recommendations: report.recommendations,
    safetyFlags: report.safetyFlags
  };
}

export async function generateVisualProgressReport(input: { userId?: string; provider?: AIProviderName; providerMode?: "managed" | "byok"; model?: string; context: VisualProgressContext; photos: VisualProgressProviderPhoto[]; allowedViews: ProgressPhotoView[] }, fetchImplementation?: typeof fetch): Promise<{ report: VisualProgressReport; provider: AIProviderName; model: string; promptId: string; promptVersion: number; schemaVersion: number }> {
  const resolution = await resolveAIProvider(input.userId, input.provider, input.providerMode, input.model, "visual-progress");
  if (!resolution) throw new AIProviderError("not-configured", "The selected AI provider needs attention.");
  const request = buildVisualProgressPrompt({ context: input.context, allowedViews: input.allowedViews, images: input.photos.map((photo) => ({ mimeType: photo.mimeType, bytes: photo.bytes })), responseSchema: VISUAL_PROGRESS_REPORT_SCHEMA as Record<string, unknown> });
  const parsed = await generateAIRequest({ resolution, request, fetchImplementation });
  const report = normalizeVisualProgressReport(parsed, input.allowedViews);
  if (!report) throw new AIProviderError("invalid-response", "The AI provider response did not match the safe report schema.");
  return { report, provider: resolution.provider, model: resolution.model, promptId: request.promptId, promptVersion: request.promptVersion, schemaVersion: VISUAL_PROGRESS_AI_SCHEMA_VERSION };
}
