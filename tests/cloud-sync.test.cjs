require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { defaultAICoachState } = require("../lib/ai-coach.ts");
const { initialProgressionState } = require("../lib/training.ts");
const { defaultSettings, workoutTemplates } = require("../data/seed.ts");
const { hydrateCloudState, prepareCloudImport, stableCloudId, summarizeLocalData } = require("../lib/cloud-sync.ts");

const exercises = workoutTemplates.flatMap((template) => template.exercises);
const progression = Object.fromEntries(exercises.map((exercise) => [exercise.id, initialProgressionState(exercise)]));
const legPress = exercises.find((exercise) => exercise.id === "leg-press");
const fixture = {
  schemaVersion: 3,
  templates: workoutTemplates,
  sessions: [{
    id: "session-leg-press-300",
    templateId: "lower-strength",
    date: "2026-07-20",
    readiness: { sleep: "good", energy: "high", jointPain: false },
    completed: true,
    results: [{ exerciseId: "leg-press-machine", exerciseName: "Leg Press", status: "done", completedAt: "2026-07-20T12:00:00.000Z", targetWeightKg: 290, nextWeightKg: 300, calories: 45 }]
  }],
  metrics: [{ id: "metric-zero-waist", date: "2026-07-21", weightKg: 88, waistCm: 0, notes: "Zero is deliberate test data." }],
  settings: defaultSettings,
  exerciseNotes: {},
  deloadDates: [],
  progression,
  aiCoach: defaultAICoachState,
  backup: {}
};

const summary = summarizeLocalData(fixture);
assert.deepEqual(summary, { sessions: 1, exerciseResults: 1, bodyMeasurements: 1, progressPhotosKeptLocal: 0, invalidRecords: 0 }, "local summary preserves durable count categories");
assert.equal(stableCloudId("session", "same-local-id"), stableCloudId("session", "same-local-id"), "stable IDs repeat deterministically");
assert.notEqual(stableCloudId("session", "same-local-id"), stableCloudId("result", "same-local-id"), "stable IDs are namespace scoped");

const prepared = prepareCloudImport(fixture, "00000000-0000-4000-a000-000000000001", "Europe/London");
assert.equal(prepared.results[0].exercise_id, "leg-press", "legacy exercise IDs are canonicalised before upload");
assert.equal(prepared.results[0].next_weight_kg, 300, "300 kg-class Leg Press next-weight evidence survives migration preparation");
assert.equal(prepared.measurements[0].waist_cm, 0, "zero measurements remain zero rather than being treated as missing");
assert.equal(prepared.measurements[0].photo_metadata, null, "absent photo metadata remains absent");

const hydrated = hydrateCloudState(fixture, { state: prepared.cloudState, sessions: prepared.sessions, results: prepared.results, measurements: prepared.measurements });
assert.equal(hydrated.sessions[0].results[0].exerciseId, "leg-press", "cloud hydration retains canonical exercise IDs");
assert.equal(hydrated.progression["leg-press"].currentTargetWeightKg, 300, "completed cloud history wins over template default progression");
assert.equal(hydrated.metrics[0].waistCm, 0, "cloud hydration preserves zero instead of converting it to missing");
assert.equal(hydrateCloudState(hydrated, { state: prepared.cloudState, sessions: prepared.sessions, results: prepared.results, measurements: prepared.measurements }).sessions.length, 1, "repeat hydration does not duplicate sessions");

const migration = fs.readFileSync("supabase/migrations/20260729210000_phase_b_cloud_sync.sql", "utf8");
["cloud_user_state", "workout_sessions", "exercise_results", "body_measurements", "tcc_tombstones"].forEach((table) => {
  assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`), `${table} enables RLS`);
});
assert.match(migration, /unique \(user_id, client_id\)/, "session and measurement import identity is user-scoped and idempotent");
assert.match(migration, /unique \(user_id, client_result_id\)/, "result import identity is user-scoped and idempotent");
assert.match(migration, /auth\.uid\(\) = user_id/, "RLS policies enforce owner identity");
assert.doesNotMatch(migration, /Google Health|fitness\.activity|fitness\.body/i, "Phase B introduces no Google Health code");

console.log("cloud sync tests passed");
