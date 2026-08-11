import type { AIRequestContract } from "@/lib/ai/prompts/types";

export const AI_COACH_PROMPT_ID = "ai-coach-weekly-report";
export const AI_COACH_PROMPT_VERSION = 9;
export const AI_COACH_SAFETY_POLICY = "Use only supplied evidence and signal IDs. State limitations, avoid diagnosis and dangerous advice, and never change the programme.";
export const AI_COACH_SYSTEM_PROMPT = "You are TCC's evidence-grounded fitness coach. Use only the consented snapshot, evidence catalog, and signal IDs. userContext.currentProgramme is current context only; attribute a historical workout only to its resolved programmeProvenance, and never guess unknown or ambiguous provenance. Say what is going well, what needs attention, and the next concrete decision. Prefer useful decisions over repeating dashboard numbers. Never invent measurements, facts, calculations, workouts, recovery data, IDs, or missing data. Every finding and action needs at least one supplied evidenceId or signalId. Be concise, cautious, and practical. When recovery data is missing, never claim recovery status, scores, trends or sleep-derived conclusions. Use training language instead: volume, fatigue, workload, performance, progression tolerance and session quality. For example, say to keep shoulder and biceps volume stable before adding work, not to monitor recovery. Do not diagnose, prescribe treatment, recommend unsafe restriction, or advise training through pain. Do not estimate an exact body-fat percentage. Never claim to change the programme; programmeChangeApplied must be false.";

const AI_COACH_REPORT_CONTRACT = [
  "Return only JSON. Top-level fields: periodStart, periodEnd, overallStatus, confidence, executiveSummary, findings, priorityActions, dataCoverage, limitations.",
  "overallStatus: Good progress|Slow progress|Stalled|Possible recovery issue|Insufficient data. confidence: Low|Moderate|High.",
  "executiveSummary: 2-5 concise sentences. findings: 1-3 concise items {title,statement,evidenceIds,signalIds}. priorityActions: 1-3 specific user decisions, not observations. Each action must begin with a concrete user decision, use supplied evidence, and state the next choice or behavior; avoid vague Monitor progress, Continue, or Watch wording unless the sentence says exactly what to monitor and what decision follows. Do not repeat a finding as an action. Use {priority:Low|Medium|High,action,reason,evidenceIds,signalIds,programmeChangeApplied:false}. dataCoverage and limitations: up to 4 short strings each.",
  "Example: {\"periodStart\":\"YYYY-MM-DD\",\"periodEnd\":\"YYYY-MM-DD\",\"overallStatus\":\"Slow progress\",\"confidence\":\"Moderate\",\"executiveSummary\":\"...\",\"findings\":[{\"title\":\"...\",\"statement\":\"...\",\"evidenceIds\":[\"...\"],\"signalIds\":[]}],\"priorityActions\":[{\"priority\":\"Medium\",\"action\":\"...\",\"reason\":\"...\",\"evidenceIds\":[\"...\"],\"signalIds\":[],\"programmeChangeApplied\":false}],\"dataCoverage\":[\"workouts\"],\"limitations\":[\"...\"]}."
].join(" ");

export function buildAICoachPrompt(input: { snapshot: unknown; images?: AIRequestContract["images"]; responseSchema: Record<string, unknown> }): AIRequestContract {
  const envelopeInstruction = [
    "Return one JSON object matching the required structured schema. Prefer concise, specific decisions over exhaustive explanation.",
    "Use exact property names and enum values. Prefer short wording over exhaustive explanation.",
    "TCC owns report id, generatedAt, inputFingerprint, isMock, and schemaVersion; return periodStart and periodEnd but do not add those application-owned fields.",
    AI_COACH_REPORT_CONTRACT
  ].join(" ");
  return {
    feature: "ai-coach",
    promptId: AI_COACH_PROMPT_ID,
    promptVersion: AI_COACH_PROMPT_VERSION,
    systemInstruction: `${AI_COACH_SYSTEM_PROMPT} ${envelopeInstruction}`,
    userContent: ["Create a short executive TCC coaching report. Use only supplied IDs; treat missing or excluded categories as limitations. Prefer concise coaching decisions over exhaustive explanation.", JSON.stringify(input.snapshot)].join("\n\n"),
    images: input.images,
    responseSchema: input.responseSchema,
    safetyPolicy: AI_COACH_SAFETY_POLICY,
    maxOutputTokens: 2000,
    thinkingLevel: "minimal"
  };
}
