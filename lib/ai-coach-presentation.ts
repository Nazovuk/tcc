import type { AICoachReport } from "@/lib/types";

const TERM_LABELS: Record<string, string> = {
  programme: "Training programme",
  adherence: "Workout consistency",
  training: "Training performance",
  body: "Body measurements",
  bodymeasurements: "Body measurements",
  workout: "Workout history",
  workouts: "Workouts",
  "workout history": "Workout history",
  weeklyvolumeaudit: "Weekly volume audit",
  checkinnotes: "Check-in notes",
  progressphotos: "Progress photos",
  recovery: "Recovery data",
  recoverydatamissing: "Recovery data is not available.",
  recoverydataexcluded: "Recovery data is not available.",
  checkinnotesexcluded: "Check-in notes were not included."
};

function normalizedTerm(value: string): string {
  return value
    .trim()
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function sentenceCase(value: string): string {
  const trimmed = value.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() + trimmed.slice(1) : trimmed;
}

/** Converts provider taxonomy into safe, user-facing language without changing report data. */
export function presentAICoachListItem(value: string): string {
  const trimmed = value.trim();
  const key = normalizedTerm(trimmed).replace(/\s+/g, "");
  const exact = TERM_LABELS[key];
  if (exact) return exact;

  const readable = trimmed
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const mapped = readable.replace(/\bcheckInNotes\b/gi, "check-in notes").replace(/\bweeklyVolumeAudit\b/gi, "weekly volume audit");
  return sentenceCase(mapped);
}

export function presentAICoachList(items: string[]): string[] {
  return Array.from(new Set(items.map(presentAICoachListItem).filter(Boolean)));
}

/** Keeps Overview to one sentence taken verbatim from the canonical report summary. */
export function compactAICoachSummary(summary: string): string {
  const trimmed = summary.trim();
  const firstSentence = trimmed.match(/^[\s\S]*?[.!?](?=\s|$)/)?.[0];
  return firstSentence?.trim() || trimmed;
}

/** Explains confidence from the stored coverage/limitation data, never from provider prose. */
export function explainAICoachConfidence(report: Pick<AICoachReport, "confidence" | "dataCoverage" | "limitations">): string {
  const coverage = presentAICoachList(report.dataCoverage || []);
  const limitations = presentAICoachList(report.limitations || []);
  const recoveryUnavailable = limitations.some((item) => /recovery data (?:is )?(?:not available|was not included|is excluded)/i.test(item));
  const hasTraining = coverage.some((item) => /workout|training|volume/i.test(item));
  const hasBody = coverage.some((item) => /body|measurement/i.test(item));
  const basis = hasTraining && hasBody
    ? "Training and body data available"
    : coverage.length
      ? `${coverage.slice(0, 2).join(" and ")} available`
      : "Based on the selected data";
  const limitation = recoveryUnavailable
    ? "recovery data is not available"
    : limitations[0]?.replace(/[.]$/, "");
  return `${report.confidence} confidence · ${basis}${limitation ? `; ${limitation}.` : "."}`;
}
