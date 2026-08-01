require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const { calculateBodyGoalProgress } = require("../lib/body-goal.ts");
const { dailyBodyWeight, mergeBodyWeightObservations } = require("../lib/body-weight.ts");
const { syncDaysForLatestData } = require("../lib/google-health/sync.ts");

const state = {
  bodyMeasurements: [{ id: "manual", date: "2026-07-01", bodyWeightKg: 86, waistCm: 92, createdAt: "2026-07-01T07:00:00.000Z" }],
  initialAssessment: { id: "baseline", bodyWeightKg: 88, waistCm: 94, createdAt: "2026-06-01T12:00:00.000Z", updatedAt: "2026-06-01T12:00:00.000Z" }
};
const google = [{ id: "google", date: "2026-07-08", measuredAt: "2026-07-08T07:00:00.000Z", weightKg: 84.8, source: "google-health", sourceLabel: "Fitbit" }];
const merged = mergeBodyWeightObservations(state, google);
assert.equal(merged.length, 3, "manual, baseline and Google observations are preserved");
assert.deepEqual(dailyBodyWeight(merged).map((item) => item.date), ["2026-06-01", "2026-07-01", "2026-07-08"]);
const goalProgress = calculateBodyGoalProgress(merged, { targetWeightKg: 80, targetWaistCm: null, targetBodyFatPercent: null, targetDate: null, updatedAt: "2026-07-01T00:00:00.000Z" });
assert.equal(goalProgress.currentKg, 84.8);
assert.equal(goalProgress.changeBasis, "baseline");
assert.equal(goalProgress.changeFromStartKg, -3.2);
assert.equal(goalProgress.latestSource, "google-health");
assert.equal(goalProgress.latestMeasuredAt, "2026-07-08T07:00:00.000Z");
assert.equal(calculateBodyGoalProgress(merged, { targetWeightKg: 79, targetWaistCm: null, targetBodyFatPercent: null, targetDate: null, updatedAt: "2026-07-01T00:00:00.000Z" }).percent, 35.6, "weight-loss progress uses the corrected latest value");
const observedStart = calculateBodyGoalProgress(mergeBodyWeightObservations({ bodyMeasurements: state.bodyMeasurements, initialAssessment: undefined }, google), { targetWeightKg: 79, targetWaistCm: null, targetBodyFatPercent: null, targetDate: null, updatedAt: "2026-07-01T00:00:00.000Z" });
assert.equal(observedStart.changeFromStartKg, -1.2, "observed-start change uses the earliest valid observation");
assert.equal(observedStart.changeBasis, "observed-start");
const formalBaseline = calculateBodyGoalProgress([{ id: "baseline", date: "2026-06-01", measuredAt: "2026-06-01T12:00:00.000Z", weightKg: 88, source: "initial-assessment" }, ...google], { targetWeightKg: 80, targetWaistCm: null, targetBodyFatPercent: null, targetDate: null, updatedAt: "2026-07-01T00:00:00.000Z" });
assert.equal(formalBaseline.changeBasis, "baseline", "an initial assessment receives the formal baseline label");
assert.equal(calculateBodyGoalProgress(merged, undefined).status, "insufficient");
const insufficient30 = calculateBodyGoalProgress([{ id: "one", date: "2026-07-30", measuredAt: "2026-07-30T08:00:00Z", weightKg: 84.8, source: "google-health" }], { targetWeightKg: 80, targetWaistCm: null, targetBodyFatPercent: null, targetDate: null, updatedAt: "2026-07-30T00:00:00Z" });
assert.equal(insufficient30.change30dKg, null, "30-day change requires sufficient history");
assert.equal(syncDaysForLatestData("2026-07-30", "2026-07-15", "2026-08-01"), 18, "incremental sync uses the oldest current dataset date");
assert.equal(syncDaysForLatestData(null, null, "2026-08-01"), 90, "first sync imports the supported initial window");
const duplicate = mergeBodyWeightObservations({ bodyMeasurements: [{ id: "manual", date: "2026-07-08", bodyWeightKg: 84.8, waistCm: 90, createdAt: "2026-07-08T07:05:00.000Z" }], initialAssessment: undefined }, google);
assert.equal(duplicate.length, 1, "near-identical manual and Google samples on one date are not duplicated");
const newerGoogle = mergeBodyWeightObservations({ bodyMeasurements: [{ id: "manual", date: "2026-08-01", bodyWeightKg: 84.5, waistCm: 90, createdAt: "2026-08-01T08:00:00.000Z" }], initialAssessment: undefined }, [{ ...google[0], date: "2026-08-01", measuredAt: "2026-08-01T09:35:00.000Z", weightKg: 84.8 }]);
assert.equal(newerGoogle.at(-1).weightKg, 84.8, "newer Google observation beats older manual observation");
const distinctSameDay = mergeBodyWeightObservations({ bodyMeasurements: [{ id: "manual", date: "2026-08-01", bodyWeightKg: 84.5, waistCm: 90, createdAt: "2026-08-01T07:00:00.000Z" }], initialAssessment: undefined }, [{ ...google[0], date: "2026-08-01", measuredAt: "2026-08-01T09:35:00.000Z", weightKg: 84.8 }]);
assert.equal(distinctSameDay.length, 2, "distinct same-day readings remain available");
const source = require("node:fs").readFileSync("lib/google-health/weight-samples.ts", "utf8");
assert.match(source, /createHash\("sha256"\)/, "stored source keys are opaque hashes");
assert.doesNotMatch(source, /provider_token|refresh_token|console\.log/, "weight storage does not expose tokens or raw health records");
const backup = require("node:fs").readFileSync("lib/backup-restore.ts", "utf8");
assert.match(backup, /canonicalBackupExport/, "canonical backup path remains the source for exports");
assert.doesNotMatch(backup, /google_health_weight_samples|Google Health weight samples/, "Google Health samples are not added to backup exports");
const cloud = require("node:fs").readFileSync("lib/cloud-sync.ts", "utf8");
assert.match(cloud, /bodyGoal: canonicalState\.bodyGoal/, "TCC-authored body goals are included in normal cloud state");
assert.match(cloud, /bodyGoal: payload\.bodyGoal/, "cloud hydration restores the canonical body goal");
const migration = require("node:fs").readFileSync("lib/state-migration.ts", "utf8");
assert.match(migration, /bodyGoal: validBodyGoal/, "older local state receives a safe body-goal migration");
const weightsRoute = require("node:fs").readFileSync("app/api/google-health/weights/route.ts", "utf8");
assert.match(weightsRoute, /date: localDate/, "weight API exposes the canonical date field used by the merge helper");
const bodyUi = require("node:fs").readFileSync("components/body-weight-progress.tsx", "utf8");
assert.match(bodyUi, /grid-cols-2 gap-2 sm:grid-cols-4/, "Body Progress uses a mobile 2x2 and wide four-column layout");
assert.match(bodyUi, /tcc-google-health-sync/, "Body Progress refetches after Google Health sync");
const todayUi = require("node:fs").readFileSync("components/today-health-summary.tsx", "utf8");
assert.match(todayUi, /measuredAt/, "Today weight displays the observed timestamp");
console.log("google health weight tests passed");
