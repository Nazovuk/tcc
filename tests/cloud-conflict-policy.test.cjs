require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { bodyMeasurementSyncDecision, isRetryableCloudSyncError, resolveCloudStatePatch } = require("../lib/cloud-sync.ts");

const basePayload = {
  schemaVersion: 7,
  programmes: [{ id: "programme-a", templates: [] }],
  activeProgrammeId: "programme-a",
  progression: { bench: { currentTargetWeightKg: 100 } },
  settings: { bodyweightKg: 84, targetDate: "2026-12-31" },
  exerciseNotes: {},
  deloadDates: [],
  bodyGoal: { targetWeightKg: null },
  userProfile: { id: "profile-a" },
  initialAssessment: { id: "assessment-a", bodyWeightKg: 87, waistCm: 96 },
  equipmentProfiles: [{ id: "equipment-a", name: "Home", availableEquipment: ["dumbbells"] }],
  visualProgress: { baselineCheckInId: null },
  aiCoachPreferences: { enabled: false }
};

// 1. Unrelated concurrent edits use independent revisions and both survive.
const deviceA = resolveCloudStatePatch(basePayload, {}, { "settings:bodyweightKg": 86 }, { "settings:bodyweightKg": 0 });
const deviceB = resolveCloudStatePatch(deviceA.payload, deviceA.revisions, { "body-goal": { targetWeightKg: 80 } }, { "body-goal": 0 });
assert.equal(deviceB.payload.settings.bodyweightKg, 86, "unrelated settings change survives a stale body-goal edit");
assert.equal(deviceB.payload.bodyGoal.targetWeightKg, 80, "unrelated body-goal change is applied");

// 2. Sequential same-entity edit hydrates the new revision and the later edit wins.
const sequentialA = resolveCloudStatePatch(basePayload, {}, { progression: { bench: { currentTargetWeightKg: 102.5 } } }, { progression: 0 });
const sequentialB = resolveCloudStatePatch(sequentialA.payload, sequentialA.revisions, { progression: { bench: { currentTargetWeightKg: 105 } } }, { progression: sequentialA.revisions.progression });
assert.equal(sequentialB.payload.progression.bench.currentTargetWeightKg, 105, "later hydrated manual target wins");
assert.equal(sequentialB.conflicts.length, 0, "sequential edit has no conflict");

// 3. Concurrent same-entity edits detect the stale revision.
const concurrentA = resolveCloudStatePatch(basePayload, {}, { progression: { bench: { currentTargetWeightKg: 102.5 } } }, { progression: 0 });
const concurrentB = resolveCloudStatePatch(concurrentA.payload, concurrentA.revisions, { progression: { bench: { currentTargetWeightKg: 105 } } }, { progression: 0 });
assert.equal(concurrentB.conflicts[0].domain, "progression", "concurrent same-target edit is observable");

// 4. The server-observed first write is the deterministic winner for a stale same-domain write.
assert.equal(concurrentB.payload.progression.bench.currentTargetWeightKg, 102.5, "stale manual target cannot overwrite the server winner");

// 5. The conflict reports the stale and winning revision without personal data.
assert.deepEqual(concurrentB.conflicts[0], { category: "cloud-state", domain: "progression", staleRevision: 0, winningRevision: 1, resolution: "server-wins" }, "revision telemetry is safe and deterministic");

// 6. Offline queue semantics use the original revision after reconnection.
const offlineReconnect = resolveCloudStatePatch(concurrentA.payload, concurrentA.revisions, { "settings:targetDate": "2027-01-31" }, { "settings:targetDate": 0 });
assert.equal(offlineReconnect.payload.settings.targetDate, "2027-01-31", "offline unrelated setting survives a remote progression change");
assert.equal(offlineReconnect.conflicts.length, 0, "offline independent edit does not retry as a conflict");

// 7. Tombstones beat stale body edits.
assert.equal(bodyMeasurementSyncDecision({ tombstoned: true, remoteUpdatedAt: "2026-08-09T10:00:00.000Z", localCloudUpdatedAt: "2026-08-09T09:00:00.000Z" }), "tombstone-wins", "deleted check-in cannot resurrect");

// 8. A current body record can still be edited normally.
assert.equal(bodyMeasurementSyncDecision({ tombstoned: false, remoteUpdatedAt: "2026-08-09T10:00:00.000Z", localCloudUpdatedAt: "2026-08-09T10:00:00.000Z" }), "upsert", "same revision permits an intentional body edit");

// 9. A stale body record resolves to the server without an overwrite.
assert.equal(bodyMeasurementSyncDecision({ tombstoned: false, remoteUpdatedAt: "2026-08-09T10:00:00.000Z", localCloudUpdatedAt: "2026-08-09T09:00:00.000Z" }), "server-wins", "stale body edit cannot replace a newer record");

// 10. New body records keep their independent stable identity.
assert.equal(bodyMeasurementSyncDecision({ tombstoned: false }), "upsert", "new body check-in is appendable without a revision conflict");

const cloud = fs.readFileSync("lib/cloud-sync.ts", "utf8");

