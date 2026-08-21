import { addLocalDays, localDateKey, parseLocalDate } from "@/lib/date-context";
import type { Programme, WorkoutSession } from "@/lib/types";

export type TrainingActivityRecord = {
  sessionId: string;
  templateId: string;
  title?: string;
  status: "completed" | "attempted";
};

export type TrainingActivityDay = {
  date: string;
  active: boolean;
  future: boolean;
  records: TrainingActivityRecord[];
};

export type TrainingActivityInput = {
  sessions: WorkoutSession[];
  programmes: Programme[];
  startDate: string;
  endDate: string;
  today: string;
};

function isDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return localDateKey(parseLocalDate(value)) === value;
}

function isQualifyingSession(session: WorkoutSession): boolean {
  return session.completed === true || session.results.length > 0;
}

function titleByTemplateId(programmes: Programme[]): Map<string, string> {
  const titles = new Map<string, string>();
  programmes.forEach((programme) => programme.templates.forEach((template) => {
    if (!titles.has(template.id)) titles.set(template.id, template.title);
  }));
  return titles;
}

/**
 * Derives a compact all-programme activity view from recorded sessions only.
 * Reschedules, health observations and persisted analytics are deliberately absent.
 */
export function trainingActivityCalendar(input: TrainingActivityInput): TrainingActivityDay[] {
  if (!isDateOnly(input.startDate) || !isDateOnly(input.endDate) || input.startDate > input.endDate) return [];
  const titles = titleByTemplateId(input.programmes);
  const recordsByDate = new Map<string, TrainingActivityRecord[]>();
  input.sessions
    .filter((session) => isDateOnly(session.date) && session.date >= input.startDate && session.date <= input.endDate && session.date <= input.today && isQualifyingSession(session))
    .sort((left, right) => left.id.localeCompare(right.id))
    .forEach((session) => {
      const records = recordsByDate.get(session.date) || [];
      records.push({ sessionId: session.id, templateId: session.templateId, title: titles.get(session.templateId), status: session.completed ? "completed" : "attempted" });
      recordsByDate.set(session.date, records);
    });

  const days: TrainingActivityDay[] = [];
  for (let date = input.startDate; date <= input.endDate; date = addLocalDays(date, 1)) {
    const records = recordsByDate.get(date) || [];
    days.push({ date, active: records.length > 0, future: date > input.today, records });
  }
  return days;
}

export function trainingActivityDayCount(days: TrainingActivityDay[]): number {
  return days.filter((day) => day.active).length;
}
