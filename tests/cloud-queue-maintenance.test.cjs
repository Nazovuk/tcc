require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  LEGACY_UNSCOPED_QUEUE_ERROR,
  isObsoleteLegacyCloudStateMutation,
  obsoleteLegacyCloudStateMutations,
  retireObsoleteLegacyCloudStateMutationFromEntries,
  serializeLegacyCloudMutationBackup
} = require("../lib/cloud-sync.ts");

const marker = {
  id: "legacy-marker",
  userId: "owner",
  entityType: "cloud-state",
  entityId: "current",
  operation: "upsert",
  createdAt: "2026-08-08T12:00:00.000Z",
  retryCount: 2,
  nextRetryAt: "9999-12-31T00:00:00.000Z",
  schemaVersion: 4,
  lastError: LEGACY_UNSCOPED_QUEUE_ERROR
};
const domainAware = { ...marker, id: "domain-aware", stateDomains: ["progression"], expectedRevisions: { progression: 2 } };
const workout = { ...marker, id: "workout", entityType: "session", entityId: "session-1" };

assert.equal(isObsoleteLegacyCloudStateMutation(marker), true, "the exact permanently rejected legacy marker is identifiable");
assert.equal(isObsoleteLegacyCloudStateMutation(domainAware), false, "domain-aware cloud mutations never match");
assert.equal(isObsoleteLegacyCloudStateMutation(workout), false, "workout/history mutations never match");
assert.equal(isObsoleteLegacyCloudStateMutation({ ...marker, expectedRevisions: {} }), false, "an explicit revision container prevents legacy classification");
assert.deepEqual(obsoleteLegacyCloudStateMutations([domainAware, marker, workout]), [marker], "only the exact legacy marker is selected");

const backup = serializeLegacyCloudMutationBackup(marker);
assert.deepEqual(JSON.parse(backup), marker, "the forensic backup contains the exact marker and preserves its primary key");

(async () => {
  const order = [];
  const removed = [];
  await retireObsoleteLegacyCloudStateMutationFromEntries(
    [domainAware, marker, workout],
    marker.id,
    async (captured) => {
      order.push("backup");
      assert.deepEqual(captured, marker, "backup receives only the selected record");
    },
    async (id) => { order.push("delete"); removed.push(id); }
  );
  assert.deepEqual(order, ["backup", "delete"], "backup must complete before deletion");
  assert.deepEqual(removed, [marker.id], "deletion receives only the exact marker primary key");

  let deletionAttempted = false;
  await assert.rejects(
    retireObsoleteLegacyCloudStateMutationFromEntries(
      [marker, { ...marker, id: "second-marker" }],
      marker.id,
      async () => {},
      async () => { deletionAttempted = true; }
    ),
    /found 2/
  );
  assert.equal(deletionAttempted, false, "multiple matches stop before deletion");

  await assert.rejects(
    retireObsoleteLegacyCloudStateMutationFromEntries(
      [marker],
      marker.id,
      async () => { throw new Error("backup failed"); },
      async () => { deletionAttempted = true; }
    ),
    /backup failed/
  );
  assert.equal(deletionAttempted, false, "failed backup prevents deletion");

  const maintenance = fs.readFileSync("lib/cloud-queue-maintenance.ts", "utf8");
  const controller = fs.readFileSync("components/cloud-sync-controller.tsx", "utf8");
  assert.match(maintenance, /action !== "backup" && action !== "retire"/, "maintenance runs only through an explicit one-time action");
  assert.match(maintenance, /expectedId !== marker\.id \|\| expectedSha !== backupSha/, "retirement requires the backed-up marker identity and digest");
  assert.match(controller, /runLegacyCloudQueueMaintenanceFromUrl\(id\)/, "authenticated Cloud Sync owns the one-time maintenance hook");
  assert.doesNotMatch(maintenance, /localStorage|clearCloudMutations|syncLocalState|apply_cloud_state_patch/, "maintenance cannot clear local state or mutate canonical cloud state");

  console.log("cloud queue maintenance tests passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
