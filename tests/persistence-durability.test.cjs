require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { workoutTemplates } = require("../data/seed.ts");
const { initialProgressionState, progressionUndoDelta, restoreProgressionFromUndoDelta } = require("../lib/training.ts");
const { compactProgressionUndoMetadata, serialisePersistedAppState } = require("../lib/app-state-persistence.ts");
const { canonicalBackupExport } = require("../lib/backup-restore.ts");
const { prepareCloudImport } = require("../lib/cloud-sync.ts");

const exercises = workoutTemplates.flatMap((template) => template.exercises);
const baseProgression = Object.fromEntries(exercises.map((exercise) => [exercise.id, {
  ...initialProgressionState(exercise),
  outcomeHistory: Array.from({ length: 30 }, (_, index) => ({ status: index % 2 ? "failed" : "done", loadKg: exercise.targetWeightKg + index, recordedAt: `2026-01-${String((index % 28) + 1).padStart(2, "0")}` }))
}]));
const fullSnapshot = JSON.parse(JSON.stringify(baseProgression));

function result(id, completedAt, snapshot) {
  return {
    exerciseId: id,
    exerciseName: id,
    status: "done",
    completedAt,
    targetWeightKg: 80,
    nextWeightKg: 85,
    calories: 10,
    previousProgression: baseProgression[id],
    previousProgressionSnapshot: snapshot
  };
}

const historicalSessions = Array.from({ length: 80 }, (_, index) => ({
  id: `historical-${index}`,
  templateId: workoutTemplates[index % workoutTemplates.length].id,
  date: `2026-${String((index % 7) + 1).padStart(2, "0")}-15`,
  readiness: { sleep: "good", energy: "high", jointPain: false },
  completed: true,
  results: [result(exercises[index % exercises.length].id, `2026-0${(index % 7) + 1}-15T12:00:00.000Z`, fullSnapshot)]
}));
const now = new Date();
const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const currentDaySession = {
  id: "today-session",
  templateId: workoutTemplates[0].id,
  date: todayKey,
  readiness: { sleep: "good", energy: "high", jointPain: false },
  completed: false,
  results: [result(exercises[0].id, `${todayKey}T12:00:00.000Z`, fullSnapshot)]
};
const state = {
  schemaVersion: 7,
  programmes: [],
  sessions: [...historicalSessions, currentDaySession],
  metrics: [],
  bodyMeasurements: [],
  progression: baseProgression,
  settings: {},
  exerciseNotes: {},
  deloadDates: [],
  aiCoach: { preferences: {}, reports: [] },
  workoutReschedules: []
};

const before = Buffer.byteLength(JSON.stringify(state));
const compacted = compactProgressionUndoMetadata(state, todayKey);
const after = Buffer.byteLength(serialisePersistedAppState(state));
const undoBytesBefore = Buffer.byteLength(JSON.stringify(state.sessions.flatMap((session) => session.results.map((item) => item.previousProgressionSnapshot).filter(Boolean))));
const undoBytesAfter = Buffer.byteLength(JSON.stringify(compacted.sessions.flatMap((session) => session.results.map((item) => item.previousProgressionSnapshot).filter(Boolean))));
console.log(`persistence owner-scale bytes: before=${before} after=${after} reduction=${Math.round((1 - after / before) * 100)}%`);
console.log(`undo metadata bytes: before=${undoBytesBefore} after=${undoBytesAfter}`);
assert.ok(before > 1_000_000, "fixture represents owner-scale historical snapshot bloat");
assert.ok(after < before / 4, "persisted snapshot metadata is bounded to a small fraction of the old payload");
assert.equal(compacted.sessions.slice(0, -1).some((session) => Object.hasOwn(session.results[0], "previousProgressionSnapshot")), false, "historical results lose full progression maps");
assert.equal(Object.hasOwn(compacted.sessions.at(-1).results[0], "previousProgressionSnapshot"), true, "current-day last result retains legacy Undo compatibility");

const previous = { a: baseProgression[exercises[0].id] };
const next = { ...previous, b: baseProgression[exercises[1].id] };
const delta = progressionUndoDelta(previous, next);
assert.equal(delta.b, null, "new progression keys are represented as deletions during undo");
assert.deepEqual(restoreProgressionFromUndoDelta(next, delta), previous, "sparse progression delta restores the exact previous map");

const backup = canonicalBackupExport(state, `${todayKey}T12:00:00.000Z`);
const backupBytes = Buffer.byteLength(JSON.stringify(backup));
console.log(`backup bytes: before=${before} after=${backupBytes} reduction=${Math.round((1 - backupBytes / before) * 100)}%`);
assert.equal(Object.hasOwn(backup.sessions[0].results[0], "previousProgressionSnapshot"), false, "backup export does not retain historical full snapshots");
assert.ok(backupBytes < before / 4, "new backup is materially smaller than the bloated owner-scale state");
const prepared = prepareCloudImport(state, "00000000-0000-4000-a000-000000000001", "UTC");
const cloudSnapshots = prepared.results.filter((row) => Object.hasOwn(row.result_payload, "previousProgressionSnapshot"));
assert.equal(cloudSnapshots.length, 1, "Cloud result payload retains only the current-day Undo snapshot");

const cloudSync = fs.readFileSync("lib/cloud-sync.ts", "utf8");
const cloudController = fs.readFileSync("components/cloud-sync-controller.tsx", "utf8");
const persistenceController = fs.readFileSync("components/app-state-persistence-controller.tsx", "utf8");
const accountSettings = fs.readFileSync("components/account-settings.tsx", "utf8");
assert.match(cloudSync, /stateSnapshot\?: string/, "queued mutations carry a durable canonical state snapshot");
assert.match(cloudSync, /recoverQueuedStateSnapshot/, "queued state snapshots have a reload recovery path");
assert.match(cloudSync, /IndexedDB is unavailable; the local cloud mutation is not durably queued/, "IndexedDB failure is not reported as a successful queue write");
assert.match(cloudController, /stateSnapshot: serialisePersistedAppState\(snapshot\)/, "cloud mutations enqueue the exact critical canonical snapshot");
assert.match(cloudController, /publishPersistenceDurability\("degraded"/, "cloud queue failure emits an explicit degraded durability state");
assert.match(persistenceController, /publishPersistenceDurability\("degraded"/, "local storage failure emits an explicit degraded durability state");
assert.match(cloudController, /containsWorkoutHistory/, "Cloud acknowledgement is read back before pending workout protection is released");
assert.match(cloudController, /localMutationVersion\.current !== refreshMutationVersion/, "stale in-flight Cloud hydration cannot overwrite a newer workout mutation");
assert.match(cloudController, /criticalMutationPending \? "preserve-local"/, "bootstrap preserves a pending critical workout mutation");
assert.match(cloudController, /COMMIT_READBACK_DELAYS_MS/, "Cloud readback retries use bounded backoff instead of a tight loop");
assert.match(cloudController, /result\.telemetry\.pendingCount \|\| criticalQueueEnqueued\.current \? "queued" : "saved"/, "an unconfirmed workout readback cannot be reported as fully saved");
const durability = fs.readFileSync("lib/persistence-durability.ts", "utf8");
assert.match(durability, /"committing" \| "saved" \| "queued" \| "degraded"/, "workout result durability exposes an explicit committing state");
assert.match(durability, /requestCriticalStateQueue/, "Done and Fail can observe IndexedDB queue delivery");
assert.match(accountSettings, /Local TCC data could not be cleared safely/, "explicit local-data clearing surfaces storage failure instead of reloading silently");

console.log("persistence durability tests passed");
