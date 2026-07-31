require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  GOOGLE_HEALTH_IDENTITY_ENDPOINT,
  GOOGLE_HEALTH_PROOF_SCOPE,
  requestGoogleHealthIdentity
} = require("../lib/google-health/client.ts");

assert.equal(GOOGLE_HEALTH_IDENTITY_ENDPOINT, "https://health.googleapis.com/v4/users/me/identity", "proof uses the Google Health v4 identity endpoint");
assert.equal(GOOGLE_HEALTH_PROOF_SCOPE, "https://www.googleapis.com/auth/googlehealth.settings.readonly", "proof requests the discovery-documented settings scope");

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

verifyRequestForwarding().then(() => {
  const authorizeRoute = fs.readFileSync("app/api/google-health/test/authorize/route.ts", "utf8");
  const proofRoute = fs.readFileSync("app/api/google-health/test/route.ts", "utf8");
  const callback = fs.readFileSync("app/auth/callback/route.ts", "utf8");
  assert.match(authorizeRoute, /signInWithOAuth\(/, "proof reuses Supabase Google OAuth");
  assert.match(authorizeRoute, /GOOGLE_HEALTH_PROOF_SCOPE/, "proof uses the official Health scope");
  assert.match(proofRoute, /supabase\.auth\.getUser\(\)/, "proof route requires an authenticated user");
  assert.match(proofRoute, /consumeGoogleHealthProofSession/, "provider token remains server-only and single-use");
  assert.match(callback, /storeGoogleHealthProofSession/, "callback receives the provider token server-side");
  assert.match(callback, /if \(!googleHealthProof\) return redirectWithStatus\(request, next, "profile-error"\)/, "ordinary sign-in retains mandatory profile creation");
  assert.match(callback, /profile upsert failed during proof/, "proof path records a safe profile diagnostic instead of blocking");
  assert.match(callback, /providerRefreshTokenAvailable/, "proof logging records refresh-token availability without logging its value");
  console.log("google health proof tests passed");
}).catch((error) => {
  console.error(error);
  process.exit(1);
});
