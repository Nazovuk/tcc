import { AppState, BackupState } from "@/lib/types";
import { bodyCheckIns } from "@/lib/body-checkins";

export const BACKUP_REMINDER_DAYS = 10;

export function hasMeaningfulUserData(state: Pick<AppState, "sessions" | "metrics" | "bodyMeasurements" | "exerciseNotes">): boolean {
  return state.sessions.some((session) => session.results.length > 0) || bodyCheckIns(state).length > 0 || Object.keys(state.exerciseNotes).length > 0;
}

export function backupReminderDue(state: AppState, now = new Date()): boolean {
  if (!hasMeaningfulUserData(state)) return false;
  const backup = state.backup;
  if (backup?.reminderSnoozedUntil && new Date(backup.reminderSnoozedUntil).getTime() > now.getTime()) return false;
  const exportedAt = backup?.lastExportAt || state.lastBackupAt;
  if (!exportedAt) return true;
  const changedAt = backup?.lastMeaningfulChangeAt;
  if (!changedAt || new Date(changedAt).getTime() <= new Date(exportedAt).getTime()) return false;
  return now.getTime() - new Date(exportedAt).getTime() >= BACKUP_REMINDER_DAYS * 24 * 60 * 60 * 1000;
}

export function recordBackupExport(backup: BackupState | undefined, at: string): BackupState {
  return { ...backup, lastExportAt: at, lastMeaningfulChangeAt: backup?.lastMeaningfulChangeAt || at, reminderSnoozedUntil: undefined };
}

export function recordMeaningfulChange(backup: BackupState | undefined, at: string): BackupState {
  return { ...backup, lastMeaningfulChangeAt: at };
}

export function snoozeBackupReminder(backup: BackupState | undefined, now = new Date(), days = 1): BackupState {
  return { ...backup, reminderSnoozedUntil: new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString() };
}
