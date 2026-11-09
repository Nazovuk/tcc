import { canonicalBodyCheckIns } from "@/lib/body-checkins";
import { compactProgressionUndoMetadata } from "@/lib/app-state-persistence";
import { activeProgramme } from "@/lib/programme";
import type { AppState } from "@/lib/types";
import { validExerciseDate } from "@/lib/exercise-schedule";

export const BACKUP_SCHEMA_VERSION = 7;

export type BackupPreview = {
  sourceSchemaVersion?: number;
  normalizedSchemaVersion?: number;
  programmes: number;
  activeProgrammeName?: string;
  templates: number;
  exercises: number;
  completedSessions: number;
  bodyCheckIns: number;
  equipmentProfiles: number;
  hasProfile: boolean;
  hasAICoachData: boolean;
  exportedAt?: string;
};

export type BackupPreparation = { ok: true; normalized: AppState; preview: BackupPreview; warnings: string[] } | { ok: false; errors: string[]; warnings: string[] };

export function backupExportFilename(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `TCC-backup-${pad(date.getDate())}${pad(date.getMonth() + 1)}${pad(date.getFullYear() % 100)}.json`;
}

function isRecord(value: unknown): value is Record<string, unknown> { return Boolean(value) && typeof value === "object" && !Array.isArray(value); }
function isArrayOrMissing(value: unknown): boolean { return value === undefined || Array.isArray(value); }

function validateCandidate(value: Record<string, unknown>): string[] {
  const errors: string[] = [];
  const recognisable = "programmes" in value || "templates" in value || "sessions" in value || "bodyMeasurements" in value || "metrics" in value;
  if (!recognisable) errors.push("This JSON does not look like a TCC backup.");
  if (typeof value.schemaVersion === "number" && value.schemaVersion > BACKUP_SCHEMA_VERSION) errors.push("This backup was created by a newer TCC version and cannot be safely restored here.");
  (["programmes", "templates", "sessions", "metrics", "bodyMeasurements", "equipmentProfiles", "deloadDates", "tombstones"] as const).forEach((key) => { if (!isArrayOrMissing(value[key])) errors.push(`Backup field '${key}' has an unsupported structure.`); });
  (["progression", "exerciseNotes"] as const).forEach((key) => { if (value[key] !== undefined && !isRecord(value[key])) errors.push(`Backup field '${key}' has an unsupported structure.`); });
  if (Array.isArray(value.programmes) && value.programmes.some((programme) => !isRecord(programme) || !Array.isArray(programme.templates) || typeof programme.id !== "string" || typeof programme.name !== "string")) errors.push("Programme data is incomplete and cannot be safely restored.");
  if (Array.isArray(value.programmes)) for (const programme of value.programmes) {
    if (!isRecord(programme) || !Array.isArray(programme.templates)) continue;
    for (const template of programme.templates) {
      if (!isRecord(template) || !Array.isArray(template.exercises)) continue;
      for (const exercise of template.exercises) {
        if (!isRecord(exercise)) continue;
        if (exercise.effectiveFromDate !== undefined && (typeof exercise.effectiveFromDate !== "string" || !validExerciseDate(exercise.effectiveFromDate))) errors.push("An exercise has an invalid first workout date.");
        if (exercise.effectiveUntilDate !== undefined && (typeof exercise.effectiveUntilDate !== "string" || !validExerciseDate(exercise.effectiveUntilDate) || (typeof exercise.effectiveFromDate === "string" && exercise.effectiveUntilDate < exercise.effectiveFromDate))) errors.push("An exercise has an invalid last workout date.");
        if (exercise.prescriptionKind !== undefined && (exercise.prescriptionKind !== "duration" || exercise.type !== "cardio" || typeof exercise.targetDurationMinutes !== "number" || !Number.isFinite(exercise.targetDurationMinutes) || exercise.targetDurationMinutes <= 0 || exercise.targetWeightKg !== 0 || exercise.loadProgression !== false)) errors.push("A timed exercise has an invalid duration or load prescription.");
      }
    }
  }
  if (Array.isArray(value.templates) && value.templates.some((template) => !isRecord(template) || !Array.isArray(template.exercises) || typeof template.id !== "string")) errors.push("Legacy workout-template data is incomplete and cannot be safely restored.");
  return errors;
}

