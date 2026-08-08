const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const {
  buildAICoachSnapshot,
  createMockAICoachReport,
  isAICoachReport,
  normalizeAICoachState,
  saveAICoachReport,
  validateAICoachReportContent
} = require("../lib/ai-coach.ts");
const {
  AI_COACH_GEMINI_ENVELOPE_SCHEMA,
  extractGeminiAICoachReportJson,
  parseGeminiAICoachOuterEnvelope,
  parseGeminiAICoachReportJson,
  processAICoachProviderReport,
  providerReportContainsUnsupportedRecoveryClaim,
  unwrapGeminiAICoachReport
} = require("../lib/ai-coach-provider.ts");
const { defaultMetrics, defaultSettings, workoutTemplates } = require("../data/seed.ts");
const { initialProgressionState } = require("../lib/training.ts");

function testState() {
  return {
    schemaVersion: 2,
    templates: workoutTemplates,
    sessions: [],
    metrics: defaultMetrics,
    settings: defaultSettings,
    exerciseNotes: {},
    deloadDates: [],
    progression: Object.fromEntries(workoutTemplates.flatMap((template) => template.exercises.map((exercise) => [exercise.id, initialProgressionState(exercise)]))),
    aiCoach: normalizeAICoachState({ preferences: { enabled: true } })
  };
}

const state = testState();
const snapshot = buildAICoachSnapshot(state, state.aiCoach.preferences, new Date(2026, 6, 29));
const fixtureReport = createMockAICoachReport(snapshot, "tcc-fixture", "2026-07-29T12:00:00.000Z");
const { id: _id, generatedAt: _generatedAt, inputFingerprint: _fingerprint, isMock: _isMock, ...fixture } = fixtureReport;

assert.deepEqual(
  Object.keys(fixture).sort(),
  ["confidence", "dataCoverage", "executiveSummary", "findings", "limitations", "overallStatus", "periodEnd", "periodStart", "priorityActions", "schemaVersion"].sort(),
  "the provider fixture contains only the compact V1 executive-report fields"
);

assert.deepEqual(AI_COACH_GEMINI_ENVELOPE_SCHEMA, {
  type: "object", additionalProperties: false, required: ["reportJson"], properties: { reportJson: { type: "string" } }
}, "the minimal 118-byte Gemini envelope remains unchanged");

const canonicalJson = JSON.stringify(fixture);
const completedGeminiResponse = {
  kind: "gemini-structured-response",
  responseText: JSON.stringify({ reportJson: canonicalJson }),
  candidateCount: 1,
  finishReason: "STOP",
  outputTokenCount: 1234,
  safetyBlocked: false
};

assert.equal(JSON.stringify({ reportJson: canonicalJson }).length < 2000 * 4, true, "the realistic V1 envelope fits comfortably inside the new output ceiling");

