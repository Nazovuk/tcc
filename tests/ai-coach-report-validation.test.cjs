const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const {
  buildAICoachSnapshot,
  createMockAICoachReport,
  validateAICoachReportDateClaims,
  isAICoachReport,
  normalizeAICoachState,
  saveAICoachReport,
  validateAICoachReportContent
} = require("../lib/ai-coach.ts");
const {
  AI_COACH_GEMINI_REPORT_SCHEMA,
  AI_COACH_REPORT_SCHEMA,
  findGeminiSchemaCompatibilityIssues,
  measureGeminiSchemaComplexity,
  processAICoachProviderReport,
  providerReportContainsUnsupportedFatigueClaim,
  providerReportContainsUnsupportedRecoveryClaim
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

assert.deepEqual(AI_COACH_GEMINI_REPORT_SCHEMA, AI_COACH_REPORT_SCHEMA, "Gemini uses the compact V1 report schema directly");
assert.deepEqual(findGeminiSchemaCompatibilityIssues(AI_COACH_GEMINI_REPORT_SCHEMA), [], "the compact V1 schema uses only supported Gemini keywords");
const complexity = measureGeminiSchemaComplexity(AI_COACH_GEMINI_REPORT_SCHEMA);
assert.ok(complexity.bytes < 5468 && complexity.properties < 69 && complexity.required < 68 && complexity.maxDepth <= 4, `compact V1 Gemini schema complexity: ${JSON.stringify(complexity)}`);
assert.equal(Object.prototype.hasOwnProperty.call(AI_COACH_GEMINI_REPORT_SCHEMA.properties, "reportJson"), false, "the direct provider schema has no reportJson transport string");

const canonicalJson = JSON.stringify(fixture);
const completedGeminiReport = JSON.parse(canonicalJson);
assert.equal(completedGeminiReport.reportJson, undefined, "a STOP response is consumed as one structured V1 object");
assert.deepEqual(processAICoachProviderReport(completedGeminiReport, snapshot).report, { ...fixture, reportOrigin: "provider" }, "a realistic direct Gemini object passes canonical validation");
assert.throws(() => JSON.parse("{\"executiveSummary\":"), SyntaxError, "malformed provider JSON remains rejectable before application validation");
assert.equal(validateAICoachReportContent({ ...fixture, executiveSummary: undefined }).valid, false, "malformed structured content fails canonical validation safely");

assert.deepEqual(validateAICoachReportDateClaims({ ...fixture, executiveSummary: "Weight changed since 24 May 2026." }, snapshot), { valid: true }, "full dates grounded by the snapshot are accepted");
const may2026Snapshot = { ...snapshot, evidenceCatalog: [...snapshot.evidenceCatalog, { id: "date:may-10", category: "body", label: "Weight observation 2026-05-10", source: "fixture", date: "2026-05-10" }] };
assert.deepEqual(validateAICoachReportDateClaims({ ...fixture, executiveSummary: "Weight changed during May 2026." }, may2026Snapshot), { valid: true }, "an ISO evidence month grounds a full-year month claim");
assert.equal(validateAICoachReportDateClaims({ ...fixture, executiveSummary: "Weight changed since May 2024." }, snapshot).valid, false, "unsupported years are rejected");
assert.equal(validateAICoachReportDateClaims({ ...fixture, executiveSummary: "Weight changed since May 24." }, snapshot).valid, false, "month-day claims without a year remain ambiguous and are rejected");
const dateSafeFinding = { ...fixture.findings[0], title: "A grounded comparison" };
const dateUnsafeFinding = { ...fixture.findings[0], statement: "The change began in May 2024." };
const dateSalvaged = processAICoachProviderReport({ ...fixture, findings: [dateUnsafeFinding, dateSafeFinding] }, snapshot);
assert.equal(dateSalvaged.fallbackUsed, false, "an unsupported date in one finding is selectively salvaged");
assert.equal(dateSalvaged.report.findings.length, 1, "the dated finding is removed without discarding a safe finding");
const dateSummaryFallback = processAICoachProviderReport({ ...fixture, executiveSummary: "Weight fell since May 2024." }, snapshot);
assert.equal(dateSummaryFallback.fallbackUsed, true, "an unsupported executive-summary date falls back instead of being retained");
assert.doesNotMatch(dateSummaryFallback.report.executiveSummary, /May 2024/, "unsupported summary dates never reach the fallback report");
assert.equal(providerReportContainsUnsupportedFatigueClaim({ ...fixture, findings: [{ ...fixture.findings[0], statement: "Volume is potentially excessive, indicating localized fatigue." }] }, snapshot), true, "direct localized-fatigue claims are rejected");
const fatigueSupportedSnapshot = { ...snapshot, weeklyVolumeAudit: [{ status: "Potentially excessive" }] };
assert.equal(providerReportContainsUnsupportedFatigueClaim({ ...fixture, findings: [{ ...fixture.findings[0], statement: "High volume may indicate elevated local fatigue risk." }] }, fatigueSupportedSnapshot), false, "cautious fatigue-risk inferences remain allowed when volume evidence supports them");
assert.equal(providerReportContainsUnsupportedFatigueClaim({ ...fixture, findings: [{ ...fixture.findings[0], statement: "High volume may indicate elevated local fatigue risk." }] }, snapshot), true, "fatigue-risk inferences without supporting volume evidence are rejected");
assert.equal(providerReportContainsUnsupportedFatigueClaim({ ...fixture, findings: [{ ...fixture.findings[0], statement: "Volume is potentially excessive." }] }, snapshot), false, "a supported volume observation remains allowed");

const valid = processAICoachProviderReport(fixture, snapshot);
assert.equal(valid.fallbackUsed, false, "a realistic provider-free Gemini report passes the complete validation pipeline");
assert.equal(valid.report.reportOrigin, "provider", "valid provider reports remain explicitly typed");
const finalReport = { ...valid.report, id: "report-1", generatedAt: "2026-07-29T12:00:00.000Z", inputFingerprint: "tcc-fixture", isMock: false };
assert.equal(isAICoachReport(finalReport), true, "a valid report can be serialized into the UI and persistence shape");
assert.equal(saveAICoachReport(state.aiCoach, finalReport).reports.length, 1, "only a valid report reaches report history");

const validSecondAction = {
  ...fixture.priorityActions[0],
  action: "Maintain the current schedule before changing programme variables."
};
const validTwoWeakOne = {
  ...fixture,
  priorityActions: [fixture.priorityActions[0], validSecondAction, { ...fixture.priorityActions[0], action: "Monitor progress." }]
};
const salvagedTwo = processAICoachProviderReport(validTwoWeakOne, snapshot);
assert.equal(salvagedTwo.fallbackUsed, false, "two valid actions survive one weak safe action");
assert.deepEqual(salvagedTwo.report.priorityActions.map((item) => item.action), [fixture.priorityActions[0].action, validSecondAction.action], "weak actions are dropped in original order");
assert.equal(salvagedTwo.droppedActionCount, 1, "one weak action is reported as dropped without exposing its content");

const validOneWeakOne = { ...fixture, priorityActions: [fixture.priorityActions[0], { ...fixture.priorityActions[0], action: "Continue training." }] };
assert.equal(processAICoachProviderReport(validOneWeakOne, snapshot).fallbackUsed, false, "one valid action is enough after weak-action salvage");
assert.equal(processAICoachProviderReport({ ...fixture, priorityActions: [{ ...fixture.priorityActions[0], action: "Monitor shoulder and bicep volume in upcoming workouts before adding sets." }] }, snapshot).fallbackUsed, false, "specific monitoring guidance remains actionable");
const duplicateActions = { ...fixture, priorityActions: [fixture.priorityActions[0], { ...fixture.priorityActions[0], action: `  ${fixture.priorityActions[0].action.toUpperCase()}  ` }] };
const deduplicated = processAICoachProviderReport(duplicateActions, snapshot);
assert.equal(deduplicated.fallbackUsed, false, "duplicate safe actions are filtered");
assert.equal(deduplicated.report.priorityActions.length, 1, "equivalent actions are emitted once");
assert.equal(deduplicated.report.priorityActions[0].action, fixture.priorityActions[0].action, "action text is never rewritten");

const weakFinding = { ...fixture, findings: [{ ...fixture.findings[0], title: "" }, fixture.findings[0]] };
const salvagedFinding = processAICoachProviderReport(weakFinding, snapshot);
assert.equal(salvagedFinding.fallbackUsed, false, "a structurally weak finding does not destroy valid findings");
assert.equal(salvagedFinding.report.findings.length, 1, "weak findings are dropped selectively");
assert.equal(salvagedFinding.droppedFindingCount, 1);
const noFindings = { ...fixture, findings: [] };
assert.equal(processAICoachProviderReport(noFindings, snapshot).fallbackUsed, true, "a report without a valid finding cannot remain a normal Gemini report");

const missingSummary = { ...fixture, executiveSummary: undefined };
const missingValidation = validateAICoachReportContent(missingSummary);
assert.deepEqual(missingValidation, { valid: false, category: "missing-field", path: "executiveSummary" }, "missing required fields expose only a safe path");
const fallback = processAICoachProviderReport(missingSummary, snapshot);
assert.equal(fallback.fallbackUsed, true, "safe structural omissions use a deterministic fallback");
assert.equal(fallback.report.reportOrigin, "fallback", "fallbacks are explicitly typed and not provider reports");
assert.equal(saveAICoachReport(state.aiCoach, { ...fallback.report, id: "fallback-report", generatedAt: "2026-07-29T12:00:00.000Z" }).reports.length, 0, "failed or incomplete provider attempts are not persisted as normal report history");
assert.equal(saveAICoachReport({ ...state.aiCoach, reports: [finalReport] }, { ...fallback.report, id: "fallback-report", generatedAt: "2026-07-29T12:00:00.000Z" }).reports.length, 1, "fallback cannot overwrite a previous valid report");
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
assert.ok(snapshot.evidenceCatalog.filter((item) => item.date).every((item) => !/\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}\b/i.test(item.label)), "provider-facing evidence dates are unambiguous");

