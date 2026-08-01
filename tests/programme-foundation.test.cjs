const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const { defaultAICoachState } = require("../lib/ai-coach.ts");
const { hydrateCloudState, prepareCloudImport } = require("../lib/cloud-sync.ts");
const { createDefaultProgramme, activeProgrammeTemplates, DEFAULT_PROGRAMME_ID } = require("../lib/programme.ts");
const { migratePackage2State } = require("../lib/state-migration.ts");
const { initialProgressionState } = require("../lib/training.ts");
const { defaultMetrics, defaultSettings, workoutTemplates } = require("../data/seed.ts");

const progression = Object.fromEntries(
  workoutTemplates.flatMap((template) => template.exercises).map((exercise) => [exercise.id, initialProgressionState(exercise)])
);

const legacyState = {
  schemaVersion: 4,
  templates: workoutTemplates,
  sessions: [{
    id: "legacy-session",
    templateId: "upper-strength",
    date: "2026-07-27",
    readiness: { sleep: "average", energy: "normal", jointPain: false },
    completed: true,
    results: []
  }],
  metrics: defaultMetrics,
  settings: defaultSettings,
  exerciseNotes: { "bench-press": "legacy note" },
  deloadDates: ["2026-07-20"],
  progression,
  aiCoach: defaultAICoachState,
  equipmentProfiles: [{ id: "home", name: "Home", active: true, availableEquipment: ["dumbbells"], constraints: {}, createdAt: "2026-07-01T00:00:00.000Z", updatedAt: "2026-07-01T00:00:00.000Z" }]
};

const migrated = migratePackage2State(legacyState);
assert.equal(migrated.schemaVersion, 7, "canonical body check-in migration advances the local schema");
assert.equal(migrated.programmes.length, 1, "legacy templates become exactly one programme");
assert.equal(migrated.activeProgrammeId, DEFAULT_PROGRAMME_ID, "migration selects the generated programme");
assert.equal(migrated.programmes[0].name, "Transformation Command Center", "migration supplies the existing programme name");
assert.equal(migrated.programmes[0].version, 1, "migration starts the programme version at one");
assert.equal(migrated.programmes[0].archived, false, "migration creates an active programme");
assert.equal(migrated.programmes[0].templates.length, workoutTemplates.length, "templates survive migration without rebuilding their structure");
assert.equal(migrated.programmes[0].templates[0].id, workoutTemplates[0].id, "template IDs survive migration");
assert.equal(migrated.programmes[0].templates[0].exercises[0].id, workoutTemplates[0].exercises[0].id, "exercise IDs survive migration");
assert.equal(migrated.programmes[0].templates[0].exercises[0].loadProgression, true, "legacy loaded exercises receive an explicit progression setting");
assert.equal(migrated.programmes[0].templates.find((template) => template.id === "saturday-optional").exercises.find((exercise) => exercise.id === "chin-tuck").loadProgression, false, "legacy mobility remains non-progressing");
assert.equal(migrated.templates, undefined, "legacy top-level templates are removed after migration");
assert.deepEqual(migrated.sessions, legacyState.sessions, "workout history survives migration");
assert.deepEqual(migrated.progression, legacyState.progression, "progression survives migration");
assert.deepEqual(migrated.equipmentProfiles, legacyState.equipmentProfiles, "equipment profiles survive migration");
assert.deepEqual(migrated.aiCoach.preferences, legacyState.aiCoach.preferences, "AI Coach preferences survive migration");
assert.deepEqual(migrated.aiCoach.reports, legacyState.aiCoach.reports, "AI Coach reports survive migration");

const preserved = migratePackage2State({ ...legacyState, programmes: [createDefaultProgramme([{ ...workoutTemplates[0], title: "Preserved template" }])], activeProgrammeId: DEFAULT_PROGRAMME_ID });
assert.equal(preserved.programmes[0].templates[0].title, "Preserved template", "existing canonical programmes are never rebuilt from the seed");
assert.equal(activeProgrammeTemplates(preserved)[0].title, "Preserved template", "compatibility accessor resolves the active programme only");

const dayScoped = migratePackage2State({ ...legacyState, programmes: [createDefaultProgramme([{ ...workoutTemplates[0], equipmentProfileId: "home" }])], activeProgrammeId: DEFAULT_PROGRAMME_ID });
assert.equal(dayScoped.programmes[0].templates[0].equipmentProfileId, "home", "day-level equipment environments survive migration");

const fresh = migratePackage2State({ programmes: [], activeProgrammeId: undefined });
assert.deepEqual(fresh.programmes, [], "new installations preserve a genuine zero-programme state");
assert.equal(fresh.activeProgrammeId, undefined, "new installations do not select a fabricated programme");

const cloudState = { ...legacyState, programmes: migrated.programmes, activeProgrammeId: migrated.activeProgrammeId };
delete cloudState.templates;
const prepared = prepareCloudImport(cloudState, "00000000-0000-4000-a000-000000000001", "Europe/London");
assert.deepEqual(prepared.cloudState.state_payload.programmes, migrated.programmes, "cloud state serializes canonical programmes");
assert.equal(prepared.cloudState.state_payload.activeProgrammeId, DEFAULT_PROGRAMME_ID, "cloud state serializes the active programme reference");
assert.equal(Object.hasOwn(prepared.cloudState.state_payload, "templates"), false, "cloud state no longer publishes legacy top-level templates");
const hydrated = hydrateCloudState(cloudState, { state: prepared.cloudState, sessions: prepared.sessions, results: prepared.results, measurements: prepared.measurements, tombstones: prepared.tombstones });
assert.equal(hydrated.activeProgrammeId, DEFAULT_PROGRAMME_ID, "cloud hydration restores the active programme reference");
assert.deepEqual(hydrated.programmes, migrated.programmes, "cloud hydration restores canonical programme ownership");
assert.equal(hydrated.templates, undefined, "cloud hydration does not retain a legacy top-level template owner");

console.log("programme foundation tests passed");
