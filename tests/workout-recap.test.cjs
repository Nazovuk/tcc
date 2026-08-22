const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const { deriveWorkoutRecap } = require("../lib/workout-recap.ts");
const { workoutTemplates } = require("../data/seed.ts");

const source = workoutTemplates.flatMap((template) => template.exercises);
const loaded = { ...source.find((exercise) => exercise.targetWeightKg > 0 && exercise.type !== "cardio" && exercise.muscleGroup !== "recovery"), id: "recap-loaded", name: "Recap Press" };
const nonLoad = { ...source.find((exercise) => exercise.type === "cardio" || exercise.muscleGroup === "recovery"), id: "recap-mobility", name: "Recap Mobility", targetWeightKg: 0 };
const template = { ...workoutTemplates[0], id: "recap-template", title: "Recap Session", exercises: [loaded, nonLoad] };

function result(overrides = {}) {
  return {
    exerciseId: loaded.id,
    exerciseName: loaded.name,
    status: "done",
    completedAt: "2026-08-22T12:00:00.000Z",
    targetWeightKg: 70,
    attemptedWeightKg: 70,
    completedWeightKg: 70,
    nextWeightKg: 75,
    calories: 100,
    progressionReason: "progress_success_threshold",
    ...overrides
  };
}

function session(results) {
  return {
    id: "recap-session",
    templateId: template.id,
    date: "2026-08-22",
    readiness: { sleep: "good", energy: "normal", jointPain: false },
    completed: true,
    results
  };
}

{
  const recap = deriveWorkoutRecap(template, session([
    result(),
    result({ exerciseId: nonLoad.id, exerciseName: nonLoad.name, status: "done", targetWeightKg: 0, attemptedWeightKg: 0, completedWeightKg: 0, nextWeightKg: 0 })
  ]), "kg");
  assert.equal(recap.summary, "2 Done · 0 Fail", "all Done recap reports truthful Done and Fail counts without the old completed-items wording");
  assert.match(recap.rows[0].detail, /^70 kg · Done$/);
  assert.equal(recap.rows[1].detail, "Done", "non-load work has status-only evidence");
  assert.doesNotMatch(recap.rows[1].detail, /kg/);
}

{
  const recap = deriveWorkoutRecap(template, session([
    result({ status: "failed", attemptedWeightKg: 72.5, targetWeightKg: 72.5, completedWeightKg: 70, nextWeightKg: 70, progressionReason: "reduce_repeated_failures" }),
    result({ exerciseId: nonLoad.id, exerciseName: nonLoad.name, status: "failed", targetWeightKg: 0, attemptedWeightKg: 0, completedWeightKg: 0, nextWeightKg: 0 })
  ]), "kg");
  assert.equal(recap.summary, "0 Done · 2 Fail");
  assert.match(recap.rows[0].detail, /^Attempted 72.5 kg · completed 70 kg · Fail$/);
  assert.equal(recap.rows[0].nextTarget, "70 kg");
  assert.equal(recap.rows[0].nextTargetReason, "target reduced");
  assert.equal(recap.rows[1].detail, "Fail", "non-load failures remain failures without fabricated weight");
  assert.doesNotMatch(recap.summary, /items completed/);
}

{
  const recap = deriveWorkoutRecap(template, session([result({ status: "failed", attemptedWeightKg: 80, targetWeightKg: 80, completedWeightKg: 80, nextWeightKg: 80, progressionReason: "repeat_failed_target" })]), "kg");
  assert.equal(recap.rows[0].detail, "Attempted 80 kg · Fail", "matching attempted and performed loads do not imply success");
  assert.equal(recap.rows[0].nextTargetReason, "retry");
}

{
  const recap = deriveWorkoutRecap(template, session([result()]), "lb");
  assert.equal(recap.rows[0].detail, "154.3 lb · Done", "load rows use the selected lb unit");
  assert.equal(recap.rows[0].nextTarget, "165.3 lb", "next target uses the selected lb unit");
  assert.match(recap.workingVolume || "", / lb$/, "working volume uses the selected lb unit");
}

{
  const manual = deriveWorkoutRecap(template, session([result({ nextWeightKg: 77.5, progressionReason: "manual_mode" })]), "kg", "manual");
  assert.equal(manual.rows[0].nextTargetReason, "manual target", "manual mode never claims automatic progression");
  const deload = deriveWorkoutRecap(template, session([result({ nextWeightKg: 60, progressionReason: "deload_exercise_failures" })]), "kg");
  assert.equal(deload.rows[0].nextTargetReason, "deload");
}

{
  const historical = deriveWorkoutRecap(template, session([result({ exerciseId: "archived-exercise", exerciseName: "Archived Press" })]), "kg");
  assert.equal(historical.rows[0].exerciseName, "Archived Press", "unresolved historical results use their stored label without name-based remapping");
  const before = JSON.stringify(template);
  deriveWorkoutRecap(template, session([result({ status: "failed" })]), "lb");
  assert.equal(JSON.stringify(template), before, "recap derivation does not mutate template state");
}

console.log("workout recap tests passed");
