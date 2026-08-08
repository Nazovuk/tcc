require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  decryptGoogleHealthRefreshToken,
  encryptGoogleHealthRefreshToken,
  GoogleHealthTokenVaultError
} = require("../lib/google-health/token-vault.ts");
const { refreshGoogleHealthAccessToken } = require("../lib/google-health/oauth.ts");
const { GOOGLE_HEALTH_PROOF_SCOPES } = require("../lib/google-health/client.ts");
const { publicGoogleHealthConnectionStatus } = require("../lib/google-health/connection.ts");
const { GOOGLE_HEALTH_FRESH_MS, GOOGLE_HEALTH_FOREGROUND_INTERVAL_MS, shouldAutoSync } = require("../lib/google-health/client-sync.ts");
const { isGoogleHealthFresh } = require("../lib/google-health/freshness.ts");
const { aggregateSleepByEndDate, syncDaysForLatestSnapshot } = require("../lib/google-health/sync.ts");

const originalEnvironment = {
  GOOGLE_HEALTH_OAUTH_CLIENT_ID: process.env.GOOGLE_HEALTH_OAUTH_CLIENT_ID,
  GOOGLE_HEALTH_OAUTH_CLIENT_SECRET: process.env.GOOGLE_HEALTH_OAUTH_CLIENT_SECRET,
  GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY: process.env.GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY
};
process.env.GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.GOOGLE_HEALTH_OAUTH_CLIENT_ID = "server-client-id";
process.env.GOOGLE_HEALTH_OAUTH_CLIENT_SECRET = "server-client-secret";
process.env.SUPABASE_SERVICE_ROLE_KEY = "server-only-service-role-key";

