require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { defaultAICoachState } = require("../lib/ai-coach.ts");
const { initialProgressionState } = require("../lib/training.ts");
const { defaultSettings, workoutTemplates } = require("../data/seed.ts");
const { cloudCapabilityStatus, cloudMutationChanges, cloudMutationFingerprints, cloudStateDomainChanges, cloudStateDomainFingerprints, createCloudStateBackfillIntent, createCloudStatePatch, createCloudStateSyncIntent, decideCloudBootstrap, fullCloudMigrationIsAllowed, hydrateCloudState, prepareCloudImport, resolveCloudStatePatch, stableCloudId, summarizeLocalData } = require("../lib/cloud-sync.ts");

const exercises = workoutTemplates.flatMap((template) => template.exercises);
const progression = Object.fromEntries(exercises.map((exercise) => [exercise.id, initialProgressionState(exercise)]));
const legPress = exercises.find((exercise) => exercise.id === "leg-press");
const fixture = {
  schemaVersion: 3,
  templates: workoutTemplates,
  sessions: [{
    id: "session-leg-press-300",
    templateId: "lower-strength",
    date: "2026-07-20",
    readiness: { sleep: "good", energy: "high", jointPain: false },
    completed: true,
    results: [{ exerciseId: "leg-press-machine", exerciseName: "Leg Press", status: "done", completedAt: "2026-07-20T12:00:00.000Z", targetWeightKg: 290, nextWeightKg: 300, calories: 45 }]
  }],
  metrics: [{
    id: "metric-zero-waist",
    date: "2026-07-21",
    weightKg: 88,
    waistCm: 0,
    neckCm: 40,
    chestCm: 101,
    thighCm: 58,
    notes: "Zero is deliberate test data.",
    photoMetadata: { front: { viewType: "front", captureDate: "2026-07-21", checkInId: "metric-zero-waist", userMarkedComparability: "comparable" } }
  }],
  settings: defaultSettings,
  exerciseNotes: {},
  deloadDates: [],
  progression,
  aiCoach: defaultAICoachState,
  userProfile: {
    id: "profile-1",
    displayName: "Test User",
    avatarDataUrl: "data:image/jpeg;base64,avatar-fixture",
    preferredWeightUnit: "kg",
    preferredMeasurementUnit: "cm",
    setupComplete: true,
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-31T00:00:00.000Z"
  },
  initialAssessment: {
    id: "assessment-1",
    bodyWeightKg: 87,
    waistCm: 96,
    measurementDate: "2026-05-10",
    createdAt: "2026-05-10T08:00:00.000Z",
    updatedAt: "2026-05-10T08:00:00.000Z"
  },
  equipmentProfiles: [{
    id: "equipment-home",
    name: "Home",
    active: true,
    availableEquipment: ["dumbbells", "exercise-mat"],
    constraints: { maxDumbbellWeightKg: 20, availableLoadsKg: [5, 10, 15, 20] },
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-31T00:00:00.000Z"
  }],
  backup: {}
};

