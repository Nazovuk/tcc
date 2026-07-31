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

const originalEnvironment = {
  GOOGLE_HEALTH_OAUTH_CLIENT_ID: process.env.GOOGLE_HEALTH_OAUTH_CLIENT_ID,
  GOOGLE_HEALTH_OAUTH_CLIENT_SECRET: process.env.GOOGLE_HEALTH_OAUTH_CLIENT_SECRET,
  GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY: process.env.GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY
};
process.env.GOOGLE_HEALTH_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.GOOGLE_HEALTH_OAUTH_CLIENT_ID = "server-client-id";
process.env.GOOGLE_HEALTH_OAUTH_CLIENT_SECRET = "server-client-secret";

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

  const connectRoute = fs.readFileSync("app/api/google-health/connect/route.ts", "utf8");
  const callback = fs.readFileSync("app/auth/callback/route.ts", "utf8");
  const statusRoute = fs.readFileSync("app/api/google-health/status/route.ts", "utf8");
  const testRoute = fs.readFileSync("app/api/google-health/test-connection/route.ts", "utf8");
  const disconnectRoute = fs.readFileSync("app/api/google-health/disconnect/route.ts", "utf8");
  const accountPanel = fs.readFileSync("components/account-settings.tsx", "utf8");
  const migration = fs.readFileSync("supabase/migrations/20260731163047_google_health_connections.sql", "utf8");
  assert.equal(GOOGLE_HEALTH_PROOF_SCOPES.length, 4, "production connection reuses the one canonical four-scope definition");
  assert.match(connectRoute, /access_type: "offline"/);
  assert.match(connectRoute, /include_granted_scopes: "true"/);
  assert.match(connectRoute, /prompt: "consent"/);
  assert.match(connectRoute, /supabase\.auth\.getUser\(\)/, "connect requires an authenticated TCC user");
  assert.match(callback, /google-health-connect/, "callback distinguishes the production connection flow");
  assert.match(callback, /provider_refresh_token/, "missing provider refresh tokens block persistence");
  assert.match(callback, /missingGoogleHealthScopes/, "missing scopes block persistence");
  assert.match(callback, /encryptGoogleHealthRefreshToken/, "refresh tokens are encrypted before storage");
  assert.match(statusRoute, /publicGoogleHealthConnectionStatus/, "status exposes a safe public model");
  assert.match(testRoute, /refreshGoogleHealthAccessToken/, "connection test refreshes server-side only");
  assert.match(testRoute, /markGoogleHealthConnection/, "connection test records verification or reconnect state");
  assert.match(disconnectRoute, /revokeGoogleHealthAuthorization/, "disconnect attempts token revocation");
  assert.match(disconnectRoute, /deleteGoogleHealthConnection/, "disconnect deletes encrypted credentials");
  assert.match(accountPanel, /GoogleHealthSettingsPanel/, "Settings includes the production Google Health card");
  assert.doesNotMatch(accountPanel, /scopes\s*:/, "ordinary TCC Google sign-in remains without Health scopes");
  assert.match(migration, /enable row level security/, "credential table keeps RLS enabled");
  assert.match(migration, /revoke all privileges on table public\.google_health_connections from anon, authenticated, public/, "browser roles cannot access encrypted credentials");
  assert.doesNotMatch(migration, /create policy/i, "no browser-facing credential-table policy exists");
  assert.doesNotMatch(statusRoute, /encrypted_refresh_token|encryption_iv|encryption_auth_tag/, "status never returns encrypted credential fields");
  console.log("google health connection tests passed");
}

run().finally(() => {
  for (const [key, value] of Object.entries(originalEnvironment)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
}).catch((error) => { console.error(error); process.exit(1); });
