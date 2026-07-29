const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const { workoutTemplates } = require("../data/seed.ts");
const { canonicaliseSessions, latestCompletedResult, reconcileProgressionFromHistory } = require("../lib/history-continuity.ts");
const { initialProgressionState } = require("../lib/training.ts");

const legPress = workoutTemplates.flatMap((template) => template.exercises).find((exercise) => exercise.id === "leg-press");
const bench = workoutTemplates.flatMap((template) => template.exercises).find((exercise) => exercise.id === "bench-press");
const session = (results) => ({ id: "session", templateId: "lower-strength", date: "2026-07-01", readiness: { sleep: "average", energy: "normal", jointPain: false }, completed: true, results });

{
  const sessions = canonicaliseSessions([session([{ exerciseId: "leg-press-machine", exerciseName: "Leg Press", status: "done", completedAt: "2026-07-01T12:00:00.000Z", targetWeightKg: 300, nextWeightKg: 305, calories: 1 }])], workoutTemplates);
  assert.equal(sessions[0].results[0].exerciseId, "leg-press");
  assert.equal(sessions[0].results[0].legacyExerciseId, "leg-press-machine");
  const progression = reconcileProgressionFromHistory({}, sessions, workoutTemplates);
  assert.equal(progression["leg-press"].currentTargetWeightKg, 305);
  assert.deepEqual(canonicaliseSessions(sessions, workoutTemplates), sessions, "migration is idempotent");
}

{
  const sessions = canonicaliseSessions([
    session([{ exerciseId: "leg-press", exerciseName: "Leg Press", status: "done", completedAt: "2026-07-01T12:00:00.000Z", targetWeightKg: 300, nextWeightKg: 305, calories: 1 }]),
    { ...session([{ exerciseId: "leg-press", exerciseName: "Leg Press", status: "failed", completedAt: "2026-07-08T12:00:00.000Z", targetWeightKg: 305, nextWeightKg: 305, calories: 1 }]), id: "failed", date: "2026-07-08", completed: false }
  ], workoutTemplates);
  assert.equal(latestCompletedResult(sessions, "leg-press").nextWeightKg, 305, "failed or incomplete records do not replace the latest completed result");
  assert.equal(reconcileProgressionFromHistory({}, sessions, workoutTemplates)["leg-press"].currentTargetWeightKg, 305);
}

{
  const progression = reconcileProgressionFromHistory({}, [], workoutTemplates);
  assert.equal(progression["bench-press"].currentTargetWeightKg, bench.targetWeightKg, "no history uses programme default");
  assert.equal(progression["bench-press"].currentTargetWeightKg, initialProgressionState(bench).currentTargetWeightKg);
}

console.log("history continuity tests passed");
