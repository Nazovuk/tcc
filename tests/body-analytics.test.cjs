require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  averageWeeklyBodyChange,
  bodyAnalyticsRangeStart,
  filterBodyAnalyticsRange,
  googleHealthBodyAnalyticsCoverage,
  targetDistanceLabel
} = require("../lib/body-analytics.ts");

const points = [
  { date: "2025-08-10", value: 90 },
  { date: "2026-02-10", value: 88 },
  { date: "2026-05-13", value: 86 },
  { date: "2026-07-14", value: 85 },
  { date: "2026-08-11", value: 84 }
];

assert.equal(bodyAnalyticsRangeStart("30d", "2026-08-11"), "2026-07-13", "30 days is an inclusive 30-calendar-day range");
assert.equal(bodyAnalyticsRangeStart("90d", "2026-08-11"), "2026-05-14", "90 days is an inclusive 90-calendar-day range");
assert.equal(bodyAnalyticsRangeStart("6m", "2026-08-11"), "2026-02-11", "six months uses a calendar-month boundary");
assert.equal(bodyAnalyticsRangeStart("1y", "2026-08-11"), "2025-08-11", "one year uses a calendar-year boundary");
assert.equal(bodyAnalyticsRangeStart("all", "2026-08-11"), undefined, "All preserves existing body history without a fabricated start date");
assert.deepEqual(filterBodyAnalyticsRange(points, "90d", "2026-08-11").map((point) => point.date), ["2026-05-13", "2026-07-14", "2026-08-11"].slice(1), "90 days filters only the selected visible series");
assert.deepEqual(filterBodyAnalyticsRange(points, "6m", "2026-08-11").map((point) => point.date), ["2026-05-13", "2026-07-14", "2026-08-11"], "six-month filtering uses the same selected-series boundaries");
assert.deepEqual(filterBodyAnalyticsRange(points, "1y", "2026-08-11").map((point) => point.date), ["2026-02-10", "2026-05-13", "2026-07-14", "2026-08-11"], "one-year filtering excludes observations before the explicit boundary");
assert.equal(filterBodyAnalyticsRange(points, "all", "2026-08-11").length, 5, "All retains all existing canonical observations");
assert.equal(averageWeeklyBodyChange([{ date: "2026-07-14", value: 85 }, { date: "2026-08-11", value: 84 }]), -0.25, "average weekly change uses the selected range endpoints and elapsed calendar days");
assert.equal(averageWeeklyBodyChange([{ date: "2026-08-10", value: 84 }, { date: "2026-08-11", value: 85 }]), 7, "positive selected-range change remains directional");
assert.equal(averageWeeklyBodyChange([{ date: "2026-08-11", value: 84 }]), undefined, "one point cannot fabricate a weekly rate");
assert.equal(averageWeeklyBodyChange([{ date: "2026-08-11", value: 84 }, { date: "2026-08-11", value: 85 }]), undefined, "same-day observations cannot fabricate a weekly rate");
assert.deepEqual(googleHealthBodyAnalyticsCoverage("6m", "2026-08-11"), { from: "2026-02-11", to: "2026-08-11" }, "wide ranges request equivalent secure Health coverage");
assert.deepEqual(googleHealthBodyAnalyticsCoverage("all", "2026-08-11"), { from: "2025-08-11", to: "2026-08-11" }, "All caps provider retrieval at one year while retaining stored history");
assert.equal(targetDistanceLabel(84.8, 79, "kg"), "5.8 kg above target", "above-target wording is directional and unit-aware");
assert.equal(targetDistanceLabel(77, 79, "kg"), "2.0 kg below target", "below-target wording is directional and unit-aware");
assert.equal(targetDistanceLabel(79, 79, "kg"), "At target", "at-target wording is explicit");
assert.equal(targetDistanceLabel(186.9, 174.2, "lb"), "12.7 lb above target", "imperial target distance uses the displayed unit");

const dashboard = fs.readFileSync("components/strength-progress-dashboard.tsx", "utf8");
assert.match(dashboard, /filterBodyAnalyticsRange\(rawPoints, range, analyticsToday\)/, "chart points use the canonical selected-range helper");
assert.match(dashboard, /averageWeeklyBodyChange\(points\)/, "weekly rate uses exactly the selected chart series");
assert.match(dashboard, /Average weekly change/, "rate language does not imply an average body weight");
assert.match(dashboard, /targetDistanceLabel\(current\?\.value, goalValue, unit\)/, "target wording uses the current canonical observation");
assert.match(dashboard, /weightHistoryFrom: healthCoverage\.from/, "wide range selection requests server-side Health coverage without browser credentials");
assert.match(dashboard, /Retain the last valid observations/, "failed refreshes preserve prior valid observations");
assert.match(dashboard, /allStored/, "All can include existing stored Health observations without an unbounded provider request");
const weightRoute = fs.readFileSync("app/api/google-health/weights/route.ts", "utf8");
assert.match(weightRoute, /allStored/, "weight API supports the explicit stored-history read mode");
assert.match(weightRoute, /366 \* 86_400_000/, "weight API bounds non-All reads to one year");
const syncRoute = fs.readFileSync("app/api/google-health/sync/route.ts", "utf8");
assert.match(syncRoute, /weightHistoryFrom/, "sync route validates an optional server-side historical weight request");
const sync = fs.readFileSync("lib/google-health/sync.ts", "utf8");
assert.match(sync, /readGoogleHealthWeightHistory/, "wider Body ranges use the dedicated weight-only provider request");
assert.match(sync, /requestedWeightHistory/, "weight history failure remains independent from the normal Health data sync");

console.log("body analytics tests passed");
