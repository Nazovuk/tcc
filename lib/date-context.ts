import { AppState, BodyMetric, Programme, WorkoutSession, WorkoutTemplate } from "@/lib/types";
import { activeProgramme, activeProgrammeTemplates, programmeEndDate } from "@/lib/programme";
import { workoutTemplateOnDate } from "@/lib/exercise-schedule";

export type ViewingDateMode = "today" | "past" | "future";

/** Compatibility boundary for legacy programmes that predate Programme.startDate. */
export const LEGACY_PROGRAMME_START_DATE = "2026-05-24";
export const programmeStartDate = LEGACY_PROGRAMME_START_DATE;

export function localDateKey(date = new Date()): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

export function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

/** Date-only arithmetic for navigation; avoids elapsed-millisecond DST assumptions. */
export function addLocalDays(value: string, amount: number): string {
  const date = parseLocalDate(value);
  date.setDate(date.getDate() + amount);
  return localDateKey(date);
}

export function startOfLocalWeek(value: string): string {
  const date = parseLocalDate(value);
  const mondayOffset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - mondayOffset);
  return localDateKey(date);
}

/** Programmes use local date-only boundaries; legacy programmes retain the original seed boundary. */
export function resolvedProgrammeStartDate(programme?: Pick<Programme, "startDate">): string {
  return programme?.startDate || LEGACY_PROGRAMME_START_DATE;
}

export function programmeWeekNumber(startDate: string, date: string): number | undefined {
  const ordinal = (value: string) => {
    const [year, month, day] = value.split("-").map(Number);
    return Date.UTC(year, month - 1, day);
  };
  const days = Math.floor((ordinal(date) - ordinal(startDate)) / (24 * 60 * 60 * 1000));
  return days < 0 ? undefined : Math.floor(days / 7) + 1;
}

export function isRequiredWorkout(template: WorkoutTemplate): boolean {
  return !template.optional;
}

export function viewingDateMode(viewedDate: string, today = new Date()): ViewingDateMode {
  const current = localDateKey(today);
  if (viewedDate < current) return "past";
  if (viewedDate > current) return "future";
  return "today";
}

export function templateForDate(templates: WorkoutTemplate[], date: string): WorkoutTemplate | undefined {
  const day = parseLocalDate(date)
    .toLocaleDateString("en-GB", { weekday: "long" })
    .toLowerCase();
  const template = templates.find((template) => template.day === day);
  return template ? workoutTemplateOnDate(template, date) : undefined;
}

export function resultNeedsConfirmation(viewedDate: string, today = new Date()): boolean {
  return viewingDateMode(viewedDate, today) !== "today";
}

export function nextProgrammedWorkout(
  templates: WorkoutTemplate[],
  fromDate: string
): { date: string; template: WorkoutTemplate } | undefined {
  const cursor = parseLocalDate(fromDate);
  for (let offset = 1; offset <= 14; offset += 1) {
    const candidate = new Date(cursor);
    candidate.setDate(cursor.getDate() + offset);
    const date = localDateKey(candidate);
    const template = templateForDate(templates, date);
    if (template) return { date, template };
  }
  return undefined;
}

function localWeekBounds(date: string): { start: string; end: string } {
  const local = parseLocalDate(date);
  const mondayOffset = (local.getDay() + 6) % 7;
  const start = new Date(local);
  start.setDate(local.getDate() - mondayOffset);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start: localDateKey(start), end: localDateKey(end) };
}

/** Counts distinct completed programme sessions within a physical-date range. */
export function completedTemplateSessionCount(
  sessions: WorkoutSession[],
  templates: WorkoutTemplate[],
  start: string,
  end: string
): number {
  const templateIds = new Set(templates.map((template) => template.id));
  return new Set(
    sessions
      .filter((session) => session.completed && session.date >= start && session.date <= end && templateIds.has(session.templateId))
      .map((session) => `${session.date}:${session.templateId}`)
  ).size;
}

export function weekSessionSummary(
  templates: WorkoutTemplate[],
  sessions: WorkoutSession[],
  date: string,
  programmeStart?: string
): { completed: number; planned: number } {
  const { start, end } = localWeekBounds(date);
  const applicableStart = programmeStart && programmeStart > start ? programmeStart : start;
  const required = templates.filter((template) => isRequiredWorkout(template) && scheduledDateForWeek(start, template) >= applicableStart);
  const completed = applicableStart > end ? 0 : completedTemplateSessionCount(sessions, required, applicableStart, end);
  return { completed, planned: required.length };
}

export function workoutConsistency(state: Pick<AppState, "programmes" | "activeProgrammeId" | "sessions" | "settings"> & { templates?: WorkoutTemplate[] }, today = new Date()): number {
  const programme = activeProgramme(state);
  const templates = activeProgrammeTemplates(state);
  const current = localDateKey(today);
  const programmeEnd = programmeEndDate(programme, state.settings.targetDate);
  const end = current < programmeEnd ? current : programmeEnd;
  const startDate = resolvedProgrammeStartDate(programme);
  if (end < startDate) return 0;
  let planned = 0;
  const cursor = parseLocalDate(startDate);
  const finalDate = parseLocalDate(end);
  while (cursor <= finalDate) {
    const template = templateForDate(templates, localDateKey(cursor));
    if (template && isRequiredWorkout(template)) planned += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  if (!planned) return 0;
  const completed = completedTemplateSessionCount(state.sessions, templates.filter(isRequiredWorkout), startDate, end);
  return Math.min(100, Math.round((completed / planned) * 100));
}

function scheduledDateForWeek(weekStart: string, template: WorkoutTemplate): string {
  const offset = (["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const).indexOf(template.day);
  const date = parseLocalDate(weekStart);
  date.setDate(date.getDate() + offset);
  return localDateKey(date);
}

export function shouldShowCheckInReminder(metrics: BodyMetric[], today = new Date()): boolean {
  if (today.getDay() !== 0) return false;
  const date = localDateKey(today);
  return !metrics.some((metric) => metric.date === date);
}
