import "server-only";

import type { ProgressPhotoView } from "@/lib/types";

export const VISUAL_PROGRESS_AI_SCHEMA_VERSION = 1;
export const VISUAL_PROGRESS_AI_PROVIDER = "OpenAI API";
export const VISUAL_PROGRESS_AI_MODEL = process.env.AI_COACH_MODEL || "gpt-4.1-mini";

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
  dataUrl: string;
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

const SYSTEM_PROMPT = `You are TCC Visual Progress AI. Return only the requested JSON schema.
Comment only on visible, cautious differences between matched progress photos. Account for lighting, camera angle, distance, pose, clothing and framing differences. Never infer identity, face, ethnicity, age, sensitive traits, medical conditions, injury, hormones or diagnosis. Never state an exact body-fat percentage, centimetre, kilogram, muscle-mass value or other measurement from photos. Recorded numeric context is supplied only as context and must not be re-measured. Use low confidence whenever evidence is ambiguous. Avoid body-shaming language. Recommendations must be short, practical and compatible with the existing programme. Include limitations and safetyFlags whenever uncertainty or safety context matters.`;

export class VisualProgressProviderError extends Error {
  constructor(public readonly code: "not-configured" | "timeout" | "provider-error" | "invalid-response", message: string) {
    super(message);
  }
}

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

function responseText(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const response = value as { output_text?: unknown; output?: Array<{ content?: Array<{ type?: string; text?: unknown }> }> };
  if (typeof response.output_text === "string") return response.output_text;
  for (const item of response.output || []) for (const content of item.content || []) if (content.type === "output_text" && typeof content.text === "string") return content.text;
  return undefined;
}

export async function generateVisualProgressReport(input: { context: VisualProgressContext; photos: VisualProgressProviderPhoto[]; allowedViews: ProgressPhotoView[] }, fetchImplementation: typeof fetch = fetch): Promise<VisualProgressReport> {
  const apiKey = process.env.AI_COACH_API_KEY?.trim();
  if (!apiKey) throw new VisualProgressProviderError("not-configured", "AI analysis is not configured.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  const baseUrl = (process.env.AI_COACH_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const userContent: Array<Record<string, unknown>> = [{ type: "input_text", text: `Compare the matched photos and use this precomputed context without inventing missing values:\n${JSON.stringify(input.context)}` }];
  input.photos.forEach((photo) => userContent.push({ type: "input_text", text: `${photo.role} ${photo.view} photo` }, { type: "input_image", image_url: photo.dataUrl, detail: "low" }));
  try {
    const response = await fetchImplementation(`${baseUrl}/responses`, { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }, signal: controller.signal, body: JSON.stringify({ model: VISUAL_PROGRESS_AI_MODEL, store: false, max_output_tokens: 2600, input: [{ role: "system", content: [{ type: "input_text", text: SYSTEM_PROMPT }] }, { role: "user", content: userContent }], text: { format: { type: "json_schema", name: "tcc_visual_progress_report", description: "Cautious visual progress comparison.", strict: true, schema: VISUAL_PROGRESS_REPORT_SCHEMA } } }) });
    const raw = await response.text();
    if (!response.ok) throw new VisualProgressProviderError("provider-error", `The AI provider returned HTTP ${response.status}.`);
    let parsed: unknown;
    try { parsed = JSON.parse(responseText(JSON.parse(raw)) || ""); } catch { throw new VisualProgressProviderError("invalid-response", "The AI provider returned invalid JSON."); }
    const report = normalizeVisualProgressReport(parsed, input.allowedViews);
    if (!report) throw new VisualProgressProviderError("invalid-response", "The AI provider response did not match the safe report schema.");
    return report;
  } catch (error) {
    if (error instanceof VisualProgressProviderError) throw error;
    if (error instanceof Error && error.name === "AbortError") throw new VisualProgressProviderError("timeout", "The AI provider timed out.");
    throw new VisualProgressProviderError("provider-error", "The AI provider request failed.");
  } finally { clearTimeout(timeout); }
}
