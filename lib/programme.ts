import { validExerciseDate } from "@/lib/exercise-schedule";
import { workoutTemplates } from "@/data/seed";
import { loadMetadataForExercise } from "@/lib/equipment-intelligence";
import { exerciseEquipmentIssue } from "@/lib/exercise-equipment";
import { createClientId } from "@/lib/client-id";
import { isPristineInitialProgression } from "@/lib/training";
import type { AppState, DayKey, EquipmentProfile, Exercise, MuscleGroup, Programme, TrainingMode, WorkoutSession, WorkoutTemplate } from "@/lib/types";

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
    trainingMode: "progressive",
    archived: false,
    version: 1,
    templates
  };
}

export function activeProgramme(state: ProgrammeState): Programme | undefined {
  const programmes = Array.isArray(state.programmes) ? state.programmes : [];
  return programmes.find((programme) => programme.id === state.activeProgrammeId && !programme.archived);
}

export function programmeTrainingMode(programme?: Pick<Programme, "trainingMode">): TrainingMode {
  return programme?.trainingMode === "manual" ? "manual" : "progressive";
}

export function activeProgrammeTemplates(state: ProgrammeState): WorkoutTemplate[] {
  const programmes = Array.isArray(state.programmes) ? state.programmes : [];
  return activeProgramme(state)?.templates || (!programmes.length && Array.isArray(state.templates) ? state.templates : []);
}

export function allProgrammeTemplates(programmes: Programme[] | undefined): WorkoutTemplate[] {
  return (Array.isArray(programmes) ? programmes : []).flatMap((programme) => programme.templates);
}

export function programmeIdentityErrors(programmes: Programme[]): string[] {
  const errors: string[] = [];
  const duplicates = (values: string[]) => Array.from(new Set(values.filter((value, index) => values.indexOf(value) !== index)));
  duplicates(programmes.map((programme) => programme.id)).forEach((id) => errors.push(`Duplicate programme ID: ${id}.`));
  duplicates(programmes.flatMap((programme) => programme.templates.map((template) => template.id))).forEach((id) => errors.push(`Duplicate workout template ID: ${id}.`));
  duplicates(programmes.flatMap((programme) => programme.templates.flatMap((template) => template.exercises.map((exercise) => exercise.id)))).forEach((id) => errors.push(`Duplicate exercise ID: ${id}.`));
  return errors;
}

type ProgrammeEntityKind = "programme" | "template" | "exercise";

export function createUniqueProgrammeEntityId(
  programmes: Programme[],
  kind: ProgrammeEntityKind,
  draftDays: WorkoutDayDraft[] = [],
  generate: () => string = createClientId
): string {
  const existing = new Set(kind === "programme"
    ? programmes.map((programme) => programme.id)
    : kind === "template"
      ? [...programmes.flatMap((programme) => programme.templates.map((template) => template.id)), ...draftDays.map((day) => day.id)]
      : [...programmes.flatMap((programme) => programme.templates.flatMap((template) => template.exercises.map((exercise) => exercise.id))), ...draftDays.flatMap((day) => day.exercises.map((exercise) => exercise.id))]);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const id = `${kind}-${generate()}`;
    if (!existing.has(id)) return id;
  }
  throw new Error(`Could not generate a unique ${kind} ID.`);
}

export type ProgrammeSwitchBlockReason = "missing-programme" | "archived-programme" | "workout-in-progress";

export function programmeSwitchBlockReason(state: AppState, programmeId: string, today: string): ProgrammeSwitchBlockReason | undefined {
  const target = state.programmes.find((programme) => programme.id === programmeId);
  if (!target) return "missing-programme";
  if (target.archived) return "archived-programme";
  const current = activeProgramme(state);
  if (!current || current.id === target.id) return undefined;
  const currentTemplateIds = new Set(current.templates.map((template) => template.id));
  const inProgress = state.sessions.some((session) => session.date === today && currentTemplateIds.has(session.templateId) && session.results.length > 0 && !session.completed);
  return inProgress ? "workout-in-progress" : undefined;
}

export function switchActiveProgramme(state: AppState, programmeId: string, today: string): AppState {
  return programmeSwitchBlockReason(state, programmeId, today) ? state : state.activeProgrammeId === programmeId ? state : { ...state, activeProgrammeId: programmeId };
}

export type ProgrammeArchiveBlockReason = "missing-programme" | "active-programme" | "already-archived";

export function programmeArchiveBlockReason(state: AppState, programmeId: string): ProgrammeArchiveBlockReason | undefined {
  const programme = state.programmes.find((item) => item.id === programmeId);
  if (!programme) return "missing-programme";
  if (programme.id === state.activeProgrammeId) return "active-programme";
  return programme.archived ? "already-archived" : undefined;
}

export function archiveProgramme(state: AppState, programmeId: string): AppState {
  if (programmeArchiveBlockReason(state, programmeId)) return state;
  return {
    ...state,
    programmes: state.programmes.map((programme) => programme.id === programmeId ? { ...programme, archived: true } : programme)
  };
}

