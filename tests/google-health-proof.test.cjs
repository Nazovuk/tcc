require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  GOOGLE_HEALTH_IDENTITY_ENDPOINT,
  GOOGLE_HEALTH_PROOF_SCOPES,
  GOOGLE_HEALTH_PROOF_SCOPE,
  parseGoogleGrantedScopes,
  requestGoogleHealthIdentity
} = require("../lib/google-health/client.ts");
const { createGoogleHealthQueryWindow, runGoogleHealthDataProof } = require("../lib/google-health/data-proof.ts");

assert.equal(GOOGLE_HEALTH_IDENTITY_ENDPOINT, "https://health.googleapis.com/v4/users/me/identity", "proof uses the Google Health v4 identity endpoint");
assert.equal(GOOGLE_HEALTH_PROOF_SCOPE, [
  "https://www.googleapis.com/auth/googlehealth.settings.readonly",
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly"
].join(" "), "proof requests exactly the four discovery-documented scopes");
assert.deepEqual(
  parseGoogleGrantedScopes({ scope: `${GOOGLE_HEALTH_PROOF_SCOPES[0]} ${GOOGLE_HEALTH_PROOF_SCOPES[2]} ${GOOGLE_HEALTH_PROOF_SCOPES[0]}` }),
  [GOOGLE_HEALTH_PROOF_SCOPES[0], GOOGLE_HEALTH_PROOF_SCOPES[2]],
  "server-side token inspection parses and deduplicates granted scopes"
);

async function verifyRequestForwarding() {
  const result = await requestGoogleHealthIdentity("server-only-token", async (url, init) => {
    assert.equal(url, GOOGLE_HEALTH_IDENTITY_ENDPOINT);
    assert.equal(init.headers.authorization, "Bearer server-only-token");
    return new Response('{"error":{"code":403,"message":"Permission denied"}}', {
      headers: { "content-type": "application/json" },
      status: 403
    });
  });
  assert.equal(result.status, 403);
  assert.equal(result.contentType, "application/json");
  assert.equal(result.body, '{"error":{"code":403,"message":"Permission denied"}}', "Google JSON is left unchanged");
}

