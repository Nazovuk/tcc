import { localDateKey, nextProgrammedWorkout, parseLocalDate, programmeWeekNumber, resolvedProgrammeStartDate, templateForDate, weekSessionSummary, workoutConsistency } from "@/lib/date-context";
import { activeProgramme, activeProgrammeTemplates, DEFAULT_PROGRAMME_NAME, programmeTrainingMode } from "@/lib/programme";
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

export function programmeHubData(state: Pick<AppState, "programmes" | "activeProgrammeId" | "sessions" | "settings">, today: string) {
  const programme = activeProgramme(state);
  const templates = activeProgrammeTemplates(state);
  const programmeStart = resolvedProgrammeStartDate(programme);
  const hasStarted = today >= programmeStart;
  const start = weekStart(today);
  const week = Array.from({ length: 7 }, (_, index): ProgrammeDay => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const dateKey = localDateKey(date);
    const template = dateKey >= programmeStart ? templateForDate(templates, dateKey) : undefined;
    return {
      date: dateKey,
      dayLabel: new Intl.DateTimeFormat("en-GB", { weekday: "short" }).format(date),
      template,
      isToday: dateKey === today,
      completed: Boolean(template && state.sessions.some((session) => session.completed && session.date === dateKey && session.templateId === template.id))
    };
  });
  const todayTemplate = hasStarted ? templateForDate(templates, today) : undefined;
  const todayCompleted = Boolean(todayTemplate && state.sessions.some((session) => session.completed && session.date === today && session.templateId === todayTemplate.id));
  const next = !hasStarted
    ? (() => {
      const firstTemplate = templateForDate(templates, programmeStart);
      return firstTemplate ? { date: programmeStart, template: firstTemplate } : nextProgrammedWorkout(templates, programmeStart);
    })()
    : todayTemplate && !todayCompleted
    ? { date: today, template: todayTemplate }
    : nextProgrammedWorkout(templates, today);
  const summary = weekSessionSummary(templates, state.sessions, today, programmeStart);

  return {
    programmeName: programme?.name || (templates.length ? DEFAULT_PROGRAMME_NAME : undefined),
    trainingMode: programmeTrainingMode(programme),
    currentWeek: programmeWeekNumber(programmeStart, today),
    programmeStart,
    weeklyCompletion: summary,
    next,
    week,
    completedWorkouts: new Set(state.sessions.filter((session) => session.completed && templates.some((template) => template.id === session.templateId)).map((session) => `${session.date}:${session.templateId}`)).size,
    consistency: workoutConsistency(state, parseLocalDate(today))
  };
}