export function restoreProgramme(state: AppState, programmeId: string): AppState {
  const programme = state.programmes.find((item) => item.id === programmeId);
  if (!programme?.archived) return state;
  return {
    ...state,
    programmes: state.programmes.map((item) => item.id === programmeId ? { ...item, archived: false } : item)
  };
}

export function effectiveWorkoutDayEquipmentProfileId(
  template: Pick<WorkoutTemplate, "equipmentProfileId">,
  programme?: Pick<Programme, "equipmentProfileId">
): string | undefined {
  return template.equipmentProfileId || programme?.equipmentProfileId;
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
    durationLabel: programme.endDate && programme.periodPolicy === "authored" ? `Until ${formatProgrammeDate(programme.endDate)}` : programme.durationWeeks ? `${programme.durationWeeks} week${programme.durationWeeks === 1 ? "" : "s"}` : undefined
  };
}

export function programmeEndDate(programme: Pick<Programme, "startDate" | "durationWeeks" | "periodPolicy" | "endDate"> | undefined, legacyTargetDate: string): string {
  if (programme?.periodPolicy === "authored" && programme.startDate && programme.endDate && validDate(programme.endDate) && programme.endDate >= programme.startDate) return programme.endDate;
  const start = Date.parse(`${programme?.startDate || "2026-05-24"}T12:00:00Z`);
  const weeks = programme?.durationWeeks;
  if (!Number.isFinite(start) || !weeks || !Number.isSafeInteger(weeks) || weeks <= 0) return legacyTargetDate;
  const end = new Date(start + (weeks * 7 - 1) * 86400000);
  if (!Number.isFinite(end.getTime())) return legacyTargetDate;
  const authoredEnd = end.toISOString().slice(0, 10);
  return programme?.periodPolicy === "authored" && programme.startDate ? authoredEnd : authoredEnd < legacyTargetDate ? authoredEnd : legacyTargetDate;
}

export function validateNewProgrammePeriod(draft: ProgrammeDraft): ProgrammeValidationErrors {
  const start = Date.parse(`${draft.startDate}T12:00:00Z`);
  const validStart = /^\d{4}-\d{2}-\d{2}$/.test(draft.startDate) && Number.isFinite(start) && new Date(start).toISOString().slice(0, 10) === draft.startDate;
  const weeks = Number(draft.durationWeeks);
  const end = new Date((validStart ? start : 0) + (weeks * 7 - 1) * 86400000);
  const validExactEnd = Boolean(draft.endDate && validDate(draft.endDate) && validStart && draft.endDate >= draft.startDate);
  const validDuration = /^\d+$/.test(draft.durationWeeks) && Number.isSafeInteger(weeks) && weeks > 0 && Number.isFinite(end.getTime());
  return {
    ...(!validStart ? { startDate: "Choose a valid programme start date." } : {}),
    ...(draft.endDate && !validExactEnd ? { endDate: "Choose a valid end date on or after the start." } : {}),
    ...(!validExactEnd && !validDuration ? { durationWeeks: "Choose a duration in whole weeks." } : {})
  };
}

