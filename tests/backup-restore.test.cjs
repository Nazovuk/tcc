require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { backupExportFilename, canonicalBackupExport, prepareBackupRestore } = require("../lib/backup-restore.ts");
const { migratePackage2State } = require("../lib/state-migration.ts");
const { defaultSettings, workoutTemplates } = require("../data/seed.ts");
const { defaultAICoachState } = require("../lib/ai-coach.ts");

function normalize(value) {
  const migrated = migratePackage2State(value);
  return {
    schemaVersion: 7,
    programmes: migrated.programmes || [], activeProgrammeId: migrated.activeProgrammeId, workoutReschedules: migrated.workoutReschedules || [],
    sessions: Array.isArray(migrated.sessions) ? migrated.sessions : [], metrics: [],
    bodyMeasurements: migrated.bodyMeasurements || [], tombstones: migrated.tombstones || [],
    settings: { ...defaultSettings, ...(migrated.settings || {}) }, userProfile: migrated.userProfile,
    equipmentProfiles: migrated.equipmentProfiles || [], initialAssessment: migrated.initialAssessment,
    exerciseNotes: migrated.exerciseNotes || {}, deloadDates: migrated.deloadDates || [], progression: migrated.progression || {},
    aiCoach: migrated.aiCoach || defaultAICoachState, backup: migrated.backup, lastBackupAt: migrated.lastBackupAt
  };
}

const current = normalize({ templates: workoutTemplates, sessions: [{ id: "session", templateId: "upper-strength", date: "2026-07-20", completed: true, readiness: {}, results: [] }], metrics: [], settings: defaultSettings, exerciseNotes: {}, deloadDates: [], progression: {}, aiCoach: defaultAICoachState });
assert.equal(prepareBackupRestore("{", normalize).ok, false, "malformed JSON is rejected without normalization");
assert.equal(prepareBackupRestore(JSON.stringify({ hello: "world" }), normalize).ok, false, "non-TCC JSON is rejected");
assert.equal(prepareBackupRestore(JSON.stringify({ schemaVersion: 999, sessions: [] }), normalize).ok, false, "future schemas are rejected");
assert.equal(prepareBackupRestore(JSON.stringify({ sessions: {} }), normalize).ok, false, "incomplete core collections are rejected");

const legacy = { schemaVersion: 3, templates: workoutTemplates, sessions: current.sessions, metrics: [{ id: "legacy-body", date: "2026-07-20", weightKg: 80, waistCm: 90, notes: "Legacy note", photoMetadata: { front: { viewType: "front", captureDate: "2026-07-20", checkInId: "legacy-body", userMarkedComparability: "comparable" } } }], settings: defaultSettings, exerciseNotes: {}, deloadDates: [], progression: {}, aiCoach: defaultAICoachState };
const legacyPrepared = prepareBackupRestore(JSON.stringify(legacy), normalize);
assert.equal(legacyPrepared.ok, true, "valid legacy backups are accepted");
if (legacyPrepared.ok) {
  assert.equal(legacyPrepared.normalized.programmes.length, 1, "legacy templates migrate to canonical programme ownership before preview");
  assert.equal(legacyPrepared.normalized.bodyMeasurements[0].id, "legacy-body", "legacy body IDs survive migration");
  assert.equal(legacyPrepared.preview.bodyCheckIns, 1, "preview reports normalized canonical body check-ins");
  assert.equal(legacyPrepared.preview.completedSessions, 1, "preview reports completed sessions");
  assert.ok(legacyPrepared.warnings.some((warning) => /Legacy workout templates/.test(warning)), "legacy migration is explained before restore");
}

const currentPrepared = prepareBackupRestore(JSON.stringify(current), normalize);
assert.equal(currentPrepared.ok, true, "current canonical backup is accepted");
if (currentPrepared.ok) assert.equal(currentPrepared.normalized.programmes[0].templates[0].exercises[0].id, workoutTemplates[0].exercises[0].id, "stable exercise IDs survive preview normalization");
const dayEnvironment = canonicalBackupExport({ ...current, programmes: [{ ...current.programmes[0], templates: [{ ...current.programmes[0].templates[0], equipmentProfileId: "home" }] }] }, "2026-07-31T12:00:00.000Z");
assert.equal(dayEnvironment.programmes[0].templates[0].equipmentProfileId, "home", "backup export preserves day-level equipment environments");
const optionalMalformed = prepareBackupRestore(JSON.stringify({ ...current, userProfile: "bad", equipmentProfiles: [{ id: "valid", name: "Home" }, "bad"], aiCoach: "bad" }), normalize);
assert.equal(optionalMalformed.ok, true, "malformed optional data does not block an otherwise valid backup");
if (optionalMalformed.ok) {
  assert.equal(optionalMalformed.normalized.userProfile, undefined, "malformed optional profile data is removed safely");
  assert.equal(optionalMalformed.normalized.equipmentProfiles.length, 1, "malformed optional equipment data is removed safely");
  assert.ok(optionalMalformed.warnings.some((warning) => /Malformed optional/.test(warning)), "optional-data sanitization is disclosed in preview warnings");
}
const malformedSchedule = prepareBackupRestore(JSON.stringify({ ...current, workoutReschedules: { bad: true } }), normalize);
assert.equal(malformedSchedule.ok, true, "malformed optional schedule data does not block an otherwise valid backup");
if (malformedSchedule.ok) {
  assert.deepEqual(malformedSchedule.normalized.workoutReschedules, [], "malformed schedule data is discarded safely");
  assert.ok(malformedSchedule.warnings.some((warning) => /workout reschedules/.test(warning)), "malformed schedule data is disclosed in preview warnings");
}

