import { localDateKey, nextProgrammedWorkout, parseLocalDate, templateForDate, weekSessionSummary, workoutConsistency } from "@/lib/date-context";
import { AppState, WorkoutTemplate } from "@/lib/types";

export type ProgrammeDay = {
  date: string;
  dayLabel: string;
  template?: WorkoutTemplate;
  isToday: boolean;
  completed: boolean;
};

function weekStart(date: string): Date {
  const current = parseLocalDate(date);
  const mondayOffset = (current.getDay() + 6) % 7;
  current.setDate(current.getDate() - mondayOffset);
  return current;
}

export function programmeHubData(state: Pick<AppState, "templates" | "sessions" | "settings">, today: string) {
  const start = weekStart(today);
  const week = Array.from({ length: 7 }, (_, index): ProgrammeDay => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const dateKey = localDateKey(date);
    const template = templateForDate(state.templates, dateKey);
    return {
      date: dateKey,
      dayLabel: new Intl.DateTimeFormat("en-GB", { weekday: "short" }).format(date),
      template,
      isToday: dateKey === today,
      completed: Boolean(template && state.sessions.some((session) => session.completed && session.date === dateKey && session.templateId === template.id))
    };
  });
  const todayTemplate = templateForDate(state.templates, today);
  const todayCompleted = Boolean(todayTemplate && state.sessions.some((session) => session.completed && session.date === today && session.templateId === todayTemplate.id));
  const next = todayTemplate && !todayCompleted
    ? { date: today, template: todayTemplate }
    : nextProgrammedWorkout(state.templates, today);
  const summary = weekSessionSummary(state.templates, state.sessions, today);

  return {
    programmeName: state.templates.length ? "Transformation Command Center" : undefined,
    currentWeek: Math.max(1, Math.floor((parseLocalDate(today).getTime() - parseLocalDate("2026-05-24").getTime()) / (7 * 24 * 60 * 60 * 1000)) + 1),
    weeklyCompletion: summary,
    next,
    week,
    completedWorkouts: new Set(state.sessions.filter((session) => session.completed && state.templates.some((template) => template.id === session.templateId)).map((session) => `${session.date}:${session.templateId}`)).size,
    consistency: workoutConsistency(state, parseLocalDate(today))
  };
}
