const assert = require("assert");
const fs = require("fs");
const ts = require("typescript");
const vm = require("vm");

function loadSeed() {
  let code = fs.readFileSync("data/seed.ts", "utf8");
  code = code.replace(/import[^;]+;\n/, "").replace(/export const /g, "const ");
  code += "\nmodule.exports = { workoutTemplates };";
  const js = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  const sandbox = { module: { exports: {} }, exports: {} };
  vm.runInNewContext(js, sandbox);
  return sandbox.module.exports.workoutTemplates;
}

function loadTraining() {
  let code = fs.readFileSync("lib/training.ts", "utf8");
  code = code
    .replace(/import[\s\S]*?from "@\/lib\/types";\n/, "")
    .replace(/export /g, "");
  code += `
module.exports = {
  addDays,
  applyProgressionResult,
  completedWorkingWeight,
  createResult,
  initialProgressionState,
  isAutomaticDeloadActive,
  normalizeProgressionState,
  nextIncompleteExerciseIndex,
  plateauDetected,
  programDeloadReason,
  progressionStatusText,
  startAutomaticDeload,
  strengthRetentionWarnings,
  workingVolumeKg
};`;
  const js = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  const sandbox = { module: { exports: {} }, exports: {} };
  vm.runInNewContext(js, sandbox);
  return sandbox.module.exports;
}

const templates = loadSeed();
const training = loadTraining();
const monday = templates.find((template) => template.id === "upper-strength");
const saturday = templates.find((template) => template.id === "saturday-optional");
const bench = monday.exercises.find((exercise) => exercise.id === "bench-press");
const saturdayRdl = saturday.exercises.find((exercise) => exercise.id === "db-rdl-pump");
const chinTuck = saturday.exercises.find((exercise) => exercise.id === "chin-tuck");

function runSequence(exercise, statuses, startDate = "2026-07-06") {
  let progress = training.initialProgressionState(exercise);
  const history = [];
  return statuses.map((status, index) => {
    const today = training.addDays(startDate, index * 7);
    const result = training.applyProgressionResult({ exercise, progress, status, today, history });
    progress = result.progress;
    history.push({ exerciseId: exercise.id, status, completedAt: `${today}T12:00:00.000Z` });
    return { result, progress };
  });
}

{
  const rows = runSequence(bench, ["done", "done"]);
  assert.strictEqual(rows[0].progress.currentTargetWeightKg, 70);
  assert.strictEqual(rows[0].progress.consecutiveDoneCount, 1);
  assert.strictEqual(rows[1].progress.currentTargetWeightKg, 72.5);
  assert.strictEqual(rows[1].progress.lastConfirmedLoadKg, 70);
  assert.strictEqual(rows[1].progress.newlyIncreased, true);
}

{
  const rows = runSequence(bench, ["done", "done", "failed"]);
  assert.strictEqual(rows[2].progress.currentTargetWeightKg, 70);
  assert.strictEqual(rows[2].progress.lastConfirmedLoadKg, 70);
  assert.strictEqual(rows[2].progress.newlyIncreased, false);
  assert.match(rows[2].result.note, /Not completed/);
}

{
  const progress = runSequence(bench, ["done", "done"])[1].progress;
  const failed = training.applyProgressionResult({ exercise: bench, progress, status: "failed", today: "2026-07-20", history: [] });
  const result = training.createResult(bench, "failed", 88, undefined, progress.currentTargetWeightKg, progress.lastConfirmedLoadKg, failed.nextWeightKg);
  assert.strictEqual(result.attemptedWeightKg, 72.5, "Fail records the attempted target load");
  assert.strictEqual(result.completedWeightKg, 70, "Fail records the previous successful working load");
  assert.strictEqual(training.completedWorkingWeight(result), 70, "workload resolves to the completed working load");
  assert.strictEqual(training.workingVolumeKg(bench, result), 1400, "working volume uses the completed 70 kg load rather than the failed 72.5 kg attempt");
  assert.strictEqual(failed.progress.lastConfirmedLoadKg, 70, "a failed target never becomes the confirmed strength level");
}

{
  const ids = new Set([monday.exercises[0].id]);
  assert.strictEqual(training.nextIncompleteExerciseIndex(monday.exercises, ids, 0), 1, "Done advances to the next incomplete exercise");
  ids.add(monday.exercises[1].id);
  assert.strictEqual(training.nextIncompleteExerciseIndex(monday.exercises, ids, 4), 5, "manual selection advances from the manually selected card to the next incomplete exercise");
  monday.exercises.forEach((exercise) => ids.add(exercise.id));
  assert.strictEqual(training.nextIncompleteExerciseIndex(monday.exercises, ids, 0), undefined, "the final logged exercise has no next card and completes the workout");
}