function candidateWarnings(value: Record<string, unknown>): string[] {
  const warnings: string[] = [];
  if (Array.isArray(value.templates)) warnings.push("Legacy workout templates will be migrated into a programme.");
  if (Array.isArray(value.metrics)) warnings.push("Legacy body measurements will be migrated into canonical check-ins.");
  if (Array.isArray(value.bodyMeasurements) && value.bodyMeasurements.some((entry) => !isRecord(entry))) warnings.push("Malformed optional body-measurement entries were ignored.");
  if (Array.isArray(value.metrics) && value.metrics.some((entry) => !isRecord(entry))) warnings.push("Malformed optional legacy measurements were ignored.");
  if (Object.hasOwn(value, "workoutReschedules") && !Array.isArray(value.workoutReschedules)) warnings.push("Malformed optional workout reschedules were ignored.");
  if (Array.isArray(value.workoutReschedules) && value.workoutReschedules.some((entry) => !isRecord(entry))) warnings.push("Malformed optional workout reschedules were ignored.");
  if ((Array.isArray(value.bodyMeasurements) && value.bodyMeasurements.some((entry) => isRecord(entry) && (entry.photoFront || entry.photoSide || entry.photoBack))) || (Array.isArray(value.metrics) && value.metrics.some((entry) => isRecord(entry) && (entry.photoFront || entry.photoSide || entry.photoBack)))) warnings.push("Local photo files may not be available on this device; photo metadata is retained when present.");
  return warnings;
}

function sanitiseOptionalFields(value: Record<string, unknown>, warnings: string[]): Record<string, unknown> {
  const sanitized = { ...value };
  (["userProfile", "initialAssessment", "aiCoach", "backup", "settings"] as const).forEach((key) => {
    if (sanitized[key] !== undefined && !isRecord(sanitized[key])) {
      delete sanitized[key];
      warnings.push(`Malformed optional ${key} data was ignored.`);
    }
  });
  if (Array.isArray(sanitized.equipmentProfiles)) {
    const profiles = sanitized.equipmentProfiles.filter((profile) => isRecord(profile) && typeof profile.id === "string" && typeof profile.name === "string");
    if (profiles.length !== sanitized.equipmentProfiles.length) warnings.push("Malformed optional equipment profiles were ignored.");
    sanitized.equipmentProfiles = profiles;
  }
  return sanitized;
}

/** Parse, validate, then normalize through the caller's single canonical state pipeline. */
export function prepareBackupRestore(text: string, normalize: (value: Partial<AppState>) => AppState): BackupPreparation {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return { ok: false, errors: ["Paste valid JSON before restoring."], warnings: [] }; }
  if (!isRecord(parsed)) return { ok: false, errors: ["This JSON does not contain a TCC backup object."], warnings: [] };
  const errors = validateCandidate(parsed);
  const warnings = candidateWarnings(parsed);
  if (errors.length) return { ok: false, errors, warnings };
  try {
    const normalized = normalize(sanitiseOptionalFields(parsed, warnings) as Partial<AppState>);
    const programme = activeProgramme(normalized);
    if (!programme) warnings.push("No active programme is present in this backup.");
    const checkIns = canonicalBodyCheckIns(normalized);
    return {
      ok: true,
      normalized,
      warnings,
      preview: {
        sourceSchemaVersion: typeof parsed.schemaVersion === "number" ? parsed.schemaVersion : undefined,
        normalizedSchemaVersion: normalized.schemaVersion,
        programmes: normalized.programmes.length,
        activeProgrammeName: programme?.name,
        templates: normalized.programmes.reduce((total, item) => total + item.templates.length, 0),
        exercises: normalized.programmes.reduce((total, item) => total + item.templates.reduce((sum, template) => sum + template.exercises.length, 0), 0),
        completedSessions: normalized.sessions.filter((session) => session.completed).length,
        bodyCheckIns: checkIns.length,
        equipmentProfiles: normalized.equipmentProfiles?.length || 0,
        hasProfile: Boolean(normalized.userProfile),
        hasAICoachData: Boolean(normalized.aiCoach.reports.length || normalized.aiCoach.preferences.enabled),
        exportedAt: typeof normalized.backup?.lastExportAt === "string" ? normalized.backup.lastExportAt : normalized.lastBackupAt
      }
    };
  } catch {
    return { ok: false, errors: ["This backup could not be normalized safely."], warnings };
  }
}

/** New exports intentionally omit legacy top-level templates and metrics. */
export function canonicalBackupExport(state: AppState, exportedAt: string): Omit<AppState, "metrics" | "templates"> {
  const compacted = compactProgressionUndoMetadata(state);
  const { metrics: _legacyMetrics, templates: _legacyTemplates, ...canonical } = compacted;
  return { ...canonical, schemaVersion: BACKUP_SCHEMA_VERSION, bodyMeasurements: canonicalBodyCheckIns(state), lastBackupAt: exportedAt, backup: { ...state.backup, lastExportAt: exportedAt, lastMeaningfulChangeAt: state.backup?.lastMeaningfulChangeAt || exportedAt } };
}
