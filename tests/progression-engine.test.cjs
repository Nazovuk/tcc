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
  initialProgressionState,
  isAutomaticDeloadActive,
  normalizeProgressionState,
  progressionStatusText,
  startAutomaticDeload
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
  const rows = runSequence(bench, ["failed", "failed"]);
  assert.strictEqual(rows[0].progress.currentTargetWeightKg, 70);
  assert.strictEqual(rows[1].progress.currentTargetWeightKg, 67.5);
  assert.strictEqual(rows[1].progress.lastConfirmedLoadKg, 70);
  assert.strictEqual(rows[1].progress.consecutiveFailCount, 0);
}

{
  const progress = training.initialProgressionState(bench);
  assert.strictEqual(progress.equipmentType, "barbell");
  assert.ok(progress.availableLoadsKg.includes(72.5));
  assert.match(training.progressionStatusText(bench, progress), /increase after 2 successful sessions/);
}

{
  const legPress = templates
    .find((template) => template.id === "lower-strength")
    .exercises.find((exercise) => exercise.id === "leg-press");
  const progress = training.initialProgressionState(legPress);
  assert.strictEqual(progress.equipmentType, "plate-loaded-machine");
  assert.ok(progress.availableLoadsKg.includes(155));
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

console.log("progression-engine tests passed");
