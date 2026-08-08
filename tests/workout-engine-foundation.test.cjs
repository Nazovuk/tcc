const assert = require("assert");
require("./register-typescript.cjs");
const { workoutTemplates } = require("../data/seed.ts");
const { createDefaultProgramme, createProgramme, programmeTrainingMode, programmeDraft, saveProgrammeWizard, workoutDayDrafts } = require("../lib/programme.ts");
const { migratePackage2State } = require("../lib/state-migration.ts");
const { applyProgressionResult, createResult, initialProgressionState, isWeightProgressionEligible, workingVolumeKg } = require("../lib/training.ts");
const { equipmentTypeForExercise, getManualOverrideLoad, getNextReachableLoad, loadMetadataForExercise } = require("../lib/equipment-intelligence.ts");
const { seededExerciseLoadMetadata } = require("../lib/exercise-load-catalogue.ts");
const seededIds = new Set(workoutTemplates.flatMap((template) => template.exercises.map((exercise) => exercise.id)));
assert.deepEqual([...seededIds].filter((id) => !seededExerciseLoadMetadata[id]), [], "every seeded exercise has explicit load metadata");
const { reconcileProgressionFromHistory } = require("../lib/history-continuity.ts");

const baseState = {
  schemaVersion: 7,
  programmes: [],
  activeProgrammeId: undefined,
  sessions: [],
  metrics: [],
  settings: {},
  exerciseNotes: {},
  deloadDates: [],
  progression: {},
  aiCoach: {}
};

const legacyProgramme = createDefaultProgramme(workoutTemplates);
const migratedLegacy = migratePackage2State({ ...baseState, programmes: undefined, templates: workoutTemplates });
assert.equal(migratedLegacy.programmes[0].trainingMode, "progressive", "legacy programmes default to Progressive");
assert.equal(programmeTrainingMode(migratedLegacy.programmes[0]), "progressive", "missing mode remains safely Progressive");

const manualProgramme = { ...legacyProgramme, id: "manual-programme", trainingMode: "manual" };
const migratedManual = migratePackage2State({ ...baseState, programmes: [manualProgramme], activeProgrammeId: manualProgramme.id });
assert.equal(migratedManual.programmes[0].trainingMode, "manual", "explicit Manual mode survives migration");

const created = createProgramme({ ...baseState, programmes: [], activeProgrammeId: undefined }, {
  name: "Manual test",
  description: "",
  startDate: "",
  durationWeeks: "",
  equipmentProfileId: "",
  trainingMode: "manual"
}, "manual-created", "2026-08-08T00:00:00.000Z");
assert.equal(created.programmes[0].trainingMode, "manual", "new Manual mode is canonical programme data");
assert.equal(created.activeProgrammeId, "manual-created", "first programme becomes active without a separate setting");

