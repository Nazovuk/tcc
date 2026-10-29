require('./register-typescript.cjs');
const assert = require('node:assert/strict');
const { isPristineInitialProgression } = require('../lib/training.ts');
const { exerciseRemovalReason } = require('../lib/programme.ts');
const { programmeDraft, programmeEndDate, validateNewProgrammePeriod, exerciseDraft, exerciseFromDraft } = require('../lib/programme.ts');
const { exerciseFromCatalogue } = require('../lib/exercise-catalogue.ts');
const { prepareProgrammeImport, currentBackupAvailable } = require('../lib/programme-import.ts');
const { canonicaliseSessions } = require('../lib/history-continuity.ts');
const { getExerciseMedia } = require('../lib/exercise-media.ts');
const { exerciseLoadLabel } = require('../lib/exercise-prescription.ts');
const { loadMetadataForExercise, getNextReachableLoad, getReachableReducedLoad } = require('../lib/equipment-intelligence.ts');
const { equipmentPreset } = require('../lib/exercise-equipment.ts');
const { migratePackage2State } = require('../lib/state-migration.ts');
const { resolveEffectiveWorkoutForDate, effectiveWeekSummary } = require('../lib/workout-reschedule.ts');
const training = require('../lib/training.ts');
const { deriveWorkoutRecap } = require('../lib/workout-recap.ts');

