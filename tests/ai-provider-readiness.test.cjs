const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const { providerReadinessLabel, resolveAIProviderReadiness } = require("../lib/ai-provider-readiness.ts");
const { aiCoachPrimaryAction, decideAICoachRun } = require("../lib/ai-coach.ts");

const preferences = {
  enabled: true,
  provider: "gemini",
  providerMode: "byok",
  providerModel: "gemini-3.6-flash",
  visualProgressModel: "gemini-3.6-flash",
  aiCoachModel: "gemini-3.6-flash"
};
const readyPersonal = {
  personal: { gemini: { configured: true } },
  managed: { gemini: { configured: false, available: false } }
};

assert.equal(resolveAIProviderReadiness(preferences, undefined), "checking", "missing server status is neutral while loading");
assert.equal(resolveAIProviderReadiness(preferences, readyPersonal), "ready", "server-confirmed BYOK credential is ready");
assert.equal(resolveAIProviderReadiness({ ...preferences, providerMode: "managed" }, readyPersonal), "managed-unavailable", "managed availability cannot override a personal BYOK credential");
assert.equal(resolveAIProviderReadiness({ ...preferences, aiCoachModel: "unsupported-model" }, readyPersonal), "needs-attention", "an incompatible selected model needs attention");
assert.equal(resolveAIProviderReadiness(preferences, undefined, true), "provider-unavailable", "provider failures are distinct from absent credentials");
assert.equal(providerReadinessLabel("checking"), "Checking connection");

const enabledCoach = { preferences, provider: { configured: false, providerLabel: "Not checked", mockMode: false }, reports: [] };
assert.deepEqual(aiCoachPrimaryAction(enabledCoach, "checking"), { kind: "checking", label: "Checking AI connection" });
assert.deepEqual(aiCoachPrimaryAction(enabledCoach, "ready"), { kind: "run", label: "Run analysis" }, "server readiness overrides the stale persisted boolean");
assert.equal(
  decideAICoachRun(enabledCoach, "tcc-deadbeef", "2026-08-01", "2026-08-07", false, "ready").kind,
  "consent-required",
  "a ready server-confirmed BYOK provider does not depend on the persisted configured flag"
);

console.log("AI provider readiness tests passed");
