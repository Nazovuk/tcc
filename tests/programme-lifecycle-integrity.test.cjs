require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { defaultSettings, workoutTemplates } = require("../data/seed.ts");
const { defaultAICoachState } = require("../lib/ai-coach.ts");
const { createCloudStatePatch, hydrateCloudState, prepareCloudImport } = require("../lib/cloud-sync.ts");
const { reconcileAllProgrammeProgression } = require("../lib/history-continuity.ts");
const {
  activeProgramme,
  activeProgrammeTemplates,
  createDefaultProgramme,
  createProgramme,
  createUniqueProgrammeEntityId,
  programmeDraft,
  programmeIdentityErrors,
  programmeSwitchBlockReason,
  switchActiveProgramme,
  validateProgrammeWizard,
  workoutDayDrafts
} = require("../lib/programme.ts");
const { migratePackage2State } = require("../lib/state-migration.ts");
const { initialProgressionState } = require("../lib/training.ts");

const clone = (value) => JSON.parse(JSON.stringify(value));
const baseExercise = workoutTemplates[0].exercises[0];
const programmeA = {
  ...createDefaultProgramme([{ ...clone(workoutTemplates[0]), id: "template-a", exercises: [{ ...clone(baseExercise), id: "exercise-a", targetWeightKg: 40 }] }]),
  id: "programme-a",
  name: "Programme A"
};
const programmeB = {
  ...createDefaultProgramme([{ ...clone(workoutTemplates[0]), id: "template-b", exercises: [{ ...clone(baseExercise), id: "exercise-b", targetWeightKg: 20 }] }]),
  id: "programme-b",
  name: "Programme B"
};
const progressionA = { ...initialProgressionState(programmeA.templates[0].exercises[0]), currentTargetWeightKg: 47.5, lastConfirmedLoadKg: 45 };
const progressionB = { ...initialProgressionState(programmeB.templates[0].exercises[0]), currentTargetWeightKg: 25, lastConfirmedLoadKg: 22.5 };
const state = {
  schemaVersion: 7,
  programmes: [programmeA, programmeB],
  activeProgrammeId: programmeA.id,
  sessions: [],
  metrics: [],
  settings: defaultSettings,
  equipmentProfiles: [],
  bodyMeasurements: [],
  exerciseNotes: {},
  deloadDates: [],
  progression: { "exercise-a": progressionA, "exercise-b": progressionB, "legacy-unmapped": { ...progressionA, currentTargetWeightKg: 12.5 } },
  aiCoach: defaultAICoachState
};

{
  const authoredBefore = clone(state.programmes);
  const reconciled = reconcileAllProgrammeProgression(state.progression, state.sessions, state.programmes);
  assert.deepEqual(state.programmes, authoredBefore, "normalization never writes runtime targets into authored programme templates");
  assert.equal(reconciled.progression["exercise-a"].currentTargetWeightKg, 47.5, "Programme A runtime target remains authoritative");
  assert.equal(reconciled.progression["exercise-b"].currentTargetWeightKg, 25, "Programme B runtime target remains authoritative");
  assert.equal(reconciled.progression["legacy-unmapped"].currentTargetWeightKg, 12.5, "unknown legacy progression is preserved rather than pruned");
}

{
  const switched = switchActiveProgramme(state, programmeB.id, "2026-08-09");
  assert.equal(switched.activeProgrammeId, programmeB.id, "safe switch changes the explicit active programme ID");
  assert.equal(switched.programmes, state.programmes, "safe switch preserves authored programme structures by reference");
  assert.equal(switched.progression, state.progression, "safe switch preserves progression by reference");
  assert.equal(switched.sessions, state.sessions, "safe switch preserves workout history by reference");
  assert.deepEqual(Object.keys(createCloudStatePatch(state, switched)), ["programme"], "active switch emits only the programme cloud domain");
  const programmePatch = createCloudStatePatch(state, switched).programme.programmes;
  assert.deepEqual(programmePatch.map((programme) => programme.id), state.programmes.map((programme) => programme.id), "programme patch preserves every authored programme identity");
  assert.deepEqual(programmePatch.flatMap((programme) => programme.templates.flatMap((template) => template.exercises.map((exercise) => exercise.targetWeightKg))), [40, 20], "programme patch never replaces authored targets with runtime progression");

  const prepared = prepareCloudImport(switched, "00000000-0000-4000-a000-000000000001", "Europe/London");
  assert.deepEqual(prepared.cloudState.state_payload.progression, state.progression, "cloud serialization preserves A, B and unknown legacy progression");
  const hydrated = hydrateCloudState({ ...state, activeProgrammeId: undefined, progression: {} }, {
    state: prepared.cloudState,
    sessions: prepared.sessions,
    results: prepared.results,
    measurements: prepared.measurements,
    tombstones: prepared.tombstones
  });
  assert.equal(hydrated.activeProgrammeId, programmeB.id, "cloud hydration restores the explicit active programme");
  assert.equal(hydrated.progression["exercise-a"].currentTargetWeightKg, 47.5, "inactive A progression survives cloud hydration");
  assert.equal(hydrated.progression["exercise-b"].currentTargetWeightKg, 25, "active B progression survives cloud hydration");
  assert.equal(switchActiveProgramme(hydrated, programmeA.id, "2026-08-09").progression["exercise-a"].currentTargetWeightKg, 47.5, "switching back resumes A deterministically");
}

