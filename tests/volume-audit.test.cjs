const assert = require("assert");
const fs = require("fs");
const ts = require("typescript");
const vm = require("vm");

function transpile(source) {
  return ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
}

function loadSeed() {
  let code = fs.readFileSync("data/seed.ts", "utf8");
  code = code.replace(/import[^;]+;\n/, "").replace(/export const /g, "const ");
  code += "\nmodule.exports = { workoutTemplates };";
  const sandbox = { module: { exports: {} } };
  sandbox.exports = sandbox.module.exports;
  vm.runInNewContext(transpile(code), sandbox);
  return sandbox.module.exports.workoutTemplates;
}

function loadTraining() {
  let code = fs.readFileSync("lib/training.ts", "utf8");
  code = code.replace(/import[\s\S]*?from "@\/lib\/types";\n/, "").replace(/export /g, "");
  code += `
module.exports = {
  exerciseContributions,
  localWeekBounds,
  volumeAudit
};`;
  const sandbox = { module: { exports: {} } };
  sandbox.exports = sandbox.module.exports;
  vm.runInNewContext(transpile(code), sandbox);
  return sandbox.module.exports;
}

const templates = loadSeed();
const training = loadTraining();
const monday = templates.find((template) => template.id === "upper-strength");
const thursday = templates.find((template) => template.id === "lower-strength");
const saturday = templates.find((template) => template.id === "saturday-optional");
const today = new Date(2026, 6, 29);

function result(exercise, status = "done") {
  return {
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    status,
    completedAt: "2026-07-27T12:00:00.000Z",
    targetWeightKg: exercise.targetWeightKg,
    nextWeightKg: exercise.targetWeightKg,
    calories: 0
  };
}

function session(id, date, exercises, statuses = {}) {
  return {
    id,
    templateId: "test",
    date,
    readiness: { sleep: "good", energy: "normal", jointPain: false },
    completed: exercises.every((exercise) => statuses[exercise.id] !== "missing"),
    results: exercises
      .filter((exercise) => statuses[exercise.id] !== "missing")
      .map((exercise) => result(exercise, statuses[exercise.id] || "done"))
  };
}

function auditByGroup(state, group) {
  return training.volumeAudit(state, today).find((item) => item.group === group);
}

{
  const audit = training.volumeAudit({ templates, sessions: [] }, today);
  assert.strictEqual(audit.find((item) => item.group === "chest").effectiveSets, 0);
  assert.strictEqual(audit.find((item) => item.group === "chest").status, "Insufficient completed data");
}

{
  const state = { templates, sessions: [session("mon", "2026-07-27", monday.exercises)] };
  const chest = auditByGroup(state, "chest");
  const triceps = auditByGroup(state, "triceps");
  assert.strictEqual(chest.completedDirectSets, 6);
  assert.strictEqual(chest.effectiveSets, 6.5);
  assert.strictEqual(chest.weeklyFrequency, 1);
  assert.strictEqual(triceps.completedIndirectSets, 2.6);
}

{
  const state = {
    templates,
    sessions: [session("partial", "2026-07-27", monday.exercises, { "lat-pulldown": "missing", "bench-press": "failed" })]
  };
  const chest = auditByGroup(state, "chest");
  const back = auditByGroup(state, "back");
  assert.strictEqual(chest.completedDirectSets, 2);
  assert.strictEqual(back.completedDirectSets, 3);
  assert.strictEqual(chest.contributingExercises.includes("Bench Press"), false);
}

{
  const bench = monday.exercises.find((exercise) => exercise.id === "bench-press");
  const duplicateSession = session("dupe", "2026-07-27", [bench]);
  duplicateSession.results.push(result(bench));
  const chest = auditByGroup({ templates, sessions: [duplicateSession] }, "chest");
  assert.strictEqual(chest.completedDirectSets, 4);
  const undone = auditByGroup({ templates, sessions: [{ ...duplicateSession, results: [] }] }, "chest");
  assert.strictEqual(undone.effectiveSets, 0);
}

{
  const state = {
    templates,
    sessions: [
      session("mon", "2026-07-27", monday.exercises),
      session("thu", "2026-07-30", thursday.exercises),
      session("sat", "2026-08-01", saturday.exercises)
    ]
  };
  const quads = auditByGroup(state, "quads");
  const calves = auditByGroup(state, "calves");
  assert.strictEqual(quads.weeklyFrequency, 2);
  assert.ok(quads.effectiveSets >= 10);
  assert.strictEqual(calves.completedDirectSets, 10);
  assert.strictEqual(calves.status, "On target");
}

{
  const bounds = training.localWeekBounds(new Date(2026, 6, 29, 23, 30));
  assert.strictEqual(bounds.start, "2026-07-27");
  assert.strictEqual(bounds.end, "2026-08-02");
  const state = {
    templates,
    sessions: [
      session("prev", "2026-07-26", monday.exercises),
      session("curr", "2026-07-27", monday.exercises)
    ]
  };
  assert.strictEqual(auditByGroup(state, "chest").weeklyFrequency, 1);
}

{
  const state = {
    templates,
    sessions: [
      session("mon", "2026-07-27", monday.exercises),
      session("mon2", "2026-07-28", monday.exercises),
      session("mon3", "2026-07-29", monday.exercises)
    ]
  };
  const chest = auditByGroup(state, "chest");
  assert.strictEqual(chest.status, "High");
  state.sessions[2].results[0].status = "failed";
  assert.strictEqual(auditByGroup(state, "chest").status, "Potentially excessive");
}

{
  const changedProgrammeState = {
    templates,
    sessions: [
      {
        ...session("changed", "2026-07-27", []),
        results: [{ ...result(monday.exercises[0]), exerciseId: "retired-exercise", exerciseName: "Retired Exercise" }]
      }
    ]
  };
  assert.strictEqual(auditByGroup(changedProgrammeState, "chest").effectiveSets, 0);
}

console.log("volume audit tests passed");