// 11. History uses the server resolver, so concurrent copies of one programme day converge.
assert.match(cloud, /client\.rpc\("append_cloud_workout_history", \{[\s\S]*p_sessions: prepared\.sessions,[\s\S]*p_results: prepared\.results/, "completed sessions resolve through one append-only server path");

// 12. Results remain append-only and cannot double count a matched session exercise.
const conflictMigration = fs.readFileSync("supabase/migrations/20260809120000_cloud_state_domain_revisions.sql", "utf8");
assert.match(conflictMigration, /where user_id = v_user_id[\s\S]*and session_id = v_session_id[\s\S]*and exercise_id = v_result ->> 'exercise_id'/, "the history resolver finds any concurrent duplicate by its logical session exercise");
assert.match(conflictMigration, /elsif v_existing_client_result_id = v_result ->> 'client_result_id'/, "the original client can still update its own unfinished result without accepting a stale concurrent overwrite");
assert.match(conflictMigration, /pg_catalog\.pg_advisory_xact_lock[\s\S]*pg_catalog\.hashtextextended/, "concurrent first inserts serialize on the logical programme-day identity");

// 13. Programme patch keeps the programme set and active reference together.
const programmePatch = resolveCloudStatePatch(basePayload, {}, { programme: { programmes: [{ id: "programme-b", templates: [] }], activeProgrammeId: "programme-b" } }, { programme: 0 });
assert.equal(programmePatch.payload.activeProgrammeId, "programme-b", "programme configuration applies atomically");

// 14. Programme changes do not touch completed-history rows.
assert.doesNotMatch(conflictMigration, /delete from public\.(workout_sessions|exercise_results)/i, "conflict migration never deletes workout history");

// 15. Queue replay carries only the first observed revision for a domain.
assert.match(cloud, /if \(!Object\.hasOwn\(expectedRevisions, domain\)\) expectedRevisions\[domain\] = input\.expectedRevisions\?\.\[domain\] \|\| 0/, "queue coalescing preserves the original optimistic revision");

// 16. Stale legacy queue entries stop safely rather than retrying indefinitely.
assert.match(cloud, /Legacy cloud changes need a backup and cloud refresh before they can be safely synchronised/, "unknown legacy queue state is retained for safe user recovery");
assert.equal(isRetryableCloudSyncError(new Error("Legacy cloud changes need a backup and cloud refresh before they can be safely synchronised.")), false, "legacy queue entries stop instead of retrying indefinitely");

// 17. Initial Assessment and Equipment Profiles are independent domains.
const assessmentDomain = resolveCloudStatePatch(basePayload, {}, { "initial-assessment": { ...basePayload.initialAssessment, waistCm: 94 } }, { "initial-assessment": 0 });
const equipmentDomain = resolveCloudStatePatch(assessmentDomain.payload, assessmentDomain.revisions, { "equipment-profiles": [{ ...basePayload.equipmentProfiles[0], name: "Home Gym" }] }, { "equipment-profiles": 0 });
assert.equal(equipmentDomain.payload.initialAssessment.waistCm, 94, "equipment changes preserve the independent initial assessment domain");
assert.equal(equipmentDomain.payload.equipmentProfiles[0].name, "Home Gym", "equipment configuration applies independently");
assert.deepEqual(equipmentDomain.payload.programmes, basePayload.programmes, "new configuration domains never overwrite programme state");
assert.deepEqual(equipmentDomain.payload.progression, basePayload.progression, "new configuration domains never overwrite progression state");

// 18. Sequential same-domain edits use the hydrated server revision.
const assessmentSequential = resolveCloudStatePatch(assessmentDomain.payload, assessmentDomain.revisions, { "initial-assessment": { ...basePayload.initialAssessment, waistCm: 93 } }, { "initial-assessment": assessmentDomain.revisions["initial-assessment"] });
assert.equal(assessmentSequential.payload.initialAssessment.waistCm, 93, "a later hydrated assessment edit succeeds");
assert.equal(assessmentSequential.conflicts.length, 0, "a current assessment revision does not conflict");

// 19. Stale same-domain writes preserve the server winner for both new domains.
const staleAssessment = resolveCloudStatePatch(assessmentDomain.payload, assessmentDomain.revisions, { "initial-assessment": { ...basePayload.initialAssessment, waistCm: 91 } }, { "initial-assessment": 0 });
assert.equal(staleAssessment.payload.initialAssessment.waistCm, 94, "stale assessment edit cannot replace the server winner");
assert.equal(staleAssessment.conflicts[0].domain, "initial-assessment", "assessment conflict remains observable by domain only");
const equipmentFirst = resolveCloudStatePatch(basePayload, {}, { "equipment-profiles": [{ ...basePayload.equipmentProfiles[0], name: "Garage" }] }, { "equipment-profiles": 0 });
const staleEquipment = resolveCloudStatePatch(equipmentFirst.payload, equipmentFirst.revisions, { "equipment-profiles": [] }, { "equipment-profiles": 0 });
assert.equal(staleEquipment.payload.equipmentProfiles[0].name, "Garage", "stale equipment deletion cannot replace the server winner");
assert.equal(staleEquipment.conflicts[0].domain, "equipment-profiles", "equipment conflict remains observable by domain only");

console.log("cloud conflict policy tests passed");