async function dataProofTests() {
  const now = new Date("2026-07-31T12:00:00.000Z");
  const window = createGoogleHealthQueryWindow({ timeZone: "UTC" }, now);
  assert.equal(window.dayWindows.length, 8, "query includes today and seven completed calendar days");
  assert.equal(window.timeZoneSource, "google-settings", "a Google-provided UTC timezone remains a Google settings source");
  assert.equal(createGoogleHealthQueryWindow(null, now).timeZoneSource, "utc-fallback", "missing Google timezone uses the documented UTC fallback");

  const calls = [];
  const proof = await runGoogleHealthDataProof("server-only-token", GOOGLE_HEALTH_PROOF_SCOPES, async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/settings")) return new Response('{"timeZone":"Europe/London"}', { status: 200 });
    if (url.endsWith("/identity")) return new Response('{"healthUserId":"must-not-be-returned"}', { status: 200 });
    if (url.includes("dataTypes/steps/dataPoints:rollUp")) return new Response('{"rollupDataPoints":[{"steps":{"countSum":"1234"}}]}', { status: 200 });
    if (url.includes("dataTypes/sleep/dataPoints")) return new Response('{"dataPoints":[{"sleep":{"interval":{"startTime":"2026-07-30T22:00:00Z","endTime":"2026-07-31T06:00:00Z"},"stages":[{"startTime":"2026-07-30T22:00:00Z","endTime":"2026-07-30T22:09:00Z","type":"AWAKE"},{"startTime":"2026-07-30T22:09:00Z","endTime":"2026-07-31T06:00:00Z","type":"ASLEEP"}]}}]}', { status: 200 });
    if (url.includes("daily-resting-heart-rate")) return new Response('{"dataPoints":[{"dailyRestingHeartRate":{"date":{"year":2026,"month":7,"day":31},"beatsPerMinute":"52","dailyRestingHeartRateMetadata":{"calculationMethod":"WITH_SLEEP"}}}]}', { status: 200 });
    if (url.includes("dataTypes/weight/dataPoints")) return new Response('{"dataPoints":[{"name":"users/me/dataTypes/weight/dataPoints/private","weight":{"sampleTime":{"physicalTime":"2026-07-31T07:00:00Z"},"weightGrams":84800},"dataSource":{"application":{"name":"Test scale"}}}]}', { status: 200 });
    throw new Error(`Unexpected URL ${url}`);
  }, now);
  assert.equal(proof.query.timeZone, "Europe/London", "Google settings timezone is preferred");
  assert.equal(proof.steps.data.length, 8, "steps has one day per query window");
  assert.equal(proof.steps.data[0].steps, 1234, "steps rollup count is parsed");
  assert.deepEqual(proof.sleep.data[0], { startTime: "2026-07-30T22:00:00Z", endTime: "2026-07-31T06:00:00Z", durationMinutes: 480, stagesAvailable: true, stages: [{ startTime: "2026-07-30T22:00:00Z", endTime: "2026-07-30T22:09:00Z", type: "AWAKE" }, { startTime: "2026-07-30T22:09:00Z", endTime: "2026-07-31T06:00:00Z", type: "ASLEEP" }] }, "sleep stages and session are parsed");
  assert.deepEqual(proof.restingHeartRate.data[0], { date: "2026-07-31", beatsPerMinute: 52, calculationMethod: "WITH_SLEEP" }, "daily resting heart rate is parsed");
  assert.equal(proof.weight.data[0].measuredAt, "2026-07-31T07:00:00.000Z", "weight sample time is preserved");
  assert.equal(proof.weight.data[0].localDate, "2026-07-31", "weight sample uses the configured local date");
  assert.equal(proof.weight.data[0].weightKg, 84.8, "weight grams are mapped to kilograms");
  assert.match(proof.weight.data[0].sourceRecordKey, /^ghw-/, "provider resource names are replaced with opaque keys");
  assert.equal(proof.identity.status, "success", "identity response is used only as a connectivity status");
  assert.equal(JSON.stringify(proof).includes("healthUserId"), false, "identity value is never exposed");
  assert.equal(calls.filter((call) => call.url.includes("dataTypes/steps")).length, 8, "steps uses eight individual official rollup requests");
  assert.equal(calls.find((call) => call.url.includes("dataTypes/steps")).init.method, "POST", "steps uses rollUp POST");
  const stepsRequest = JSON.parse(calls.find((call) => call.url.includes("dataTypes/steps")).init.body);
  assert.equal(typeof stepsRequest.range.startTime, "string", "steps rollup includes its documented physical start time");
  assert.equal(typeof stepsRequest.range.endTime, "string", "steps rollup includes its documented physical end time");
  assert.match(stepsRequest.windowSize, /^\d+s$/, "steps rollup uses the documented google-duration format");

  const noData = await runGoogleHealthDataProof("server-only-token", GOOGLE_HEALTH_PROOF_SCOPES, async (url) => {
    if (url.endsWith("/settings") || url.endsWith("/identity")) return new Response("{}", { status: 200 });
    if (url.includes("dataTypes/steps")) return new Response('{"rollupDataPoints":[]}', { status: 200 });
    if (url.includes("dataTypes/weight")) return new Response('{"dataPoints":[]}', { status: 200 });
    return new Response('{"dataPoints":[]}', { status: 200 });
  }, now);
  assert.equal(noData.steps.status, "no-data", "empty steps remain null rather than fabricated zero");
  assert.equal(noData.sleep.status, "no-data", "empty sleep is explicit");
  assert.equal(noData.restingHeartRate.status, "no-data", "empty resting heart rate is explicit");

  let sleepPage = 0;
  const partial = await runGoogleHealthDataProof("server-only-token", GOOGLE_HEALTH_PROOF_SCOPES, async (url) => {
    if (url.endsWith("/settings") || url.endsWith("/identity")) return new Response("{}", { status: 200 });
    if (url.includes("dataTypes/steps")) return new Response('{"error":{"code":403,"message":"token-abcdefghijklmnopqrstuvwxyz","status":"PERMISSION_DENIED"}}', { status: 403 });
    if (url.includes("dataTypes/sleep")) {
      sleepPage += 1;
      return new Response(sleepPage === 1 ? '{"dataPoints":[],"nextPageToken":"next-page"}' : '{"dataPoints":[]}', { status: 200 });
    }
    return new Response('{"dataPoints":[]}', { status: 200 });
  }, now);
  assert.equal(partial.steps.status, "error", "one failing data set does not stop the proof");
  assert.equal(partial.steps.error.message, "[redacted]", "Google error messages are sanitized");
  assert.equal(partial.sleep.pagination.pages, 2, "list methods follow Google nextPageToken pagination");
  assert.equal(partial.restingHeartRate.status, "no-data", "other successful datasets still return independently");

  const missingPermissionCalls = [];
  const missingPermissionProof = await runGoogleHealthDataProof("server-only-token", [GOOGLE_HEALTH_PROOF_SCOPES[0]], async (url) => {
    missingPermissionCalls.push(url);
    if (url.endsWith("/settings") || url.endsWith("/identity")) return new Response("{}", { status: 200 });
    throw new Error(`A data endpoint was called without its granted scope: ${url}`);
  }, now);
  assert.deepEqual(missingPermissionProof.permissions.granted, [GOOGLE_HEALTH_PROOF_SCOPES[0]], "only requested scopes granted to this proof are exposed");
  assert.deepEqual(missingPermissionProof.permissions.missing, GOOGLE_HEALTH_PROOF_SCOPES.slice(1), "missing scopes are surfaced explicitly");
  assert.equal(missingPermissionProof.steps.status, "missing-permissions", "steps does not call Google without activity scope");
  assert.equal(missingPermissionProof.sleep.status, "missing-permissions", "sleep does not call Google without sleep scope");
  assert.equal(missingPermissionProof.restingHeartRate.status, "missing-permissions", "heart rate does not call Google without health metrics scope");
  assert.equal(missingPermissionCalls.length, 2, "only settings and identity are requested when their scope is granted");
}