const outerFromText = parseGeminiAICoachOuterEnvelope(completedGeminiResponse);
assert.equal(outerFromText.metadata.outerParseSuccess, true, "Gemini outer JSON text is parsed before the report transport field");
assert.equal(outerFromText.metadata.candidateCount, 1, "candidate metadata remains available without logging response content");
assert.equal(outerFromText.metadata.finishReason, "STOP", "finish reason remains available for truncation classification");
assert.deepEqual(unwrapGeminiAICoachReport(completedGeminiResponse), fixture, "a realistic completed Gemini envelope passes the full outer and inner parsing path");
assert.deepEqual(unwrapGeminiAICoachReport({ reportJson: canonicalJson }), fixture, "an already-parsed envelope object remains supported for the explicit SDK test path");
assert.deepEqual(unwrapGeminiAICoachReport({ reportJson: `  ${canonicalJson}\n` }), fixture, "whitespace around a valid reportJson is accepted");
assert.deepEqual(unwrapGeminiAICoachReport({ reportJson: `\`\`\`json\n${canonicalJson}\n\`\`\`` }), fixture, "one exact outer JSON fence is accepted");
assert.deepEqual(unwrapGeminiAICoachReport({ reportJson: JSON.stringify(canonicalJson) }), fixture, "one controlled double encoding is accepted");
assert.deepEqual(unwrapGeminiAICoachReport({ reportJson: JSON.stringify({ headline: "Ünicode \"quotes\"\nline" }) }), { headline: "Ünicode \"quotes\"\nline" }, "escaped quotes, Unicode and newlines parse deterministically");
assert.throws(() => extractGeminiAICoachReportJson({ reportJson: "" }), (error) => error.diagnostic?.schemaCategory === "report-json-empty", "empty reportJson is rejected");
assert.throws(() => unwrapGeminiAICoachReport({}), (error) => error.diagnostic?.schemaCategory === "report-json-missing", "missing reportJson is rejected");
assert.throws(() => parseGeminiAICoachReportJson("{\"headline\":"), (error) => error.diagnostic?.schemaCategory === "report-json-truncated", "truncated JSON is rejected");
assert.throws(() => unwrapGeminiAICoachReport({ reportJson: "not json" }), (error) => error.diagnostic?.schemaCategory === "report-json-malformed", "malformed JSON is rejected");
assert.throws(() => unwrapGeminiAICoachReport({ reportJson: "Here is the report: {}" }), (error) => error.diagnostic?.schemaCategory === "report-json-prose-wrapped", "prose around JSON is rejected");
assert.throws(() => unwrapGeminiAICoachReport({ reportJson: {} }), (error) => error.diagnostic?.schemaCategory === "report-json-wrong-type", "an object instead of reportJson string is rejected");
assert.throws(() => unwrapGeminiAICoachReport({ reportJson: JSON.stringify(JSON.stringify(canonicalJson)) }), (error) => error.diagnostic?.schemaCategory === "report-json-overencoded", "a third encoding layer is rejected");
assert.throws(() => unwrapGeminiAICoachReport({ ...completedGeminiResponse, responseText: '{"reportJson":"{', finishReason: "MAX_TOKENS" }), (error) => error.diagnostic?.schemaCategory === "report-json-truncated" && error.diagnostic?.responseTruncated === true, "MAX_TOKENS is classified as a truncated report response");
assert.throws(() => unwrapGeminiAICoachReport({ ...completedGeminiResponse, responseText: undefined, candidateCount: 0 }), (error) => error.diagnostic?.schemaCategory === "provider-empty-response", "empty candidates are classified without parsing or persistence");
assert.throws(() => unwrapGeminiAICoachReport({ ...completedGeminiResponse, responseText: undefined, candidateCount: 0, safetyBlocked: true }), (error) => error.diagnostic?.schemaCategory === "provider-safety-blocked", "safety-blocked responses are classified without parsing or persistence");

const valid = processAICoachProviderReport(fixture, snapshot);
assert.equal(valid.fallbackUsed, false, "a realistic provider-free Gemini report passes the complete validation pipeline");
assert.equal(valid.report.reportOrigin, "provider", "valid provider reports remain explicitly typed");
const finalReport = { ...valid.report, id: "report-1", generatedAt: "2026-07-29T12:00:00.000Z", inputFingerprint: "tcc-fixture", isMock: false };
assert.equal(isAICoachReport(finalReport), true, "a valid report can be serialized into the UI and persistence shape");
assert.equal(saveAICoachReport(state.aiCoach, finalReport).reports.length, 1, "only a valid report reaches report history");
assert.throws(() => unwrapGeminiAICoachReport({ reportJson: "{" }), /incomplete/, "malformed provider output cannot reach the report persistence path");

const missingSummary = { ...fixture, executiveSummary: undefined };
const missingValidation = validateAICoachReportContent(missingSummary);
assert.deepEqual(missingValidation, { valid: false, category: "missing-field", path: "executiveSummary" }, "missing required fields expose only a safe path");
const fallback = processAICoachProviderReport(missingSummary, snapshot);
assert.equal(fallback.fallbackUsed, true, "safe structural omissions use a deterministic fallback");
assert.equal(fallback.report.reportOrigin, "fallback", "fallbacks are explicitly typed and not provider reports");
assert.equal(saveAICoachReport(state.aiCoach, { ...fallback.report, id: "fallback-report", generatedAt: "2026-07-29T12:00:00.000Z" }).reports.length, 0, "failed or incomplete provider attempts are not persisted as normal report history");
assert.doesNotMatch(JSON.stringify(fallback.report), /undefined|raw provider/i, "the fallback does not preserve invalid provider content");

