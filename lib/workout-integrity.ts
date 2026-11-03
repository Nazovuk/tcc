import type { AppState, WorkoutSession, WorkoutTemplate } from "@/lib/types";
import { workoutTemplateOnDate } from "@/lib/exercise-schedule";

/** First full local workout date after the P0 durability deployment. */
export const POST_P0_WORKOUT_OBSERVATION_DATE = "2026-09-13";

export type WorkoutIntegrityStatus =
  | "HEALTHY_COMPLETE"
  | "HEALTHY_IN_PROGRESS"
  | "REVIEW_REQUIRED"
  | "CORRUPT_OR_CONTRADICTORY"
  | "IGNORED_PRE_P0";

export type WorkoutIntegrityReason =
  | "COMPLETED_RESULT_GAP"
  | "DUPLICATE_EXERCISE_RESULT"
  | "UNKNOWN_EXERCISE_RESULT"
  | "SESSION_TEMPLATE_MISMATCH"
  | "SESSION_DATE_MISMATCH"
  | "PROGRESSION_RESULT_MISMATCH"
  | "POST_P0_INCOMPLETE_REVIEW";

export interface WorkoutIntegrityFinding {
  status: WorkoutIntegrityStatus;
  reasonCodes: WorkoutIntegrityReason[];
  sessionId: string;
  date: string;
  templateId: string;
  templateTitle: string;
  expectedResultCount: number;
  actualResultCount: number;
}

function canonicalTemplates(state: AppState) {
  const templates = state.programmes.flatMap((programme) => programme.templates);
  if (!templates.length && Array.isArray(state.templates)) templates.push(...state.templates);
  return templates;
}

function resultDateMatchesSession(session: WorkoutSession) {
  return session.results.every((result) => (
    typeof result.completedAt === "string" && result.completedAt.slice(0, 10) === session.date
  ));
}

function missingResultHasProgressionEvidence(state: AppState, session: WorkoutSession, template: WorkoutTemplate) {
  const recorded = new Set(session.results.map((result) => result.exerciseId));
  return template.exercises.some((exercise) => {
    if (recorded.has(exercise.id)) return false;
    return state.progression[exercise.id]?.outcomeHistory?.some((outcome) => outcome.date === session.date);
  });
}

function evaluateSession(
  state: AppState,
  session: WorkoutSession,
  templates: Map<string, WorkoutTemplate>,
  knownExerciseIds: Set<string>,
  today: string,
  observationDate: string
): WorkoutIntegrityFinding {
  if (session.date < observationDate) {
    return {
      status: "IGNORED_PRE_P0",
      reasonCodes: [],
      sessionId: session.id,
      date: session.date,
      templateId: session.templateId,
      templateTitle: templates.get(session.templateId)?.title || "Recorded workout",
      expectedResultCount: templates.get(session.templateId)?.exercises.length || 0,
      actualResultCount: session.results.length
    };
  }

  const canonicalTemplate = templates.get(session.templateId);
  const template = canonicalTemplate ? workoutTemplateOnDate(canonicalTemplate, session.date) : undefined;
  const expectedIds = new Set(template?.exercises.map((exercise) => exercise.id) || []);
  const resultIds = session.results.map((result) => result.exerciseId);
  const uniqueResultIds = new Set(resultIds);
  const reasons: WorkoutIntegrityReason[] = [];

  if (!template) reasons.push("SESSION_TEMPLATE_MISMATCH");
  if (uniqueResultIds.size !== resultIds.length) reasons.push("DUPLICATE_EXERCISE_RESULT");
  if (session.results.some((result) => !knownExerciseIds.has(result.exerciseId))) reasons.push("UNKNOWN_EXERCISE_RESULT");
  if (template && session.results.some((result) => knownExerciseIds.has(result.exerciseId) && !expectedIds.has(result.exerciseId))) reasons.push("SESSION_TEMPLATE_MISMATCH");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(session.date) || !resultDateMatchesSession(session)) reasons.push("SESSION_DATE_MISMATCH");
  if (template && missingResultHasProgressionEvidence(state, session, template)) reasons.push("PROGRESSION_RESULT_MISMATCH");
  if (session.completed && template && template.exercises.some((exercise) => !uniqueResultIds.has(exercise.id))) reasons.push("COMPLETED_RESULT_GAP");

  if (reasons.length) {
    return {
      status: "CORRUPT_OR_CONTRADICTORY",
      reasonCodes: Array.from(new Set(reasons)),
      sessionId: session.id,
      date: session.date,
      templateId: session.templateId,
      templateTitle: template?.title || "Recorded workout",
      expectedResultCount: template?.exercises.length || 0,
      actualResultCount: session.results.length
    };
  }

  const expectedResultCount = template?.exercises.length || 0;
  const recordedExpectedCount = resultIds.filter((id) => expectedIds.has(id)).length;
  const oldNearCompleteSession = !session.completed
    && session.date < today
    && expectedResultCount >= 2
    && recordedExpectedCount >= 2
    && recordedExpectedCount / expectedResultCount >= 0.8;

  return {
    status: session.completed
      ? "HEALTHY_COMPLETE"
      : oldNearCompleteSession
        ? "REVIEW_REQUIRED"
        : "HEALTHY_IN_PROGRESS",
    reasonCodes: oldNearCompleteSession ? ["POST_P0_INCOMPLETE_REVIEW"] : [],
    sessionId: session.id,
    date: session.date,
    templateId: session.templateId,
    templateTitle: template?.title || "Recorded workout",
    expectedResultCount,
    actualResultCount: session.results.length
  };
}

export function evaluateWorkoutIntegrity(
  state: AppState,
  today: string,
  observationDate = POST_P0_WORKOUT_OBSERVATION_DATE
): WorkoutIntegrityFinding[] {
  const templates = canonicalTemplates(state);
  const templateMap = new Map(templates.map((template) => [template.id, template]));
  const knownExerciseIds = new Set(templates.flatMap((template) => template.exercises.map((exercise) => exercise.id)));
  return state.sessions.map((session) => evaluateSession(state, session, templateMap, knownExerciseIds, today, observationDate));
}

export function latestVisibleWorkoutIntegrityIssue(
  findings: WorkoutIntegrityFinding[],
  monitoringPaused = false
): WorkoutIntegrityFinding | undefined {
  if (monitoringPaused) return undefined;
  return findings
    .filter((finding) => finding.status === "CORRUPT_OR_CONTRADICTORY" || finding.status === "REVIEW_REQUIRED")
    .sort((a, b) => b.date.localeCompare(a.date) || Number(b.status === "CORRUPT_OR_CONTRADICTORY") - Number(a.status === "CORRUPT_OR_CONTRADICTORY"))
    .at(0);
}