const seatedRow = legacyProgramme.templates.flatMap((template) => template.exercises).find((exercise) => exercise.id === "seated-row");
assert.equal(seededExerciseLoadMetadata["bench-press"].displayedLoad, "total", "seeded Bench Press uses total barbell-load semantics");
assert.equal(seededExerciseLoadMetadata["seated-row"].equipmentType, "selectorised-machine", "seeded Seated Row has explicit selectorised metadata");
assert.equal(seededExerciseLoadMetadata["shoulder-press"].equipmentType, "selectorised-machine", "seeded Machine Shoulder Press has explicit selectorised metadata");
assert.equal(seededExerciseLoadMetadata["lat-pulldown"].equipmentType, "selectorised-machine", "seeded Lat Pulldown has explicit selectorised metadata");
assert.equal(seededExerciseLoadMetadata["db-curl"].displayedLoad, "per-dumbbell", "seeded Dumbbell Curl uses per-dumbbell semantics");
assert.equal(seededExerciseLoadMetadata["lateral-raise"].equipmentType, "cable-stack", "seeded Cable Lateral Raise has explicit cable metadata");
assert.equal(seededExerciseLoadMetadata.rdl.equipmentType, "barbell", "seeded Romanian Deadlift has explicit barbell metadata");
assert.equal(seededExerciseLoadMetadata["leg-press"].equipmentType, "plate-loaded-machine", "seeded Leg Press has explicit plate-loaded metadata");
assert.equal(seededExerciseLoadMetadata["bulgarian-split-squat"].equipmentType, "dumbbell-pair", "seeded Bulgarian Split Squat uses dumbbell-pair fallback semantics");
assert.equal(seededExerciseLoadMetadata["chest-supported-row"].equipmentType, "selectorised-machine", "seeded Chest Supported Row keeps the selectorised family fallback");
assert.equal(seededExerciseLoadMetadata["back-extension"].equipmentType, "fixed-weight", "seeded Back Extension keeps the safe fixed-weight fallback");
assert.equal(seededExerciseLoadMetadata["standing-calf"].equipmentType, "selectorised-machine", "seeded Standing Calf Raise keeps the selectorised family fallback");
assert.equal(seededExerciseLoadMetadata["seated-calf"].equipmentType, "selectorised-machine", "seeded Seated Calf Raise keeps the selectorised family fallback");
assert.equal(seededExerciseLoadMetadata["single-leg-calf-pump"].equipmentType, "dumbbell-pair", "seeded Single-Leg Calf Pump uses its explicit dumbbell note");
assert.equal(seededExerciseLoadMetadata["superset-arms"].equipmentType, "cable-stack", "seeded Arms Superset uses its explicit cable alternative");
assert.equal(seededExerciseLoadMetadata["incline-walk-mon"].loadProgressionApplicable, false, "seeded cardio has explicit non-load metadata");
assert.equal(seededExerciseLoadMetadata["chin-tuck"].loadProgressionApplicable, false, "seeded mobility has explicit non-load metadata");
{
  assert.equal(getNextReachableLoad(80, seatedRow, "increase"), 85, "a selectorised machine does not inherit the legacy 2.5 kg micro-step");
  assert.equal(getNextReachableLoad(80, seatedRow, "increase", [70, 75, 80, 85, 90]), 85, "a Seated Row machine load list chooses the next reachable 85 kg step");
  assert.equal(getNextReachableLoad(82.5, seatedRow, "increase", [70, 75, 80, 85, 90]), 85, "an off-grid Seated Row history value advances to the next reachable machine load");
  assert.equal(getManualOverrideLoad(80, seatedRow, "increase", [70, 75, 80]), 85, "Manual override recovers from an incomplete legacy load list");
  assert.equal(getManualOverrideLoad(80, seatedRow, "decrease", [80]), 75, "Manual decrease recovers from an incomplete legacy load list");
}

const bench = legacyProgramme.templates.flatMap((template) => template.exercises).find((exercise) => exercise.id === "bench-press");

{
  const manualProgression = { ...initialProgressionState(bench), currentTargetWeightKg: 100, lastConfirmedLoadKg: 80 };
  const manualHistory = [{ id: "session", templateId: "upper-strength", date: "2026-08-01", readiness: { sleep: "good", energy: "normal", jointPain: false }, completed: true, results: [{ exerciseId: bench.id, exerciseName: bench.name, status: "done", completedAt: "2026-08-01T12:00:00.000Z", targetWeightKg: 80, attemptedWeightKg: 80, completedWeightKg: 80, nextWeightKg: 80, calories: 0 }] }];
  assert.equal(reconcileProgressionFromHistory({ [bench.id]: manualProgression }, manualHistory, legacyProgramme.templates, "manual")[bench.id].currentTargetWeightKg, 100, "Manual target survives history reconciliation after the last workout");
  assert.equal(reconcileProgressionFromHistory({ [bench.id]: manualProgression }, manualHistory, legacyProgramme.templates, "progressive")[bench.id].currentTargetWeightKg, 80, "Progressive mode remains history-authoritative");
}
const manualProgress = initialProgressionState(bench);
const manualDone = applyProgressionResult({ exercise: bench, progress: manualProgress, status: "done", today: "2026-08-08", history: [], trainingMode: "manual" });
assert.equal(manualDone.progress.currentTargetWeightKg, bench.targetWeightKg, "Manual Done does not auto-increase the target");
assert.equal(manualDone.reason, "manual_mode", "Manual decisions are explicit in progression history");
assert.match(manualDone.note, /Manual target retained/);
const manualFail = applyProgressionResult({ exercise: bench, progress: { ...manualDone.progress, currentTargetWeightKg: 72.5 }, status: "failed", today: "2026-08-15", history: [], trainingMode: "manual" });
assert.equal(manualFail.progress.currentTargetWeightKg, 72.5, "Manual Fail does not auto-decrease the target");
const failRecord = createResult(bench, "failed", 80, undefined, 72.5, 70, manualFail.nextWeightKg);
assert.equal(failRecord.attemptedWeightKg, 72.5, "Manual history preserves the attempted load");
assert.equal(failRecord.completedWeightKg, 70, "Manual history preserves the completed working load");