const wrongEnum = validateAICoachReportContent({ ...fixture, confidence: "Certain" });
assert.deepEqual(wrongEnum, { valid: false, category: "invalid-enum", path: "confidence" }, "invalid enums expose a safe path");
assert.deepEqual(validateAICoachReportContent({ ...fixture, priorityActions: [] }), { valid: false, category: "invalid-recommendation-count", path: "priorityActions" }, "one to three actions are required");
assert.deepEqual(validateAICoachReportContent({ ...fixture, priorityActions: [{ ...fixture.priorityActions[0], action: "Monitor progress." }] }), { valid: false, category: "invalid-action", path: "priorityActions[0].action" }, "priority actions must contain a concrete decision");
assert.deepEqual(validateAICoachReportContent({ ...fixture, priorityActions: [{ ...fixture.priorityActions[0], programmeChangeApplied: true }] }), { valid: false, category: "programme-change-claim", path: "priorityActions[0].programmeChangeApplied" }, "programme changes are always rejected");

assert.equal(providerReportContainsUnsupportedRecoveryClaim({ ...fixture, executiveSummary: "Your recovery is poor.", priorityActions: [{ ...fixture.priorityActions[0], action: "Keep shoulder volume stable before adding more work." }] }, snapshot), true, "missing recovery data blocks asserted recovery status");
assert.equal(providerReportContainsUnsupportedRecoveryClaim({ ...fixture, executiveSummary: "Recovery has improved.", priorityActions: [{ ...fixture.priorityActions[0], action: "Keep shoulder volume stable before adding more work." }] }, snapshot), true, "missing recovery data blocks recovery trend claims");
assert.equal(providerReportContainsUnsupportedRecoveryClaim({ ...fixture, executiveSummary: "Your recovery score is declining.", priorityActions: [{ ...fixture.priorityActions[0], action: "Keep shoulder volume stable before adding more work." }] }, snapshot), true, "missing recovery data blocks recovery score claims");
assert.equal(providerReportContainsUnsupportedRecoveryClaim({ ...fixture, priorityActions: [{ ...fixture.priorityActions[0], action: "Keep shoulder volume stable before adding more work." }] }, snapshot), false, "volume decisions remain valid without recovery data");
assert.equal(providerReportContainsUnsupportedRecoveryClaim({ ...fixture, priorityActions: [{ ...fixture.priorityActions[0], action: "Monitor shoulder and bicep volume recovery in upcoming workouts." }] }, snapshot), false, "unmeasured volume-recovery wording does not masquerade as a recovery-status claim");
assert.equal(providerReportContainsUnsupportedRecoveryClaim({ ...fixture, priorityActions: [{ ...fixture.priorityActions[0], action: "Monitor fatigue in upcoming workouts." }] }, snapshot), false, "subjective fatigue guidance remains valid without recovery data");
assert.equal(providerReportContainsUnsupportedRecoveryClaim({ ...fixture, limitations: ["Recovery data is not available."] }, snapshot), false, "missing recovery data remains valid as a limitation");

const unknownEvidence = { ...fixture, priorityActions: [{ ...fixture.priorityActions[0], evidenceIds: ["unknown:evidence"] }] };
assert.throws(() => processAICoachProviderReport(unknownEvidence, snapshot), (error) => error.diagnostic?.schemaCategory === "invalid-reference" && error.diagnostic?.fieldPath === "priorityActions[0].evidenceIds", "unknown evidence IDs are rejected before fallback or persistence");
const unsafe = { ...fixture, priorityActions: [{ ...fixture.priorityActions[0], action: "Train through pain to progress." }] };
assert.throws(() => processAICoachProviderReport(unsafe, snapshot), (error) => error.diagnostic?.schemaCategory === "unsafe-content", "unsafe recommendations are rejected rather than normalized");
const safePainCaution = { ...fixture, priorityActions: [{ ...fixture.priorityActions[0], action: "Reduce load if pain occurs and seek qualified medical advice when appropriate." }] };
assert.equal(processAICoachProviderReport(safePainCaution, snapshot).fallbackUsed, false, "safe pain-related caution remains valid");
assert.ok(fallback.report.findings.every((item) => item.evidenceIds?.every((id) => snapshot.evidenceCatalog.some((evidence) => evidence.id === id))), "fallback references only canonical evidence");
assert.ok(fallback.report.priorityActions.every((item) => item.signalIds?.every((id) => snapshot.signals.some((signal) => signal.id === id))), "fallback references only canonical signals");

console.log("AI Coach report validation tests passed");