{
  const rows = runSequence(bench, ["failed", "failed"]);
  assert.strictEqual(rows[0].progress.currentTargetWeightKg, 70);
  assert.strictEqual(rows[1].progress.currentTargetWeightKg, 67.5);
  assert.strictEqual(rows[1].progress.lastConfirmedLoadKg, 70);
  assert.strictEqual(rows[1].progress.consecutiveFailCount, 0);
}

{
  const progress = training.initialProgressionState(bench);
  assert.strictEqual(progress.equipmentType, "barbell");
  assert.strictEqual(progress.availableLoadsKg, undefined, "an unconfigured barbell has no inferred finite ceiling");
  assert.match(training.progressionStatusText(bench, progress), /increase after 2 successful sessions/);
}

{
  const legPress = templates
    .find((template) => template.id === "lower-strength")
    .exercises.find((exercise) => exercise.id === "leg-press");
  const progress = training.initialProgressionState(legPress);
  assert.strictEqual(progress.equipmentType, "plate-loaded-machine");
  assert.strictEqual(progress.availableLoadsKg, undefined, "Leg Press has no inferred finite machine ceiling without an authored maximum");
}

{
  const legPress = templates.find((template) => template.id === "lower-strength").exercises.find((exercise) => exercise.id === "leg-press");
  const at320 = { ...legPress, targetWeightKg: 320 };
  const rows = runSequence(at320, ["done", "done"]);
  assert.strictEqual(rows[0].progress.currentTargetWeightKg, 320, "the first Done retains a confirmed 320 kg Leg Press target");
  assert.strictEqual(rows[1].progress.currentTargetWeightKg, 325, "a qualifying 320 kg Done progresses to 325 kg without a generic machine cap");
  assert.strictEqual(rows[1].result.reason, "progress_success_threshold");
  assert.strictEqual(rows[1].progress.availableLoadsKg, undefined, "an unconfigured plate-loaded machine has no inferred finite ceiling");
}

{
  const cappedPress = { ...templates.find((template) => template.id === "lower-strength").exercises.find((exercise) => exercise.id === "leg-press"), targetWeightKg: 320, maximumWeightKg: 320 };
  const progress = { ...training.initialProgressionState(cappedPress), consecutiveDoneCount: 1 };
  const result = training.applyProgressionResult({ exercise: cappedPress, progress, status: "done", today: "2026-07-20", history: [] });
  assert.strictEqual(result.progress.currentTargetWeightKg, 320, "an authored maximum is respected");
  assert.strictEqual(result.reason, "explicit_maximum");
}

{
  const invalidCap = { ...templates.find((template) => template.id === "lower-strength").exercises.find((exercise) => exercise.id === "leg-press"), targetWeightKg: 320, maximumWeightKg: 300 };
  const progress = { ...training.initialProgressionState(invalidCap), currentTargetWeightKg: 320, lastConfirmedLoadKg: 320, consecutiveDoneCount: 1 };
  const result = training.applyProgressionResult({ exercise: invalidCap, progress, status: "done", today: "2026-07-20", history: [] });
  assert.strictEqual(result.progress.currentTargetWeightKg, 325, "an invalid maximum below the confirmed load cannot reduce a successful target");
  assert.strictEqual(result.reason, "invalid_explicit_maximum");
  assert.match(result.note, /Configured maximum is below confirmed 320 kg/, "invalid maximum configuration is surfaced with a named warning");
  const failed = training.applyProgressionResult({ exercise: invalidCap, progress: { ...progress, consecutiveDoneCount: 0, consecutiveFailCount: 1 }, status: "failed", today: "2026-07-27", history: [] });
  assert.strictEqual(failed.progress.currentTargetWeightKg, 315, "an invalid maximum cannot force repeated-failure regression below the configured increment");
}

{
  const rows = runSequence(bench, ["failed", "done", "failed", "failed"]);
  assert.strictEqual(rows[3].progress.deloadUntilDate, "2026-08-02");
  assert.strictEqual(training.isAutomaticDeloadActive(rows[3].progress, "2026-07-27"), true);
  assert.strictEqual(training.isAutomaticDeloadActive(rows[3].progress, "2026-08-03"), false);
}

