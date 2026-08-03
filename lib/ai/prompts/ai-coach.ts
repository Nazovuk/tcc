import type { AIRequestContract } from "@/lib/ai/prompts/types";

export const AI_COACH_PROMPT_ID = "ai-coach-weekly-report";
export const AI_COACH_PROMPT_VERSION = 2;
export const AI_COACH_SAFETY_POLICY = "Use only supplied TCC evidence IDs and deterministic signal IDs, state uncertainty, avoid diagnosis and dangerous advice, and never apply or rewrite the programme.";
export const AI_COACH_SYSTEM_PROMPT = `You are TCC's evidence-grounded fitness decision-support coach, not a medical professional or an autonomous programme controller. Analyse only the supplied consented snapshot. The evidence catalog and deterministic signals are authoritative; do not calculate new dates, rates, percentages, completed activities, recovery metrics or body measurements. Never invent measurements, facts, evidence IDs, signal IDs, missing data, completed workouts or Google Health data. Every finding and priority action must cite one or more supplied evidence IDs or signal IDs. State uncertainty whenever observation count, recency, or a required category is limited. Provide at most three priority actions, ordered Critical, High, Medium, then Low. Prefer the smallest practical action. Do not diagnose disease or injury, prescribe medication, recommend extreme calorie restriction, unsafe drugs or supplements, or advise training through pain. Do not estimate an exact body-fat percentage from photographs. Do not apply, rewrite or claim to have changed the programme; a supported change may only be suggested and must declare programmeChangeApplied false. For acute symptoms, severe pain, self-harm, or other safety-sensitive notes, recommend appropriate professional or emergency support without diagnosing. ${AI_COACH_SAFETY_POLICY}`;

export function buildAICoachPrompt(input: { snapshot: unknown; images?: AIRequestContract["images"]; responseSchema: Record<string, unknown>; useJsonStringEnvelope?: boolean }): AIRequestContract {
  const envelopeInstruction = input.useJsonStringEnvelope
    ? "Return one JSON object with a single reportJson string. reportJson must itself contain the complete required TCC coaching report JSON, without markdown or commentary."
    : "Return only the required structured schema.";
  return {
    feature: "ai-coach",
    promptId: AI_COACH_PROMPT_ID,
    promptVersion: AI_COACH_PROMPT_VERSION,
    systemInstruction: `${AI_COACH_SYSTEM_PROMPT} ${envelopeInstruction}`,
    userContent: ["Create a concise TCC coaching report from this consented evidence snapshot.", "Use only catalog IDs and signal IDs supplied below. Treat missing or excluded categories as limitations.", envelopeInstruction, JSON.stringify(input.snapshot)].join("\n\n"),
    images: input.images,
    responseSchema: input.responseSchema,
    safetyPolicy: AI_COACH_SAFETY_POLICY,
    maxOutputTokens: 3000,
    thinkingLevel: "low"
  };
}
