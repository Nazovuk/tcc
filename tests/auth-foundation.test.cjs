require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { getSupabaseCapability } = require("../lib/supabase/config.ts");
const { safeAuthRedirectPath } = require("../lib/auth.ts");

const unconfigured = getSupabaseCapability({});
assert.equal(unconfigured.configured, false, "missing public credentials preserve local-only mode");
assert.deepEqual(unconfigured.missing.sort(), ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_URL"], "both public configuration values are reported");

const configured = getSupabaseCapability({
  NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example"
});
assert.deepEqual(configured, {
  configured: true,
  url: "https://project.supabase.co",
  publishableKey: "sb_publishable_example",
  keySource: "publishable"
}, "valid public credentials enable the capability");
const publishableAlias = getSupabaseCapability({
  NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_legacy_alias"
});
assert.deepEqual(publishableAlias, {
  configured: true,
  url: "https://project.supabase.co",
  publishableKey: "sb_publishable_legacy_alias",
  keySource: "legacy-anon"
}, "a publishable key under the legacy anon-key alias enables sign-in during transition");
assert.equal(getSupabaseCapability({
  NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "header.eyJyb2xlIjoiYW5vbiJ9.signature"
}).configured, true, "a legacy JWT anon key remains accepted during transition");
assert.equal(getSupabaseCapability({ NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co" }).configured, false, "a URL without either browser-safe public key stays local-only");
assert.equal(getSupabaseCapability({ NEXT_PUBLIC_SUPABASE_URL: "not-a-url", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example" }).configured, false, "invalid URLs do not expose a broken sign-in action");

assert.equal(safeAuthRedirectPath("/?tab=settings"), "/?tab=settings", "same-origin route redirects are accepted");
assert.equal(safeAuthRedirectPath("https://example.com"), "/?tab=settings", "absolute redirects are rejected");
assert.equal(safeAuthRedirectPath("//example.com"), "/?tab=settings", "protocol-relative redirects are rejected");
assert.equal(safeAuthRedirectPath("/\\example.com"), "/?tab=settings", "backslash redirects are rejected");

const migration = fs.readFileSync("supabase/migrations/20260729190000_phase_a_profiles.sql", "utf8");
assert.match(migration, /enable row level security/, "profiles enables RLS");
assert.equal((migration.match(/auth\.uid\(\) = user_id/g) || []).length, 6, "each profile policy enforces ownership in both applicable clauses");
assert.doesNotMatch(migration, /using \(true\)|with check \(true\)/, "no broad authenticated profile policy is present");

const accountPanel = fs.readFileSync("components/account-settings.tsx", "utf8");
assert.match(accountPanel, /provider: "google"/, "Google is the identity provider");
assert.match(accountPanel, /signInWithOAuth\(\{ provider: "google", options: \{ redirectTo \} \}\)/, "Google sign-in uses only the identity redirect options");
assert.doesNotMatch(accountPanel, /scopes\s*:/, "sign-in requests no Google Health scopes");
assert.match(accountPanel, /Your TCC workout and body data are still stored only on this device/, "signed-in UI remains truthful before Phase B sync");
assert.match(accountPanel, /deleteConfirmation !== "DELETE"/, "account deletion has explicit confirmation");
assert.equal((accountPanel.match(/Cloud synchronisation: Not enabled yet/g) || []).length, 1, "only the non-migrated branch renders the inactive cloud status");
assert.match(accountPanel, /cloudReady\?\.serverReady/, "cloud status uses the typed capability result");
assert.match(accountPanel, /Cloud Sync is temporarily unavailable/, "cloud failures use an accurate capability message rather than a false migration warning");
assert.match(accountPanel, /status === "sync-error"[\s\S]*Cloud synchronisation: Connection problem[\s\S]*Retry cloud sync/, "transport failures have a truthful retryable state");
assert.match(accountPanel, /status === "offline-cached"[\s\S]*Cloud synchronisation: Offline/, "offline state preserves the local-cache explanation");
assert.match(accountPanel, /detail\.state === "error"\) setStatus\("sync-error"\)/, "controller telemetry updates the Settings transport state");

const callback = fs.readFileSync("app/auth/callback/route.ts", "utf8");
assert.match(callback, /exchangeCodeForSession/, "callback exchanges the OAuth code server-side");
assert.match(callback, /safeAuthRedirectPath/, "callback validates redirects");
assert.match(callback, /upsert/, "callback creates a profile idempotently");

const deleteRoute = fs.readFileSync("app/api/account/delete/route.ts", "utf8");
assert.match(deleteRoute, /requireTccOwner\(\)/, "deletion requires the canonical private-instance owner");
assert.match(deleteRoute, /admin\.auth\.admin\.deleteUser/, "only the server-side admin client deletes Auth users");
assert.match(deleteRoute, /MAX_ATTEMPTS/, "deletion route has basic rate limiting");
const config = fs.readFileSync("lib/supabase/config.ts", "utf8");
const admin = fs.readFileSync("lib/supabase/admin.ts", "utf8");
const server = fs.readFileSync("lib/supabase/server.ts", "utf8");
assert.doesNotMatch(config, /SUPABASE_SERVICE_ROLE_KEY/, "the browser-imported configuration module never reads the service role key");
assert.match(admin, /import "server-only"/, "service role access stays in a server-only module");
assert.match(admin, /SUPABASE_SERVICE_ROLE_KEY/, "only the admin module reads the service role key");
assert.doesNotMatch(fs.readFileSync("components/account-settings.tsx", "utf8"), /SUPABASE_SERVICE_ROLE_KEY/, "the account UI never exposes the service role key");
assert.match(server, /export async function createSupabaseServerClient/, "the server client follows Next 15's async request API contract");
assert.match(server, /const cookieStore = await cookies\(\)/, "the server client waits for request cookies before creating the authenticated Supabase client");

const page = fs.readFileSync("app/page.tsx", "utf8");
const persistence = fs.readFileSync("lib/app-state-persistence.ts", "utf8");
assert.match(persistence, /tcc-state-v1/, "the established local TCC state key remains intact");
assert.match(persistence, /tcc-workout-cursor-v1/, "the established local workout cursor key remains intact");
assert.match(page, /useAppStatePersistence/, "the app shell uses the central persistence coordinator");
assert.match(page, /<AccountSettingsPanel/, "Settings renders the account foundation");

const browserClient = fs.readFileSync("lib/supabase/client.ts", "utf8");
assert.match(browserClient, /let browserClient: BrowserClient \| null = null/, "the browser uses one cached Supabase client");
assert.match(browserClient, /persistSession: true/, "Supabase session persistence is explicit");
assert.match(browserClient, /autoRefreshToken: true/, "Supabase token refresh is explicit");
assert.match(browserClient, /detectSessionInUrl: true/, "the shared browser client handles the OAuth callback URL");

assert.match(accountPanel, /supabase\.auth\.getSession\(\)/, "account bootstrap reads the persisted local session");
assert.match(accountPanel, /event === "SIGNED_OUT"/, "only an explicit Supabase sign-out event clears the account view");
assert.match(accountPanel, /INITIAL_SESSION.*bootstrapComplete/, "an initial null auth event cannot win the bootstrap race");
assert.match(accountPanel, /viewState === "loading" \|\| viewState === "refreshing"/, "session loading and refresh are rendered as non-signed-out states");

const cloudController = fs.readFileSync("components/cloud-sync-controller.tsx", "utf8");
assert.match(cloudController, /client\.auth\.getSession\(\)/, "cloud bootstrap uses the persisted session without treating a feature request as sign-out");
assert.match(cloudController, /event === "SIGNED_OUT"/, "Cloud Sync clears its owner only on definitive sign-out");
assert.doesNotMatch(cloudController, /if \(!session\?\.user\) \{[\s\S]*onAccountIsolation/, "a null auth event cannot trigger account isolation");
assert.match(cloudController, /catch \(error\)/, "cloud bootstrap failures are isolated to cloud telemetry");

console.log("auth foundation tests passed");
require("./single-owner-authorization.test.cjs");