export function formatProgrammeDate(date?: string): string | undefined {
  if (!date || Number.isNaN(Date.parse(`${date}T12:00:00`))) return undefined;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${date}T12:00:00`));
}

export type ProgrammeDraft = {
  name: string;
  description: string;
  startDate: string;
  durationWeeks: string;
  endDate?: string;
  equipmentProfileId: string;
  trainingMode?: TrainingMode;
};

export type ProgrammeValidationErrors = Partial<Record<keyof ProgrammeDraft, string>>;

export function programmeDraft(programme?: Programme): ProgrammeDraft {
  return {
    name: programme?.name || "",
    description: programme?.description || "",
    startDate: programme?.startDate || "",
    endDate: programme?.endDate || "",
    durationWeeks: programme?.durationWeeks === undefined ? "" : String(programme.durationWeeks),
    equipmentProfileId: programme?.equipmentProfileId || "",
    trainingMode: programmeTrainingMode(programme)
  };
}

function validDate(value: string): boolean {
  const time = Date.parse(`${value}T12:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function validateProgrammeDraft(draft: ProgrammeDraft, programmes: Programme[], equipmentProfiles: EquipmentProfile[] = [], currentProgrammeId?: string): ProgrammeValidationErrors {
  const errors: ProgrammeValidationErrors = {};
  const name = draft.name.trim();
  if (!name) errors.name = "Programme name is required.";
  else if (programmes.some((programme) => programme.id !== currentProgrammeId && programme.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) errors.name = "A programme with this name already exists.";
  if (draft.startDate && !validDate(draft.startDate)) errors.startDate = "Enter a valid start date.";
  if (draft.durationWeeks && (!/^\d+$/.test(draft.durationWeeks) || Number(draft.durationWeeks) < 1)) errors.durationWeeks = "Duration must be a positive whole number.";
  if (draft.equipmentProfileId && !equipmentProfiles.some((profile) => profile.id === draft.equipmentProfileId) && programmes.find((programme) => programme.id === currentProgrammeId)?.equipmentProfileId !== draft.equipmentProfileId) errors.equipmentProfileId = "Choose an existing equipment profile.";
  if (draft.endDate && (!validDate(draft.endDate) || !draft.startDate || draft.endDate < draft.startDate)) errors.endDate = "Choose a valid end date on or after the start.";
  if (draft.trainingMode !== undefined && draft.trainingMode !== "progressive" && draft.trainingMode !== "manual") errors.trainingMode = "Choose a valid training mode.";
  return errors;
}

function savedProgrammeMetadata(draft: ProgrammeDraft) {
  return {
    name: draft.name.trim(),
    description: draft.description.trim() || undefined,
    startDate: draft.startDate || undefined,
    endDate: draft.endDate || undefined,
    durationWeeks: draft.durationWeeks ? Number(draft.durationWeeks) : undefined,
    equipmentProfileId: draft.equipmentProfileId || undefined,
    trainingMode: (draft.trainingMode === "manual" ? "manual" : "progressive") as TrainingMode
  };
}

export function createProgramme(state: AppState, draft: ProgrammeDraft, id: string, now: string, templates: WorkoutTemplate[] = []): AppState {
  const programme: Programme = { id, ...savedProgrammeMetadata(draft), ...(!Object.keys(validateNewProgrammePeriod(draft)).length ? { periodPolicy: "authored" as const } : {}), createdAt: now, updatedAt: now, version: 1, archived: false, templates };
  if (programmeIdentityErrors([...state.programmes, programme]).length) return state;
  return { ...state, programmes: [...state.programmes, programme], activeProgrammeId: state.programmes.length === 0 ? programme.id : state.activeProgrammeId };
}

export function updateProgramme(state: AppState, programmeId: string, draft: ProgrammeDraft, now: string, templates?: WorkoutTemplate[]): AppState {
  const existing = state.programmes.find((programme) => programme.id === programmeId);
  if (!existing || programmeIdentityErrors(state.programmes).length) return state;
  const candidate = { ...existing, ...savedProgrammeMetadata(draft), ...(draft.endDate && draft.endDate !== existing.endDate ? { periodPolicy: "authored" as const } : {}), ...(templates ? { templates } : {}), updatedAt: now };
  if (programmeIdentityErrors([...state.programmes.filter((programme) => programme.id !== programmeId), candidate]).length) return state;
  return {
    ...state,
    programmes: state.programmes.map((programme) => programme.id === programmeId ? candidate : programme)
  };
}

export type WorkoutDayExerciseDraft = Exercise & { source?: Exercise };
export type WorkoutDayDraft = Omit<WorkoutTemplate, "exercises"> & { exercises: WorkoutDayExerciseDraft[]; isExisting: boolean };
export type WorkoutDayValidationErrors = { days?: string; byId: Record<string, string> };
export const orderedWeekdays: DayKey[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

const weekdayLabels: Record<DayKey, string> = { monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday", friday: "Friday", saturday: "Saturday", sunday: "Sunday" };

export function workoutDayDrafts(programme?: Programme): WorkoutDayDraft[] {
  return (programme?.templates || []).map((template) => ({ ...template, exercises: template.exercises.map((exercise) => ({ ...exercise, source: exercise })), isExisting: true })).sort((a, b) => orderedWeekdays.indexOf(a.day) - orderedWeekdays.indexOf(b.day));
}

export function presetWeekdays(days: 3 | 4 | 5 | 6): DayKey[] {
  return ({ 3: ["monday", "wednesday", "friday"], 4: ["monday", "tuesday", "thursday", "friday"], 5: ["monday", "tuesday", "thursday", "friday", "saturday"], 6: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] } as Record<number, DayKey[]>)[days];
}

export function createWorkoutDayDraft(day: DayKey, id: string, defaultEquipmentProfileId?: string): WorkoutDayDraft {
  return { id, day, title: `${weekdayLabels[day]} Workout`, focus: "", optional: false, equipmentProfileId: defaultEquipmentProfileId || undefined, exercises: [], isExisting: false };
}

export function orderedWorkoutDays(days: WorkoutDayDraft[]): WorkoutDayDraft[] {
  return [...days].sort((a, b) => orderedWeekdays.indexOf(a.day) - orderedWeekdays.indexOf(b.day));
}

export function validateWorkoutDayDrafts(days: WorkoutDayDraft[]): WorkoutDayValidationErrors {
  const byId: Record<string, string> = {};
  if (!days.length) return { days: "Add at least one training day.", byId };
  const assigned = new Set<DayKey>();
  days.forEach((day) => {
    if (!day.title.trim()) byId[day.id] = "Workout title is required.";
    else if (assigned.has(day.day)) byId[day.id] = "Only one workout is allowed on each weekday.";
    assigned.add(day.day);
  });
  return { byId };
}

export function workoutDayRemovalReason(day: WorkoutDayDraft, sessions: WorkoutSession[]): string | undefined {
  if (!day.isExisting) return undefined;
  if (day.exercises.length) return "This workout day contains exercises and cannot be removed yet.";
  if (sessions.some((session) => session.templateId === day.id)) return "This workout day has recorded history and cannot be removed yet.";
  return undefined;
}

export type ExerciseDraft = {
  prescriptionKind?: "duration";
  targetDurationMinutes?: string;
  effectiveFromDate?: string;
  effectiveUntilDate?: string;
  loadKind?: Exercise["loadKind"];
  incrementVerified?: boolean;
  loadBasis?: NonNullable<Exercise["loadMetadata"]>["loadBasis"];
  id: string;
  isExisting: boolean;
  name: string;
  muscleGroup: "" | MuscleGroup;
  targetSets: string;
  targetReps: string;
  targetRir?: string;
  durationMinutes?: string;
  met?: string;
  restSeconds: string;
  targetWeightKg: string;
  maximumWeightKg: string;
  progressionMode: "" | "load" | "none";
  loadIncrementKg: string;
  progressionKind: "double-progression" | "reps-first" | "cardio";
  equipmentProfileId: string;
  optional: boolean;
  note: string;
  source?: Exercise;
};
export type ExerciseValidationErrors = Partial<Record<Exclude<keyof ExerciseDraft, "id" | "isExisting" | "source">, string>>;

function exerciseUsesLoadProgression(exercise?: Exercise): boolean {
  if (!exercise) return false;
  return exercise.loadProgression ?? (exercise.type !== "cardio" && exercise.muscleGroup !== "recovery" && exercise.targetWeightKg > 0 && (exercise.progressionRule.incrementKg > 0 || exercise.id.endsWith("-pump")));
}

function draftHasUnchangedLegacyProgression(draft: ExerciseDraft): boolean {
  const source = draft.source;
  if (!source || !exerciseUsesLoadProgression(source)) return false;
  const sourceIncrement = source.progressionRule.incrementKg || 0;
  const draftIncrement = draft.loadIncrementKg === "" ? 0 : Number(draft.loadIncrementKg);
  return draft.progressionMode === "load" && draft.progressionKind === source.progressionRule.kind && draftIncrement === sourceIncrement && sourceIncrement <= 0;
}

function zeroRestAllowed(draft: ExerciseDraft): boolean {
  const source = draft.source;
  const durationStylePrescription = /\b(min|mins|minute|minutes|sec|secs|second|seconds)\b/i.test(draft.targetReps);
  return draft.progressionMode === "none" || draft.muscleGroup === "cardio" || draft.muscleGroup === "recovery" || source?.type === "cardio" || Boolean(source?.durationMinutes) || durationStylePrescription;
}

export function legacyExerciseValidationWarnings(draft: ExerciseDraft): string[] {
  return draftHasUnchangedLegacyProgression(draft) ? ["This exercise uses an older progression setup. It will continue unchanged unless you edit its progression settings."] : [];
}

export function exerciseDraft(exercise?: WorkoutDayExerciseDraft, id = `exercise-${createClientId()}`): ExerciseDraft {
  return {
    id: exercise?.id || id,
    isExisting: Boolean(exercise),
    prescriptionKind: exercise?.prescriptionKind,
    targetDurationMinutes: exercise?.targetDurationMinutes === undefined ? "" : String(exercise.targetDurationMinutes),
    effectiveFromDate: exercise?.effectiveFromDate || "",
    effectiveUntilDate: exercise?.effectiveUntilDate || "",
    incrementVerified: exercise?.loadMetadata?.incrementVerified,
    loadKind: exercise?.loadKind,
    loadBasis: exercise?.loadMetadata?.loadBasis,
    name: exercise?.name || "",
    muscleGroup: exercise?.muscleGroup || "",
    targetSets: exercise ? String(exercise.targetSets) : "",
    targetReps: exercise?.targetReps || "",
    targetRir: String(exercise?.targetRir ?? 2),
    durationMinutes: String(exercise?.durationMinutes ?? 0),
    met: String(exercise?.met ?? 0),
    restSeconds: exercise ? String(exercise.restSeconds) : "",
    targetWeightKg: exercise && !exercise.calibrationRequired ? String(exercise.targetWeightKg) : "",
    maximumWeightKg: exercise?.maximumWeightKg === undefined ? "" : String(exercise.maximumWeightKg),
    progressionMode: exercise ? (exerciseUsesLoadProgression(exercise) ? "load" : "none") : "",
    loadIncrementKg: exercise?.progressionRule.incrementKg ? String(exercise.progressionRule.incrementKg) : "",
    progressionKind: exercise?.progressionRule.kind || "reps-first",
    equipmentProfileId: exercise?.equipmentProfileId || "",
    optional: Boolean(exercise?.note.includes("Optional")),
    note: exercise?.note || "",
    source: exercise?.source || exercise
  };
}

function positiveWhole(value: string) { return /^\d+$/.test(value) && Number(value) > 0; }
function nonNegative(value: string) { return value === "" || (!Number.isNaN(Number(value)) && Number(value) >= 0); }
function positiveNumber(value: string) { return Number.isFinite(Number(value)) && Number(value) > 0; }

function equipmentLoadLimits(profile: EquipmentProfile): number[] {
  const constraints = profile.constraints || {};
  const limits: number[] = [];
  if (profile.availableEquipment.includes("dumbbells") && constraints.maxDumbbellWeightKg !== undefined) {
    const quantity = constraints.dumbbellQuantity || (constraints.dumbbellPairAvailable === false ? 1 : 2);
    limits.push(constraints.maxCombinedDumbbellLoadKg ?? constraints.maxDumbbellWeightKg * quantity);
  }
  if (profile.availableEquipment.includes("barbell") && constraints.maxBarbellLoadKg !== undefined) limits.push(constraints.maxBarbellLoadKg);
  if (profile.availableEquipment.includes("weight-plates") && constraints.totalPlateWeightKg !== undefined) limits.push(constraints.totalPlateWeightKg);
  return limits.filter((limit) => Number.isFinite(limit) && limit >= 0);
}

/** Applies a profile ceiling only when it has one unambiguous configured loading limit. */
export function applicableEquipmentLoadLimit(profile?: EquipmentProfile, perDumbbell = false): number | undefined {
  if (!profile) return undefined;
  if (perDumbbell && profile.availableEquipment.includes("dumbbells")) {
    const constraints = profile.constraints || {};
    const quantity = constraints.dumbbellQuantity || (constraints.dumbbellPairAvailable === false ? 1 : 2);
    const limits = [constraints.maxDumbbellWeightKg, constraints.maxCombinedDumbbellLoadKg === undefined ? undefined : constraints.maxCombinedDumbbellLoadKg / quantity].filter((value): value is number => value !== undefined && Number.isFinite(value) && value >= 0);
    return limits.length ? Math.min(...limits) : undefined;
  }
  const limits = Array.from(new Set(equipmentLoadLimits(profile)));
  return limits.length === 1 ? limits[0] : undefined;
}

export function validateExerciseDraft(draft: ExerciseDraft, equipmentProfiles: EquipmentProfile[] = []): ExerciseValidationErrors {
  const errors: ExerciseValidationErrors = {};
  if (draft.loadKind && Number(draft.targetWeightKg) > 0) errors.targetWeightKg = "This movement has no quantified external load.";
  if (draft.loadBasis && draft.source && loadMetadataForExercise(draft.source)?.equipmentType && loadMetadataForExercise(draft.source)?.equipmentType !== "plate-loaded-machine") errors.loadBasis = "A plate/sled basis applies only to a plate-loaded machine.";
  if (!draft.name.trim()) errors.name = "Exercise name is required.";
  const timed = draft.prescriptionKind === "duration";
  if (timed && (!positiveNumber(draft.targetDurationMinutes || "") || (draft.source?.type !== "cardio" && draft.muscleGroup !== "cardio"))) errors.targetDurationMinutes = "Enter a positive duration in minutes for cardio.";
  if (timed && (Number(draft.targetWeightKg) > 0 || draft.progressionMode === "load")) errors.targetWeightKg = "Timed cardio has no external-load target or weight progression.";
  if (draft.effectiveFromDate && !validExerciseDate(draft.effectiveFromDate)) errors.effectiveFromDate = "Choose a valid first workout date.";
  if (draft.effectiveUntilDate && (!validExerciseDate(draft.effectiveUntilDate) || (draft.effectiveFromDate && draft.effectiveUntilDate < draft.effectiveFromDate))) errors.effectiveUntilDate = "Choose a valid last workout date on or after the first workout date.";
  if (!timed && !positiveWhole(draft.targetSets)) errors.targetSets = "Sets must be a positive whole number.";
  if (!timed && !draft.targetReps.trim()) errors.targetReps = "Reps are required.";
  for (const [key, label] of [["targetRir", "Target RIR"], ["durationMinutes", "Duration"], ["met", "MET estimate"]] as const) {
    const value = draft[key];
    if (value !== undefined && (!value.trim() || !Number.isFinite(Number(value)) || Number(value) < 0)) errors[key] = `${label} must be a finite number, zero or greater.`;
  }
  if (draft.restSeconds && !positiveWhole(draft.restSeconds) && !(draft.restSeconds === "0" && zeroRestAllowed(draft))) errors.restSeconds = "Rest time must be a positive whole number.";
  if (!nonNegative(draft.targetWeightKg)) errors.targetWeightKg = "Target weight must be zero or greater.";
  if (draft.maximumWeightKg && (!Number.isFinite(Number(draft.maximumWeightKg)) || Number(draft.maximumWeightKg) <= 0)) errors.maximumWeightKg = "Maximum weight must be greater than zero.";
  if (!errors.maximumWeightKg && draft.maximumWeightKg && draft.targetWeightKg && Number(draft.maximumWeightKg) < Number(draft.targetWeightKg)) errors.maximumWeightKg = "Maximum weight cannot be below target weight.";
  if (draft.equipmentProfileId && !equipmentProfiles.some((profile) => profile.id === draft.equipmentProfileId)) errors.equipmentProfileId = "Choose an existing equipment profile.";
  const automaticallyNonProgressing = Boolean(draft.loadKind) || draft.muscleGroup === "cardio" || draft.muscleGroup === "recovery";
  if (!draft.progressionMode && !automaticallyNonProgressing) errors.progressionMode = "Choose how this exercise handles automatic load changes.";
  if (draft.progressionMode === "load" && !positiveNumber(draft.loadIncrementKg) && !draftHasUnchangedLegacyProgression(draft)) errors.loadIncrementKg = "Load progression needs a positive load increment.";
  if (draft.progressionMode === "none" && draft.loadIncrementKg && !nonNegative(draft.loadIncrementKg)) errors.loadIncrementKg = "Load increment must be zero or greater.";
  const profile = equipmentProfiles.find((item) => item.id === draft.equipmentProfileId);
  if (profile && draft.source?.catalogueId) {
    const issue = exerciseEquipmentIssue(draft.source, profile);
    if (issue) errors.equipmentProfileId = issue;
  }
  // New linked catalogue instances use known per-implement units; legacy profiles keep their compatibility ceiling.
  const profileLimit = applicableEquipmentLoadLimit(profile, Boolean(draft.source?.catalogueId && draft.source.loadMetadata?.displayedLoad === "per-dumbbell"));
  if (profileLimit !== undefined && draft.targetWeightKg && Number(draft.targetWeightKg) > profileLimit) errors.targetWeightKg = `Target weight exceeds the ${profile!.name} limit of ${profileLimit} kg.`;
  if (draft.targetWeightKg && draft.source?.catalogueId && draft.source.loadMetadata?.displayedLoad === "per-dumbbell" && profile?.constraints.availableLoadsKg?.length && !profile.constraints.availableLoadsKg.includes(Number(draft.targetWeightKg))) errors.targetWeightKg = `Choose a reachable per-dumbbell load in ${profile.name}: ${profile.constraints.availableLoadsKg.join(", ")} kg.`;
  if (profileLimit !== undefined && draft.maximumWeightKg && Number(draft.maximumWeightKg) > profileLimit) errors.maximumWeightKg = `Maximum load exceeds the ${profile!.name} limit of ${profileLimit} kg.`;
  return errors;
}

export function exerciseFromDraft(draft: ExerciseDraft): Exercise {
  const existing = draft.source;
  if (existing) {
    const previousDraft = exerciseDraft(existing);
    const unchangedPrescription = (Object.keys(previousDraft) as (keyof ExerciseDraft)[])
      .filter((key) => key !== "note" && key !== "source" && key !== "effectiveUntilDate")
      .every((key) => draft[key] === previousDraft[key]);
    // Notes and retirement dates do not recalibrate existing prescriptions.
    if (unchangedPrescription) {
      const { effectiveUntilDate: _previousEnd, ...prescription } = existing;
      return {
        ...prescription,
        note: draft.note.trim(),
        ...(draft.effectiveUntilDate ? { effectiveUntilDate: draft.effectiveUntilDate } : {})
      };
    }
  }
  const targetWeightKg = draft.targetWeightKg === "" ? 0 : Number(draft.targetWeightKg);
  const timed = draft.prescriptionKind === "duration";
  const loadProgression = !timed && !draft.loadKind && draft.progressionMode === "load";
  const loadMetadata = existing?.loadMetadata || draft.loadBasis || draft.incrementVerified !== undefined ? {
    ...existing?.loadMetadata,
    ...(draft.loadBasis ? { loadBasis: draft.loadBasis, equipmentType: "plate-loaded-machine" as const, displayedLoad: "total" as const } : {}),
    ...(draft.incrementVerified !== undefined ? { incrementVerified: draft.incrementVerified } : {}),
    ...(draft.incrementVerified === true ? { smallestIncrementKg: Number(draft.loadIncrementKg), incrementMode: "whole-load" as const, symmetricLoadingPoints: 1 } : {}),
    ...(draft.incrementVerified !== true && draft.loadBasis === "including-sled" && existing?.loadMetadata?.loadBasis !== "including-sled" ? { incrementVerified: false } : {})
  } : undefined;
  return { ...(draft.prescriptionKind ? { prescriptionKind: draft.prescriptionKind, targetDurationMinutes: Number(draft.targetDurationMinutes) } : {}), ...(draft.effectiveFromDate ? { effectiveFromDate: draft.effectiveFromDate } : {}), ...(draft.effectiveUntilDate ? { effectiveUntilDate: draft.effectiveUntilDate } : {}), id: draft.id, historyIdentity: existing?.historyIdentity || (!draft.isExisting ? "instance" : undefined), loadKind: draft.loadKind, calibrationRequired: existing?.calibrationRequired ? draft.targetWeightKg.trim() === "" : undefined, referenceWeightKg: existing?.referenceWeightKg, requiredEquipment: existing?.requiredEquipment, catalogueId: existing?.catalogueId, name: draft.name.trim(), muscleGroup: draft.muscleGroup || "core", type: existing?.type || (draft.muscleGroup === "cardio" ? "cardio" : draft.muscleGroup === "core" || !draft.muscleGroup ? "core" : "isolation"), targetWeightKg, maximumWeightKg: draft.maximumWeightKg ? Number(draft.maximumWeightKg) : undefined, equipmentProfileId: draft.equipmentProfileId || undefined, loadMetadata, targetSets: timed ? 1 : Number(draft.targetSets), targetReps: timed ? "" : draft.targetReps.trim(), targetRir: draft.targetRir === undefined ? existing?.targetRir ?? 2 : Number(draft.targetRir), restSeconds: draft.restSeconds ? Number(draft.restSeconds) : 60, durationMinutes: draft.durationMinutes === undefined ? existing?.durationMinutes ?? 0 : Number(draft.durationMinutes), met: draft.met === undefined ? existing?.met ?? 0 : Number(draft.met), note: draft.note.trim(), alternatives: existing?.alternatives || [], loadProgression, progressionRule: { kind: draft.progressionKind, incrementKg: loadProgression ? Number(draft.loadIncrementKg) : 0, aggressiveIncrementKg: existing?.progressionRule.aggressiveIncrementKg, topRepTarget: existing?.progressionRule.topRepTarget } };
}

export function exerciseRemovalReason(exercise: ExerciseDraft, state: Pick<AppState, "sessions" | "progression"> & Partial<Pick<AppState, "deloadDates">>): string | undefined {
  if (!exercise.isExisting) return undefined;
  if (state.sessions.some((session) => session.results.some((result) => result.exerciseId === exercise.id || result.legacyExerciseId === exercise.id))) return "This exercise has recorded history and cannot be removed yet.";
  const seededDeloadDate = [...(state.deloadDates || [])].sort().at(-1);
  if (state.progression[exercise.id] !== undefined && (!exercise.source || !isPristineInitialProgression(exercise.source, state.progression[exercise.id], seededDeloadDate))) return "This exercise has progression data and cannot be removed yet.";
  return undefined;
}

export function validateProgrammeExercises(days: WorkoutDayDraft[]): Record<string, string> {
  const errors: Record<string, string> = {};
  const ids = new Set<string>();
  days.forEach((day) => {
    if (!day.exercises.length) errors[day.id] = "Add at least one exercise to this workout day.";
    day.exercises.forEach((exercise) => { if (ids.has(exercise.id)) errors[day.id] = "Exercise IDs must be unique within a programme."; ids.add(exercise.id); });
  });
  return errors;
}

export type WizardValidation = { errors: string[]; warnings: string[] };
export function programmeWizardHasChanges(initial: { draft: ProgrammeDraft; days: WorkoutDayDraft[] }, current: { draft: ProgrammeDraft; days: WorkoutDayDraft[] }): boolean {
  return JSON.stringify(initial) !== JSON.stringify(current);
}
export function validateProgrammeWizard(state: AppState, draft: ProgrammeDraft, days: WorkoutDayDraft[], programme?: Programme, candidateProgrammeId = programme?.id): WizardValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  programmeIdentityErrors(state.programmes).forEach((error) => errors.push(`Programme identity: ${error}`));
  const details = validateProgrammeDraft(draft, state.programmes, state.equipmentProfiles || [], programme?.id);
  Object.values(details).forEach((error) => { if (error) errors.push(`Programme: ${error}`); });
  const dayValidation = validateWorkoutDayDrafts(days);
  if (dayValidation.days) errors.push(`Workout days: ${dayValidation.days}`);
  Object.entries(dayValidation.byId).forEach(([id, error]) => errors.push(`Workout day ${days.find((day) => day.id === id)?.title || id}: ${error}`));
  const exerciseValidation = validateProgrammeExercises(days);
  Object.entries(exerciseValidation).forEach(([id, error]) => errors.push(`Workout day ${days.find((day) => day.id === id)?.title || id}: ${error}`));
  const allExerciseIds = new Set<string>();
  days.forEach((day) => day.exercises.forEach((exercise) => {
    if (allExerciseIds.has(exercise.id)) errors.push(`Exercise ${exercise.name}: duplicate exercise ID.`);
    allExerciseIds.add(exercise.id);
    const environmentId = effectiveWorkoutDayEquipmentProfileId(day, { equipmentProfileId: draft.equipmentProfileId || undefined });
    const environment = state.equipmentProfiles?.find((profile) => profile.id === environmentId);
    const exerciseForm = { ...exerciseDraft(exercise), ...(environment ? { equipmentProfileId: environment.id } : {}) };
    const previous = programme?.templates.flatMap((template) => template.exercises).find((item) => item.id === exercise.id);
    const validation = validateExerciseDraft(exerciseForm, state.equipmentProfiles || []);
    const recordedSessions = state.sessions.filter((session) => session.templateId === day.id && (session.completed || session.results.length > 0));
    if (!previous && recordedSessions.some((session) => !exercise.effectiveFromDate || session.date >= exercise.effectiveFromDate)) errors.push(`Exercise ${exercise.name}: choose a first workout date after existing recorded sessions.`);
    if (previous && previous.effectiveFromDate !== exercise.effectiveFromDate && recordedSessions.length) errors.push(`Exercise ${exercise.name}: the first workout date cannot change after workouts have been recorded.`);
    if (previous && previous.effectiveUntilDate !== exercise.effectiveUntilDate && recordedSessions.some(({ date }) => {
      if (previous.effectiveFromDate && date < previous.effectiveFromDate) return false;
      const includedBefore = !previous.effectiveUntilDate || date <= previous.effectiveUntilDate;
      const includedAfter = !exercise.effectiveUntilDate || date <= exercise.effectiveUntilDate;
      return includedBefore !== includedAfter;
    })) errors.push(`Exercise ${exercise.name}: the last workout date cannot change which recorded workouts include this exercise.`);
    if (previous && state.sessions.some((session) => session.results.some((result) => result.exerciseId === previous.id || result.legacyExerciseId === previous.id))) {
      const oldBasis = loadMetadataForExercise(previous)?.loadBasis || "external-plates";
      const newBasis = loadMetadataForExercise(exercise)?.loadBasis || "external-plates";
      if (previous.loadKind !== exercise.loadKind || oldBasis !== newBasis) errors.push(`Exercise ${exercise.name}: create a new exercise instance to change load type or basis; recorded history is preserved.`);
    }
    // Existing incompatibilities are visible warnings, never a reason to rewrite/delete historical exercises.
    if (previous && previous.equipmentProfileId === exercise.equipmentProfileId) {
      for (const key of ["equipmentProfileId", "targetWeightKg", "maximumWeightKg"] as const) {
        const unchanged = key === "equipmentProfileId" || previous[key] === exercise[key];
        if (unchanged && validation[key]) { warnings.push(`Exercise ${exercise.name}: ${validation[key]}`); delete validation[key]; }
      }
    }
    Object.values(validation).forEach((error) => { if (error) errors.push(`Exercise ${exercise.name}: ${error}`); });
    const issue = environmentId && !environment ? "Equipment environment is missing. Choose an available environment." : exerciseEquipmentIssue(exercise, environment);
    if (issue) (previous || !exercise.catalogueId ? warnings : errors).push(`Exercise ${exercise.name}: ${issue}`);
    legacyExerciseValidationWarnings(exerciseForm).forEach((warning) => warnings.push(`Exercise ${exercise.name}: ${warning}`));
  }));
  if (candidateProgrammeId) {
    const timestamp = programme?.updatedAt || "validation";
    const candidate: Programme = {
      id: candidateProgrammeId,
      ...savedProgrammeMetadata(draft),
      createdAt: programme?.createdAt || timestamp,
      updatedAt: timestamp,
      archived: programme?.archived || false,
      version: programme?.version || 1,
      templates: days.map(({ isExisting: _isExisting, exercises, ...template }) => ({ ...template, exercises: exercises.map(({ source: _source, ...exercise }) => exercise) }))
    };
    programmeIdentityErrors([...state.programmes.filter((item) => item.id !== programme?.id), candidate]).forEach((error) => errors.push(`Programme identity: ${error}`));
  }
  if (programme) {
    programme.templates.forEach((template) => {
      if (days.some((day) => day.id === template.id)) return;
      const reason = workoutDayRemovalReason({ ...template, isExisting: true }, state.sessions);
      if (reason) errors.push(`Workout day ${template.title}: ${reason}`);
    });
    const draftExercises = new Set(days.flatMap((day) => day.exercises.map((exercise) => exercise.id)));
    programme.templates.flatMap((template) => template.exercises).forEach((exercise) => {
      if (draftExercises.has(exercise.id)) return;
      const reason = exerciseRemovalReason(exerciseDraft(exercise), state);
      if (reason) errors.push(`Exercise ${exercise.name}: ${reason}`);
    });
  }
  return { errors, warnings: Array.from(new Set(warnings)) };
}

export function saveProgrammeWizard(state: AppState, draft: ProgrammeDraft, days: WorkoutDayDraft[], mode: "create" | "edit", programme: Programme | undefined, programmeId: string, now: string): AppState {
  if (validateProgrammeWizard(state, draft, days, programme, programmeId).errors.length) return state;
  const templates = orderedWorkoutDays(days).map(({ isExisting: _isExisting, exercises, ...template }) => ({ ...template, exercises: exercises.map(({ source: _source, ...exercise }) => exercise) }));
  const saved = mode === "create" ? createProgramme(state, draft, programmeId, now, templates) : programme ? updateProgramme(state, programme.id, draft, now, templates) : state;
  return saved;
}