const period = { startDate: '2028-02-01', endDate: '2028-03-15', periodPolicy: 'authored' };
assert.deepEqual(validateNewProgrammePeriod({ ...period, durationWeeks: '' }), {});
assert.ok(validateNewProgrammePeriod({ ...period, endDate: '2028-02-31', durationWeeks: '' }).endDate);
assert.equal(programmeEndDate(period, '2000-01-01'), '2028-03-15');
assert.equal(programmeEndDate({ ...period, periodPolicy: undefined, durationWeeks: 2 }, '2028-02-08'), '2028-02-08', 'legacy goal boundary is unchanged');
const rdl = exerciseFromCatalogue('gym-db-rdl', 'new-gym-rdl');
const untouched = training.initialProgressionState(rdl);
assert.equal(isPristineInitialProgression(rdl, untouched), true);
assert.equal(isPristineInitialProgression(rdl, JSON.parse(JSON.stringify(untouched))), true, 'exported initialization is still pristine');
assert.equal(isPristineInitialProgression(rdl, { ...untouched, lastAttemptDate: undefined, lastProgressionDate: undefined, lastDeloadDate: undefined, deloadUntilDate: undefined }), true, 'materialized empty optional dates are still initialization');
assert.equal(isPristineInitialProgression(rdl, { ...untouched, lastDeloadDate: '2028-01-24' }, '2028-01-24'), true, 'known global normalization fallback alone is not individual history');
assert.equal(exerciseRemovalReason(exerciseDraft(rdl), { sessions: [], deloadDates: ['2028-01-24'], progression: { [rdl.id]: { ...untouched, lastDeloadDate: '2028-01-24' } } }), undefined);
assert.equal(isPristineInitialProgression(rdl, { ...untouched, lastDeloadDate: '2028-01-24', deloadUntilDate: '2028-02-01' }, '2028-01-24'), false, 'actual deload state stays protected even on the global date');
assert.equal(isPristineInitialProgression(rdl, { ...untouched, lastDeloadDate: '2028-02-31' }, '2028-02-31'), false, 'malformed dates stay protected');
assert.equal(exerciseRemovalReason(exerciseDraft(rdl), { sessions: [], progression: { [rdl.id]: untouched } }), undefined, 'an unused initialized instance is editable');
for (const patch of [
  { consecutiveDoneCount: 1 }, { consecutiveFailCount: 1 },
  { currentTargetWeightKg: 22 }, { lastConfirmedLoadKg: 22 }, { previousAttemptedLoadKg: 0 },
  { lastAttemptDate: '2028-02-01' }, { lastProgressionDate: '2028-02-01' }, { lastDeloadDate: '2028-02-01' },
  { deloadUntilDate: '2028-02-08' }, { newlyIncreased: true }, { tempoProgressionCount: 1 },
  { nextSessionPlan: 'increase' }, { loadIncrementKg: 99 }, { availableLoadsKg: [0, 99] },
  { outcomeHistory: [{ date: '2028-02-01', status: 'failed', attemptedLoadKg: 0, nextLoadKg: 0, note: '' }] },
  { unknownFutureHistoryField: true }, { unknownFutureHistoryField: undefined }
]) {
  assert.match(exerciseRemovalReason(exerciseDraft(rdl), { sessions: [], progression: { [rdl.id]: { ...untouched, ...patch } } }), /progression data/, JSON.stringify(patch));
}
for (const candidate of [{}, { currentTargetWeightKg: 0 }, null, [], { ...untouched, consecutiveDoneCount: NaN }]) {
  assert.equal(isPristineInitialProgression(rdl, candidate), false, 'uncertain or malformed records remain protected');
}
assert.equal(isPristineInitialProgression({ ...rdl, historyIdentity: undefined }, untouched), false, 'legacy records remain protected');
assert.match(exerciseRemovalReason(exerciseDraft({ ...rdl, historyIdentity: undefined }), { sessions: [], progression: { [rdl.id]: untouched } }), /progression data/);
for (const result of [{ exerciseId: rdl.id, status: 'done' }, { exerciseId: rdl.id, status: 'failed' }, { exerciseId: 'old-id', legacyExerciseId: rdl.id, status: 'done' }]) {
  assert.match(exerciseRemovalReason(exerciseDraft(rdl), { sessions: [{ results: [result] }], progression: { [rdl.id]: untouched } }), /recorded history/);
}
assert.equal(rdl.maximumWeightKg, undefined);
assert.equal(loadMetadataForExercise(rdl).availableLoadsKg, undefined);
assert.equal(training.isSaturdayPumpExercise(rdl), false);
const calibrated = exerciseFromDraft({ ...exerciseDraft(rdl), targetWeightKg: '17.5' });
const noteOnlyFixtures = [
  { ...exerciseFromCatalogue('leg-press', 'qa-note-calibration'), targetWeightKg: 117, referenceWeightKg: 123, calibrationRequired: true, loadProgression: true, progressionRule: { kind: 'double-progression', incrementKg: 4 }, loadMetadata: { equipmentType: 'plate-loaded-machine', displayedLoad: 'total', loadBasis: 'including-sled', incrementVerified: true, smallestIncrementKg: 2, incrementMode: 'per-side', symmetricLoadingPoints: 2, availableLoadsKg: [113, 117, 121] } },
  { ...exerciseFromCatalogue('machine-chest-press', 'qa-note-paused'), targetWeightKg: 37.5, loadProgression: false, progressionRule: { kind: 'double-progression', incrementKg: 2.5 }, loadMetadata: { equipmentType: 'selectorised-machine', displayedLoad: 'stack', incrementVerified: false, smallestIncrementKg: 2.5 } },
  { ...exerciseFromCatalogue('db-curl', 'qa-note-manual'), targetWeightKg: 7.5, maximumWeightKg: 10, loadProgression: false, progressionRule: { kind: 'reps-first', incrementKg: 1.25 }, loadMetadata: { equipmentType: 'dumbbell-pair', displayedLoad: 'per-dumbbell', incrementVerified: true, smallestIncrementKg: 1.25, availableLoadsKg: [5, 7.5, 10] } },
  { ...exerciseFromCatalogue('db-curl', 'qa-note-legacy'), historyIdentity: undefined, loadProgression: undefined }
];
for (const source of noteOnlyFixtures) {
  const original = structuredClone(source);
  const edited = exerciseFromDraft({ ...exerciseDraft(source), note: '  A concise technique cue.  ' });
  assert.deepEqual(edited, { ...source, note: 'A concise technique cue.' }, 'a note-only edit preserves the complete authored prescription and equipment metadata');
  assert.deepEqual(source, original, 'editing a note does not mutate its source');
  assert.deepEqual(exerciseFromDraft(exerciseDraft(edited)), edited, 'reopening preserves every non-note field');
}
const intentionalCalibration = exerciseFromDraft({ ...exerciseDraft(noteOnlyFixtures[0]), targetWeightKg: '113', note: 'Calibrated target.' });
assert.equal(intentionalCalibration.targetWeightKg, 113);
assert.equal(intentionalCalibration.calibrationRequired, false, 'intentional load edits still use the normal conversion path');
assert.equal(exerciseFromDraft({ ...exerciseDraft(rdl), targetSets: '4', note: 'Changed prescription.' }).targetSets, 4);
for (const id of ['db-rdl-pump', 'single-leg-calf-pump']) {
  const source = exerciseFromCatalogue(id, `qa-editable-${id}`);
  const unchanged = exerciseFromDraft({ ...exerciseDraft(source), note: 'Only a note changed' });
  assert.equal(unchanged.targetRir, source.targetRir);
  assert.equal(unchanged.durationMinutes, source.durationMinutes);
  assert.equal(unchanged.met, source.met);
  const edited = exerciseFromDraft({ ...exerciseDraft(source), targetRir: '4', durationMinutes: '0', met: '0' });
  assert.equal(edited.targetRir, 4); assert.equal(edited.durationMinutes, 0); assert.equal(edited.met, 0);
  assert.equal(edited.catalogueId, source.catalogueId); assert.deepEqual(edited.loadMetadata, source.loadMetadata);
  const reopened = exerciseFromDraft(exerciseDraft(JSON.parse(JSON.stringify(edited))));
  assert.equal(reopened.targetRir, 4);
}
const { validateExerciseDraft } = require('../lib/programme.ts');
for (const value of ['', '-1', 'Infinity', 'NaN']) {
  assert.ok(validateExerciseDraft({ ...exerciseDraft(rdl), targetRir: value }).targetRir);
}
for (const value of ['0', '1.5', '4', '12']) assert.equal(validateExerciseDraft({ ...exerciseDraft(rdl), targetRir: value }).targetRir, undefined, 'same finite non-negative domain as import; no invented upper bound');
assert.equal(calibrated.calibrationRequired, false);
assert.equal(training.progressionThreshold(calibrated), 2);
assert.equal(loadMetadataForExercise(calibrated).displayedLoad, 'per-dumbbell');
assert.ok(getExerciseMedia(calibrated).thumbnailSrc.endsWith('dumbbell-romanian-deadlift.webp'));
assert.equal(loadMetadataForExercise(exerciseFromCatalogue('chest-supported-row', 'new-row')).displayedLoad, 'per-dumbbell');
assert.equal(loadMetadataForExercise({ id: 'chest-supported-row' }).displayedLoad, 'stack', 'old ambiguous metadata remains unchanged');
assert.equal(exerciseFromCatalogue('db-rdl-pump', 'old-home-variant').maximumWeightKg, 10);
const total = { ...exerciseFromCatalogue('leg-press', 'new-total'), targetWeightKg: 123, loadMetadata: { equipmentType: 'plate-loaded-machine', displayedLoad: 'total', loadBasis: 'including-sled', incrementVerified: false } };
assert.match(exerciseLoadLabel(total), /123 kg including sled/);
assert.equal(training.isWeightProgressionEligible(total), false);
const verified = exerciseFromDraft({ ...exerciseDraft(total), incrementVerified: true, progressionMode: 'load', loadIncrementKg: '4', targetWeightKg: '123' });
assert.equal(getNextReachableLoad(123, verified, 'increase'), 127, 'only a confirmed displayed-load step enables automatic changes');
assert.equal(getNextReachableLoad(123, total, 'increase'), 123);
assert.equal(getReachableReducedLoad(123, 110, total), 123);
assert.equal(training.applyProgressionResult({ exercise: total, progress: training.initialProgressionState(total), status: 'done', today: '2028-02-01', history: [] }).nextWeightKg, 123);
const pending = { ...total, targetWeightKg: 0, referenceWeightKg: 123, calibrationRequired: true };
assert.equal(exerciseLoadLabel(pending), 'Calibration required');
assert.throws(() => training.applyProgressionResult({ exercise: pending, progress: training.initialProgressionState(pending), status: 'done', today: '2028-02-01', history: [] }), /Calibrate/);
assert.throws(() => training.createResult(pending, 'done', 70, undefined, 123, 123, 123), /Calibrate/);
for (const id of ['cat-camel', 'controlled-pull-up', 'band-pull-apart']) {
  const movement = exerciseFromCatalogue(id, `new-${id}`);
  assert.equal(training.isWeightProgressionEligible(movement), false);
  const result = training.createResult(movement, 'done', 70, undefined, 0, 0, 0);
  assert.equal(result.attemptedWeightKg, undefined);
  assert.equal(result.completedWeightKg, undefined);
  assert.equal(result.loadKind, movement.loadKind);
  assert.equal(training.workingVolumeKg(movement, result), 0);
  assert.equal(getExerciseMedia(movement).mediaType, 'none');
}
const failed = training.createResult(calibrated, 'failed', 70, undefined, 17.5, 17.5, 17.5);
assert.equal(failed.performedLoadKnown, false);
assert.equal(failed.completedWeightKg, undefined);
assert.equal(training.completedWorkingWeight(failed), 0, 'unknown performed load does not fabricate measured volume');
assert.equal(training.completedWorkingWeight({ targetWeightKg: 17.5 }), 17.5, 'legacy result compatibility unchanged');
const gym = equipmentPreset('gym', [], '2028-01-01');
const oldExercise = { ...calibrated, id: 'old-exercise', historyIdentity: undefined };
const old = { id: 'old-programme', name: 'Existing', createdAt: '', updatedAt: '', archived: false, version: 1, templates: [{ id: 'old-day', day: 'monday', title: 'Existing', focus: '', exercises: [oldExercise] }] };
const state = { programmes: [old], activeProgrammeId: old.id, sessions: [{ id: 'old-session', templateId: 'old-day', date: '2027-01-04', completed: true, results: [{ ...failed, exerciseId: 'old-exercise' }] }], progression: { 'old-exercise': { currentTargetWeightKg: 17.5 } }, equipmentProfiles: [gym], settings: { targetDate: '2000-01-01' }, backup: { lastExportAt: '2028-01-01T00:00:00Z' } };
assert.equal(currentBackupAvailable(state), true);
assert.equal(currentBackupAvailable({ ...state, backup: { ...state.backup, lastMeaningfulChangeAt: '2028-01-02T00:00:00Z' } }), false);
const makeDay = (day, index) => ({ id: `new-day-${index}`, day, title: day, focus: '', optional: day === 'saturday', equipmentProfileId: gym.id, exercises: [{ ...total, id: `new-total-${index}` }] });
const document = { format: 'tcc-programme-v1', programme: { id: 'new-programme', name: 'Synthetic exact-period import', ...period, trainingMode: 'progressive', templates: ['monday', 'tuesday', 'thursday', 'friday', 'saturday'].map(makeDay) } };
const text = JSON.stringify(document);
const prepared = prepareProgrammeImport(state, text, '2028-01-01T00:00:00Z');
assert.equal(prepared.ok, true, JSON.stringify(prepared.errors));
const next = prepared.next;
assert.equal(next.programmes.length, 2); assert.equal(next.activeProgrammeId, old.id);
for (const key of ['sessions', 'progression', 'settings']) assert.equal(next[key], state[key], `${key} preserved`);
assert.equal(next.programmes[0], old);
assert.equal(prepareProgrammeImport(next, text, 'later').ok, false, 'duplicate import cannot overwrite');
assert.equal(prepareProgrammeImport(state, JSON.stringify({ ...document, sessions: [] }), 'now').ok, false, 'whole-state fields refused');
const reopened = migratePackage2State(JSON.parse(JSON.stringify(next)));
assert.equal(reopened.programmes[1].endDate, period.endDate);
assert.equal(reopened.programmes[1].templates[0].exercises[0].loadMetadata.loadBasis, 'including-sled');
const active = { ...next, activeProgrammeId: 'new-programme' };
assert.equal(resolveEffectiveWorkoutForDate(active, '2028-01-31').kind, 'rest');
assert.equal(resolveEffectiveWorkoutForDate(active, '2028-02-01').kind, 'authored');
assert.equal(resolveEffectiveWorkoutForDate(active, '2028-03-16').kind, 'rest');
assert.equal(effectiveWeekSummary(active, '2028-03-15').planned, 2, 'partial final week excludes later workouts');
const orphan = [{ id: 'orphan', date: '2027-01-01', templateId: 'missing-day', results: [{ ...failed, exerciseId: 'unmapped', exerciseName: total.name }] }];
assert.equal(canonicaliseSessions(orphan, next.programmes[1].templates)[0].results[0].exerciseId, 'unmapped', 'new instance cannot adopt orphan by name');
const nonload = exerciseFromCatalogue('cat-camel', 'new-mobility');
const recap = deriveWorkoutRecap({ id: 'recap', exercises: [nonload] }, { results: [training.createResult(nonload, 'done', 70, undefined, 0, 0, 0)] }, 'kg');
assert.equal(recap.rows[0].detail, 'Done'); assert.equal(recap.workingVolume, undefined);
console.log('Exact dates, load basis, non-load evidence, additive import and legacy preservation tests passed');

