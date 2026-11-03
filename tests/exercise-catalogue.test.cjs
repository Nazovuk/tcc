require('./register-typescript.cjs');
const assert = require('node:assert/strict');
const { exerciseCatalogue, exerciseFromCatalogue, filterExerciseCatalogue } = require('../lib/exercise-catalogue.ts');
const { getExerciseMedia } = require('../lib/exercise-media.ts');
const { loadMetadataForExercise } = require('../lib/equipment-intelligence.ts');
const { exerciseDraft, exerciseFromDraft, programmeEndDate, validateNewProgrammePeriod, createProgramme, programmeDraft, workoutDayDrafts, saveProgrammeWizard, validateExerciseDraft } = require('../lib/programme.ts');
const training = require('../lib/training.ts');
const { migratePackage2State } = require('../lib/state-migration.ts');
const { resolveEffectiveWorkoutForDate, effectiveWorkoutConsistency } = require('../lib/workout-reschedule.ts');

assert.ok(exerciseCatalogue.length >= 42);
for (const source of exerciseCatalogue) {
  const instance = exerciseFromCatalogue(source.id, `new-${source.id}`, 'test-gym');
  assert.equal(instance.catalogueId, source.id);
  assert.notEqual(instance.id, source.id);
  assert.equal(getExerciseMedia(instance).thumbnailSrc, getExerciseMedia(source).thumbnailSrc);
  assert.equal(getExerciseMedia(instance).guideSrc, getExerciseMedia(source).guideSrc);
  assert.deepEqual(loadMetadataForExercise(instance), loadMetadataForExercise(source));
  const expected = source.type === 'cardio' ? { ...source, targetSets: 1, targetReps: '', targetRir: 0, targetWeightKg: 0, restSeconds: 0, durationMinutes: 0, met: 0, progressionRule: { kind: 'cardio', incrementKg: 0 } } : source;
  for (const key of ['targetSets', 'targetReps', 'targetRir', 'targetWeightKg', 'restSeconds', 'type', 'durationMinutes', 'met', 'alternatives', 'progressionRule']) assert.deepEqual(instance[key], expected[key], `${source.id}: ${key}`);
  if (source.type === 'cardio') { assert.equal(instance.prescriptionKind, 'duration'); assert.equal(instance.targetDurationMinutes, source.durationMinutes); assert.equal(source.prescriptionKind, undefined, 'legacy catalogue source is not migrated'); }
  assert.equal(training.progressionThreshold(instance), training.progressionThreshold(source));
}
assert.deepEqual(filterExerciseCatalogue('BENCH press', 'chest', 'barbell').map(e => e.id), ['bench-press']);
assert.equal(filterExerciseCatalogue('no-such-exercise').length, 0);
assert.equal(filterExerciseCatalogue('', 'chest', 'treadmill').length, 0);
assert.throws(() => exerciseFromCatalogue('unknown', 'test'));
const { workoutTemplates } = require('../data/seed.ts');
for (const id of ['bulgarian-split-squat-pump', 'db-rdl-pump']) {
  const legacy = workoutTemplates.flatMap(day => day.exercises).find(exercise => exercise.id === id);
  assert.equal(legacy.targetWeightKg, 20, 'legacy authored prescription is not rewritten');
  const home = exerciseFromCatalogue(id, `home-instance-${id}`);
  assert.equal(home.targetWeightKg, 10);
  assert.equal(home.maximumWeightKg, 10);
  assert.equal(home.loadMetadata.displayedLoad, 'per-dumbbell');
  assert.deepEqual(home.loadMetadata.availableLoadsKg, [0, 10]);
  let progress = training.initialProgressionState(home);
  for (let i = 0; i < 4; i++) progress = training.applyProgressionResult({ exercise: home, progress, status: 'done', today: `2026-10-${26+i}`, history: [] }).progress;
  assert.equal(progress.currentTargetWeightKg, 10, 'fixed 10 kg implements never increase beyond their physical ceiling');
  assert.equal(legacy.targetWeightKg, 20);
  const profile = { id: 'fixed-home', name: 'Home', availableEquipment: ['dumbbells'], constraints: { maxDumbbellWeightKg: 10, dumbbellQuantity: 2, maxCombinedDumbbellLoadKg: 20 } };
  const draft = { ...exerciseDraft(home), equipmentProfileId: profile.id };
  assert.equal(validateExerciseDraft(draft, [profile]).targetWeightKg, undefined);
  assert.match(validateExerciseDraft({ ...draft, targetWeightKg: '15' }, [profile]).targetWeightKg, /limit of 10 kg/);
}

