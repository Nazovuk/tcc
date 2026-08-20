import { activeProgramme, activeProgrammeTemplates } from "@/lib/programme";
import { localDateKey, parseLocalDate, programmeWeekNumber, resolvedProgrammeStartDate, templateForDate } from "@/lib/date-context";
import type { AppState, Programme, WorkoutReschedule, WorkoutSession, WorkoutTemplate } from "@/lib/types";

const DAY_KEYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
const MAX_LOOKAHEAD_DAYS = 370;

export type WorkoutRescheduleReason =
  | "missing-programme"
  | "source-before-today"
  | "target-before-today"
  | "source-outside-programme"
  | "target-outside-programme"
  | "source-not-authored"
  | "source-completed"
  | "source-has-results"
  | "target-occupied"
  | "target-session-exists"
  | "target-has-results"
  | "target-completed"
  | "target-rescheduled"
  | "same-date";

export type EffectiveWorkoutOccurrence =
  | { kind: "rest"; date: string; programmeId?: string; template?: undefined; optional: false; completed: false }
  | { kind: "authored"; date: string; programmeId: string; template: WorkoutTemplate; optional: boolean; completed: boolean; session?: WorkoutSession }
  | { kind: "moved-in"; date: string; programmeId: string; template: WorkoutTemplate; optional: boolean; completed: boolean; session?: WorkoutSession; rescheduleId: string; sourceDate: string; targetDate: string }
  | { kind: "moved-away"; date: string; programmeId: string; template: WorkoutTemplate; optional: boolean; completed: false; rescheduleId: string; sourceDate: string; targetDate: string }
  | { kind: "orphaned"; date: string; programmeId: string; template?: undefined; optional: false; completed: false; rescheduleId: string; sourceDate: string; targetDate: string };

export type WorkoutRescheduleValidation =
  | { ok: true; value: WorkoutReschedule }
  | { ok: false; reason: WorkoutRescheduleReason };

export function workoutRescheduleId(programmeId: string, sourceDate: string, sourceTemplateId: string): string {
  return `${programmeId}:${sourceDate}:${sourceTemplateId}`;
}

function isDateOnly(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseLocalDate(value);
  return date.getFullYear() === Number(value.slice(0, 4)) && date.getMonth() + 1 === Number(value.slice(5, 7)) && date.getDate() === Number(value.slice(8, 10));
}

export function normaliseWorkoutReschedules(value: unknown): WorkoutReschedule[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.filter((item): item is WorkoutReschedule => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const candidate = item as Partial<WorkoutReschedule>;
    if (typeof candidate.id !== "string" || typeof candidate.programmeId !== "string" || typeof candidate.sourceTemplateId !== "string") return false;
    if (!candidate.programmeId || !candidate.sourceTemplateId || !isDateOnly(candidate.sourceDate) || !isDateOnly(candidate.targetDate) || candidate.sourceDate === candidate.targetDate) return false;
    if (candidate.id !== workoutRescheduleId(candidate.programmeId, candidate.sourceDate, candidate.sourceTemplateId) || seen.has(candidate.id)) return false;
    seen.add(candidate.id);
    return true;
  });
}

function programmeEndDate(programme: Pick<Programme, "startDate" | "durationWeeks">, settingsTargetDate: string): string {
  let end = settingsTargetDate;
  if (programme.durationWeeks && programme.durationWeeks > 0) {
    const date = parseLocalDate(resolvedProgrammeStartDate(programme));
    date.setDate(date.getDate() + programme.durationWeeks * 7 - 1);
    const durationEnd = localDateKey(date);
    end = durationEnd < end ? durationEnd : end;
  }
  return end;
}

function inProgrammeBoundary(programme: Programme, date: string, settingsTargetDate: string): boolean {
  return isDateOnly(date) && date >= resolvedProgrammeStartDate(programme) && date <= programmeEndDate(programme, settingsTargetDate);
}

function matchingAuthoredTemplate(programme: Programme, date: string, templateId: string): WorkoutTemplate | undefined {
  const template = programme.templates.find((item) => item.id === templateId);
  if (!template || templateForDate([template], date)?.id !== template.id) return undefined;
  return template;
}