const exported = canonicalBackupExport({ ...current, metrics: [{ id: "legacy", date: "2026-07-01", weightKg: 1, waistCm: 1 }], templates: workoutTemplates }, "2026-07-31T12:00:00.000Z");
assert.equal("metrics" in exported, false, "new exports exclude obsolete legacy metrics");
assert.equal("templates" in exported, false, "new exports exclude obsolete top-level templates");
assert.ok(Array.isArray(exported.bodyMeasurements), "new exports contain canonical body check-ins");
assert.ok(Array.isArray(exported.workoutReschedules), "new exports contain canonical one-day reschedules");
assert.ok(Array.isArray(exported.programmes) && "activeProgrammeId" in exported && "progression" in exported && "initialAssessment" in exported && "equipmentProfiles" in exported && "aiCoach" in exported, "new exports retain canonical recovery data");

assert.equal(backupExportFilename(new Date(2026, 7, 22, 12, 0)), "TCC-backup-220826.json", "backup filename uses the expected local date format");
assert.equal(backupExportFilename(new Date(2026, 0, 5, 12, 0)), "TCC-backup-050126.json", "backup filename zero-pads day and month");
assert.equal(backupExportFilename(new Date(2027, 11, 31, 12, 0)), "TCC-backup-311227.json", "backup filename uses a two-digit year");
const localDate = new Date(2026, 7, 22, 23, 59);
const expectedLocalFilename = `TCC-backup-${String(localDate.getDate()).padStart(2, "0")}${String(localDate.getMonth() + 1).padStart(2, "0")}${String(localDate.getFullYear() % 100).padStart(2, "0")}.json`;
assert.equal(backupExportFilename(localDate), expectedLocalFilename, "backup filename follows local calendar fields rather than ISO date slicing");
assert.equal((backupExportFilename(localDate).match(/\.json/g) || []).length, 1, "backup filename has exactly one json extension");
assert.deepEqual(canonicalBackupExport(current, "2026-07-31T12:00:00.000Z"), canonicalBackupExport(current, "2026-07-31T12:00:00.000Z"), "filename changes do not alter canonical backup payload");
assert.equal(prepareBackupRestore(JSON.stringify(exported), normalize).ok, true, "date-stamped backup exports remain restorable");

const panel = fs.readFileSync("components/backup-restore-panel.tsx", "utf8");
assert.match(panel, /Validate backup/, "restore requires validation before preview");
assert.match(panel, /Preview the normalized data TCC will restore\. No local data has changed\./, "preview explicitly protects current data");
assert.match(panel, /A recovery copy of your current data will be kept/, "confirmation explains recovery protection");
assert.match(panel, /Restore Backup/, "replacement requires an explicit final confirmation");
assert.match(panel, /Undo Restore/, "result includes recovery undo");
assert.match(panel, /Use Restored Data/, "result includes acceptance");
assert.match(panel, /if \(restoring \|\| !preparation\?\.ok\) return/, "rapid repeated confirmation is guarded");
assert.doesNotMatch(panel, /setState\(/, "unconfirmed backup data never writes canonical AppState directly");

const page = fs.readFileSync("app/page.tsx", "utf8");
assert.match(page, /canonicalBackupExport\(backupState, exportedAt\)/, "current export uses canonical ownership");
assert.match(page, /backupExportFilename\(\)/, "current export uses a date-stamped filename");
assert.doesNotMatch(page, /transformation-backup\.json/, "legacy backup filename is removed");
assert.doesNotMatch(page, /function restoreBackup\(\)/, "raw parsed JSON no longer directly replaces state");
assert.match(page, /<BackupRestorePanel/, "Settings uses the guided restore panel");

console.log("backup restore tests passed");