const barbell = { ...bench, id: "barbell-test", targetWeightKg: 100, loadProgression: true, progressionRule: { ...bench.progressionRule, incrementKg: 2.5 } };
const barbellTwoPointFivePerSide = { ...barbell, id: "barbell-2-5-per-side", loadMetadata: { displayedLoad: "total", smallestIncrementKg: 2.5, incrementMode: "per-side", symmetricLoadingPoints: 2 } };
const barbellOnePointTwoFivePerSide = { ...barbell, id: "barbell-1-25-per-side", loadMetadata: { displayedLoad: "total", smallestIncrementKg: 1.25, incrementMode: "per-side", symmetricLoadingPoints: 2 } };
const dumbbell = { ...bench, id: "db-test", name: "Dumbbell Press", targetWeightKg: 20, loadProgression: true, progressionRule: { ...bench.progressionRule, incrementKg: 2.5 } };
const cable = { ...bench, id: "cable-test", name: "Cable Row", targetWeightKg: 30, loadProgression: true, progressionRule: { ...bench.progressionRule, incrementKg: 5 } };
const machineChestPress = { ...bench, id: "machine-chest-press-test", name: "Machine Chest Press", targetWeightKg: 80, loadProgression: true, progressionRule: { ...bench.progressionRule, incrementKg: 2.5 } };
const bodyweight = { ...bench, id: "bodyweight-test", name: "Push-Up", targetWeightKg: 0, loadProgression: false };
const mobility = { ...bench, id: "mobility-test", name: "Thoracic Extension", targetWeightKg: 0, type: "mobility", muscleGroup: "recovery", loadProgression: false, progressionRule: { ...bench.progressionRule, incrementKg: 0 } };
assert.equal(equipmentTypeForExercise(barbell), "barbell", "barbell movement maps to barbell intelligence");
assert.equal(equipmentTypeForExercise(dumbbell), "dumbbell-pair", "dumbbell movement maps to dumbbell intelligence");
assert.equal(equipmentTypeForExercise(cable), "cable-stack", "cable movement maps to cable intelligence");
assert.equal(equipmentTypeForExercise(bodyweight), "bodyweight", "zero-load movement maps to bodyweight intelligence");
assert.equal(isWeightProgressionEligible(bench), true, "Bench Press exposes a manual target control");
assert.equal(isWeightProgressionEligible(seatedRow), true, "Seated Row exposes a manual target control");
assert.equal(isWeightProgressionEligible(legacyProgramme.templates.flatMap((template) => template.exercises).find((exercise) => exercise.id === "leg-press")), true, "Leg Press exposes a manual target control");
assert.equal(isWeightProgressionEligible(dumbbell), true, "Dumbbell loads expose a manual target control");
assert.equal(isWeightProgressionEligible(cable), true, "Cable loads expose a manual target control");
assert.equal(isWeightProgressionEligible(machineChestPress), true, "Machine Chest Press exposes a manual target control");
assert.equal(isWeightProgressionEligible(bodyweight), false, "Bodyweight exercises do not expose kilogram controls");
assert.equal(isWeightProgressionEligible(mobility), false, "Mobility exercises do not expose kilogram controls");
assert.equal(getNextReachableLoad(100, barbell, "increase"), 102.5, "barbell uses its canonical increment");
assert.equal(getNextReachableLoad(100, barbellOnePointTwoFivePerSide, "increase"), 102.5, "a barbell with 1.25 kg plates progresses by 2.5 kg total");
assert.equal(getNextReachableLoad(100, barbellTwoPointFivePerSide, "increase"), 105, "a barbell with 2.5 kg plates progresses by 5 kg total");
assert.equal(getNextReachableLoad(100, { ...barbell, loadMetadata: { displayedLoad: "total", availableLoadsKg: [90, 95, 100, 105, 110] } }, "increase"), 105, "exact barbell totals take precedence over arithmetic increments");
assert.equal(getNextReachableLoad(105, barbellTwoPointFivePerSide, "decrease"), 100, "barbell decreases use the same symmetric loading rule");
assert.equal(getNextReachableLoad(20, dumbbell, "increase", [10, 20, 30]), 30, "known dumbbell loads skip unsupported intermediates");
assert.equal(getNextReachableLoad(20, { ...dumbbell, loadMetadata: { displayedLoad: "per-dumbbell", availableLoadsKg: [16, 18, 20, 22, 24] } }, "increase"), 22, "dumbbell racks use the next available per-dumbbell load");
assert.equal(getNextReachableLoad(20, { ...dumbbell, loadMetadata: { displayedLoad: "per-dumbbell", availableLoadsKg: [17.5, 20, 22.5, 25] } }, "increase"), 22.5, "dumbbell racks preserve half-kilogram selections");
assert.equal(getNextReachableLoad(30, cable, "decrease", [20, 25, 30, 35]), 25, "known cable loads step down to the previous reachable load");
assert.equal(getNextReachableLoad(80, { ...machineChestPress, loadMetadata: { displayedLoad: "stack", availableLoadsKg: [70, 80, 90, 100] } }, "increase"), 90, "coarse selectorised stacks do not invent intermediate loads");
assert.equal(getNextReachableLoad(80, { ...cable, loadMetadata: { displayedLoad: "stack", availableLoadsKg: [70, 77.5, 80, 87.5] } }, "increase"), 87.5, "cable exact loads take precedence over the generic cable step");
assert.equal(getNextReachableLoad(15, legacyProgramme.templates.flatMap((template) => template.exercises).find((exercise) => exercise.id === "low-incline-cable-fly"), "increase"), 20, "cable metadata prevents a legacy 1.25 kg micro-step");
assert.equal(getNextReachableLoad(80, { ...machineChestPress, loadMetadata: { displayedLoad: "total", smallestIncrementKg: 2.5, incrementMode: "per-loading-point", symmetricLoadingPoints: 2 } }, "increase"), 85, "bilateral plate-loaded machines apply the symmetric external-load increment");
assert.equal(getNextReachableLoad(0, bodyweight, "increase"), 0, "bodyweight does not receive a kilogram target");
assert.equal(workingVolumeKg(dumbbell, { targetWeightKg: 20, completedWeightKg: 20 }), 20 * dumbbell.targetSets * Number(dumbbell.targetReps.match(/\d+/)[0]), "dumbbell volume preserves the existing per-dumbbell displayed-load semantics");
assert.equal(getManualOverrideLoad(70, bench, "increase"), 72.5, "manual override advances a barbell target by one reachable step");
assert.equal(getManualOverrideLoad(70, bench, "decrease"), 67.5, "manual override decreases a barbell target by one reachable step");
assert.equal(getManualOverrideLoad(100, barbellTwoPointFivePerSide, "increase"), 105, "manual increase shares the physical barbell reachability rule");
assert.equal(getManualOverrideLoad(105, barbellTwoPointFivePerSide, "decrease"), 100, "manual decrease shares the physical barbell reachability rule");
assert.equal(getManualOverrideLoad(20, { ...dumbbell, loadMetadata: { displayedLoad: "per-dumbbell", availableLoadsKg: [16, 18, 20, 22, 24] } }, "increase"), 22, "manual dumbbell increase uses the rack list");

const savedManual = saveProgrammeWizard(
  { ...created, programmes: [manualProgramme], activeProgrammeId: manualProgramme.id },
  programmeDraft(manualProgramme),
  workoutDayDrafts(manualProgramme),
  "edit",
  manualProgramme,
  true,
  manualProgramme.id,
  "2026-08-08T12:00:00.000Z"
);
assert.equal(savedManual.programmes[0].trainingMode, "manual", "saving an edit preserves the selected mode");
assert.equal(savedManual.programmes[0].templates[0].exercises[0].id, manualProgramme.templates[0].exercises[0].id, "mode edits preserve exercise IDs");

console.log("workout engine foundation tests passed");
