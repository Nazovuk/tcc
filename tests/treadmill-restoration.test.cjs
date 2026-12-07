require('./register-typescript.cjs');
const assert = require('node:assert/strict');
const { treadmillFixture, treadmillGymDays } = require('../e2e/treadmill-fixture.ts');
const { programmeDraft, workoutDayDrafts, exerciseDraft, exerciseFromDraft, validateExerciseDraft, validateProgrammeWizard, saveProgrammeWizard } = require('../lib/programme.ts');
const { exerciseFromCatalogue } = require('../lib/exercise-catalogue.ts');
const { evaluateWorkoutIntegrity } = require('../lib/workout-integrity.ts');
const { resolveEffectiveWorkoutForDate, effectiveWeekSummary, workoutRescheduleId } = require('../lib/workout-reschedule.ts');
const { createResult, applyProgressionResult, initialProgressionState, isWeightProgressionEligible } = require('../lib/training.ts');
const { deriveWorkoutRecap } = require('../lib/workout-recap.ts');
const { canonicalBackupExport, prepareBackupRestore } = require('../lib/backup-restore.ts');
const { migratePackage2State } = require('../lib/state-migration.ts');
const { createCloudStateSyncIntent, hydrateCloudState, prepareCloudImport } = require('../lib/cloud-sync.ts');
const existingBodyweight=exerciseFromCatalogue('controlled-pull-up','qa-legacy-non-load');
assert.equal(createResult(existingBodyweight,'failed',70,undefined,0,0,0).performedLoadKnown,false,'existing non-load failure metadata remains unchanged');
const state = treadmillFixture();
const programme = state.programmes.at(-1);
const days = workoutDayDrafts(programme);
for (const day of days.filter(day => treadmillGymDays.includes(day.day))) day.exercises.push({ ...exerciseFromCatalogue(`incline-walk-${day.day.slice(0,3)}`, `qa-added-${day.day}`, day.equipmentProfileId), targetDurationMinutes: 20, effectiveFromDate: '2028-02-02' });
assert.deepEqual(validateProgrammeWizard(state,programmeDraft(programme),days,programme).errors,[]);
const saved=saveProgrammeWizard(state,programmeDraft(programme),days,'edit',programme,programme.id,'2028-02-02T10:00:00Z');
assert.notEqual(saved,state);
for(const key of ['sessions','progression','activeProgrammeId','equipmentProfiles','settings']) assert.deepEqual(saved[key],state[key],key);
assert.deepEqual(saved.programmes[0],state.programmes[0]);
assert.deepEqual(saved.programmes.at(-1).templates.at(-1),programme.templates.at(-1),'Saturday unchanged');
assert.deepEqual(effectiveWeekSummary(saved,'2028-02-01'),effectiveWeekSummary(state,'2028-02-01'),'Consistency unchanged');
assert.deepEqual(evaluateWorkoutIntegrity(saved,'2028-02-03'),evaluateWorkoutIntegrity(state,'2028-02-03'),'completed historical expectations unchanged');
assert.equal(resolveEffectiveWorkoutForDate(saved,'2028-02-01').template.exercises.length,1);
for(const date of ['2028-02-07','2028-02-08','2028-02-03','2028-02-04']){
 const occurrence=resolveEffectiveWorkoutForDate(saved,date); assert.equal(occurrence.template.exercises.length,2);
 const walk=occurrence.template.exercises.at(-1);assert.equal(walk.targetDurationMinutes,20);assert.equal(walk.prescriptionKind,'duration');assert.equal(walk.targetReps,'');assert.equal(isWeightProgressionEligible(walk),false);
 const draft=exerciseDraft(walk);assert.deepEqual(validateExerciseDraft(draft,saved.equipmentProfiles),{});assert.deepEqual(exerciseFromDraft({...draft,note:'Walk comfortably.'}),{...walk,note:'Walk comfortably.'});
 for(const status of ['done','failed']){const progress=initialProgressionState(walk);const next=applyProgressionResult({exercise:walk,progress,status,today:date,history:[]});assert.equal(next.nextWeightKg,0);assert.deepEqual(next.progress,progress);const result=createResult(walk,status,70,undefined,0,0,0);assert.equal(result.targetDurationMinutes,20);assert.equal(result.attemptedWeightKg,undefined);assert.equal(result.completedWeightKg,undefined);assert.equal(result.status,status);assert.match(deriveWorkoutRecap(occurrence.template,{results:[result]},'kg').rows[0].detail,/Target 20 min/);}
}
const invalidDays=structuredClone(days);invalidDays.find(d=>d.day==='tuesday').exercises.at(-1).effectiveFromDate='2028-02-01';assert.ok(validateProgrammeWizard(state,programmeDraft(programme),invalidDays,programme).errors.some(e=>e.includes('after existing recorded sessions')));
const moved=structuredClone(saved);moved.workoutReschedules=[{id:workoutRescheduleId(programme.id,'2028-02-01','qa-treadmill-tuesday'),programmeId:programme.id,sourceDate:'2028-02-01',sourceTemplateId:'qa-treadmill-tuesday',targetDate:'2028-02-02',createdAt:'2028-01-31'}];assert.equal(resolveEffectiveWorkoutForDate(moved,'2028-02-02').template.exercises.length,2,'moved occurrence uses physical date');
const walk=saved.programmes.at(-1).templates[0].exercises.at(-1);
for(const value of ['','0','-1','NaN','Infinity'])assert.ok(validateExerciseDraft({...exerciseDraft(walk),targetDurationMinutes:value}).targetDurationMinutes);
assert.ok(validateExerciseDraft({...exerciseDraft(walk),effectiveFromDate:'2028-02-30'}).effectiveFromDate);
const backup=canonicalBackupExport(saved,'2028-02-03T10:00:00Z');
const prepared=prepareBackupRestore(JSON.stringify(backup),v=>({...v,...migratePackage2State(v)}));assert.equal(prepared.ok,true);assert.deepEqual(JSON.parse(JSON.stringify(prepared.normalized.programmes)),JSON.parse(JSON.stringify(saved.programmes)));assert.deepEqual(JSON.parse(JSON.stringify(prepared.normalized.sessions)),JSON.parse(JSON.stringify(saved.sessions)));
const intent=createCloudStateSyncIntent(state,saved,{});assert.ok(intent.domains.includes('programme'));assert.ok(intent.domains.every(domain=>['programme','progression'].includes(domain)));
const cloud=prepareCloudImport(saved,'00000000-0000-4000-a000-000000000001','UTC');
const hydrated=hydrateCloudState(saved,{state:cloud.cloudState,sessions:cloud.sessions,results:cloud.results,measurements:cloud.measurements});
assert.deepEqual(JSON.parse(JSON.stringify(hydrated.programmes)),JSON.parse(JSON.stringify(saved.programmes)));
assert.ok(JSON.stringify(cloud.cloudState).includes('targetDurationMinutes'));assert.ok(JSON.stringify(cloud.cloudState).includes('effectiveFromDate'));
const invalidBackup=JSON.parse(JSON.stringify(saved));invalidBackup.programmes.at(-1).templates[0].exercises.at(-1).targetDurationMinutes=0;
assert.equal(prepareBackupRestore(JSON.stringify(invalidBackup),v=>({...v,...migratePackage2State(v)})).ok,false);
const previousCloud=prepareCloudImport(state,'00000000-0000-4000-a000-000000000001','UTC');
for(const [id,progress] of Object.entries(previousCloud.cloudState.state_payload.progression)) assert.deepEqual(cloud.cloudState.state_payload.progression[id],progress,'existing Cloud progression preserved');
assert.deepEqual(migratePackage2State(saved).programmes,saved.programmes);
const withTimedOutcomes=structuredClone(saved);
for(const [date,status] of [['2028-02-07','done'],['2028-02-14','failed']]) {
 const template=resolveEffectiveWorkoutForDate(saved,date).template;
 withTimedOutcomes.sessions.push({id:'timed-outcome-'+status,templateId:template.id,date,readiness:{sleep:'good',energy:'normal',jointPain:false},completed:true,results:template.exercises.map(exercise=>({...createResult(exercise,exercise.prescriptionKind==='duration'?status:'done',70,undefined,exercise.targetWeightKg,exercise.targetWeightKg,exercise.targetWeightKg),completedAt:date+'T12:00:00.000Z'}))});
}
const timedCloud=prepareCloudImport(withTimedOutcomes,'00000000-0000-4000-a000-000000000001','UTC');
const timedHydrated=hydrateCloudState(withTimedOutcomes,{state:timedCloud.cloudState,sessions:timedCloud.sessions,results:timedCloud.results,measurements:timedCloud.measurements});
const timedBackup=prepareBackupRestore(JSON.stringify(canonicalBackupExport(withTimedOutcomes,'2028-02-15T10:00:00Z')),v=>({...v,...migratePackage2State(v)}));assert.equal(timedBackup.ok,true);
for(const candidate of [timedHydrated,timedBackup.normalized]) for(const status of ['done','failed']) {
 const result=candidate.sessions.find(session=>session.id==='timed-outcome-'+status).results.find(result=>result.prescriptionKind==='duration');
 assert.equal(result.status,status);assert.equal(result.targetDurationMinutes,20);assert.equal(result.attemptedWeightKg,undefined);assert.equal(result.completedWeightKg,undefined);
}
console.log('Timed treadmill, forward dates, all four Gym days, Home, historical completion, Done/Fail, hydration, Cloud payload and backup tests passed');