{
  const archivedA = { ...programmeA, archived: true };
  assert.equal(activeProgramme({ programmes: [archivedA, programmeB], activeProgrammeId: archivedA.id }), undefined, "an archived explicit ID cannot resolve as active");
  assert.deepEqual(activeProgrammeTemplates({ programmes: [archivedA, programmeB], activeProgrammeId: archivedA.id }), [], "an archived programme cannot drive runtime templates");
  assert.equal(activeProgramme({ programmes: [programmeA, programmeB], activeProgrammeId: "missing" }), undefined, "a missing active ID has no silent fallback");
  assert.equal(migratePackage2State({ programmes: [programmeA, programmeB], activeProgrammeId: "missing" }).activeProgrammeId, undefined, "normalization does not silently repair an unresolved active ID");
  assert.equal(switchActiveProgramme(state, archivedA.id, "2026-08-09"), state, "archived switch target is rejected without mutation");
  assert.equal(programmeSwitchBlockReason({ ...state, programmes: [archivedA, programmeB] }, archivedA.id, "2026-08-09"), "archived-programme");
  assert.equal(reconcileAllProgrammeProgression(state.progression, [], [archivedA, programmeB]).progression["exercise-a"].currentTargetWeightKg, 47.5, "archived programme progression remains canonical and preserved");
}

{
  const inProgress = {
    ...state,
    sessions: [{ id: "session-a", templateId: "template-a", date: "2026-08-09", readiness: {}, results: [{ exerciseId: "exercise-a" }], completed: false }]
  };
  assert.equal(programmeSwitchBlockReason(inProgress, programmeB.id, "2026-08-09"), "workout-in-progress", "recorded incomplete current-programme work blocks switching");
  assert.equal(switchActiveProgramme(inProgress, programmeB.id, "2026-08-09"), inProgress, "blocked switching preserves the entire state object");
}

{
  const blank = { ...state, programmes: [], activeProgrammeId: undefined, progression: {} };
  const created = createProgramme(blank, programmeDraft(programmeA), "first-programme", "2026-08-09T12:00:00.000Z", programmeA.templates);
  assert.equal(created.activeProgrammeId, "first-programme", "first-programme onboarding still activates explicitly");
}

{
  assert.match(programmeIdentityErrors([programmeA, { ...programmeB, id: programmeA.id }])[0], /Duplicate programme ID/);
  assert.match(programmeIdentityErrors([programmeA, { ...programmeB, templates: [{ ...programmeB.templates[0], id: "template-a" }] }])[0], /Duplicate workout template ID/);
  assert.match(programmeIdentityErrors([programmeA, { ...programmeB, templates: [{ ...programmeB.templates[0], exercises: [{ ...programmeB.templates[0].exercises[0], id: "exercise-a" }] }] }])[0], /Duplicate exercise ID/);
  const collisionDraft = workoutDayDrafts({ ...programmeB, templates: [{ ...programmeB.templates[0], id: "template-a" }] });
  assert.ok(validateProgrammeWizard(state, programmeDraft(programmeB), collisionDraft, programmeB, programmeB.id).errors.some((error) => /Duplicate workout template ID/.test(error)), "editor validation rejects identities colliding with another programme");
  const generated = ["collision", "fresh"];
  assert.equal(createUniqueProgrammeEntityId([{ ...programmeA, id: "programme-collision" }], "programme", [], () => generated.shift()), "programme-fresh", "generated IDs retry instead of colliding");
}

{
  const productionShape = createDefaultProgramme(workoutTemplates);
  const before = clone(productionShape);
  const normalized = reconcileAllProgrammeProgression({}, [], [productionShape]);
  assert.equal(productionShape.templates.length, 5, "current five-template programme remains structurally compatible");
  assert.equal(productionShape.templates.flatMap((template) => template.exercises).length, 42, "current 42-exercise programme remains structurally compatible");
  assert.deepEqual(productionShape, before, "one-programme authored IDs and structure are never rewritten");
  assert.equal(Object.keys(normalized.progression).length, 42, "one-programme runtime progression still initializes every exercise");
}

const page = fs.readFileSync("app/page.tsx", "utf8");
assert.doesNotMatch(page, /syncTemplatesWithProgression/, "normalization no longer projects runtime targets into authored templates");
assert.doesNotMatch(page, /withActiveProgrammeTemplates/, "workout completion and undo no longer mutate authored templates");

console.log("programme lifecycle integrity tests passed");
