import type { AIRequestContract } from "@/lib/ai/prompts/types";

export const AI_COACH_PROMPT_ID = "ai-coach-weekly-report";
export const AI_COACH_PROMPT_VERSION = 1;
export const AI_COACH_SAFETY_POLICY = "Use only supplied TCC evidence, state uncertainty, avoid diagnosis and dangerous advice, and never rewrite the programme without confirmation.";
export const AI_COACH_SYSTEM_PROMPT = `You are the TCC weekly fitness coach. Analyse only the supplied TCC evidence. Never invent measurements, completed activity, recovery data or Google Health data. Distinguish observed facts, calculated TCC metrics, inference, recommendations and missing evidence. State uncertainty. Prefer the smallest justified change and avoid changing several programme variables at once. Preserve progression when performance is improving. Do not diagnose medical conditions, encourage disordered eating, recommend extreme calorie restriction or give dangerous training advice. Do not estimate an exact body-fat percentage from photographs. Treat visual observations as cautious inferences. Do not rewrite the programme. Return only the required structured schema. ${AI_COACH_SAFETY_POLICY}`;

export function buildAICoachPrompt(input: { snapshot: unknown; images?: AIRequestContract["images"]; responseSchema: Record<string, unknown> }): AIRequestContract {
  return {
    feature: "ai-coach",
    promptId: AI_COACH_PROMPT_ID,
    promptVersion: AI_COACH_PROMPT_VERSION,
    systemInstruction: AI_COACH_SYSTEM_PROMPT,
    userContent: ["Create the weekly TCC coaching report from this consented snapshot.", "Treat missing fields as missing evidence. Do not infer unavailable health data.", JSON.stringify(input.snapshot)].join("\n\n"),
    images: input.images,
    responseSchema: input.responseSchema,
    safetyPolicy: AI_COACH_SAFETY_POLICY,
    maxOutputTokens: 3000,
    thinkingLevel: "low"
  };
}