const replacementDays = workoutDayDrafts(programme);
const tuesday = replacementDays.find(day => day.day === 'tuesday');
const originalStrength = tuesday.exercises[0];
tuesday.exercises[0] = exerciseFromDraft({ ...exerciseDraft(originalStrength), effectiveUntilDate: '2028-02-01' });
assert.deepEqual(tuesday.exercises[0], { ...originalStrength.source, effectiveUntilDate: '2028-02-01' });
tuesday.exercises.push({
  ...exerciseFromCatalogue('shoulder-press', 'qa-replacement-press', tuesday.equipmentProfileId),
  targetWeightKg: 90,
  effectiveFromDate: '2028-02-02'
});
const replacement = saveProgrammeWizard(state, programmeDraft(programme), replacementDays, 'edit', programme, programme.id, '2028-02-02T10:00:00Z');
assert.notEqual(replacement, state);
assert.deepEqual(replacement.sessions, state.sessions);
assert.deepEqual(replacement.progression, state.progression);
assert.deepEqual(evaluateWorkoutIntegrity(replacement, '2028-02-03'), evaluateWorkoutIntegrity(state, '2028-02-03'));
assert.equal(resolveEffectiveWorkoutForDate(replacement, '2028-02-01').template.exercises[0].id, tuesday.exercises[0].id);
assert.deepEqual(resolveEffectiveWorkoutForDate(replacement, '2028-02-08').template.exercises.map(exercise => exercise.id), ['qa-replacement-press']);
const replacementBackup = prepareBackupRestore(JSON.stringify(canonicalBackupExport(replacement)), v => ({ ...v, ...migratePackage2State(v) }));
assert.equal(replacementBackup.ok, true);
assert.equal(replacementBackup.normalized.programmes.at(-1).templates.find(t => t.day === 'tuesday').exercises[0].effectiveUntilDate, '2028-02-01');
tuesday.exercises[0].effectiveUntilDate = '2028-01-31';
assert.ok(validateProgrammeWizard(state, programmeDraft(programme), replacementDays, programme).errors.some(error => error.includes('which recorded workouts include')));