function structurallyValidReschedules(state: Pick<AppState, "programmes" | "activeProgrammeId" | "settings" | "workoutReschedules">): WorkoutReschedule[] {
  const programme = activeProgramme(state);
  if (!programme) return [];
  const candidates = normaliseWorkoutReschedules(state.workoutReschedules).filter((item) => item.programmeId === programme.id && inProgrammeBoundary(programme, item.sourceDate, state.settings.targetDate) && inProgrammeBoundary(programme, item.targetDate, state.settings.targetDate) && Boolean(matchingAuthoredTemplate(programme, item.sourceDate, item.sourceTemplateId)));
  const authoredTargetDates = new Set(candidates.map((item) => item.targetDate).filter((date) => Boolean(templateForDate(programme.templates, date))));
  const sourceDates = new Set(candidates.map((item) => item.sourceDate));
  const targetCounts = new Map<string, number>();
  candidates.forEach((item) => targetCounts.set(item.targetDate, (targetCounts.get(item.targetDate) || 0) + 1));
  return candidates.filter((item) => !authoredTargetDates.has(item.targetDate) && !sourceDates.has(item.targetDate) && targetCounts.get(item.targetDate) === 1);
}

function sessionFor(sessions: WorkoutSession[], date: string, templateId: string): WorkoutSession | undefined {
  return sessions.find((session) => session.date === date && session.templateId === templateId);
}

export function resolveEffectiveWorkoutForDate(
  state: Pick<AppState, "programmes" | "activeProgrammeId" | "settings" | "sessions" | "workoutReschedules">,
  date: string
): EffectiveWorkoutOccurrence {
  const programme = activeProgramme(state);
  if (!programme || !inProgrammeBoundary(programme, date, state.settings.targetDate)) return { kind: "rest", date, optional: false, completed: false };
  const authored = templateForDate(programme.templates, date);
  const reschedules = structurallyValidReschedules(state);
  const movedIn = reschedules.find((item) => item.targetDate === date);
  if (movedIn) {
    const template = programme.templates.find((item) => item.id === movedIn.sourceTemplateId);
    if (template) {
      const session = sessionFor(state.sessions, date, template.id);
      return { kind: "moved-in", date, programmeId: programme.id, template, optional: Boolean(template.optional), completed: Boolean(session?.completed), session, rescheduleId: movedIn.id, sourceDate: movedIn.sourceDate, targetDate: movedIn.targetDate };
    }
  }
  const movedAway = reschedules.find((item) => item.sourceDate === date);
  if (movedAway && authored) return { kind: "moved-away", date, programmeId: programme.id, template: authored, optional: Boolean(authored.optional), completed: false, rescheduleId: movedAway.id, sourceDate: movedAway.sourceDate, targetDate: movedAway.targetDate };
  if (!authored) return { kind: "rest", date, programmeId: programme.id, optional: false, completed: false };
  const session = sessionFor(state.sessions, date, authored.id);
  return { kind: "authored", date, programmeId: programme.id, template: authored, optional: Boolean(authored.optional), completed: Boolean(session?.completed), session };
}

function hasResults(session: WorkoutSession | undefined): boolean {
  return Boolean(session && (session.completed || session.results.length > 0));
}

export function validateWorkoutReschedule(
  state: AppState,
  sourceDate: string,
  sourceTemplateId: string,
  targetDate: string,
  today: string,
  existingId?: string
): WorkoutRescheduleValidation {
  const programme = activeProgramme(state);
  if (!programme) return { ok: false, reason: "missing-programme" };
  if (sourceDate < today) return { ok: false, reason: "source-before-today" };
  if (targetDate < today) return { ok: false, reason: "target-before-today" };
  if (sourceDate === targetDate) return { ok: false, reason: "same-date" };
  if (!inProgrammeBoundary(programme, sourceDate, state.settings.targetDate)) return { ok: false, reason: "source-outside-programme" };
  if (!inProgrammeBoundary(programme, targetDate, state.settings.targetDate)) return { ok: false, reason: "target-outside-programme" };
  const source = matchingAuthoredTemplate(programme, sourceDate, sourceTemplateId);
  if (!source) return { ok: false, reason: "source-not-authored" };
  const sourceSession = sessionFor(state.sessions, sourceDate, sourceTemplateId);
  if (sourceSession?.completed) return { ok: false, reason: "source-completed" };
  if (sourceSession && sourceSession.results.length > 0) return { ok: false, reason: "source-has-results" };
  const id = existingId || workoutRescheduleId(programme.id, sourceDate, sourceTemplateId);
  const otherReschedules = normaliseWorkoutReschedules(state.workoutReschedules).filter((item) => item.id !== id);
  if (otherReschedules.some((item) => item.programmeId === programme.id && (item.targetDate === targetDate || item.sourceDate === targetDate))) return { ok: false, reason: "target-rescheduled" };
  if (templateForDate(programme.templates, targetDate)) return { ok: false, reason: "target-occupied" };
  const targetSession = state.sessions.find((session) => session.date === targetDate);
  if (targetSession?.completed) return { ok: false, reason: "target-completed" };
  if (targetSession && targetSession.results.length > 0) return { ok: false, reason: "target-has-results" };
  if (targetSession) return { ok: false, reason: "target-session-exists" };
  return { ok: true, value: { id, programmeId: programme.id, sourceDate, sourceTemplateId, targetDate } };
}

