require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { bodyCheckIns, bodyTrendValues, normalizeBodyCheckIns, removeBodyCheckIn } = require("../lib/body-checkins.ts");
const { migratePackage2State } = require("../lib/state-migration.ts");

const legacy = {
  id: "legacy-check-in",
  date: "2026-07-05",
  weightKg: 82,
  waistCm: 91,
  neckCm: 40,
  chestCm: 101,
  thighCm: 58,
  notes: "Legacy note",
  photoFront: "data:image/jpeg;base64,front",
  photoMetadata: { front: { viewType: "front", captureDate: "2026-07-05", checkInId: "legacy-check-in", userMarkedComparability: "comparable" } }
};
const modern = {
  id: "modern-check-in",
  date: "2026-07-12",
  bodyWeightKg: 80,
  waistCm: 88,
  bodyFatPct: 18,
  hipCm: 96,
  leftUpperArmCm: 34,
  rightUpperArmCm: 35,
  leftThighCm: 57,
  rightThighCm: 58,
  createdAt: "2026-07-12T12:00:00.000Z"
};

const canonical = normalizeBodyCheckIns([modern], [legacy]);
assert.equal(canonical.length, 2, "mixed legacy and canonical check-ins are both retained");
assert.equal(canonical[0].id, "legacy-check-in", "legacy stable IDs are preserved");
assert.equal(canonical[0].photoFront, legacy.photoFront, "photos remain attached to the migrated check-in");
assert.equal(canonical[0].notes, "Legacy note", "notes remain attached to the migrated check-in");
assert.equal(canonical[0].leftThighCm, 58, "legacy thigh measurement is retained without inventing a second thigh");
const repeatedNormalization = normalizeBodyCheckIns(canonical, [legacy]);
assert.deepEqual(repeatedNormalization.map((checkIn) => checkIn.id), canonical.map((checkIn) => checkIn.id), "normalization is idempotent and does not create duplicate check-ins");
assert.equal(normalizeBodyCheckIns([modern], [{ ...legacy, id: "same-day-distinct" }]).length, 2, "same-date entries with distinct identities are not guessed as duplicates");
assert.equal(normalizeBodyCheckIns([modern, { ...modern, chestCm: 102, updatedAt: "2026-07-13T12:00:00.000Z" }], []).length, 1, "stable-ID repeats merge safely");

const migrated = migratePackage2State({ templates: [], metrics: [legacy], bodyMeasurements: [modern], sessions: [], settings: {}, exerciseNotes: {}, deloadDates: [], progression: {}, aiCoach: {} });
assert.equal(migrated.metrics.length, 0, "migration retires the writable legacy collection");
assert.equal(migrated.bodyMeasurements.length, 2, "migration preserves both legacy and canonical records");
assert.equal(bodyCheckIns(migrated).length, 2, "canonical helper exposes the unified history");
assert.deepEqual(bodyTrendValues(migrated.bodyMeasurements, "weight"), [{ date: "2026-07-05", value: 82 }, { date: "2026-07-12", value: 80 }], "weight trends use canonical completed check-ins");
assert.deepEqual(bodyTrendValues(migrated.bodyMeasurements, "bodyFat"), [{ date: "2026-07-12", value: 18 }], "body-fat trends omit absent values rather than inventing them");
assert.equal(normalizeBodyCheckIns([], [{ ...legacy, chestCm: "bad" }]).length, 1, "malformed optional legacy values do not discard a valid check-in");
assert.equal(normalizeBodyCheckIns([], [{ ...legacy, weightKg: Number.NaN }]).length, 0, "invalid required legacy values fail safely");

const deleted = removeBodyCheckIn({ ...migrated, bodyMeasurements: canonical, tombstones: [], visualProgress: { baselineCheckInId: "modern-check-in" } }, "modern-check-in", "2026-08-03T10:00:00.000Z", "tombstone-1");
assert.deepEqual(deleted.bodyMeasurements.map((checkIn) => checkIn.id), ["legacy-check-in"], "local deletion removes only the selected canonical check-in");
assert.equal(deleted.tombstones[0].clientEntityId, "modern-check-in", "local deletion creates the matching tombstone for Cloud Sync");
assert.equal(deleted.visualProgress.baselineCheckInId, null, "deleting the visual baseline clears only that derived reference");
assert.equal(deleted.metrics.length, 0, "local deletion leaves the legacy writable collection retired");

const page = fs.readFileSync("app/page.tsx", "utf8");
assert.match(page, /bodyMeasurements: \[[\s\S]*bodyWeightKg: metric\.weightKg/, "advanced check-ins save into the canonical collection");
assert.match(page, /metrics: \[\],[\s\S]*bodyMeasurements:/, "advanced check-ins retire the legacy writable collection");

const cloud = fs.readFileSync("lib/cloud-sync.ts", "utf8");
assert.match(cloud, /measurement_payload:/, "canonical check-ins retain their full non-image payload in stable cloud rows");
assert.doesNotMatch(cloud, /bodyMeasurements: checkIns\.map/, "canonical check-ins are not duplicated inside coarse mutable cloud state");
assert.match(cloud, /const bodyMeasurements = normalizeBodyCheckIns/, "cloud hydration reconstructs the canonical collection");

console.log("body check-in tests passed");