const summary = summarizeLocalData(fixture);
assert.deepEqual(summary, { sessions: 1, exerciseResults: 1, bodyMeasurements: 1, progressPhotosKeptLocal: 0, invalidRecords: 0 }, "local summary preserves durable count categories");
assert.equal(stableCloudId("session", "same-local-id"), stableCloudId("session", "same-local-id"), "stable IDs repeat deterministically");
assert.notEqual(stableCloudId("session", "same-local-id"), stableCloudId("result", "same-local-id"), "stable IDs are namespace scoped");
assert.equal(decideCloudBootstrap(null, "user-1", 0), "hydrate-cloud", "a fresh authenticated session hydrates the cloud snapshot even when local legacy data exists");
assert.equal(decideCloudBootstrap("user-1", "user-1", 0), "hydrate-cloud", "an existing session refreshes the same account from cloud instead of retaining stale local state");
assert.equal(decideCloudBootstrap("user-1", "user-1", 1), "preserve-local", "pending local mutations are preserved until they are delivered");
assert.equal(decideCloudBootstrap("user-1", "user-2", 0), "isolate-account", "a different account cannot inherit the prior account cache");
assert.equal(fullCloudMigrationIsAllowed(null), true, "a user without cloud state may perform the initial full migration");
assert.equal(fullCloudMigrationIsAllowed({ migration_status: "not_started" }), true, "an explicitly incomplete cloud migration may be completed");
assert.equal(fullCloudMigrationIsAllowed({ migration_status: "complete" }), false, "a fresh or stale client cannot overwrite an established cloud snapshot through the migration path");
assert.doesNotMatch(fs.readFileSync("lib/cloud-sync.ts", "utf8"), /cloud_sync_queue|cloud_sync_conflicts/, "canonical cloud sync has no PostgreSQL queue or conflict-table dependency");
global.indexedDB = {};
const capabilityResources = [];
const capabilityClient = { from(resource) { capabilityResources.push(resource); return { select() { return { limit: async () => ({ error: null }) }; } }; } };
void cloudCapabilityStatus(capabilityClient).then((capability) => {
  assert.equal(capability.state, "ready", "cloud capability is ready when repository-backed resources are readable");
  assert.equal(capability.serverReady, true, "server capability is independent from an empty IndexedDB queue");
  assert.deepEqual(capabilityResources, ["cloud_user_state", "workout_sessions", "exercise_results", "body_measurements", "tcc_tombstones", "cloud_user_state"], "capability checks include the domain-revision migration capability");
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
delete global.indexedDB;

const prepared = prepareCloudImport(fixture, "00000000-0000-4000-a000-000000000001", "Europe/London");
const cloudPayloadFixture = JSON.stringify(prepared.cloudState.state_payload);
assert.equal(cloudPayloadFixture.includes("bodyMeasurements"), false, "new cloud state patches do not duplicate canonical body-check-in records");
assert.equal(prepared.cloudState.state_payload.programmes[0].trainingMode, "progressive", "the canonical cloud payload preserves the default training mode");
assert.equal(prepared.cloudState.state_payload.userProfile.avatarDataUrl, fixture.userProfile.avatarDataUrl, "avatar is included in the canonical cloud payload");
assert.equal(prepared.cloudState.state_payload.initialAssessment.id, fixture.initialAssessment.id, "initial assessment is an explicit canonical cloud field");
assert.equal(prepared.cloudState.state_payload.equipmentProfiles[0].id, fixture.equipmentProfiles[0].id, "equipment profile stable IDs enter the canonical cloud payload unchanged");
assert.deepEqual(prepared.cloudState.state_payload.workoutReschedules, [], "schedule domain is explicit and empty for legacy states");
assert.doesNotMatch(JSON.stringify({ initialAssessment: prepared.cloudState.state_payload.initialAssessment, equipmentProfiles: prepared.cloudState.state_payload.equipmentProfiles }), /photo|blob|token|providerSecret/i, "new configuration domains contain no photos, blobs, tokens, or provider secrets");
assert.equal(prepared.results[0].exercise_id, "leg-press", "legacy exercise IDs are canonicalised before upload");
assert.equal(prepared.results[0].next_weight_kg, 300, "300 kg-class Leg Press next-weight evidence survives migration preparation");
assert.equal(prepared.measurements[0].waist_cm, 0, "zero measurements remain zero rather than being treated as missing");
assert.equal(prepared.measurements[0].neck_cm, 40, "neck is a durable typed body field");
assert.equal(prepared.measurements[0].chest_cm, 101, "chest is a durable typed body field");
assert.equal(prepared.measurements[0].thigh_cm, 58, "thigh is a durable typed body field");
assert.equal(prepared.measurements[0].notes, "Zero is deliberate test data.", "notes are a durable typed body field");
assert.equal(prepared.measurements[0].photo_metadata.front.viewType, "front", "photo metadata is durable while photo files stay local");
assert.equal(prepared.measurements[0].measurement_payload.bodyWeightKg, 88, "the canonical row payload retains fields not represented by typed cloud columns");
assert.equal(prepared.measurements[0].measurement_payload.photoFront, undefined, "device-local photo bytes never enter the cloud row payload");
const sparseBody = prepareCloudImport({ ...fixture, metrics: [{ id: "metric-missing", date: "2026-07-22", weightKg: Number.NaN, waistCm: Number.NaN }] }, "00000000-0000-4000-a000-000000000001", "Europe/London");
assert.equal(sparseBody.measurements.length, 0, "invalid required body values are excluded rather than converted to zero");

const freshLocal = { ...fixture, initialAssessment: undefined, equipmentProfiles: [] };
const hydrated = hydrateCloudState(freshLocal, { state: prepared.cloudState, sessions: prepared.sessions, results: prepared.results, measurements: prepared.measurements });
assert.equal(hydrated.sessions[0].results[0].exerciseId, "leg-press", "cloud hydration retains canonical exercise IDs");
assert.equal(hydrated.progression["leg-press"].currentTargetWeightKg, 300, "completed cloud history wins over template default progression");
assert.equal(hydrated.metrics.length, 0, "legacy metrics are no longer a writable cloud hydration target");
assert.equal(hydrated.bodyMeasurements[0].waistCm, 0, "cloud hydration preserves zero instead of converting it to missing");
assert.equal(hydrated.bodyMeasurements[0].neckCm, 40, "cloud hydration preserves neck");
assert.equal(hydrated.bodyMeasurements[0].chestCm, 101, "cloud hydration preserves chest");
assert.equal(hydrated.bodyMeasurements[0].leftThighCm, 58, "legacy thigh data remains available in the canonical shape");
assert.equal(hydrated.userProfile.avatarDataUrl, fixture.userProfile.avatarDataUrl, "avatar survives cloud hydration");
assert.deepEqual(hydrated.initialAssessment, fixture.initialAssessment, "fresh hydration restores the canonical initial assessment exactly");
assert.deepEqual(hydrated.equipmentProfiles, fixture.equipmentProfiles, "fresh hydration restores equipment profiles and stable IDs exactly");
const screenAwakeOff = { ...fixture, settings: { ...fixture.settings, keepScreenAwake: false } };
const screenAwakeOffPrepared = prepareCloudImport(screenAwakeOff, "00000000-0000-4000-a000-000000000001", "Europe/London");
assert.equal(createCloudStatePatch(fixture, screenAwakeOff)["settings:keepScreenAwake"], false, "explicit false is emitted as a settings domain value");
const screenAwakeOffHydrated = hydrateCloudState(fixture, { state: screenAwakeOffPrepared.cloudState, sessions: screenAwakeOffPrepared.sessions, results: screenAwakeOffPrepared.results, measurements: screenAwakeOffPrepared.measurements });
assert.equal(screenAwakeOffHydrated.settings.keepScreenAwake, false, "explicit false survives cloud hydration");
const legacySettingsState = JSON.parse(JSON.stringify(prepared.cloudState));
delete legacySettingsState.state_payload.settings.keepScreenAwake;
const legacySettingsHydrated = hydrateCloudState(fixture, { state: legacySettingsState, sessions: prepared.sessions, results: prepared.results, measurements: prepared.measurements });
assert.equal(legacySettingsHydrated.settings.keepScreenAwake, true, "legacy cloud settings missing the field resolve to the canonical default");
assert.equal(hydrateCloudState(hydrated, { state: prepared.cloudState, sessions: prepared.sessions, results: prepared.results, measurements: prepared.measurements }).sessions.length, 1, "repeat hydration does not duplicate sessions");
const staleLocal = { ...fixture, bodyMeasurements: [{ id: "local-only", date: "2026-08-01", bodyWeightKg: 70, waistCm: 80 }] };
const cloudOnly = hydrateCloudState(staleLocal, { state: prepared.cloudState, sessions: prepared.sessions, results: prepared.results, measurements: prepared.measurements });
assert.equal(cloudOnly.bodyMeasurements.some((item) => item.id === "local-only"), false, "authoritative cloud bootstrap does not retain stale local-only check-ins");
const explicitEmptyProgrammeState = JSON.parse(JSON.stringify(prepared.cloudState));
explicitEmptyProgrammeState.state_payload.programmes = [];
explicitEmptyProgrammeState.state_payload.activeProgrammeId = null;
explicitEmptyProgrammeState.state_domain_revisions = { programme: 1 };
const explicitEmptyProgramme = hydrateCloudState(fixture, { state: explicitEmptyProgrammeState, sessions: prepared.sessions, results: prepared.results, measurements: prepared.measurements });
assert.deepEqual(explicitEmptyProgramme.programmes, [], "an explicit canonical zero-programme state is not silently resurrected from an established local cache");
assert.equal(explicitEmptyProgramme.activeProgrammeId, undefined, "an explicit null active programme does not retain an orphaned local active ID");
assert.equal(explicitEmptyProgramme.sessions.length, fixture.sessions.length, "programme hydration does not discard independent workout history");
assert.deepEqual(Object.keys(createCloudStatePatch(fixture, { ...fixture, settings: { ...fixture.settings, bodyweightKg: 90 } })), ["settings:bodyweightKg"], "independent settings changes are emitted as a narrow cloud patch");
const assessmentEdit = { ...fixture.initialAssessment, waistCm: 94, updatedAt: "2026-08-09T10:00:00.000Z" };
assert.deepEqual(Object.keys(createCloudStatePatch(fixture, { ...fixture, initialAssessment: assessmentEdit })), ["initial-assessment"], "initial assessment edits emit only their explicit domain");
assert.deepEqual(createCloudStateSyncIntent(fixture, { ...fixture, initialAssessment: assessmentEdit }, { "initial-assessment": 4 }), { domains: ["initial-assessment"], expectedRevisions: { "initial-assessment": 4 } }, "pending assessment edits retain the server revision observed before the local change");
const equipmentEdit = [{ ...fixture.equipmentProfiles[0], name: "Home Gym", updatedAt: "2026-08-09T10:00:00.000Z" }];
assert.deepEqual(Object.keys(createCloudStatePatch(fixture, { ...fixture, equipmentProfiles: equipmentEdit })), ["equipment-profiles"], "equipment profile edits emit only their explicit domain");
assert.deepEqual(createCloudStateSyncIntent(fixture, { ...fixture, equipmentProfiles: equipmentEdit }, { "equipment-profiles": 2 }), { domains: ["equipment-profiles"], expectedRevisions: { "equipment-profiles": 2 } }, "pending equipment edits retain the server revision observed before the local change");
const scheduleValue = { id: "programme-a:2026-08-05:wednesday-template", programmeId: "programme-a", sourceDate: "2026-08-05", sourceTemplateId: "wednesday-template", targetDate: "2026-08-06" };
const scheduleState = { ...fixture, workoutReschedules: [scheduleValue] };
assert.deepEqual(Object.keys(createCloudStatePatch(fixture, scheduleState)), ["schedule"], "reschedules use an independent schedule cloud domain");
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(fixture), cloudStateDomainFingerprints(scheduleState)), ["schedule"], "controller mutation detection derives schedule ownership from the canonical cloud domain map");
const rescheduledAgain = { ...scheduleState, workoutReschedules: [{ ...scheduleValue, targetDate: "2026-08-07" }] };
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(scheduleState), cloudStateDomainFingerprints(rescheduledAgain)), ["schedule"], "updating one deterministic reschedule queues only schedule");
const rescheduleCancelled = { ...rescheduledAgain, workoutReschedules: [] };
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(rescheduledAgain), cloudStateDomainFingerprints(rescheduleCancelled)), ["schedule"], "cancelling a reschedule queues only schedule");
const bodyGoalCreated = { ...fixture, bodyGoal: { targetWeightKg: 82, targetWaistCm: null, targetBodyFatPercent: null, targetDate: null, updatedAt: "2026-08-20T10:00:00.000Z" } };
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(fixture), cloudStateDomainFingerprints(bodyGoalCreated)), ["body-goal"], "body-goal creation queues only body-goal");
const bodyGoalUpdated = { ...bodyGoalCreated, bodyGoal: { ...bodyGoalCreated.bodyGoal, targetWeightKg: 80, updatedAt: "2026-08-21T10:00:00.000Z" } };
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(bodyGoalCreated), cloudStateDomainFingerprints(bodyGoalUpdated)), ["body-goal"], "body-goal updates queue only body-goal");
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(bodyGoalUpdated), cloudStateDomainFingerprints({ ...bodyGoalUpdated, bodyGoal: undefined })), ["body-goal"], "clearing a body goal queues only body-goal");
const visualProgressSelected = { ...fixture, visualProgress: { baselineCheckInId: "check-in-1" } };
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(fixture), cloudStateDomainFingerprints(visualProgressSelected)), ["visual-progress"], "visual progress changes queue only visual-progress");
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(visualProgressSelected), cloudStateDomainFingerprints({ ...visualProgressSelected, visualProgress: { baselineCheckInId: null } })), ["visual-progress"], "clearing visual progress queues only visual-progress");
const programmeChanged = { ...fixture, templates: fixture.templates.map((template, index) => index === 0 ? { ...template, name: "Changed programme template" } : template) };
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(fixture), cloudStateDomainFingerprints(programmeChanged)), ["programme"], "programme mutations remain isolated");
const progressionExerciseId = Object.keys(fixture.progression).find((exerciseId) => exerciseId !== "leg-press");
const progressionChanged = { ...fixture, progression: { ...fixture.progression, [progressionExerciseId]: { ...fixture.progression[progressionExerciseId], currentTargetWeightKg: fixture.progression[progressionExerciseId].currentTargetWeightKg + 5 } } };
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(fixture), cloudStateDomainFingerprints(progressionChanged)), ["progression"], "progression mutations remain isolated");
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(fixture), cloudStateDomainFingerprints(screenAwakeOff)), ["settings:keepScreenAwake"], "settings remain field-scoped in controller detection");
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(fixture), cloudStateDomainFingerprints({ ...fixture, backup: { exportedAt: "2026-08-20T10:00:00.000Z" } })), [], "transient backup metadata queues no cloud domain");
const multipleDomains = { ...scheduleState, bodyGoal: bodyGoalCreated.bodyGoal, visualProgress: visualProgressSelected.visualProgress };
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(fixture), cloudStateDomainFingerprints(multipleDomains)).sort(), ["body-goal", "schedule", "visual-progress"], "independent canonical mutations keep their Cloud conflict domains isolated");
assert.deepEqual(cloudStateDomainChanges(cloudStateDomainFingerprints(fixture), cloudStateDomainFingerprints(fixture)), [], "unchanged canonical state creates no duplicate cloud mutation");
assert.deepEqual(cloudMutationChanges(cloudMutationFingerprints(fixture), cloudMutationFingerprints({ ...fixture, sessions: [...fixture.sessions, { id: "session-local-only", templateId: "upper-strength", date: "2026-08-20", readiness: {}, results: [], completed: false } ] })), { stateDomains: [], workoutHistory: true, bodyMeasurements: false, tombstones: false }, "workout history remains an explicit delivery trigger without inventing a mutable-state domain");
assert.deepEqual(cloudMutationChanges(cloudMutationFingerprints(fixture), cloudMutationFingerprints({ ...fixture, bodyMeasurements: [{ id: "measurement-local-only", date: "2026-08-20", bodyWeightKg: 80, waistCm: 90 }] })), { stateDomains: [], workoutHistory: false, bodyMeasurements: true, tombstones: false }, "body check-ins remain an explicit delivery trigger without inventing a mutable-state domain");
assert.deepEqual(cloudMutationChanges(cloudMutationFingerprints(fixture), cloudMutationFingerprints({ ...fixture, tombstones: [{ id: "tombstone-local-only", entityType: "body_measurement", clientEntityId: "measurement-local-only", deletedAt: "2026-08-20T10:00:00.000Z" }] })), { stateDomains: [], workoutHistory: false, bodyMeasurements: false, tombstones: true }, "tombstones remain an explicit delivery trigger without entering the cloud-state domain map");
assert.deepEqual(resolveCloudStatePatch({}, {}, { schedule: [scheduleValue] }, { schedule: 0 }).payload.workoutReschedules, [scheduleValue], "schedule conflicts use existing server-wins domain revision semantics");
const deviceAScheduleIntent = createCloudStateSyncIntent(fixture, scheduleState, { schedule: 4 });
assert.deepEqual(deviceAScheduleIntent, { domains: ["schedule"], expectedRevisions: { schedule: 4 } }, "offline schedule delivery retains only its observed schedule revision");
const deviceASchedule = resolveCloudStatePatch(prepared.cloudState.state_payload, {}, createCloudStatePatch(fixture, scheduleState), { schedule: 0 });
const deviceBFromSchedule = hydrateCloudState(fixture, { state: { ...prepared.cloudState, state_payload: deviceASchedule.payload, state_domain_revisions: deviceASchedule.revisions }, sessions: prepared.sessions, results: prepared.results, measurements: prepared.measurements });
assert.deepEqual(deviceBFromSchedule.workoutReschedules, scheduleState.workoutReschedules, "a second device hydrates the canonical schedule mutation");
const deviceABodyGoal = resolveCloudStatePatch(prepared.cloudState.state_payload, {}, createCloudStatePatch(fixture, bodyGoalCreated), { "body-goal": 0 });
const deviceBFromBodyGoal = hydrateCloudState(fixture, { state: { ...prepared.cloudState, state_payload: deviceABodyGoal.payload, state_domain_revisions: deviceABodyGoal.revisions }, sessions: prepared.sessions, results: prepared.results, measurements: prepared.measurements });
assert.deepEqual(deviceBFromBodyGoal.bodyGoal, bodyGoalCreated.bodyGoal, "a second device hydrates the canonical body-goal mutation");
const deviceAVisualProgress = resolveCloudStatePatch(prepared.cloudState.state_payload, {}, createCloudStatePatch(fixture, visualProgressSelected), { "visual-progress": 0 });
const deviceBFromVisualProgress = hydrateCloudState(fixture, { state: { ...prepared.cloudState, state_payload: deviceAVisualProgress.payload, state_domain_revisions: deviceAVisualProgress.revisions }, sessions: prepared.sessions, results: prepared.results, measurements: prepared.measurements });
assert.deepEqual(deviceBFromVisualProgress.visualProgress, visualProgressSelected.visualProgress, "a second device hydrates the canonical visual-progress mutation");
const staleSchedule = resolveCloudStatePatch(deviceASchedule.payload, deviceASchedule.revisions, createCloudStatePatch(fixture, rescheduledAgain), { schedule: 0 });
assert.equal(staleSchedule.conflicts[0]?.domain, "schedule", "a stale concurrent schedule update retains existing server-wins conflict behavior");
assert.deepEqual(staleSchedule.payload.workoutReschedules, scheduleState.workoutReschedules, "a stale schedule update cannot create a duplicate override");
const emptyLocal = { ...fixture, initialAssessment: undefined, equipmentProfiles: [] };
assert.equal(Object.hasOwn(createCloudStatePatch(undefined, emptyLocal), "initial-assessment"), false, "an absent assessment is not fabricated during first cloud migration");
assert.equal(Object.hasOwn(createCloudStatePatch(undefined, emptyLocal), "equipment-profiles"), false, "an empty default equipment list is not fabricated during first cloud migration");
assert.equal(createCloudStatePatch(undefined, emptyLocal, true)["initial-assessment"], null, "a queued assessment removal remains deliverable after reload");
assert.deepEqual(createCloudStatePatch(undefined, emptyLocal, true)["equipment-profiles"], [], "a queued last-profile deletion remains deliverable after reload");
const olderCloudState = JSON.parse(JSON.stringify(prepared.cloudState));
delete olderCloudState.state_payload.initialAssessment;
delete olderCloudState.state_payload.equipmentProfiles;
const compatibleHydration = hydrateCloudState(fixture, { state: olderCloudState, sessions: prepared.sessions, results: prepared.results, measurements: prepared.measurements });
assert.deepEqual(compatibleHydration.initialAssessment, fixture.initialAssessment, "older cloud rows without the new domain preserve compatible local assessment state");
assert.deepEqual(compatibleHydration.equipmentProfiles, fixture.equipmentProfiles, "older cloud rows without the new domain preserve compatible local equipment state");
olderCloudState.state_domain_revisions = { "initial-assessment": 4, "equipment-profiles": 2, programme: 7 };
const backfillIntent = createCloudStateBackfillIntent(fixture, olderCloudState);
assert.deepEqual(backfillIntent, {
  domains: ["initial-assessment", "equipment-profiles"],
  expectedRevisions: { "initial-assessment": 4, "equipment-profiles": 2 }
}, "legacy cloud rows queue one normal revision-aware backfill intent for meaningful local domains");
const backfillPatch = {
  "initial-assessment": createCloudStatePatch(undefined, fixture, true)["initial-assessment"],
  "equipment-profiles": createCloudStatePatch(undefined, fixture, true)["equipment-profiles"]
};
const backfilled = resolveCloudStatePatch(olderCloudState.state_payload, olderCloudState.state_domain_revisions, backfillPatch, backfillIntent.expectedRevisions);
assert.deepEqual(backfilled.payload.initialAssessment, fixture.initialAssessment, "assessment backfill writes the established canonical value");
assert.deepEqual(backfilled.payload.equipmentProfiles, fixture.equipmentProfiles, "equipment backfill writes the established canonical value");
assert.deepEqual(backfilled.payload.programmes, olderCloudState.state_payload.programmes, "backfill does not touch programme state");
assert.deepEqual(backfilled.payload.aiCoachPreferences, olderCloudState.state_payload.aiCoachPreferences, "backfill does not touch AI state");
assert.deepEqual(createCloudStateBackfillIntent(fixture, { ...olderCloudState, state_payload: backfilled.payload, state_domain_revisions: backfilled.revisions }), { domains: [], expectedRevisions: {} }, "successful backfill is not queued again");
assert.deepEqual(createCloudStateBackfillIntent(fixture, olderCloudState, ["initial-assessment"]), {
  domains: ["equipment-profiles"],
  expectedRevisions: { "equipment-profiles": 2 }
}, "an existing pending domain mutation prevents only its duplicate backfill");
assert.deepEqual(createCloudStateBackfillIntent(emptyLocal, olderCloudState), { domains: [], expectedRevisions: {} }, "a fresh client does not backfill absent or empty defaults");
const explicitDeletionState = {
  ...olderCloudState,
  state_payload: { ...olderCloudState.state_payload, initialAssessment: null, equipmentProfiles: [] }
};
assert.deepEqual(createCloudStateBackfillIntent(fixture, explicitDeletionState), { domains: [], expectedRevisions: {} }, "explicit null and empty-array deletions are authoritative and distinct from missing keys");

