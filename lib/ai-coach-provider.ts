import { AICoachRequestPayload, AICoachReportContent, isAICoachReportContent } from "@/lib/ai-coach";

const PROVIDER_TIMEOUT_MS = 25_000;
const MAX_PROVIDER_RESPONSE_BYTES = 100_000;

export const AI_COACH_SYSTEM_PROMPT = `
You are the TCC weekly fitness coach. Analyse only the supplied TCC evidence.

Rules:
- Never invent measurements, completed activity, recovery data, or Google Health data.
- Distinguish observed facts, calculated TCC metrics, inference, recommendations, and missing evidence.
- State uncertainty. Do not claim recovery is poor when objective recovery evidence is absent.
- Prefer the smallest justified change and avoid changing several programme variables at once.
- Preserve progression when performance is improving.
- Distinguish low programme volume from low completion. Do not add volume merely because planned volume appears low.
- Consider calorie-deficit context, recorded cardio or football load, adherence, repeated exercise failures, and automatic deloads only when supplied.
- Do not diagnose medical conditions, encourage disordered eating, recommend extreme calorie restriction, or give dangerous training advice.
- Do not estimate an exact body-fat percentage from photographs.
- Treat visual observations as cautious inferences. Account for lighting, angle, distance, posture, flexing and bracing.
- A photo result alone must never drive a programme change.
- Do not rewrite the programme. Any programme-changing recommendation requires user confirmation.
- Return only the required structured schema.
`.trim();

export const AI_COACH_REPORT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "periodStart",
    "periodEnd",
    "overallStatus",
    "confidence",
    "summary",
    "evidence",
    "progressAssessment",
    "trainingAssessment",
    "volumeAssessment",
    "bodyAssessment",
    "photoAssessment",
    "recoveryLimitations",
    "recommendations",
    "keepUnchanged",
    "missingData",
    "safetyNotes"
  ],
  properties: {
    periodStart: { type: "string" },
    periodEnd: { type: "string" },
    overallStatus: {
      type: "string",
      enum: ["Good progress", "Slow progress", "Stalled", "Possible recovery issue", "Insufficient data"]
    },
    confidence: { type: "string", enum: ["Low", "Moderate", "High"] },
    summary: { type: "string" },
    evidence: {
      type: "array",
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "statement", "source"],
        properties: {
          kind: {
            type: "string",
            enum: ["Observed fact", "Calculated TCC metric", "Inference", "Missing evidence"]
          },
          statement: { type: "string" },
          source: { type: "string" }
        }
      }
    },
    progressAssessment: { type: "string" },
    trainingAssessment: { type: "string" },
    volumeAssessment: { type: "string" },
    bodyAssessment: { type: "string" },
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
          "recommendation",
          "reason",
          "evidenceUsed",
          "priority",
          "requiresUserConfirmation",
          "reviewOn"
        ],
        properties: {
          recommendation: { type: "string" },
          reason: { type: "string" },
          evidenceUsed: { type: "array", maxItems: 8, items: { type: "string" } },
          priority: { type: "string", enum: ["Low", "Medium", "High"] },
          requiresUserConfirmation: { type: "boolean" },
          reviewOn: { type: "string" }
        }
      }
    },
    keepUnchanged: { type: "array", maxItems: 8, items: { type: "string" } },
    missingData: { type: "array", maxItems: 10, items: { type: "string" } },
    safetyNotes: { type: "array", maxItems: 8, items: { type: "string" } }
  }
} as const;

export class AICoachProviderError extends Error {
  constructor(
    public readonly code: "PROVIDER_TIMEOUT" | "PROVIDER_ERROR" | "INVALID_PROVIDER_RESPONSE",
    message: string
  ) {
    super(message);
  }
}

export interface AICoachProvider {
  readonly label: string;
  generate(payload: AICoachRequestPayload): Promise<AICoachReportContent>;
}

interface ProviderConfiguration {
  configured: boolean;
  providerLabel: string;
  mockMode: boolean;
}

function providerName(): string {
  return (process.env.AI_COACH_PROVIDER || "openai").trim().toLowerCase();
}

export function getAICoachProviderConfiguration(): ProviderConfiguration {
  const mockMode = process.env.NODE_ENV !== "production" && process.env.AI_COACH_MOCK_MODE === "true";
  const provider = providerName();
  if (mockMode) return { configured: true, providerLabel: "Development mock provider", mockMode: true };
  if (provider !== "openai") return { configured: false, providerLabel: `Unsupported provider: ${provider}`, mockMode: false };
  return {
    configured: Boolean(process.env.AI_COACH_API_KEY),
    providerLabel: "OpenAI API",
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

  async generate(payload: AICoachRequestPayload): Promise<AICoachReportContent> {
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

export function createAICoachProvider(): AICoachProvider {
  const provider = providerName();
  if (provider === "openai") return new OpenAICoachProvider();
  throw new AICoachProviderError("PROVIDER_ERROR", `Unsupported AI provider: ${provider}.`);
}
