import { localDateKey, parseLocalDate, resolvedProgrammeStartDate } from "@/lib/date-context";
import { activeProgramme, activeProgrammeTemplates, DEFAULT_PROGRAMME_NAME, programmeTrainingMode } from "@/lib/programme";
import { AppState, WorkoutTemplate } from "@/lib/types";
import { migratePackage2State } from "@/lib/state-migration";
import { effectiveWeekSummary, effectiveWorkoutConsistency, nextEffectiveWorkout, programmeWeekForDate, resolveEffectiveWorkoutForDate } from "@/lib/workout-reschedule";

export type ProgrammeDay = {
  date: string;
  dayLabel: string;
  template?: WorkoutTemplate;
  isToday: boolean;
  completed: boolean;
  kind: "rest" | "authored" | "moved-in" | "moved-away";
  rescheduleId?: string;
  sourceDate?: string;
  targetDate?: string;
};

function weekStart(date: string): Date {
  const current = parseLocalDate(date);
  const mondayOffset = (current.getDay() + 6) % 7;
  current.setDate(current.getDate() - mondayOffset);
  return current;
}

export function programmeHubData(state: Pick<AppState, "programmes" | "activeProgrammeId" | "sessions" | "settings" | "workoutReschedules">, today: string) {
  const canonicalState = migratePackage2State(state as AppState) as AppState;
  const programme = activeProgramme(canonicalState);
  const templates = activeProgrammeTemplates(canonicalState);
  const programmeStart = resolvedProgrammeStartDate(programme);
  const hasStarted = today >= programmeStart;
  const start = weekStart(today);
  const week = Array.from({ length: 7 }, (_, index): ProgrammeDay => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const dateKey = localDateKey(date);
    const occurrence = resolveEffectiveWorkoutForDate(canonicalState, dateKey);
    const template = occurrence.kind === "authored" || occurrence.kind === "moved-in" || occurrence.kind === "moved-away" ? occurrence.template : undefined;
    return {
      date: dateKey,
      dayLabel: new Intl.DateTimeFormat("en-GB", { weekday: "short" }).format(date),
      template,
      isToday: dateKey === today,
      completed: occurrence.completed,
      kind: occurrence.kind === "orphaned" ? "rest" : occurrence.kind,
      rescheduleId: occurrence.kind === "moved-in" || occurrence.kind === "moved-away" ? occurrence.rescheduleId : undefined,
      sourceDate: occurrence.kind === "moved-in" || occurrence.kind === "moved-away" ? occurrence.sourceDate : undefined,
      targetDate: occurrence.kind === "moved-in" || occurrence.kind === "moved-away" ? occurrence.targetDate : undefined
    };
  });
  const next = nextEffectiveWorkout(canonicalState, hasStarted ? today : programmeStart);
  const summary = effectiveWeekSummary(canonicalState, today);

  return {
    programmeName: programme?.name || (templates.length ? DEFAULT_PROGRAMME_NAME : undefined),
    trainingMode: programmeTrainingMode(programme),
    currentWeek: programmeWeekForDate(canonicalState, today),
    programmeStart,
    weeklyCompletion: summary,
    next,
    week,
    completedWorkouts: new Set(canonicalState.sessions.filter((session) => session.completed && templates.some((template) => template.id === session.templateId)).map((session) => `${session.date}:${session.templateId}`)).size,
    consistency: effectiveWorkoutConsistency(canonicalState, parseLocalDate(today))
  };
}