const controller = fs.readFileSync("components/cloud-sync-controller.tsx", "utf8");
assert.match(controller, /cloudMutationFingerprints/, "controller combines canonical cloud-state domains with separate history, check-in and tombstone delivery fingerprints");
assert.match(controller, /cloudMutationChanges\(initialFingerprints\.current, nextFingerprints\)/, "controller queues only when canonical Cloud state or a durable row delivery source changes");
assert.match(controller, /createCloudStateBackfillIntent\(latestState\.current, snapshot\.state, pendingDomains\)/, "bootstrap detects missing established cloud domains before hydration hides the difference");
assert.match(controller, /if \(backfillIntent\.domains\.length\)[\s\S]*enqueueCloudMutation\(id,[\s\S]*stateDomains: backfillIntent\.domains,[\s\S]*expectedRevisions: backfillIntent\.expectedRevisions/, "bootstrap delivers backfill through the existing revision-aware queue");
assert.match(controller, /if \(!mutation\.entityType && !intent\.domains\.length && !deliveryOnly\) return false;/, "history and check-in delivery can queue with an explicit empty state-domain intent without recreating an obsolete unscoped queue marker");
const cloudSync = fs.readFileSync("lib/cloud-sync.ts", "utf8");
const accountSettings = fs.readFileSync("components/account-settings.tsx", "utf8");
assert.match(cloudSync, /select\("state_domain_revisions,migration_status"\)[\s\S]*if \(!intent && !fullCloudMigrationIsAllowed\(currentCloudState/, "the low-level full migration path rechecks server migration status before writing any domain");
assert.match(accountSettings, /if \(!capabilityStatus\.serverReady\)[\s\S]*setReady\(capabilityStatus\)[\s\S]*finally \{[\s\S]*setReady\(capabilityStatus\)/, "migration controls stay hidden until the existing cloud row has been checked");
assert.match(accountSettings, /const snapshot = await fetchCloudState\(client, user\.id\)[\s\S]*if \(!fullCloudMigrationIsAllowed\(snapshot\.state\)\)[\s\S]*No local data was uploaded/, "the confirmation handler refuses a second full migration without mutating cloud state");
assert.match(cloudSync, /entries\.some\(\(entry\) => !entry\.stateDomains \|\| !entry\.expectedRevisions\)[\s\S]*return \["initial-assessment", "equipment-profiles"\]/, "unknown legacy queue intent blocks backfill instead of being rewritten as a partial mutation");

const migration = fs.readFileSync("supabase/migrations/20260729210000_phase_b_cloud_sync.sql", "utf8");
["cloud_user_state", "workout_sessions", "exercise_results", "body_measurements", "tcc_tombstones"].forEach((table) => {
  assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`), `${table} enables RLS`);
  ["select", "insert", "update", "delete"].forEach((operation) => {
    assert.match(migration, new RegExp(`table_name \\|\\| '_${operation}_own'`), `the policy loop recreates each ${operation} ownership policy`);
  });
});
assert.match(migration, /unique \(user_id, client_id\)/, "session and measurement import identity is user-scoped and idempotent");
assert.match(migration, /unique \(user_id, client_result_id\)/, "result import identity is user-scoped and idempotent");
assert.match(migration, /foreign key \(session_id, user_id\)[\s\S]*references public\.workout_sessions\(id, user_id\) on delete cascade/, "a result cannot reference another user's session");
assert.match(migration, /auth\.uid\(\) = user_id/, "RLS policies enforce owner identity");
assert.match(migration, /revoke all privileges on table[\s\S]*from anon, public/, "anon and public receive no Phase B table privileges");
assert.match(migration, /grant select, insert, update, delete on table[\s\S]*to authenticated/, "authenticated receives only the RLS-controlled CRUD privileges needed for sync");
assert.match(migration, /grant usage on schema public to authenticated/, "authenticated can access the exposed public schema");
assert.match(migration, /No sequence grants are needed/, "UUID primary keys avoid unnecessary sequence grants");
assert.doesNotMatch(migration, /Google Health|fitness\.activity|fitness\.body/i, "Phase B introduces no Google Health code");

const conflictMigration = fs.readFileSync("supabase/migrations/20260809120000_cloud_state_domain_revisions.sql", "utf8");
const enforcementMigration = fs.readFileSync("supabase/migrations/20260809123000_cloud_state_conflict_enforcement.sql", "utf8");
const coverageMigration = fs.readFileSync("supabase/migrations/20260809130000_cloud_state_assessment_equipment_domains.sql", "utf8");
const ambiguityFixMigration = fs.readFileSync("supabase/migrations/20260809133000_fix_cloud_state_patch_ambiguity.sql", "utf8");
const scheduleMigration = fs.readFileSync("supabase/migrations/20260820120000_cloud_schedule_domain.sql", "utf8");
assert.match(conflictMigration, /state_domain_revisions jsonb not null default '\{\}'::jsonb/, "mutable cloud state has server-owned domain revisions");
assert.match(conflictMigration, /measurement_payload jsonb not null default '\{\}'::jsonb/, "body records retain their full canonical payload per stable ID");
assert.match(conflictMigration, /create or replace function public\.apply_cloud_state_patch/, "the migration provides one authenticated compare-and-set mutation path");
assert.match(conflictMigration, /grant execute on function public\.apply_cloud_state_patch[\s\S]*to authenticated/, "only authenticated clients may call the conflict resolver");
assert.doesNotMatch(conflictMigration, /revoke insert, update, delete on table public\.(cloud_user_state|workout_sessions|exercise_results) from authenticated/, "the additive migration remains compatible with the previous deployed client");
assert.match(enforcementMigration, /revoke insert, update, delete on table public\.cloud_user_state from authenticated/, "the post-deploy enforcement removes direct mutable-state writes");
assert.match(enforcementMigration, /revoke insert, update, delete on table public\.workout_sessions, public\.exercise_results from authenticated/, "the post-deploy enforcement removes direct history writes");
assert.match(coverageMigration, /'initial-assessment', 'equipment-profiles'/, "the additive RPC allowlist contains both explicit canonical domains");
assert.match(coverageMigration, /jsonb_set\(v_payload, '\{initialAssessment\}'/, "the assessment domain writes only its AppState path");
assert.match(coverageMigration, /jsonb_set\(v_payload, '\{equipmentProfiles\}'/, "the equipment domain writes only its AppState path");
assert.match(coverageMigration, /security definer[\s\S]*set search_path = ''[\s\S]*auth\.uid\(\)/, "the extended RPC preserves server ownership and an empty search path");
assert.match(coverageMigration, /revoke all on function public\.apply_cloud_state_patch[\s\S]*from public, anon[\s\S]*grant execute[\s\S]*to authenticated/, "the extended RPC retains authenticated-only execution");
assert.doesNotMatch(coverageMigration, /grant (select|insert|update|delete).*cloud_user_state.*authenticated/is, "the domain extension does not reopen direct table writes");
assert.match(ambiguityFixMigration, /select cus\.state_payload, cus\.state_domain_revisions[\s\S]*from public\.cloud_user_state as cus[\s\S]*where cus\.user_id = v_user_id/, "the corrective RPC qualifies existing-row reads against its table-return output names");
assert.match(ambiguityFixMigration, /insert into public\.cloud_user_state as cus[\s\S]*returning cus\.state_payload, cus\.state_domain_revisions into v_payload, v_revisions/, "the corrective RPC qualifies new-row RETURNING values against its table-return output names");
assert.match(ambiguityFixMigration, /update public\.cloud_user_state as cus[\s\S]*greatest\(cus\.cloud_schema_version, 2\)[\s\S]*where cus\.user_id = v_user_id/, "the corrective RPC qualifies table reads throughout the update path");
assert.doesNotMatch(ambiguityFixMigration, /\bselect\s+state_payload\s*,\s*state_domain_revisions\b/i, "the production 42702 SELECT pattern cannot recur");
assert.doesNotMatch(ambiguityFixMigration, /\breturning\s+state_payload\s*,\s*state_domain_revisions\b/i, "the new-row path cannot reintroduce the same output-column ambiguity");
assert.match(ambiguityFixMigration, /'schema', 'programme', 'progression', 'exercise-notes', 'deload-dates',[\s\S]*'body-goal', 'user-profile', 'initial-assessment', 'equipment-profiles',[\s\S]*'visual-progress', 'ai-coach-preferences'/, "the corrective RPC preserves every canonical cloud domain");
assert.match(ambiguityFixMigration, /security definer[\s\S]*set search_path = ''[\s\S]*auth\.uid\(\)/, "the corrective RPC preserves ownership enforcement and an empty search path");
assert.match(ambiguityFixMigration, /revoke all on function public\.apply_cloud_state_patch[\s\S]*from public, anon[\s\S]*grant execute[\s\S]*to authenticated/, "the corrective RPC preserves authenticated-only execution");
assert.doesNotMatch(ambiguityFixMigration, /grant (select|insert|update|delete).*cloud_user_state.*authenticated/is, "the corrective migration does not restore direct authenticated DML");
assert.match(scheduleMigration, /'visual-progress', 'ai-coach-preferences', 'schedule'/, "the schedule migration preserves existing domains and adds only schedule");
assert.match(scheduleMigration, /jsonb_set\(v_payload, '\{workoutReschedules\}'/, "schedule patches write only the canonical workoutReschedules payload key");
assert.match(scheduleMigration, /security definer[\s\S]*set search_path = ''[\s\S]*auth\.uid\(\)/, "schedule RPC remains SECURITY DEFINER with an empty search_path and explicit auth ownership");
assert.match(scheduleMigration, /from public\.cloud_user_state as cus[\s\S]*where cus\.user_id = v_user_id/, "schedule migration keeps cloud table references qualified");
assert.match(scheduleMigration, /revoke all on function public\.apply_cloud_state_patch[\s\S]*from public, anon[\s\S]*grant execute[\s\S]*to authenticated/, "schedule migration preserves authenticated-only RPC execution");
assert.doesNotMatch(scheduleMigration, /grant (select|insert|update|delete).*cloud_user_state.*authenticated/is, "schedule migration does not widen direct table DML");

const types = fs.readFileSync("lib/types.ts", "utf8");
assert.match(types, /bodyWeightKg: number;[\s\S]*waistCm: number;[\s\S]*neckCm\?: number;[\s\S]*chestCm\?: number;[\s\S]*hipCm\?: number;[\s\S]*bodyFatPct\?: number;[\s\S]*notes\?: string;[\s\S]*photoMetadata\?/, "all durable canonical check-in fields are represented");

console.log("cloud sync tests passed");

// A programme edit coalesced while an older snapshot is in flight must
// survive its acknowledgement with the newly accepted revision.
{
  const { reconcileDeliveredQueueEntry } = require('../lib/cloud-sync.ts');
  const sent = { id: 'pending', stateDomains: ['programme'], expectedRevisions: { programme: 3 }, stateSnapshot: 'older', snapshotWriter: 'same-tab' };
  const current = { ...sent, stateSnapshot: 'newer', stateDomains: ['programme', 'progression'], expectedRevisions: { programme: 3, progression: 8 } };
  const report = { stateRevisions: { programme: 4, progression: 12 }, appliedStateDomains: ['programme'], conflicts: [] };
  assert.equal(reconcileDeliveredQueueEntry(structuredClone(sent), sent, report, sent.expectedRevisions), undefined);
  assert.deepEqual(reconcileDeliveredQueueEntry(current, sent, report, sent.expectedRevisions), { ...current, expectedRevisions: { programme: 4, progression: 8 } });
  const otherTab = { ...current, snapshotWriter: 'other-tab' };
  assert.deepEqual(reconcileDeliveredQueueEntry(otherTab, sent, report, sent.expectedRevisions), otherTab);
  const conflicted = { ...report, appliedStateDomains: [], conflicts: [{ category: 'cloud-state', domain: 'programme' }] };
  assert.deepEqual(reconcileDeliveredQueueEntry(current, sent, conflicted, sent.expectedRevisions), current);
}
