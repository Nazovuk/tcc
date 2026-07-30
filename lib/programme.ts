import { workoutTemplates } from "@/data/seed";
import type { AppState, Programme, WorkoutTemplate } from "@/lib/types";

export const DEFAULT_PROGRAMME_ID = "programme-transformation-command-center-v1";
export const DEFAULT_PROGRAMME_NAME = "Transformation Command Center";
const defaultProgrammeCreatedAt = "2026-05-24T00:00:00.000Z";

export type ProgrammeState = Partial<Pick<AppState, "programmes" | "activeProgrammeId">> & {
  /** Legacy import compatibility only. */
  templates?: WorkoutTemplate[];
};

export function createDefaultProgramme(templates: WorkoutTemplate[] = workoutTemplates): Programme {
  return {
    id: DEFAULT_PROGRAMME_ID,
    name: DEFAULT_PROGRAMME_NAME,
    createdAt: defaultProgrammeCreatedAt,
    updatedAt: defaultProgrammeCreatedAt,
    startDate: "2026-05-24",
    archived: false,
    version: 1,
    templates
  };
}

export function activeProgramme(state: ProgrammeState): Programme | undefined {
  const programmes = Array.isArray(state.programmes) ? state.programmes : [];
  const selected = programmes.find((programme) => programme.id === state.activeProgrammeId);
  return selected || programmes.find((programme) => !programme.archived) || programmes[0];
}

export function activeProgrammeTemplates(state: ProgrammeState): WorkoutTemplate[] {
  return activeProgramme(state)?.templates || (Array.isArray(state.templates) ? state.templates : []);
}

export function withActiveProgrammeTemplates(state: ProgrammeState, templates: WorkoutTemplate[]): Pick<AppState, "programmes" | "activeProgrammeId"> {
  const programme = activeProgramme(state);
  const programmes = Array.isArray(state.programmes) ? state.programmes : [];
  if (!programme) return { programmes, activeProgrammeId: state.activeProgrammeId };
  return {
    activeProgrammeId: programme.id,
    programmes: programmes.map((item) => item.id === programme.id ? { ...item, templates } : item)
  };
}

export type ProgrammeSummary = {
  workoutDays: number;
  totalExercises: number;
  startDate?: string;
  durationLabel?: string;
};

export function programmeSummary(programme: Programme): ProgrammeSummary {
  return {
    workoutDays: programme.templates.length,
    totalExercises: programme.templates.reduce((total, template) => total + template.exercises.length, 0),
    startDate: programme.startDate,
    durationLabel: programme.durationWeeks ? `${programme.durationWeeks} week${programme.durationWeeks === 1 ? "" : "s"}` : undefined
  };
}

export function formatProgrammeDate(date?: string): string | undefined {
  if (!date || Number.isNaN(Date.parse(`${date}T12:00:00`))) return undefined;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${date}T12:00:00`));
}
