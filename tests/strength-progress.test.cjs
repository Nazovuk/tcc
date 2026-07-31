require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const { workoutTemplates } = require("../data/seed.ts");
const { activeProgrammeExercises, buildStrengthDashboardData, strengthHistoryForExercise, strengthStatusForExercise } = require("../lib/strength-progress.ts");
const { initialProgressionState } = require("../lib/training.ts");

const bench = workoutTemplates.flatMap((template) => template.exercises).find((exercise) => exercise.id === "bench-press");

function result({ date, status, attempted, completed, next }) {
  return {
    exerciseId: "bench-press",
    exerciseName: "Bench Press",
    status,
    completedAt: `${date}T12:00:00.000Z`,
    targetWeightKg: attempted,
    attemptedWeightKg: attempted,
    completedWeightKg: completed,
    nextWeightKg: next,
    calories: 1
  };
}

const sessions = [
  { id: "one", templateId: "upper-strength", date: "2026-06-01", readiness: {}, completed: true, results: [result({ date: "2026-06-01", status: "done", attempted: 70, completed: 70, next: 70 })] },
  { id: "two", templateId: "upper-strength", date: "2026-06-08", readiness: {}, completed: true, results: [result({ date: "2026-06-08", status: "failed", attempted: 72.5, completed: 70, next: 70 })] },
  { id: "duplicate", templateId: "upper-strength", date: "2026-06-08", readiness: {}, completed: true, results: [result({ date: "2026-06-08", status: "done", attempted: 70, completed: 70, next: 72.5 })] },
  { id: "three", templateId: "upper-strength", date: "2026-07-01", readiness: {}, completed: true, results: [result({ date: "2026-07-01", status: "done", attempted: 72.5, completed: 72.5, next: 72.5 })] }
];

{
  const history = strengthHistoryForExercise(sessions, workoutTemplates, "bench-press");
  assert.equal(history.length, 3, "duplicate same-day exercise history is ignored");
  assert.equal(history[1].isSuccessful, true, "the successful canonical result wins a duplicate date");

  const dashboard = buildStrengthDashboardData(sessions, workoutTemplates, "bench-press");
  assert.equal(dashboard.currentWorkingLoadKg, 72.5, "current strength comes from the latest successful completed load");
  assert.equal(dashboard.startingWorkingLoadKg, 70);
  assert.equal(dashboard.highestSuccessfulLoadKg, 72.5);
  assert.equal(dashboard.totalImprovementKg, 2.5);
  assert.equal(dashboard.totalImprovementPercent, 4);
  assert.equal(dashboard.successfulHistory.length, 3, "the chart only receives successful working loads");
  assert.equal(dashboard.totalDone, 3);
  assert.equal(dashboard.totalFail, 0, "superseded duplicate failures do not inflate performance");
  assert.equal(dashboard.successRate, 100);
}

{
  const duplicate = { ...bench, id: "bench-press", name: "Bench Press" };
  const legacyName = { ...bench, id: "", name: "  Hammer   Curl " };
  const legacyDuplicate = { ...bench, id: "", name: "hammer curl" };
  const dumbbellRdl = { ...bench, id: "db-rdl", name: "Dumbbell Romanian Deadlift" };
  const rdl = { ...bench, id: "rdl", name: "Romanian Deadlift" };
  const exercises = activeProgrammeExercises([
    { id: "one", day: "monday", title: "One", focus: "", exercises: [duplicate, legacyName, dumbbellRdl] },
    { id: "two", day: "tuesday", title: "Two", focus: "", exercises: [{ ...duplicate }, legacyDuplicate, rdl] }
  ]);
  assert.deepEqual(exercises.map((exercise) => exercise.name), ["Bench Press", "Dumbbell Romanian Deadlift", "  Hammer   Curl ", "Romanian Deadlift"], "IDs and normalized-name fallbacks deduplicate before alphabetical selector ordering without merging variants");
  assert.equal(exercises.filter((exercise) => exercise.id === "bench-press").length, 1);
}

{
  const loaded = { ...bench, id: "leg-press", name: "Leg Press", targetWeightKg: 300, progressionRule: { incrementKg: 5 } };
  const manuallyHeld = { ...bench, id: "manual-bench", name: "Manual Bench Press", targetWeightKg: 70, loadProgression: false, progressionRule: { incrementKg: 0 } };
  const mobility = { ...bench, id: "hip-switch", name: "90/90 Hip Switch", targetWeightKg: 0, type: "core", progressionRule: { incrementKg: 0 } };
  const posture = { ...bench, id: "chin-tuck", name: "Chin Tuck", targetWeightKg: 0, type: "core", progressionRule: { incrementKg: 0 } };
  const cardio = { ...bench, id: "walk", name: "Optional Light Walk", targetWeightKg: 0, type: "cardio", progressionRule: { incrementKg: 0 } };
  const eligible = activeProgrammeExercises([{ id: "one", day: "monday", title: "One", focus: "", exercises: [mobility, posture, cardio, loaded, manuallyHeld] }]);
  assert.deepEqual(eligible.map((exercise) => exercise.id), ["leg-press", "manual-bench"], "completed external loads remain visible in Strength even when their automatic progression is intentionally off");
}

{
  const distinctHistory = buildStrengthDashboardData([
    sessions[0],
    sessions[1],
    sessions[3]
  ], workoutTemplates, "bench-press");
  assert.equal(distinctHistory.successfulHistory.length, 2, "failed attempted loads are excluded from the chart");
  assert.equal(distinctHistory.successfulHistory[1].completedWeightKg, 72.5);
  assert.equal(distinctHistory.totalFail, 1);
  assert.equal(distinctHistory.successRate, 67);
}

{
  const empty = buildStrengthDashboardData([], workoutTemplates, "bench-press");
  assert.equal(empty.history.length, 0, "empty history remains an honest empty state");
  assert.equal(empty.currentWorkingLoadKg, undefined);
  assert.equal(empty.successRate, undefined);
}

{
  const progress = initialProgressionState(bench);
  assert.equal(strengthStatusForExercise(bench, { ...progress, nextSessionPlan: "increase" }, "2026-07-30"), "Progressing");
  assert.equal(strengthStatusForExercise(bench, { ...progress, nextSessionPlan: "retry" }, "2026-07-30"), "Recovery");
  assert.equal(strengthStatusForExercise(bench, { ...progress, deloadUntilDate: "2026-08-01" }, "2026-07-30"), "Deload");
}

console.log("strength progress tests passed");
