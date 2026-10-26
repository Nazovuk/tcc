const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const {
  buildExternalCoachExport,
  defaultExternalCoachExportOptions
} = require("../lib/external-coach-export.ts");
const { migratePackage2State } = require("../lib/state-migration.ts");
const { defaultSettings, workoutTemplates } = require("../data/seed.ts");
const { initialProgressionState } = require("../lib/training.ts");
const { normalizeAICoachState } = require("../lib/ai-coach.ts");

const photo = `data:image/jpeg;base64,${"x".repeat(100)}`;

function state() {
  const progression = Object.fromEntries(
    workoutTemplates.flatMap((template) =>
      template.exercises.map((exercise) => [exercise.id, initialProgressionState(exercise)])
    )
  );
  progression["bench-press"] = {
    ...progression["bench-press"],
    consecutiveDoneCount: 1,
    lastProgressionDate: "2026-07-20"
  };
  return {
    schemaVersion: 2,
    templates: workoutTemplates,
    sessions: [
      {
        id: "workout",
        templateId: "upper-strength",
        date: "2026-07-28",
        readiness: { sleep: "average", energy: "normal", jointPain: false },
        completed: true,
        results: [
          {
            exerciseId: "bench-press",
            exerciseName: "Bench Press",
            status: "done",
            completedAt: "2026-07-28T12:00:00.000Z",
            targetWeightKg: 70,
            nextWeightKg: 72.5,
            calories: 50
          }
        ]
      }
    ],
    metrics: [
      {
        id: "check-in",
        date: "2026-07-27",
        weightKg: 87.5,
        waistCm: 92.5,
        notes: "Private note",
        photoFront: photo
      }
    ],
    settings: defaultSettings,
    exerciseNotes: {},
    deloadDates: [],
    progression,
    aiCoach: normalizeAICoachState()
  };
}

{
  const exportText = buildExternalCoachExport(
    state(),
    defaultExternalCoachExportOptions,
    new Date(2026, 6, 29)
  );
  assert.match(exportText, /No AI analysis has occurred inside TCC/);
  assert.match(exportText, /Report period: 2026-07-27 to 2026-07-29/);
  assert.match(exportText, /Weekly Volume Audit/);
  assert.match(exportText, /Bench Press: attempted 70 kg, completed 70 kg, Done/);
  assert.match(exportText, /2026-07-28 \(Upper Strength\)/);
  assert.match(exportText, /Progression and deloads/);
  assert.match(exportText, /Bench Press: target 70 kg; confirmed 70 kg; Current Done streak 1; Current Fail streak 0/);
  assert.doesNotMatch(exportText, /upper-strength|bench-press|arms-delts-pump/);
  assert.doesNotMatch(exportText, /Private note/, "unselected notes must not be exported");
  assert.doesNotMatch(exportText, /data:image/, "raw photo data must never enter the text export");
}

{
  const migrated = migratePackage2State(state());
  const archivedExercise = { ...migrated.programmes[0].templates[0].exercises[0], id: "historical-press", name: "Historical Press" };
  const archivedTemplate = { ...migrated.programmes[0].templates[0], id: "historical-strength", title: "Historical Strength", exercises: [archivedExercise] };
  const archivedProgramme = {
    ...migrated.programmes[0],
    id: "archived-programme",
    name: "Archived Programme",
    archived: true,
    templates: [archivedTemplate]
  };
  const historicalState = {
    ...migrated,
    programmes: [migrated.programmes[0], archivedProgramme],
    sessions: [{
      ...migrated.sessions[0],
      id: "historical-workout",
      templateId: "historical-strength",
      results: [{ ...migrated.sessions[0].results[0], exerciseId: "historical-press", exerciseName: "Historical Press" }]
    }],
    progression: {
      "historical-press": {
        ...initialProgressionState(archivedExercise),
        lastProgressionDate: "2026-07-20",
        outcomeHistory: [{ date: "2026-07-20", status: "done", attemptedLoadKg: 70, nextLoadKg: 72.5, note: "Recorded" }]
      }
    }
  };
  const exportText = buildExternalCoachExport(
    historicalState,
    defaultExternalCoachExportOptions,
    new Date(2026, 6, 29)
  );
  assert.match(exportText, /2026-07-28 \(Historical Strength\)/);
  assert.match(exportText, /Historical Press: attempted 70 kg/);
  assert.match(exportText, /Historical Press: target 70 kg; confirmed 70 kg; Current Done streak 0; Current Fail streak 0/);
  assert.doesNotMatch(exportText, /historical-strength|historical-press/);
}

{
  const exportText = buildExternalCoachExport(
    state(),
    {
      includeBodyMeasurements: false,
      includeWorkoutHistory: false,
      includeWeeklyVolumeAudit: false,
      includeCheckInNotes: false,
      includePhotoInstructions: false
    },
    new Date(2026, 6, 29)
  );
  assert.doesNotMatch(exportText, /Check-in measurements|Training summary|Weekly Volume Audit|Progress photo attachments/);
  assert.match(exportText, /## Goal/);
}

{
  const exportText = buildExternalCoachExport(
    state(),
    {
      ...defaultExternalCoachExportOptions,
      includeCheckInNotes: true,
      includePhotoInstructions: true
    },
    new Date(2026, 6, 29)
  );
  assert.match(exportText, /Private note/);
  assert.match(exportText, /front available/);
  assert.match(exportText, /Attach selected originals separately/);
}

{
  const oldExport = {
    templates: workoutTemplates,
    sessions: state().sessions,
    metrics: state().metrics,
    settings: defaultSettings,
    exerciseNotes: { bench: "keep" },
    deloadDates: ["2026-06-01"],
    progression: state().progression,
    lastBackupAt: "2026-07-01T12:00:00.000Z"
  };
  const migrated = migratePackage2State(oldExport);
  assert.equal(migrated.schemaVersion, 7);
  assert.equal(migrated.sessions, oldExport.sessions, "workout history must be preserved");
  assert.equal(migrated.progression, oldExport.progression, "progression state must be preserved");
  assert.equal(migrated.lastBackupAt, oldExport.lastBackupAt);
  assert.equal(migrated.bodyMeasurements[0].photoFront, photo, "existing photo data must be preserved");
  assert.equal(migrated.bodyMeasurements[0].photoMetadata.front.viewType, "front");
  assert.equal(migrated.aiCoach.preferences.enabled, false);
  assert.equal(migrated.aiCoach.preferences.includeProgressPhotos, false);
  assert.equal(migrated.aiCoach.reports.length, 0);
}

console.log("External coach export and migration tests passed.");

{
  const unknown = { ...state(), ...migratePackage2State(state()) };
  unknown.sessions[0].results[0] = { ...unknown.sessions[0].results[0], status: 'failed', performedLoadKnown: false, completedWeightKg: undefined };
  const output = buildExternalCoachExport(unknown, { ...defaultExternalCoachExportOptions, includeWorkoutHistory: true }, new Date(2026, 6, 29));
  assert.match(output, /completed unknown/);
  assert.doesNotMatch(output, /completed 0 kg/);
  unknown.sessions[0].results[0] = { ...unknown.sessions[0].results[0], loadKind: 'band', targetWeightKg: 0 };
  const nonload = buildExternalCoachExport(unknown, { ...defaultExternalCoachExportOptions, includeWorkoutHistory: true }, new Date(2026, 6, 29));
  assert.match(nonload, /band, no quantified external load/);
  assert.doesNotMatch(nonload, /attempted 0 kg/);
}
