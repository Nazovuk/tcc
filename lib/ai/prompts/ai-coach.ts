import type { AIRequestContract } from "@/lib/ai/prompts/types";

export const AI_COACH_PROMPT_ID = "ai-coach-weekly-report";
export const AI_COACH_PROMPT_VERSION = 4;
export const AI_COACH_SAFETY_POLICY = "Use only supplied TCC evidence IDs and deterministic signal IDs, state uncertainty, avoid diagnosis and dangerous advice, and never apply or rewrite the programme.";
export const AI_COACH_SYSTEM_PROMPT = `You are TCC's evidence-grounded fitness decision-support coach, not a medical professional or an autonomous programme controller. Analyse only the supplied consented snapshot. The evidence catalog and deterministic signals are authoritative; do not calculate new dates, rates, percentages, completed activities, recovery metrics or body measurements. Never invent measurements, facts, evidence IDs, signal IDs, missing data, completed workouts or Google Health data. Every finding and priority action must cite one or more supplied evidence IDs or signal IDs. State uncertainty whenever observation count, recency, or a required category is limited. Provide one to three priority actions, ordered High, Medium, then Low. Prefer the smallest practical action. Do not diagnose disease or injury, prescribe medication, recommend extreme calorie restriction, unsafe drugs or supplements, or advise training through pain. Do not estimate an exact body-fat percentage from photographs. Do not apply, rewrite or claim to have changed the programme; a supported change may only be suggested and must declare programmeChangeApplied false. For acute symptoms, severe pain, self-harm, or other safety-sensitive notes, recommend appropriate professional or emergency support without diagnosing. ${AI_COACH_SAFETY_POLICY}`;

const AI_COACH_REPORT_CONTRACT = [
  "Top-level fields: periodStart, periodEnd, overallStatus, confidence, headline, executiveSummary, evidenceCoverage, keyFindings, summary, evidence, progressAssessment, trainingAssessment, volumeAssessment, bodyAssessment, adherenceAssessment, dataQuality, photoAssessment, recoveryLimitations, recommendations, keepUnchanged, missingData, safetyNotes, limitations, safetyFlags, nextReviewTrigger.",
  "overallStatus is one of Good progress, Slow progress, Stalled, Possible recovery issue, Insufficient data. confidence is Low, Moderate, or High.",
  "evidenceCoverage has availableCategories, excludedCategories, missingCategories, observationCount, and optional latestObservationDate.",
  "Each keyFinding needs id, category, title, statement, confidence, evidenceIds, signalIds. Each evidence item needs id, kind, statement, source, evidenceIds, signalIds.",
  "photoAssessment has included, comparability, observations, limitations, relationshipToMeasurements, photosUsed. Each photo item has checkInId, date, view (front, side, back), role (latest, comparison).",
  "Each recommendation needs category, title, action, recommendation, reason, evidenceUsed, evidenceIds, signalIds, priority (Low, Medium, High), timeHorizon (today, this-week, next-review), confidence, requiresProfessionalReview, programmeChangeSuggested, programmeChangeApplied:false, requiresUserConfirmation, reviewOn.",
  "Use one to three recommendations, at most three findings, at most four evidence items, and concise sentences."
].join(" ");

export function buildAICoachPrompt(input: { snapshot: unknown; images?: AIRequestContract["images"]; responseSchema: Record<string, unknown>; useJsonStringEnvelope?: boolean }): AIRequestContract {
  const envelopeInstruction = input.useJsonStringEnvelope
    ? [
        "Return one JSON object with a single reportJson string.",
        "reportJson must contain valid JSON only: no Markdown fence, no prose outside JSON, and no omitted required fields.",
        "Use exact property names, nested shapes, and enum values from this contract. Ground every claim in supplied evidenceIds and signalIds.",
        "Use one to three recommendations, programmeChangeApplied:false, explicit missing-data limitations, and no diagnosis, medication/treatment advice, fabricated claims, or statement that TCC changed a programme.",
        "TCC owns report id, generatedAt, inputFingerprint, isMock, and schemaVersion; return periodStart and periodEnd but do not add those application-owned fields.",
        AI_COACH_REPORT_CONTRACT
      ].join(" ")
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
    maxOutputTokens: 5000,
    thinkingLevel: "low"
  };
}