const { plannedWorkoutEnergy } = require('../lib/workout-energy-preview.ts');
const { upperAEnergyFixture } = require('../e2e/upper-a-energy-fixture.ts');
const upper = upperAEnergyFixture().programmes.at(-1).templates[0];
const upperBefore = structuredClone(upper);
assert.deepEqual(plannedWorkoutEnergy(upper, 82), {
  strength: { minutes: 35, kcal: 120 }, cardio: { minutes: 20, kcal: 68 }, total: 188
});
assert.deepEqual(upper, upperBefore, 'calculating the preview is read-only');
const noCardio = { ...upper, exercises: upper.exercises.slice(0, 7) };
assert.deepEqual(plannedWorkoutEnergy(noCardio, 82).cardio, { minutes: 0, kcal: 0 });
const legacyWalk = { ...upper.exercises.at(-1), prescriptionKind: undefined, durationMinutes: 25, met: 6.2 };
assert.deepEqual(plannedWorkoutEnergy({ ...upper, exercises: [legacyWalk] }, 82).cardio, { minutes: 25, kcal: 178 });
const custom = { ...upper.exercises.at(-1), id: 'custom-cardio', catalogueId: undefined, name: 'Custom cardio' };
assert.deepEqual(plannedWorkoutEnergy({ ...upper, exercises: [custom] }, 82).cardio, { minutes: 20, kcal: null });
assert.equal(plannedWorkoutEnergy({ ...upper, exercises: [custom] }, 82).total, null);
assert.equal(plannedWorkoutEnergy(upper, 0).total, null);
assert.equal(plannedWorkoutEnergy({ ...upper, exercises: [{ ...upper.exercises.at(-1), targetDurationMinutes: 0 }] }, 82).total, null);
assert.equal(plannedWorkoutEnergy(upper, 90).total, 206);
console.log('Upper A pre-session active calories, timed/legacy cardio, missing inputs and read-only checks passed');