const { calibrateProgrammeExercise } = require('../lib/prescription-calibration.ts');
const calibrationState = { ...active, programmes: [old, { ...active.programmes[1], templates: [{ ...active.programmes[1].templates[0], exercises: [pending] }] }] };
const calibration = calibrateProgrammeExercise(calibrationState, pending.id, 119, '2028-02-01');
assert.equal(calibration.programmes[1].templates[0].exercises[0].targetWeightKg, 119);
assert.equal(calibration.progression[pending.id].currentTargetWeightKg, 119);
assert.deepEqual(calibration.progression[pending.id].outcomeHistory, []);
assert.equal(calibration.sessions, state.sessions);
assert.equal(calibrateProgrammeExercise(calibration, pending.id, 115, 'later'), calibration, 'initial calibration cannot rewrite an established target');

const { validateProgrammeWizard, workoutDayDrafts } = require('../lib/programme.ts');
const plateOld = { ...old, templates: [{ ...old.templates[0], exercises: [{ ...total, loadMetadata: { ...total.loadMetadata, loadBasis: undefined }, id: 'old-exercise' }] }] };
const changedBasis = workoutDayDrafts(plateOld);
changedBasis[0].exercises[0].loadMetadata = { ...total.loadMetadata };
assert.ok(validateProgrammeWizard({ ...state, programmes: [plateOld] }, programmeDraft(plateOld), changedBasis, plateOld, plateOld.id).errors.some(error => /new exercise instance/.test(error)));

const malformedMode = structuredClone(document);
malformedMode.programme.templates[0].exercises[0].loadProgression = 'false';
assert.equal(prepareProgrammeImport(state, JSON.stringify(malformedMode), 'now').ok, false, 'a string false must not silently enable automatic progression');

const { lastWorkoutContext } = require('../lib/workout-context.ts');
assert.match(lastWorkoutContext(calibrated, failed, 'kg'), /performed load unrecorded/);
assert.doesNotMatch(lastWorkoutContext(calibrated, failed, 'kg'), /0 kg completed/);