async function run() {
  const first = encryptGoogleHealthRefreshToken("refresh-token-only-in-test");
  const second = encryptGoogleHealthRefreshToken("refresh-token-only-in-test");
  assert.equal(decryptGoogleHealthRefreshToken(first), "refresh-token-only-in-test", "AES-GCM vault decrypts the original refresh token");
  assert.notEqual(first.iv, second.iv, "each encrypted refresh token gets a distinct random IV");
  assert.throws(() => decryptGoogleHealthRefreshToken({ ...first, authTag: "not-valid" }), GoogleHealthTokenVaultError, "corrupt credentials are rejected");
  process.env.GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY = "invalid";
  assert.throws(() => encryptGoogleHealthRefreshToken("refresh-token-only-in-test"), GoogleHealthTokenVaultError, "an invalid encryption key is rejected");
  process.env.GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");

  const refreshed = await refreshGoogleHealthAccessToken("refresh-token-only-in-test", async (url, init) => {
    assert.equal(url, "https://oauth2.googleapis.com/token", "refresh uses Google's official token endpoint");
    assert.equal(init.method, "POST");
    assert.match(init.body.toString(), /grant_type=refresh_token/);
    return new Response('{"access_token":"short-lived-access-token"}', { status: 200 });
  });
  assert.deepEqual(refreshed, { accessToken: "short-lived-access-token" }, "access tokens remain in memory for the caller only");
  const invalidGrant = await refreshGoogleHealthAccessToken("refresh-token-only-in-test", async () => new Response('{"error":"invalid_grant"}', { status: 400 }));
  assert.equal(invalidGrant.error.reconnectRequired, true, "invalid grants require a reconnect");
  assert.equal(invalidGrant.error.httpStatus, 400, "refresh errors retain Google's safe HTTP status");
  assert.equal(syncDaysForLatestSnapshot(null, "2026-07-31"), 90, "first sync requests the bounded 90-day range");
  assert.equal(syncDaysForLatestSnapshot("2026-07-31", "2026-07-31"), 8, "later syncs retain a seven-day overlap plus today");
  const sleep = aggregateSleepByEndDate([{ startTime: "2026-07-30T21:00:00Z", endTime: "2026-07-31T05:00:00Z", durationMinutes: 480, stagesAvailable: true, stages: [{ startTime: "2026-07-30T21:00:00Z", endTime: "2026-07-30T21:09:00Z", type: "AWAKE" }, { startTime: "2026-07-30T21:09:00Z", endTime: "2026-07-31T05:00:00Z", type: "ASLEEP" }] }, { startTime: "2026-07-31T20:00:00Z", endTime: "2026-08-01T02:00:00Z", durationMinutes: 360, stagesAvailable: false, stages: [] }], "UTC");
  assert.deepEqual(sleep.get("2026-07-31"), { sessionDurationMinutes: 480, asleepMinutes: 471, awakeMinutes: 9, calculationMethod: "stages", sessionCount: 1, stagesAvailable: true }, "stage sleep excludes awake minutes and uses the timezone end date");
  assert.deepEqual(sleep.get("2026-08-01"), { sessionDurationMinutes: 360, asleepMinutes: 360, awakeMinutes: null, calculationMethod: "session-interval", sessionCount: 1, stagesAvailable: false }, "sessions without usable stages use interval fallback");
  const overlap = aggregateSleepByEndDate([{ startTime: "2026-07-31T21:00:00Z", endTime: "2026-08-01T01:00:00Z", durationMinutes: 240, stagesAvailable: true, stages: [{ startTime: "2026-07-31T21:00:00Z", endTime: "2026-07-31T23:00:00Z", type: "LIGHT" }, { startTime: "2026-07-31T22:00:00Z", endTime: "2026-08-01T01:00:00Z", type: "REM" }, { startTime: "2026-07-31T20:00:00Z", endTime: "2026-07-31T21:30:00Z", type: "AWAKE" }] }], "UTC");
  assert.equal(overlap.get("2026-08-01").asleepMinutes, 240, "overlapping sleep stages are unioned and clipped to the session");
  assert.deepEqual(publicGoogleHealthConnectionStatus(null), {
    connected: false,
    state: "not-connected",
    connectedAt: null,
    lastVerifiedAt: null,
    grantedScopes: [],
    missingScopes: [],
    tokenRefreshAvailable: false
  }, "a missing connection row is a normal not-connected status");
  const connectedStatus = publicGoogleHealthConnectionStatus({
    user_id: "authenticated-user-only",
    encrypted_refresh_token: "never-public",
    encryption_iv: "never-public",
    encryption_auth_tag: "never-public",
    encryption_version: 1,
    granted_scopes: Array.from(GOOGLE_HEALTH_PROOF_SCOPES),
    connected_at: "2026-07-31T12:00:00.000Z",
    last_verified_at: "2026-07-31T12:05:00.000Z",
    token_status: "active"
  });
  assert.equal(connectedStatus.state, "connected", "connection status exposes safe connected metadata");
  assert.equal(JSON.stringify(connectedStatus).includes("never-public"), false, "safe status never leaks encrypted credentials");

  const connectRoute = fs.readFileSync("app/api/google-health/connect/route.ts", "utf8");
  const callback = fs.readFileSync("app/auth/callback/route.ts", "utf8");
  const statusRoute = fs.readFileSync("app/api/google-health/status/route.ts", "utf8");
  const testRoute = fs.readFileSync("app/api/google-health/test-connection/route.ts", "utf8");
  const disconnectRoute = fs.readFileSync("app/api/google-health/disconnect/route.ts", "utf8");
  const accountPanel = fs.readFileSync("components/account-settings.tsx", "utf8");
  const migration = fs.readFileSync("supabase/migrations/20260731163047_google_health_connections.sql", "utf8");
  const historicalSnapshotsMigration = fs.readFileSync("supabase/migrations/20260731174714_google_health_daily_snapshots.sql", "utf8");
  const sleepMetricsMigration = fs.readFileSync("supabase/migrations/20260801214000_google_health_sleep_metrics.sql", "utf8");
  assert.equal(GOOGLE_HEALTH_PROOF_SCOPES.length, 4, "production connection reuses the one canonical four-scope definition");
  assert.match(connectRoute, /access_type: "offline"/);
  assert.match(connectRoute, /include_granted_scopes: "true"/);
  assert.match(connectRoute, /prompt: "consent"/);
  assert.match(connectRoute, /supabase\.auth\.getUser\(\)/, "connect requires an authenticated TCC user");
  assert.match(callback, /google-health-connect/, "callback distinguishes the production connection flow");
  assert.match(callback, /if \(!googleHealthConnect\) return redirectWithStatus\(request, next, "profile-error"\)/, "only the authenticated production connection flow may continue after an unrelated profile upsert failure");
  assert.match(callback, /provider_refresh_token/, "missing provider refresh tokens block persistence");
  assert.match(callback, /google-health-reconnect-required/, "production connection reports a missing refresh token without persistence");
  assert.match(callback, /missingGoogleHealthScopes/, "missing scopes block persistence");
  assert.match(callback, /encryptGoogleHealthRefreshToken/, "refresh tokens are encrypted before storage");
  assert.match(callback, /upsertGoogleHealthConnection/, "a valid production connection reaches encrypted persistence");
  assert.match(statusRoute, /publicGoogleHealthConnectionStatus/, "status exposes a safe public model");
  assert.match(statusRoute, /state: "configuration-error"/, "database errors return a sanitized status model");
  assert.match(testRoute, /refreshGoogleHealthAccessToken/, "connection test refreshes server-side only");
  assert.match(testRoute, /markGoogleHealthConnection/, "connection test records verification or reconnect state");
  assert.match(disconnectRoute, /revokeGoogleHealthAuthorization/, "disconnect attempts token revocation");
  assert.match(disconnectRoute, /deleteGoogleHealthConnection/, "disconnect deletes encrypted credentials");
  assert.match(accountPanel, /GoogleHealthSettingsPanel/, "Settings includes the production Google Health card");
  assert.doesNotMatch(accountPanel, /scopes\s*:/, "ordinary TCC Google sign-in remains without Health scopes");
  assert.match(migration, /enable row level security/, "credential table keeps RLS enabled");
  assert.match(migration, /revoke all privileges on table public\.google_health_connections from anon, authenticated, public/, "browser roles cannot access encrypted credentials");
  assert.match(migration, /grant usage on schema public to service_role/, "service role can resolve the private server table through PostgREST");
  assert.match(migration, /grant select, insert, update, delete on table public\.google_health_connections to service_role/, "only service role receives credential-table access");
  assert.doesNotMatch(migration, /create policy/i, "no browser-facing credential-table policy exists");
  assert.doesNotMatch(statusRoute, /encrypted_refresh_token|encryption_iv|encryption_auth_tag/, "status never returns encrypted credential fields");
  assert.doesNotMatch(historicalSnapshotsMigration, /sleep_session_minutes|sleep_asleep_minutes|sleep_awake_minutes|sleep_calculation_method/, "the applied historical snapshot migration remains unchanged");
  for (const column of ["sleep_session_minutes", "sleep_asleep_minutes", "sleep_awake_minutes", "sleep_calculation_method"]) assert.match(sleepMetricsMigration, new RegExp(`add column if not exists ${column}`), `corrective migration adds ${column} idempotently`);
  assert.match(sleepMetricsMigration, /sleep_session_minutes_nonnegative/);
  assert.match(sleepMetricsMigration, /sleep_asleep_minutes_nonnegative/);
  assert.match(sleepMetricsMigration, /sleep_awake_minutes_nonnegative/);
  assert.match(sleepMetricsMigration, /'stages', 'session-interval', 'unavailable'/);
  const healthPanel = fs.readFileSync("components/google-health-settings.tsx", "utf8");
  const todayHealth = fs.readFileSync("components/today-health-summary.tsx", "utf8");
  const syncRoute = fs.readFileSync("app/api/google-health/sync/route.ts", "utf8");
  const dailyRoute = fs.readFileSync("app/api/google-health/daily/route.ts", "utf8");
  assert.match(healthPanel, /setLoadingStatus\(false\)/, "status loading ends in the request lifecycle");
  assert.match(healthPanel, /AbortController/, "superseded or unmounted status requests are aborted safely");
  assert.match(healthPanel, /Retry status/, "status failures provide a retry action");
  assert.match(healthPanel, /Sync now/, "Settings keeps data sync separate from connection testing");
  assert.match(syncRoute, /syncGoogleHealth/, "sync route uses the server-only sync pipeline");
  assert.match(dailyRoute, /user\.id/, "daily snapshot reads are bound to the authenticated user");
  assert.match(todayHealth, /date=\$\{encodeURIComponent\(date\)\}/, "Today requests the selected TCC date");
  assert.match(todayHealth, /No Google Health data for this date/, "Today has an intentional no-data state");
  assert.match(todayHealth, /Sleep calculation/, "Today discloses the sleep calculation method");
  const autoSync = fs.readFileSync("lib/google-health/client-sync.ts", "utf8");
  assert.match(fs.readFileSync("lib/google-health/freshness.ts", "utf8"), /15 \* 60_000/, "automatic sync uses a fifteen-minute freshness window");
  assert.match(autoSync, /GOOGLE_HEALTH_FOREGROUND_INTERVAL_MS/, "foreground refresh uses the shared interval constant");
  assert.match(autoSync, /shouldAutoSync/, "automatic sync advances only when the last provider-backed sync is stale");
  assert.match(autoSync, /15 \* 60_000/, "automatic failures use a fifteen-minute cooldown");
  const freshnessNow = Date.parse("2026-08-08T12:00:00.000Z");
  assert.equal(GOOGLE_HEALTH_FRESH_MS, 15 * 60_000, "the automatic freshness window is fifteen minutes");
  assert.equal(GOOGLE_HEALTH_FOREGROUND_INTERVAL_MS, 15 * 60_000, "the foreground interval is fifteen minutes");
  assert.equal(shouldAutoSync("2026-08-08T11:46:00.000Z", freshnessNow), false, "a recent successful sync skips an automatic request");
  assert.equal(shouldAutoSync("2026-08-08T11:45:00.000Z", freshnessNow), true, "an expired successful sync allows an automatic request");
  assert.equal(shouldAutoSync(null, freshnessNow), true, "missing successful sync time allows the initial automatic request");
  assert.equal(isGoogleHealthFresh("2026-08-08T11:46:00.000Z", freshnessNow), true, "Today treats a recent provider sync as fresh");
  assert.equal(isGoogleHealthFresh("2026-08-08T11:30:00.000Z", freshnessNow), false, "Today exposes an expired provider sync as stale");
  assert.match(autoSync, /inFlight/, "automatic and manual sync requests share one in-flight promise");
  assert.match(autoSync, /LOCK_KEY/, "cross-tab sync uses an expiring local lock");
  assert.match(autoSync, /tcc-google-health-sync/, "successful sync dispatches the existing refresh event");
  const autoComponent = fs.readFileSync("components/google-health-auto-sync.tsx", "utf8");
  assert.match(autoComponent, /visibilitychange/);
  assert.match(autoComponent, /setInterval\(trigger, GOOGLE_HEALTH_FOREGROUND_INTERVAL_MS\)/, "open foreground sessions refresh on a bounded interval");
  assert.match(autoComponent, /clearInterval\(interval\)/, "foreground interval is cleaned up on unmount");
  assert.match(todayHealth, /Last synced \$\{clockTime/, "Today labels provider freshness as Last synced");
  assert.match(fs.readFileSync("app/api/google-health/daily/route.ts", "utf8"), /isGoogleHealthFresh/, "daily Health freshness uses the shared threshold");
  const healthSync = fs.readFileSync("lib/google-health/sync.ts", "utf8");
  assert.match(healthSync, /readGoogleHealthSnapshots/, "partial refreshes read existing snapshots before writing");
  assert.match(healthSync, /categories\.steps === "error" \? existing\?\.steps/, "a failed steps refresh preserves its last valid value");
  assert.match(healthSync, /const count = anySuccess \?/, "all-category failures do not advance snapshot freshness");
  assert.match(healthPanel, />Last synced</, "Settings labels provider freshness as Last synced");
  assert.match(fs.readFileSync("app/api/google-health/sync/route.ts", "utf8"), /429/);
  console.log("google health connection tests passed");
}

run().finally(() => {
  for (const [key, value] of Object.entries(originalEnvironment)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
}).catch((error) => { console.error(error); process.exit(1); });
