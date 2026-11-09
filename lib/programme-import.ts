import { validExerciseDate } from "@/lib/exercise-schedule";
import { recordMeaningfulChange } from "@/lib/backup-reminders";
import { equipmentCatalogue, type AppState, type EquipmentProfile, type Exercise, type Programme } from "@/lib/types";
import { createProgramme, programmeDraft, validateNewProgrammePeriod, validateProgrammeWizard, workoutDayDrafts } from "@/lib/programme";
import { exerciseCatalogue } from "@/lib/exercise-catalogue";

export type ProgrammeImport = { ok: true; next: AppState; programme: Programme; newProfiles: number; warnings: string[] } | { ok: false; errors: string[] };
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

export function currentBackupAvailable(state: AppState): boolean {
  const exported = Date.parse(state.backup?.lastExportAt || state.lastBackupAt || "");
  const changed = Date.parse(state.backup?.lastMeaningfulChangeAt || "");
  return Number.isFinite(exported) && (!Number.isFinite(changed) || exported >= changed);
}

/** Programme-only input. Never accepts or replaces runtime, history, profile or health domains. */
export function prepareProgrammeImport(state: AppState, text: string, now: string): ProgrammeImport {
  try {
    const input: unknown = JSON.parse(text);
    if (!record(input) || input.format !== "tcc-programme-v1" || Object.keys(input).some((key) => !["format", "programme", "equipmentProfiles"].includes(key))) throw Error("Use a programme-only tcc-programme-v1 document, not a full backup.");
    const value = input.programme;
    if (!record(value) || typeof value.id !== "string" || !value.id || typeof value.name !== "string" || !Array.isArray(value.templates)) throw Error("Programme identity, name and workout days are required.");
    if (state.programmes.some((item) => item.id === value.id) || state.workoutReschedules?.some((move) => move.programmeId === value.id)) throw Error("This programme ID already exists. Nothing was overwritten.");
    const historicalExercises = new Set([...Object.keys(state.progression), ...state.sessions.flatMap((session) => session.results.flatMap((result) => [result.exerciseId, result.legacyExerciseId].filter(Boolean)))]);
    const historicalTemplates = new Set(state.sessions.map((session) => session.templateId));
    const profiles = [...(state.equipmentProfiles || [])];
    const originalCount = profiles.length;
    const profileIds = new Map<string, string>();
    if (input.equipmentProfiles !== undefined && !Array.isArray(input.equipmentProfiles)) throw Error("Equipment profiles must be a list.");
    for (const candidate of (input.equipmentProfiles || []) as unknown[]) {
      if (!record(candidate) || typeof candidate.id !== "string" || !candidate.id || typeof candidate.name !== "string" || !candidate.name.trim() || !Array.isArray(candidate.availableEquipment) || !record(candidate.constraints)) throw Error("Equipment profile is incomplete.");
      if (candidate.availableEquipment.some((id) => !equipmentCatalogue.some((tool) => tool.id === id))) throw Error("Unknown equipment item.");
      const existing = profiles.find((profile) => profile.name.trim().toLowerCase() === (candidate.name as string).trim().toLowerCase());
      if (existing) { profileIds.set(candidate.id, existing.id); continue; }
      if (profiles.some((profile) => profile.id === candidate.id)) throw Error("Equipment profile ID collision.");
      for (const key of ["dumbbellQuantity", "maxDumbbellWeightKg", "maxCombinedDumbbellLoadKg", "maxBarbellLoadKg", "totalPlateWeightKg", "smallestPlateKg", "symmetricLoadingPoints"]) if (candidate.constraints[key] !== undefined && !finite(candidate.constraints[key])) throw Error("Equipment limits must be numeric, finite and non-negative.");
      for (const constraint of Object.values(candidate.constraints)) if (typeof constraint === "number" && !finite(constraint)) throw Error("Equipment limits must be finite and non-negative.");
      const profile = { ...candidate, active: candidate.active !== false, createdAt: now, updatedAt: now } as unknown as EquipmentProfile;
      if (profile.constraints.availableLoadsKg && (!Array.isArray(profile.constraints.availableLoadsKg) || !profile.constraints.availableLoadsKg.every(finite))) throw Error("Reachable loads must be finite and non-negative.");
      profiles.push(profile); profileIds.set(profile.id, profile.id);
    }
    const resolveProfile = (id: unknown) => typeof id === "string" && id ? profileIds.get(id) || id : undefined;
    const programme = { ...value, archived: false, version: 1, createdAt: now, updatedAt: now, periodPolicy: "authored", equipmentProfileId: resolveProfile(value.equipmentProfileId), templates: value.templates.map((template: unknown) => {
      if (!record(template) || typeof template.id !== "string" || !template.id || !["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].includes(String(template.day)) || typeof template.title !== "string" || !Array.isArray(template.exercises)) throw Error("Workout day is incomplete.");
      if (historicalTemplates.has(template.id)) throw Error("Workout day ID already exists in history.");
      return { ...template, focus: typeof template.focus === "string" ? template.focus : "", equipmentProfileId: resolveProfile(template.equipmentProfileId), exercises: template.exercises.map((exercise: unknown) => {
        if (!record(exercise) || typeof exercise.id !== "string" || !exercise.id || typeof exercise.name !== "string" || !finite(exercise.targetWeightKg) || !finite(exercise.targetRir) || !finite(exercise.restSeconds) || !finite(exercise.targetSets) || !Number.isInteger(exercise.targetSets) || exercise.targetSets < 1 || typeof exercise.targetReps !== "string" || !record(exercise.progressionRule) || !finite(exercise.progressionRule.incrementKg)) throw Error("Exercise prescription is incomplete.");
        if (exercise.prescriptionKind !== undefined && exercise.prescriptionKind !== "duration") throw Error("Unknown prescription kind.");
        if (exercise.prescriptionKind === "duration" && (exercise.type !== "cardio" || !finite(exercise.targetDurationMinutes) || exercise.targetDurationMinutes <= 0 || exercise.targetWeightKg !== 0 || exercise.loadProgression !== false)) throw Error("Timed cardio requires positive minutes and no weight progression.");
        if (exercise.effectiveFromDate !== undefined && (typeof exercise.effectiveFromDate !== "string" || !validExerciseDate(exercise.effectiveFromDate))) throw Error("Invalid first workout date.");
        if (exercise.effectiveUntilDate !== undefined && (typeof exercise.effectiveUntilDate !== "string" || !validExerciseDate(exercise.effectiveUntilDate) || (typeof exercise.effectiveFromDate === "string" && exercise.effectiveUntilDate < exercise.effectiveFromDate))) throw Error("Invalid last workout date.");
        if (historicalExercises.has(exercise.id)) throw Error("Exercise ID already exists in history or progression.");
        if (!["chest", "back", "shoulders", "biceps", "triceps", "quads", "hamstrings", "glutes", "calves", "core", "cardio", "recovery"].includes(String(exercise.muscleGroup)) || !["compound", "isolation", "core", "cardio"].includes(String(exercise.type)) || !["double-progression", "reps-first", "cardio"].includes(String(exercise.progressionRule.kind))) throw Error("Unknown exercise classification.");
        if (typeof exercise.loadProgression !== "boolean" || (exercise.calibrationRequired !== undefined && typeof exercise.calibrationRequired !== "boolean")) throw Error("Use explicit boolean progression and calibration flags.");
        if (exercise.requiredEquipment && (!Array.isArray(exercise.requiredEquipment) || exercise.requiredEquipment.some((id) => !equipmentCatalogue.some((tool) => tool.id === id)))) throw Error("Unknown required equipment.");
        if (exercise.referenceWeightKg !== undefined && !finite(exercise.referenceWeightKg)) throw Error("Invalid reference load.");
        if (exercise.catalogueId && !exerciseCatalogue.some((item) => item.id === exercise.catalogueId)) throw Error("Unknown exercise catalogue reference.");
        if (exercise.loadKind && !["mobility", "bodyweight", "band"].includes(String(exercise.loadKind))) throw Error("Unknown load type.");
        if (exercise.loadKind && (exercise.targetWeightKg !== 0 || exercise.loadProgression !== false)) throw Error("Non-load prescriptions cannot contain measured kg or weight progression.");
        const metadata = exercise.loadMetadata;
        if (metadata !== undefined && !record(metadata)) throw Error("Invalid load metadata.");
        if (record(metadata)) {
          if (metadata.loadBasis && metadata.equipmentType !== "plate-loaded-machine") throw Error("A plate/sled basis requires a plate-loaded machine.");
          if (metadata.loadBasis && !["external-plates", "including-sled"].includes(String(metadata.loadBasis))) throw Error("Unknown machine load basis.");
          if (metadata.loadBasis === "including-sled" && metadata.incrementVerified !== false && metadata.incrementVerified !== true) throw Error("State whether total-load equipment steps are verified.");
          if (metadata.availableLoadsKg && (!Array.isArray(metadata.availableLoadsKg) || !metadata.availableLoadsKg.every(finite))) throw Error("Invalid reachable loads.");
          if (metadata.incrementVerified === true && !((finite(metadata.smallestIncrementKg) && metadata.smallestIncrementKg > 0) || (Array.isArray(metadata.availableLoadsKg) && metadata.availableLoadsKg.length > 0))) throw Error("Verified steps require actual equipment mechanics.");
        }
        return { ...exercise, historyIdentity: "instance", equipmentProfileId: resolveProfile(exercise.equipmentProfileId), note: typeof exercise.note === "string" ? exercise.note : "", alternatives: Array.isArray(exercise.alternatives) ? exercise.alternatives : [], durationMinutes: finite(exercise.durationMinutes) ? exercise.durationMinutes : 0, met: finite(exercise.met) ? exercise.met : 0 } as unknown as Exercise;
      }) };
    }) } as unknown as Programme;
    const withProfiles = { ...state, equipmentProfiles: profiles };
    const draft = programmeDraft(programme);
    const errors = Object.values(validateNewProgrammePeriod(draft)).filter((error): error is string => Boolean(error));
    const validation = validateProgrammeWizard(withProfiles, draft, workoutDayDrafts(programme), undefined, programme.id);
    errors.push(...validation.errors);
    if (errors.length) return { ok: false, errors };
    const next = createProgramme(withProfiles, draft, programme.id, now, programme.templates);
    return { ok: true, next: { ...next, backup: recordMeaningfulChange(state.backup, now) }, programme: next.programmes.at(-1)!, newProfiles: profiles.length - originalCount, warnings: validation.warnings };
  } catch (error) { return { ok: false, errors: [error instanceof Error ? error.message : "Invalid programme document."] }; }
}