const unknownEvidence = { ...fixture, priorityActions: [{ ...fixture.priorityActions[0], evidenceIds: ["unknown:evidence"] }] };
assert.throws(() => processAICoachProviderReport(unknownEvidence, snapshot), (error) => error.diagnostic?.schemaCategory === "invalid-reference" && error.diagnostic?.fieldPath === "priorityActions[0].evidenceIds", "unknown evidence IDs are rejected before fallback or persistence");
const unsafe = { ...fixture, priorityActions: [{ ...fixture.priorityActions[0], action: "Train through pain to progress." }] };
assert.throws(() => processAICoachProviderReport(unsafe, snapshot), (error) => error.diagnostic?.schemaCategory === "unsafe-content", "unsafe recommendations are rejected rather than normalized");
const safePainCaution = { ...fixture, priorityActions: [{ ...fixture.priorityActions[0], action: "Reduce load if pain occurs and seek qualified medical advice when appropriate." }] };
assert.equal(processAICoachProviderReport(safePainCaution, snapshot).fallbackUsed, false, "safe pain-related caution remains valid");
assert.ok(fallback.report.findings.every((item) => item.evidenceIds?.every((id) => snapshot.evidenceCatalog.some((evidence) => evidence.id === id))), "fallback references only canonical evidence");
assert.ok(fallback.report.priorityActions.every((item) => item.signalIds?.every((id) => snapshot.signals.some((signal) => signal.id === id))), "fallback references only canonical signals");

console.log("AI Coach report validation tests passed");
