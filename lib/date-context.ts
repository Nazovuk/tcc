import { AppState, BodyMetric, WorkoutSession, WorkoutTemplate } from "@/lib/types";
import { activeProgrammeTemplates } from "@/lib/programme";

export type ViewingDateMode = "today" | "past" | "future";

export const programmeStartDate = "2026-05-24";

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
  return templates.find((template) => template.day === day);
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

export function weekSessionSummary(
  templates: WorkoutTemplate[],
  sessions: WorkoutSession[],
  date: string
): { completed: number; planned: number } {
  const { start, end } = localWeekBounds(date);
  const templateIds = new Set(templates.map((template) => template.id));
  const completed = new Set(
    sessions
      .filter(
        (session) =>
          session.completed &&
          session.date >= start &&
          session.date <= end &&
          templateIds.has(session.templateId)
      )
      .map((session) => `${session.date}:${session.templateId}`)
  ).size;
  return { completed, planned: templates.length };
}

export function workoutConsistency(state: Pick<AppState, "programmes" | "activeProgrammeId" | "sessions" | "settings"> & { templates?: WorkoutTemplate[] }, today = new Date()): number {
  const templates = activeProgrammeTemplates(state);
  const current = localDateKey(today);
  const end = current < state.settings.targetDate ? current : state.settings.targetDate;
  if (end < programmeStartDate) return 0;
  const templateIds = new Set(templates.map((template) => template.id));
  let planned = 0;
  const cursor = parseLocalDate(programmeStartDate);
  const finalDate = parseLocalDate(end);
  while (cursor <= finalDate) {
    if (templateForDate(templates, localDateKey(cursor))) planned += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  if (!planned) return 0;
  const completed = new Set(
    state.sessions
      .filter(
        (session) =>
          session.completed &&
          session.date >= programmeStartDate &&
          session.date <= end &&
          templateIds.has(session.templateId)
      )
      .map((session) => `${session.date}:${session.templateId}`)
  ).size;
  return Math.min(100, Math.round((completed / planned) * 100));
}

export function shouldShowCheckInReminder(metrics: BodyMetric[], today = new Date()): boolean {
  if (today.getDay() !== 0) return false;
  const date = localDateKey(today);
  return !metrics.some((metric) => metric.date === date);
}