export function upsertWorkoutReschedule(state: AppState, value: WorkoutReschedule): AppState {
  return { ...state, workoutReschedules: [...normaliseWorkoutReschedules(state.workoutReschedules).filter((item) => item.id !== value.id), value] };
}

export function cancelWorkoutReschedule(state: AppState, id: string): AppState {
  const current = normaliseWorkoutReschedules(state.workoutReschedules);
  const value = current.find((item) => item.id === id);
  if (!value) return state;
  const sourceSession = sessionFor(state.sessions, value.sourceDate, value.sourceTemplateId);
  const targetSession = sessionFor(state.sessions, value.targetDate, value.sourceTemplateId);
  if (hasResults(sourceSession) || hasResults(targetSession)) return state;
  return { ...state, workoutReschedules: current.filter((item) => item.id !== id) };
}

function weekBounds(date: string): { start: string; end: string } {
  const current = parseLocalDate(date);
  const mondayOffset = (current.getDay() + 6) % 7;
  current.setDate(current.getDate() - mondayOffset);
  const start = localDateKey(current);
  current.setDate(current.getDate() + 6);
  return { start, end: localDateKey(current) };
}

function isScheduledOccurrence(item: EffectiveWorkoutOccurrence): item is Extract<EffectiveWorkoutOccurrence, { kind: "authored" | "moved-in" }> {
  return item.kind === "authored" || item.kind === "moved-in";
}

export function effectiveOccurrencesForRange(state: AppState, start: string, end: string): EffectiveWorkoutOccurrence[] {
  const occurrences: EffectiveWorkoutOccurrence[] = [];
  const cursor = parseLocalDate(start);
  const final = parseLocalDate(end);
  while (cursor <= final) {
    occurrences.push(resolveEffectiveWorkoutForDate(state, localDateKey(cursor)));
    cursor.setDate(cursor.getDate() + 1);
  }
  return occurrences;
}

export function effectiveWeekSummary(state: AppState, date: string): { completed: number; planned: number } {
  const { start, end } = weekBounds(date);
  const programme = activeProgramme(state);
  if (!programme) return { completed: 0, planned: 0 };
  const programmeStart = resolvedProgrammeStartDate(programme);
  const occurrences = effectiveOccurrencesForRange(state, start, end).filter((item): item is Extract<EffectiveWorkoutOccurrence, { kind: "authored" | "moved-in" }> => item.date >= programmeStart && isScheduledOccurrence(item) && !item.optional);
  return { planned: occurrences.length, completed: occurrences.filter((item) => item.completed).length };
}

export function effectiveWorkoutConsistency(state: AppState, today = new Date()): number {
  const programme = activeProgramme(state);
  if (!programme) return 0;
  const current = localDateKey(today);
  const end = current < state.settings.targetDate ? current : state.settings.targetDate;
  const start = resolvedProgrammeStartDate(programme);
  if (end < start) return 0;
  const occurrences = effectiveOccurrencesForRange(state, start, end).filter((item): item is Extract<EffectiveWorkoutOccurrence, { kind: "authored" | "moved-in" }> => isScheduledOccurrence(item) && !item.optional);
  if (!occurrences.length) return 0;
  const completedKeys = new Set(state.sessions.filter((session) => session.completed).map((session) => `${session.date}:${session.templateId}`));
  const completed = occurrences.filter((item) => completedKeys.has(`${item.date}:${item.template.id}`)).length;
  return Math.min(100, Math.round((completed / occurrences.length) * 100));
}

export function nextEffectiveWorkout(state: AppState, fromDate: string): { date: string; template: WorkoutTemplate; movedFrom?: string } | undefined {
  const programme = activeProgramme(state);
  if (!programme) return undefined;
  const cursor = parseLocalDate(fromDate);
  for (let offset = 0; offset <= MAX_LOOKAHEAD_DAYS; offset += 1) {
    const candidate = localDateKey(cursor);
    const occurrence = resolveEffectiveWorkoutForDate(state, candidate);
    if ((occurrence.kind === "authored" || occurrence.kind === "moved-in") && !occurrence.completed && (offset > 0 || candidate >= resolvedProgrammeStartDate(programme))) {
      return { date: candidate, template: occurrence.template, movedFrom: occurrence.kind === "moved-in" ? occurrence.sourceDate : undefined };
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return undefined;
}

export function programmeWeekForDate(state: AppState, date: string): number | undefined {
  const programme = activeProgramme(state);
  return programme ? programmeWeekNumber(resolvedProgrammeStartDate(programme), date) : undefined;
}

export const workoutRescheduleDayKeys = DAY_KEYS;