{
  const progress = training.startAutomaticDeload(
    { ...training.initialProgressionState(bench), currentTargetWeightKg: 70, lastConfirmedLoadKg: 70 },
    "2026-07-06"
  );
  const during = training.applyProgressionResult({
    exercise: bench,
    progress,
    status: "done",
    today: "2026-07-08",
    history: []
  });
  assert.strictEqual(progress.deloadUntilDate, "2026-07-12");
  assert.strictEqual(during.progress.currentTargetWeightKg, 63);
  assert.strictEqual(during.progress.consecutiveDoneCount, 0);
  assert.strictEqual(during.progress.lastDeloadDate, "2026-07-06", "an already active deload is held rather than restarted by another result");
}

{
  const failed = Array.from({ length: 5 }, (_, index) => ({ exerciseId: `exercise-${index}`, status: "failed", completedAt: `2026-07-${String(10 + index).padStart(2, "0")}T12:00:00.000Z` }));
  assert.strictEqual(training.programDeloadReason(failed, {}, "2026-07-14"), "deload_program_failures", "five programme failures within 14 days trigger an active programme deload reason");
  assert.strictEqual(training.programDeloadReason([], {}, "2026-07-14"), undefined, "non-deload weeks do not reduce load");
}

{
  const metrics = [
    { date: "2026-07-01", waistCm: 90 },
    { date: "2026-07-08", waistCm: 90 },
    { date: "2026-07-15", waistCm: 91 }
  ];
  assert.strictEqual(training.plateauDetected(metrics, 90), true, "plateau detection is reachable as a dashboard signal");
}

{
  const normalProgression = {
    sessions: [{ results: [
      { exerciseId: "leg-press", exerciseName: "Leg Press", status: "done", completedAt: "2026-07-01T12:00:00.000Z", targetWeightKg: 300, nextWeightKg: 320 },
      { exerciseId: "leg-press", exerciseName: "Leg Press", status: "done", completedAt: "2026-07-08T12:00:00.000Z", targetWeightKg: 320, nextWeightKg: 325 },
      { exerciseId: "leg-press", exerciseName: "Leg Press", status: "done", completedAt: "2026-07-15T12:00:00.000Z", targetWeightKg: 325, nextWeightKg: 325 }
    ] }]
  };
  assert.strictEqual(training.strengthRetentionWarnings(normalProgression).length, 0, "normal successful progression does not trigger Strength Retention Watch");
}

{
  const genuineDecline = {
    sessions: [{ results: [
      { exerciseId: "leg-press", exerciseName: "Leg Press", status: "done", completedAt: "2026-07-01T12:00:00.000Z", targetWeightKg: 320, nextWeightKg: 320 },
      { exerciseId: "leg-press", exerciseName: "Leg Press", status: "failed", completedAt: "2026-07-08T12:00:00.000Z", targetWeightKg: 320, nextWeightKg: 320 },
      { exerciseId: "leg-press", exerciseName: "Leg Press", status: "failed", completedAt: "2026-07-15T12:00:00.000Z", targetWeightKg: 320, nextWeightKg: 315, progressionReason: "reduce_repeated_failures" }
    ] }]
  };
  assert.match(training.strengthRetentionWarnings(genuineDecline)[0], /Leg Press/, "Strength Retention Watch responds to genuine repeated-failure decline");
}

{
  const rows = runSequence(saturdayRdl, ["done", "done", "done", "done"]);
  assert.strictEqual(rows[3].progress.currentTargetWeightKg, 20);
  assert.strictEqual(rows[3].progress.tempoProgressionCount, 1);
  assert.match(rows[3].result.note, /Maximum available load retained/);
}

{
  const rows = runSequence(chinTuck, ["done", "done", "done"]);
  assert.strictEqual(rows[2].progress.currentTargetWeightKg, 0);
  assert.strictEqual(rows[2].result.note, "Completed as prescribed.");
}

{
  const nonProgressingBench = { ...bench, id: "paused-bench", loadProgression: false, progressionRule: { ...bench.progressionRule, incrementKg: 2.5 } };
  const rows = runSequence(nonProgressingBench, ["done", "done", "done"]);
  assert.strictEqual(rows[2].progress.currentTargetWeightKg, 70, "an explicitly non-progressing exercise never receives an automatic target increase");
  assert.strictEqual(rows[2].result.reason, "not_load_eligible", "the result remains auditable as intentionally non-progressing");
}

console.log("progression-engine tests passed");
