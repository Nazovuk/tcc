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
  require("./register-typescript.cjs");
  const training = require("../lib/training.ts");
  return {
    exerciseContributions: training.exerciseContributions,
    localWeekBounds: training.localWeekBounds,
    volumeAudit: training.volumeAudit
  };
}

const templates = loadSeed();
const training = loadTraining();
const monday = templates.find((template) => template.id === "upper-strength");
const tuesday = templates.find((template) => template.id === "arms-delts-pump");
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

function scheduledSession(id, template, date, exercises = template.exercises) {
  return { ...session(id, date, exercises), templateId: template.id };
}

{
  const audit = training.volumeAudit({ templates, sessions: [] }, today);
  assert.strictEqual(audit.find((item) => item.group === "chest").effectiveSets, 0);
  assert.strictEqual(audit.find((item) => item.group === "chest").status, "Insufficient completed data");
}

{
  const state = {
    templates,
    sessions: [scheduledSession("mon", monday, "2026-07-27"), scheduledSession("tue", tuesday, "2026-07-28")]
  };
  assert.strictEqual(auditByGroup(state, "quads").status, "In progress", "future lower-body sessions keep below-target quads in progress");
  assert.strictEqual(auditByGroup(state, "calves").status, "In progress", "future calf work keeps calves in progress");
}

{
  const failedBench = result(monday.exercises[0], "failed");
  failedBench.attemptedWeightKg = 72.5;
  failedBench.completedWeightKg = 70;
  const state = { templates: [monday], sessions: [{ ...scheduledSession("failed-working-set", monday, "2026-07-27", [monday.exercises[0]]), results: [failedBench] }] };
  assert.strictEqual(auditByGroup(state, "chest").completedDirectSets, monday.exercises[0].targetSets, "a Fail still contributes the completed working sets to weekly volume");
}

{
  const state = { templates: [monday, thursday], sessions: [scheduledSession("mon", monday, "2026-07-27")] };
  assert.strictEqual(auditByGroup(state, "chest").status, "Low", "below-target chest stays low when no remaining session contributes chest volume");
  assert.strictEqual(auditByGroup(state, "quads").status, "In progress", "a remaining lower session is evaluated muscle-by-muscle");
}

{
  const state = { templates: [monday], sessions: [scheduledSession("mon", monday, "2026-07-27")] };
  assert.strictEqual(auditByGroup(state, "chest").status, "Low", "a completed weekly programme leaves below-target volume low");
}

{
  const targetChestTemplate = {
    ...monday,
    id: "target-chest",
    exercises: [{ ...monday.exercises.find((exercise) => exercise.id === "bench-press"), id: "target-chest-press", targetSets: 10 }]
  };
  const state = { templates: [targetChestTemplate], sessions: [scheduledSession("target", targetChestTemplate, "2026-07-27")] };
  assert.strictEqual(auditByGroup(state, "chest").status, "On target", "target reached midweek remains on target");
}

{
  const skippedLower = { ...scheduledSession("skipped", thursday, "2026-07-30", []), completed: true };
  const state = { templates: [monday, thursday], sessions: [scheduledSession("mon", monday, "2026-07-27"), skippedLower] };
  assert.strictEqual(auditByGroup(state, "quads").status, "Low", "a recorded skipped remaining session does not keep quads in progress");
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
  assert.strictEqual(chest.completedDirectSets, 6, "a failed target still records completed fallback working sets");
  assert.strictEqual(back.completedDirectSets, 3);
  assert.strictEqual(chest.contributingExercises.includes("Bench Press"), true);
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

{
  const programmeA = { id: "programme-a", archived: true, templates: [{ ...monday, id: "programme-a-monday" }] };
  const programmeB = { id: "programme-b", archived: false, templates: [{ ...thursday, id: "programme-b-thursday" }] };
  const failedBench = result(monday.exercises[0], "failed");
  failedBench.attemptedWeightKg = 72.5;
  failedBench.completedWeightKg = 70;
  const historicalSession = {
    ...scheduledSession("programme-a-history", programmeA.templates[0], "2026-07-27", [monday.exercises[0]]),
    results: [failedBench]
  };
  const base = { programmes: [programmeA, programmeB], sessions: [historicalSession] };
  const activeA = auditByGroup({ ...base, activeProgrammeId: programmeA.id }, "chest");
  const activeB = auditByGroup({ ...base, activeProgrammeId: programmeB.id }, "chest");
  assert.strictEqual(activeB.completedDirectSets, monday.exercises[0].targetSets, "inactive/archived programme results resolve through all canonical programme templates");
  assert.strictEqual(activeB.effectiveSets, activeA.effectiveSets, "completed historical volume is invariant when activeProgrammeId changes");
  assert.strictEqual(activeB.weeklyFrequency, activeA.weeklyFrequency, "historical exposure remains invariant when activeProgrammeId changes");
  assert.ok(activeB.contributingExercises.includes("Bench Press"), "failed prescribed targets retain their performed-work contributor identity after switching");
}

console.log("volume audit tests passed");
