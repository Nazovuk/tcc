const assert = require("node:assert/strict");
const fs = require("node:fs");
require("./register-typescript.cjs");

const {
  createInMemoryAuthenticatedRateLimiter,
  recordAISecurityEvent
} = require("../lib/ai-request-security.ts");
const aiCoachRoute = require("../app/api/ai-coach/route.ts");
const visualProgressRoute = require("../app/api/visual-progress/analyse/route.ts");
const aiProviderRoute = require("../app/api/ai-provider/route.ts");
const diagnostics = require("../lib/ai-coach-diagnostics.ts");

async function main() {
  let now = 0;
  const limiter = createInMemoryAuthenticatedRateLimiter(() => now);
  for (let index = 0; index < 5; index += 1) {
    assert.equal((await limiter.consume("ai-coach", "user-a")).allowed, true);
  }
  const rejected = await limiter.consume("ai-coach", "user-a");
  assert.equal(rejected.allowed, false, "authenticated AI Coach requests receive a bounded temporary limit");
  assert.equal(rejected.implementation, "in-memory-non-durable");
  assert.equal(rejected.retryAfterSeconds, 600);
  assert.equal((await limiter.consume("ai-coach", "user-b")).allowed, true, "limits remain tied to the authenticated identity");
  now += 600_000;
  assert.equal((await limiter.consume("ai-coach", "user-a")).allowed, true, "a new time window allows the authenticated user again");

  const events = [];
  const originalInfo = console.info;
  console.info = (...values) => events.push(values);
  try {
    recordAISecurityEvent("unauthenticated-attempt", {
      route: "/api/ai-coach",
      request: new Request("https://example.test/api/ai-coach", { headers: { authorization: "Bearer secret-token", "x-request-id": "request-123" } }),
      scope: "ai-coach"
    });
  } finally {
    console.info = originalInfo;
  }
  const serializedEvent = JSON.stringify(events);
  assert.match(serializedEvent, /unauthenticated-attempt/);
  assert.doesNotMatch(serializedEvent, /secret-token|authorization/i, "security telemetry never includes request credentials");

  const diagnosticEvents = [];
  console.info = (...values) => diagnosticEvents.push(values);
  try {
    const diagnostic = diagnostics.createAICoachDiagnostics({
      request: new Request("https://example.test/api/ai-coach", { headers: { "x-request-id": "request-123", authorization: "Bearer secret-token" } }),
      provider: "gemini",
      model: "gemini-3.6-flash"
    });
    diagnostic.stageStart("gemini-request");
    diagnostic.stageSuccess("gemini-request", { durationMs: 12, errorCategory: "provider", providerStatus: 502, providerCode: "UNAVAILABLE", validationError: "provider-report-schema-invalid" });
  } finally {
    console.info = originalInfo;
  }
  const serializedDiagnostics = JSON.stringify(diagnosticEvents);
  assert.match(serializedDiagnostics, /stage-start/);
  assert.match(serializedDiagnostics, /stage-success/);
  assert.match(serializedDiagnostics, /gemini-request/);
  assert.match(serializedDiagnostics, /request-123/);
  assert.match(serializedDiagnostics, /gemini-3\.6-flash/);
  assert.doesNotMatch(serializedDiagnostics, /secret-token|authorization|prompt|evidence|report body/i, "AI Coach diagnostics never include credentials or user content");

  const exceptionEvents = [];
  const originalError = console.error;
  console.error = (...values) => exceptionEvents.push(values);
  try {
    const diagnostic = diagnostics.createAICoachDiagnostics({
      request: new Request("https://example.test/api/ai-coach", { headers: { "x-request-id": "request-123" } }),
      provider: "gemini",
      model: "gemini-3.6-flash"
    });
    diagnostic.stageStart("gemini-request");
    diagnostic.captureException(new Error("prompt=private evidence=private API key=secret-token"), {
      providerStatus: 502,
      providerCode: "UNAVAILABLE",
      schemaCategory: "provider-response"
    });
    assert.equal(diagnostic.hasCapturedException(), true);
  } finally {
    console.error = originalError;
  }
  const serializedExceptions = JSON.stringify(exceptionEvents);
  assert.match(serializedExceptions, /tcc-ai-coach-exception/);
  assert.match(serializedExceptions, /gemini-request/);
  assert.match(serializedExceptions, /exceptionType.*Error/);
  assert.match(serializedExceptions, /exceptionName.*Error/);
  assert.match(serializedExceptions, /safeMessage.*Unhandled AI Coach pipeline exception/);
  assert.match(serializedExceptions, /providerStatus.*502/);
  assert.match(serializedExceptions, /providerCode.*UNAVAILABLE/);
  assert.match(serializedExceptions, /schemaCategory.*provider-response/);
  assert.match(serializedExceptions, /file.*ai-request-security\.test\.cjs/);
  assert.match(serializedExceptions, /line.*[0-9]+/);
  assert.doesNotMatch(serializedExceptions, /secret-token|prompt=private|evidence=private|API key/i, "exception diagnostics retain no request content or credentials");

  const anonymousCoach = await aiCoachRoute.POST(new Request("https://example.test/api/ai-coach", { method: "POST", body: "{}" }));
  assert.equal(anonymousCoach.status, 401, "anonymous requests cannot reach AI Coach provider resolution");
  const anonymousVisual = await visualProgressRoute.POST(new Request("https://example.test/api/visual-progress/analyse", { method: "POST", body: "{}" }));
  assert.equal(anonymousVisual.status, 401, "anonymous requests cannot reach Visual Progress provider resolution");
  const anonymousProvider = await aiProviderRoute.POST(new Request("https://example.test/api/ai-provider", { method: "POST", body: "{}" }));
  assert.equal(anonymousProvider.status, 401, "anonymous requests cannot validate or persist personal provider credentials");

  const auth = fs.readFileSync("lib/api-auth.ts", "utf8");
  const coach = fs.readFileSync("app/api/ai-coach/route.ts", "utf8");
  const visual = fs.readFileSync("app/api/visual-progress/analyse/route.ts", "utf8");
  const provider = fs.readFileSync("app/api/ai-provider/route.ts", "utf8");
  const callback = fs.readFileSync("app/auth/callback/route.ts", "utf8");

  assert.match(auth, /auth\.getUser\(\)/, "the canonical guard server-confirms the current user");
  assert.match(auth, /status: 401/);
  assert.doesNotMatch(auth, /getSession\(/, "the guard does not trust an unverified browser session");
  assert.ok(coach.indexOf("requireAuthenticatedUser") < coach.indexOf("await request.text()"), "AI Coach authenticates before reading the provider payload");
  assert.match(coach, /verifyOwnedCoachPhotos/);
  assert.match(coach, /\.eq\("user_id", userId\)/);
  assert.match(coach, /storagePath\.startsWith\(`\$\{userId\}\/`\)/);
  assert.match(coach, /consumeAuthenticatedAIRateLimit\("ai-coach", authenticated\.user\.id\)/);
  assert.match(coach, /validSnapshot\(payload\.snapshot\)/, "the server rejects snapshots outside the versioned evidence contract");
  assert.match(coach, /inFlightReports/, "rapid duplicate analysis requests are deduplicated server-side");
  assert.match(coach, /authenticated\.user\.id, payload\.fingerprint/, "in-flight analysis identity is scoped to the authenticated user");
  assert.match(visual, /requireAuthenticatedUser/);
  assert.ok(visual.indexOf("requireAuthenticatedUser") < visual.indexOf("await request.text()"), "Visual Progress authenticates before parsing analysis input");
  assert.match(visual, /\.eq\("user_id", authenticated\.user\.id\)/);
  assert.match(visual, /consumeAuthenticatedAIRateLimit\("visual-progress", authenticated\.user\.id\)/);
  assert.match(provider, /requireAuthenticatedUser/);
  assert.match(provider, /getStoredProviderCredential\(current\.id/);
  assert.match(provider, /upsertStoredProviderCredential\(current\.id/);
  assert.match(provider, /deleteStoredProviderCredential\(current\.id/);
  assert.match(provider, /consumeAuthenticatedAIRateLimit\("provider-validation", current\.id\)/);
  assert.match(provider, /managedAIEligibility\(selected, current\.id/);
  assert.match(coach, /recordAISecurityEvent\("provider-started"/);
  assert.match(coach, /recordAISecurityEvent\("provider-output-rejected"/);
  assert.match(coach, /recordAISecurityEvent\("fallback-served"/);
  assert.doesNotMatch(coach, /recordAISecurityEvent\("provider-succeeded"[^\n]*fallback/);
  assert.match(coach, /createAICoachDiagnostics/);
  assert.match(coach, /createAICoachProvider\(diagnostics, payload\.provider, payload\.model\)/, "provider entry receives request diagnostics without payload content");
  const providerModule = fs.readFileSync("lib/ai-coach-provider.ts", "utf8");
  assert.doesNotMatch(providerModule, /\[tcc-ai-coach-provider-entry\]/, "temporary provider-entry diagnostics are removed");
  assert.doesNotMatch(providerModule, /entry-[0-9]+/, "temporary numbered entry diagnostics are removed");
  assert.doesNotMatch(providerModule, /JSON\.stringify\(payload\)|console\.(info|error)\([^\n]*(prompt|evidence|report|apiKey)/i, "provider entry diagnostics do not log provider inputs");
  assert.match(coach, /diagnostics\.captureException\(error, safeCoachExceptionDiagnostic\(error\)\)/, "the provider boundary records safe uncaught-exception diagnostics");
  assert.match(fs.readFileSync("lib/ai-coach-diagnostics.ts", "utf8"), /file:/);
  assert.match(fs.readFileSync("lib/ai-coach-diagnostics.ts", "utf8"), /line:/);
  assert.doesNotMatch(fs.readFileSync("lib/ai-coach-diagnostics.ts", "utf8"), /stack:\s*error\.stack/, "diagnostics log a source location, never a raw stack");
  assert.doesNotMatch(coach, /AI Coach request completed|photoCount:|categories:/, "legacy AI Coach completion logging does not expose selected-data metadata");
  for (const stage of ["evidence-snapshot", "prompt-construction", "provider-adapter-selection", "gemini-request", "gemini-response", "provider-response", "structured-parsing", "schema-validation", "reference-validation", "grounding-validation", "safety-validation", "recommendation-validation", "report-persistence", "cache-persistence", "response-build"]) {
    assert.match(`${coach}\n${fs.readFileSync("lib/ai-coach-provider.ts", "utf8")}\n${fs.readFileSync("lib/ai-provider.ts", "utf8")}`, new RegExp(`"${stage}"`), `AI Coach diagnostics include ${stage}`);
  }
  assert.match(visual, /recordAISecurityEvent\("provider-succeeded"/);
  assert.match(provider, /recordAISecurityEvent\("provider-failed"/);
  assert.doesNotMatch(fs.readFileSync("lib/ai-request-security.ts", "utf8"), /console\.info\([^\n]*userId/, "security events do not log user identifiers");

  assert.equal(fs.existsSync("app/api/google-health/test/authorize/route.ts"), false, "obsolete unauthenticated proof authorization is removed");
  assert.equal(fs.existsSync("app/api/google-health/test/route.ts"), false, "obsolete proof identity route is removed");
  assert.equal(fs.existsSync("app/api/google-health/test/data/route.ts"), false, "obsolete proof data route is removed");
  assert.doesNotMatch(callback, /google-health-proof/, "the callback no longer dispatches a production proof flow");
  assert.match(callback, /googleHealthConnect/, "the authenticated production connection flow remains intact");

  console.log("AI request authentication and abuse-surface tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