const bench = exerciseFromCatalogue('bench-press', 'instance-bench');
const otherBench = exerciseFromCatalogue('bench-press', 'another-instance');
bench.alternatives[0].name = 'Edited alternative';
assert.notEqual(bench.alternatives[0].name, otherBench.alternatives[0].name);
const edited = exerciseFromDraft({ ...exerciseDraft(bench), targetSets: '3', targetReps: '8-10', targetWeightKg: '50', restSeconds: '90' });
assert.equal(edited.id, bench.id);
assert.equal(edited.catalogueId, 'bench-press');
assert.equal(edited.targetWeightKg, 50);
assert.equal(edited.targetSets, 3);
assert.equal(edited.targetReps, '8-10');
assert.equal(edited.type, 'compound');
assert.equal(getExerciseMedia(edited).thumbnailSrc, getExerciseMedia(otherBench).thumbnailSrc);
assert.equal(training.initialProgressionState(otherBench).consecutiveDoneCount, 0);
assert.equal(programmeEndDate({ startDate: '2026-10-26', durationWeeks: 4, periodPolicy: 'authored' }, '2026-10-22'), '2026-11-22');
assert.equal(programmeEndDate({ startDate: '2026-05-24' }, '2026-10-22'), '2026-10-22');
assert.equal(Object.keys(validateNewProgrammePeriod({ startDate: '', durationWeeks: '' })).length, 2);
assert.deepEqual(validateNewProgrammePeriod({ startDate: '2026-10-26', durationWeeks: '4' }), {});

assert.ok(validateNewProgrammePeriod({ startDate: '2026-02-31', durationWeeks: '4' }).startDate);
assert.ok(validateNewProgrammePeriod({ startDate: '2026-10-26', durationWeeks: '99999999999999999999' }).durationWeeks);
assert.equal(programmeEndDate({ startDate: 'invalid', durationWeeks: 4 }, '2026-10-22'), '2026-10-22');

assert.equal(programmeEndDate({ startDate: '2026-10-26', durationWeeks: 4 }, '2026-10-22'), '2026-10-22', 'legacy explicit periods retain their goal cap');

const old = { id: 'old', name: 'Completed', startDate: '2026-05-24', templates: [], archived: false, version: 1, createdAt: '', updatedAt: '' };
const state = { programmes: [old], activeProgrammeId: old.id, sessions: [], progression: { retained: { currentTargetWeightKg: 40 } }, equipmentProfiles: [], settings: { targetDate: '2026-10-22' } };
const draft = { ...programmeDraft(), name: 'New independent programme', startDate: '2026-10-26', durationWeeks: '4' };
const days = [{ id: 'new-day', day: 'monday', title: 'New day', focus: '', isExisting: false, exercises: [edited, otherBench] }];
const saved = saveProgrammeWizard(state, draft, days, 'create', undefined, 'new-programme', '2026-10-26T12:00:00.000Z');
assert.equal(saved.programmes[1].periodPolicy, 'authored');
assert.equal(saved.activeProgrammeId, 'old', 'create does not activate additional programme');
assert.equal(saved.programmes[0], old);
assert.equal(saved.progression, state.progression);
const reopened = migratePackage2State(JSON.parse(JSON.stringify(saved)));
assert.equal(reopened.programmes[1].templates[0].exercises[0].catalogueId, 'bench-press');
assert.ok(getExerciseMedia(reopened.programmes[1].templates[0].exercises[0]).thumbnailSrc);
const activeNew = { ...saved, activeProgrammeId: 'new-programme' };
assert.equal(resolveEffectiveWorkoutForDate(activeNew, '2026-10-26').kind, 'authored');
assert.equal(resolveEffectiveWorkoutForDate(activeNew, '2026-11-23').kind, 'rest');
assert.equal(resolveEffectiveWorkoutForDate(saved, '2026-10-26').kind, 'rest');
assert.equal(effectiveWorkoutConsistency({ ...activeNew, sessions: [{ date: '2026-10-26', templateId: 'new-day', completed: true, results: [] }] }, new Date('2026-10-26T12:00:00Z')), 100);
assert.equal(training.daysUntil('2026-10-22', new Date('2026-10-26T12:00:00Z')), 0, 'completed countdown remains zero');

for (const [id, expected] of [['bench-press', 62.5], ['incline-db-press', 25]]) {
 const e = exerciseCatalogue.find(x => x.id === id);
 const deload = training.startAutomaticDeload(training.initialProgressionState(e), '2026-10-26', e);
 assert.equal(deload.currentTargetWeightKg, expected);
 assert.equal(deload.deloadUntilDate, '2026-11-01');
}
const ladderExercise = { ...otherBench, targetWeightKg: 40, loadMetadata: { equipmentType: 'selectorised-machine', availableLoadsKg: [10, 20, 30, 40, 50] } };
assert.equal(training.startAutomaticDeload(training.initialProgressionState(ladderExercise), '2026-10-26', ladderExercise).currentTargetWeightKg, 30);
let progress = training.initialProgressionState(otherBench);
const history = [];
for (const [index, status, expected] of [[0, 'done', 70], [1, 'done', 72.5], [2, 'failed', 70]]) {
  const today = `2026-10-${26 + index}`;
  const result = training.applyProgressionResult({ exercise: otherBench, progress, status, today, history });
  assert.equal(result.nextWeightKg, expected, 'new instance retains Done/Fail progression behavior');
  progress = result.progress;
  history.push({ exerciseId: otherBench.id, status, completedAt: `${today}T12:00:00Z` });
}
assert.equal(training.initialProgressionState(exerciseFromCatalogue('bench-press', 'fresh-instance')).consecutiveDoneCount, 0);
const manual = training.applyProgressionResult({ exercise: otherBench, progress: training.initialProgressionState(otherBench), status: 'failed', today: '2026-10-26', history: [], trainingMode: 'manual' });
assert.equal(manual.nextWeightKg, 70);
console.log('exercise catalogue, authored period and reachable deload tests passed');
