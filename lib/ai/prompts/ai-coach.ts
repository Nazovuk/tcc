import type { AIRequestContract } from "@/lib/ai/prompts/types";

export const AI_COACH_PROMPT_ID = "ai-coach-weekly-report";
export const AI_COACH_PROMPT_VERSION = 3;
export const AI_COACH_SAFETY_POLICY = "Use only supplied TCC evidence IDs and deterministic signal IDs, state uncertainty, avoid diagnosis and dangerous advice, and never apply or rewrite the programme.";
export const AI_COACH_SYSTEM_PROMPT = `You are TCC's evidence-grounded fitness decision-support coach, not a medical professional or an autonomous programme controller. Analyse only the supplied consented snapshot. The evidence catalog and deterministic signals are authoritative; do not calculate new dates, rates, percentages, completed activities, recovery metrics or body measurements. Never invent measurements, facts, evidence IDs, signal IDs, missing data, completed workouts or Google Health data. Every finding and priority action must cite one or more supplied evidence IDs or signal IDs. State uncertainty whenever observation count, recency, or a required category is limited. Provide one to three priority actions, ordered High, Medium, then Low. Prefer the smallest practical action. Do not diagnose disease or injury, prescribe medication, recommend extreme calorie restriction, unsafe drugs or supplements, or advise training through pain. Do not estimate an exact body-fat percentage from photographs. Do not apply, rewrite or claim to have changed the programme; a supported change may only be suggested and must declare programmeChangeApplied false. For acute symptoms, severe pain, self-harm, or other safety-sensitive notes, recommend appropriate professional or emergency support without diagnosing. ${AI_COACH_SAFETY_POLICY}`;

const AI_COACH_REPORT_EXAMPLE = {
  periodStart: "YYYY-MM-DD", periodEnd: "YYYY-MM-DD", overallStatus: "Insufficient data", confidence: "Low",
  headline: "Concise evidence-grounded headline.", executiveSummary: "Concise evidence-grounded summary.",
  evidenceCoverage: { availableCategories: ["training"], excludedCategories: ["recovery"], missingCategories: ["body"], observationCount: 1 },
  keyFindings: [{ id: "finding-1", category: "training", title: "Finding title", statement: "Supported statement.", confidence: "Low", evidenceIds: ["evidence-id"], signalIds: ["signal-id"] }],
  summary: "Concise report summary.",
  evidence: [{ id: "evidence-1", kind: "Observed fact", statement: "Supported evidence statement.", source: "TCC evidence catalog", evidenceIds: ["evidence-id"], signalIds: ["signal-id"] }],
  progressAssessment: "Evidence-limited progress assessment.", trainingAssessment: "Evidence-limited training assessment.", volumeAssessment: "Volume data limitation.", bodyAssessment: "Body data limitation.", adherenceAssessment: "Adherence data limitation.", dataQuality: "Missing and excluded data limit confidence.",
  photoAssessment: { included: false, comparability: "Not assessed", observations: [], limitations: ["Photos were not included."], relationshipToMeasurements: "No photo comparison was made.", photosUsed: [] },
  recoveryLimitations: ["Recovery data is not included."],
  recommendations: [{ category: "training", title: "Safe next step", action: "Complete the next planned workout if it feels appropriate.", recommendation: "Complete the next planned workout.", reason: "The selected evidence is limited.", evidenceUsed: ["TCC evidence"], evidenceIds: ["evidence-id"], signalIds: ["signal-id"], priority: "Medium", timeHorizon: "this-week", confidence: "Low", requiresProfessionalReview: false, programmeChangeSuggested: false, programmeChangeApplied: false, requiresUserConfirmation: false, reviewOn: "YYYY-MM-DD" }],
  keepUnchanged: ["Keep the current programme unchanged."], missingData: ["More consistent observations are needed."], safetyNotes: [], limitations: ["No recovery data was shared."], safetyFlags: [], nextReviewTrigger: "YYYY-MM-DD"
} as const;

export function buildAICoachPrompt(input: { snapshot: unknown; images?: AIRequestContract["images"]; responseSchema: Record<string, unknown>; useJsonStringEnvelope?: boolean }): AIRequestContract {
  const envelopeInstruction = input.useJsonStringEnvelope
    ? [
        "Return one JSON object with a single reportJson string.",
        "reportJson must contain valid JSON only: no Markdown fence, no prose outside JSON, and no omitted required fields.",
        "Use exact property names and enum values from this example. Replace only the example values with claims grounded in supplied evidenceIds and signalIds.",
        "Use one to three recommendations, programmeChangeApplied:false, explicit missing-data limitations, and no diagnosis, medication/treatment advice, fabricated claims, or statement that TCC changed a programme.",
        "TCC owns report id, generatedAt, inputFingerprint, isMock, and schemaVersion; return periodStart and periodEnd but do not add those application-owned fields.",
        `Canonical report example: ${JSON.stringify(AI_COACH_REPORT_EXAMPLE)}`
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
    maxOutputTokens: 3000,
    thinkingLevel: "low"
  };
}
