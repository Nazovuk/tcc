require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { authorizeTccOwnerId, configuredTccOwnerId } = require("../lib/tcc-owner-policy.ts");

const OWNER = "11111111-1111-4111-8111-111111111111";
const NON_OWNER = "22222222-2222-4222-8222-222222222222";

assert.equal(configuredTccOwnerId({ TCC_OWNER_USER_ID: OWNER }), OWNER, "a valid immutable owner UUID is accepted");
assert.equal(configuredTccOwnerId({}), null, "missing owner configuration fails closed");
assert.equal(configuredTccOwnerId({ TCC_OWNER_USER_ID: "owner@example.test" }), null, "email is never an owner authority");
assert.equal(configuredTccOwnerId({ TCC_OWNER_USER_ID: "not-a-uuid" }), null, "malformed owner configuration fails closed");
assert.deepEqual(authorizeTccOwnerId(OWNER, { TCC_OWNER_USER_ID: OWNER }), { allowed: true }, "the configured owner is allowed");
assert.deepEqual(authorizeTccOwnerId(NON_OWNER, { TCC_OWNER_USER_ID: OWNER }), { allowed: false, reason: "not-owner" }, "an authenticated non-owner is denied");
assert.deepEqual(authorizeTccOwnerId(OWNER, {}), { allowed: false, reason: "owner-not-configured" }, "authorization never falls back when configuration is absent");

const ownerHelper = fs.readFileSync("lib/tcc-owner.ts", "utf8");
assert.match(ownerHelper, /import "server-only"/, "owner configuration stays server-only");
assert.match(ownerHelper, /auth\.getUser\(\)/, "owner authorization validates the server-confirmed Supabase user");
assert.match(ownerHelper, /authorizeTccOwnerId\(data\.user\.id\)/, "the authenticated UUID is compared centrally");
assert.match(ownerHelper, /status: 401/, "unauthenticated requests are rejected");
assert.match(ownerHelper, /status: 403/, "authenticated non-owner requests are rejected");
assert.match(ownerHelper, /status: 503/, "missing or malformed configuration is unavailable");
assert.doesNotMatch(ownerHelper, /email|user_metadata/, "authorization has no email or profile fallback");

const appGate = fs.readFileSync("components/tcc-access-gate.tsx", "utf8");
const page = fs.readFileSync("app/page.tsx", "utf8");
assert.match(page, /<TccAccessGate><TccApplication \/><\/TccAccessGate>/, "the application is behind the access gate");
assert.match(appGate, /state === "owner" \|\| state === "signed-out"/, "owner and existing signed-out local behavior remain available");
assert.match(appGate, /This private TCC instance is not available for this account\./, "denial reveals no owner identity");
assert.ok(page.indexOf("function TccApplication") < page.indexOf("<CloudSyncController"), "private controllers live inside the gated application");

const statusRoute = fs.readFileSync("app/api/tcc-owner/status/route.ts", "utf8");
assert.match(statusRoute, /resolveTccOwnerAccess/, "the shell gate uses the canonical server result");
assert.doesNotMatch(statusRoute, /NextResponse\.json\(\{[^}]*\b(?:user|ownerId|id)\b/, "the status response cannot expose owner identity");

const middleware = fs.readFileSync("lib/supabase/middleware.ts", "utf8");
assert.match(middleware, /request\.nextUrl\.pathname === "\/"/, "the application shell has a server-side authorization boundary");
assert.match(middleware, /supabase\.auth\.getUser\(\)/, "the shell boundary server-validates authenticated identity");
assert.match(middleware, /authorizeTccOwnerId\(data\.user\.id\)/, "the shell boundary uses the canonical owner policy");
assert.match(middleware, /privateInstanceRewrite\(request, "denied"\)/, "non-owner shell requests are rewritten before hydration");
assert.match(middleware, /privateInstanceRewrite\(request, "unavailable"\)/, "missing configuration fails closed at the server boundary");

const callback = fs.readFileSync("app/auth/callback/route.ts", "utf8");
const callbackCheck = callback.indexOf("authorizeTccOwnerId(data.user.id)");
assert.ok(callbackCheck > callback.indexOf("exchangeCodeForSession"), "callback validates owner after OAuth code exchange");
assert.ok(callbackCheck < callback.indexOf('from("profiles").upsert'), "callback rejects before profile persistence");
assert.ok(callbackCheck < callback.indexOf("await upsertGoogleHealthConnection"), "callback rejects before Health persistence");
assert.doesNotMatch(callback.slice(callbackCheck, callback.indexOf("const displayName")), /upsert|markGoogleHealthConnection/, "a rejected callback performs no persistence");

const privateRoutes = [
  "app/api/account/delete/route.ts",
  "app/api/ai-coach/route.ts",
  "app/api/ai-coach/reports/route.ts",
  "app/api/ai-provider/route.ts",
  "app/api/ai-provider/diagnose/route.ts",
  "app/api/body-checkins/[checkInId]/route.ts",
  "app/api/body-checkins/[checkInId]/photos/[view]/route.ts",
  "app/api/google-health/connect/route.ts",
  "app/api/google-health/daily/route.ts",
  "app/api/google-health/disconnect/route.ts",
  "app/api/google-health/status/route.ts",
  "app/api/google-health/sync/route.ts",
  "app/api/google-health/test-connection/route.ts",
  "app/api/google-health/weights/route.ts",
  "app/api/visual-progress/analyse/route.ts"
];
for (const route of privateRoutes) assert.match(fs.readFileSync(route, "utf8"), /requireTccOwner/, `${route} enforces owner access`);

const connect = fs.readFileSync("app/api/google-health/connect/route.ts", "utf8");
assert.ok(connect.indexOf("requireTccOwner") < connect.indexOf("signInWithOAuth"), "Health connect authorizes before OAuth");
assert.doesNotMatch(appGate, /TCC_OWNER_USER_ID/, "the client gate never reads owner configuration");

console.log("single-owner authorization tests passed");
