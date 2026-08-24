require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { summarizeGoogleHealthProviderProof } = require("../lib/google-health/provider-diagnostic.ts");

const sleepSession = (startTime, endTime) => ({ startTime, endTime, durationMinutes: 480, stagesAvailable: false, stages: [] });
const requests = (resultCount, status = 200) => [{ resultCount, status }];
const result = summarizeGoogleHealthProviderProof({
  identity: { status: "success", httpStatus: 200 },
  permissions: { requested: [], granted: [], missing: [] },
  query: { startTime: "2026-08-18T00:00:00.000Z", endTime: "2026-08-24T22:59:59.999Z", timeZone: "Europe/London", timeZoneSource: "google-settings", proofCookieInvalidated: true },
  steps: { status: "success", data: [{ date: "2026-08-24", steps: 100 }], requests: requests(1), pagination: { complete: true, pages: 1 } },
  sleep: { status: "success", data: [sleepSession("2026-08-23T21:00:00Z", "2026-08-24T05:00:00Z")], requests: requests(1), pagination: { complete: true, pages: 1 } },
  restingHeartRate: { status: "success", data: [{ date: "2026-08-24", beatsPerMinute: 55, calculationMethod: "WITH_SLEEP" }], requests: requests(1), pagination: { complete: true, pages: 1 } },
  weight: { status: "success", data: [{ localDate: "2026-08-24", measuredAt: "2026-08-24T08:00:00Z", weightKg: 80, sourceLabel: null, sourceRecordKey: "opaque" }], requests: requests(1), pagination: { complete: true, pages: 1 } }
});

assert.deepEqual(result.range, { start: "2026-08-18", end: "2026-08-24", timeZone: "Europe/London" });
assert.equal(result.sleep.providerRecordCount, 1);
assert.equal(result.sleep.qualifyingRecordCount, 1);
assert.deepEqual(result.sleep.datesWithData, ["2026-08-24"]);
assert.equal(result.sleep.normalizedValuePresentForIncidentDate, true);
assert.equal(result.restingHr.normalizedValuePresentForIncidentDate, true);
assert.deepEqual(result.steps.datesWithData, ["2026-08-24"]);
assert.deepEqual(result.weight.datesWithData, ["2026-08-24"]);
const safeJson = JSON.stringify(result);
for (const forbidden of ["durationMinutes", "beatsPerMinute", "accessToken", "refreshToken", "healthUserId", "raw"]) assert.equal(safeJson.includes(forbidden), false, `diagnostic must not expose ${forbidden}`);

const route = fs.readFileSync("app/api/google-health/provider-diagnostic/route.ts", "utf8");
assert.match(route, /export async function GET/);
assert.match(route, /getUser\(\)/);
assert.match(route, /runGoogleHealthDataProof/);
assert.match(route, /PROBE_CALENDAR_DAYS = 7/);
assert.match(route, /new URL\(request\.url\)\.search/);
for (const forbidden of ["syncGoogleHealth", "upsertGoogleHealthSnapshots", "upsertGoogleHealthWeightSamples", "markGoogleHealthConnection", "readGoogleHealthSnapshots", "accessToken: refreshed.accessToken", "refreshToken"]) assert.equal(route.includes(forbidden), false, `route must not use ${forbidden}`);
assert.match(route, /category: safeErrorCategory/);
console.log("google health provider diagnostic tests passed");