verifyRequestForwarding().then(dataProofTests).then(() => {
  const authorizeRoute = fs.readFileSync("app/api/google-health/test/authorize/route.ts", "utf8");
  const proofRoute = fs.readFileSync("app/api/google-health/test/route.ts", "utf8");
  const callback = fs.readFileSync("app/auth/callback/route.ts", "utf8");
  const dataRoute = fs.readFileSync("app/api/google-health/test/data/route.ts", "utf8");
  const accountSettings = fs.readFileSync("components/account-settings.tsx", "utf8");
  assert.match(authorizeRoute, /signInWithOAuth\(/, "proof reuses Supabase Google OAuth");
  assert.match(authorizeRoute, /GOOGLE_HEALTH_PROOF_SCOPE/, "proof uses the official Health scope");
  assert.match(authorizeRoute, /access_type:\s*"offline"/, "proof requests an offline-capable OAuth grant");
  assert.match(authorizeRoute, /include_granted_scopes:\s*"true"/, "proof asks Google to include all granted Health scopes");
  assert.match(authorizeRoute, /prompt:\s*"consent"/, "proof forces Google to show renewed consent");
  assert.match(proofRoute, /supabase\.auth\.getUser\(\)/, "proof route requires an authenticated user");
  assert.match(proofRoute, /consumeGoogleHealthProofSession/, "provider token remains server-only and single-use");
  assert.match(callback, /storeGoogleHealthProofSession/, "callback receives the provider token server-side");
  assert.match(callback, /if \(!googleHealthProof && !googleHealthConnect\) return redirectWithStatus\(request, next, "profile-error"\)/, "ordinary sign-in retains mandatory profile creation while both Health flows continue");
  assert.match(callback, /profile upsert failed during proof/, "proof path records a safe profile diagnostic instead of blocking");
  assert.match(callback, /profile upsert failed during connection/, "production connection records the same safe diagnostic instead of blocking");
  assert.match(callback, /providerRefreshTokenAvailable/, "proof logging records refresh-token availability without logging its value");
  assert.match(callback, /api\/google-health\/test\/data/, "callback directs the one-time token to the data proof");
  assert.match(dataRoute, /consumeGoogleHealthProofSession/, "data proof consumes and invalidates the one-time cookie");
  assert.match(dataRoute, /getGoogleGrantedScopes/, "data proof verifies granted OAuth scopes server-side");
  assert.doesNotMatch(accountSettings, /include_granted_scopes|access_type:\s*["']offline["']|prompt:\s*["']consent["']/, "ordinary TCC Google sign-in keeps its existing OAuth options");
  console.log("google health proof tests passed");
}).catch((error) => {
  console.error(error);
  process.exit(1);
});
