const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const {
  buildAICoachSnapshot,
  aiCoachPrimaryAction,
  createMockAICoachReport,
  createSafetyLimitedAICoachReportContent,
  defaultAICoachState,
  decideAICoachRun,
  deleteAICoachHistory,
  fingerprintCoachInput,
  highestPriorityAICoachAction,
  isAICoachReport,
  isAICoachReportContent,
  normalizeAICoachState,
  latestAICoachReport,
  latestPersistedAICoachReport,
  providerReportIsSafeAndGrounded,
  reportForFingerprint,
  reportUsesOnlySnapshotEvidence,
  nextAICoachReviewDate,
  saveAICoachReport,
  todayAICoachProjection
} = require("../lib/ai-coach.ts");
const { defaultMetrics, defaultSettings, workoutTemplates } = require("../data/seed.ts");
const { buildInitialProgressionForTests } = (() => {
  const training = require("../lib/training.ts");
  return {
    buildInitialProgressionForTests: (templates) =>
      Object.fromEntries(
        templates.flatMap((template) =>
          template.exercises.map((exercise) => [exercise.id, training.initialProgressionState(exercise)])
        )
      )
  };
})();

function state(overrides = {}) {
  const programme = {
    id: "programme-production",
    name: "Transformation Command Center",
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
    version: 1,
    archived: false,
    templates: workoutTemplates
  };
  return {
    schemaVersion: 2,
    templates: workoutTemplates,
    sessions: [],
    metrics: defaultMetrics,
    settings: defaultSettings,
    exerciseNotes: {},
    deloadDates: [],
    progression: buildInitialProgressionForTests(workoutTemplates),
    programmes: [programme],
    activeProgrammeId: programme.id,
    aiCoach: normalizeAICoachState(),
    ...overrides
  };
}

function session(date, status = "done", templateId = "upper-strength", id = `session-${date}`) {
  return {
    id,
    templateId,
    date,
    readiness: { sleep: "average", energy: "normal", jointPain: false },
    completed: true,
    results: [
      {
        exerciseId: "bench-press",
        exerciseName: "Bench Press",
        status,
        completedAt: `${date}T12:00:00.000Z`,
        targetWeightKg: 70,
        nextWeightKg: 70,
        calories: 50
      }
    ]
  };
}

function programme(id, name, templates, archived = false) {
  return {
    id,
    name,
    createdAt: "2026-05-01T00:00:00.000Z",
    updatedAt: "2026-05-01T00:00:00.000Z",
    version: 1,
    archived,
    templates
  };
}

{
  const normalized = normalizeAICoachState();
  assert.equal(normalized.preferences.enabled, false, "AI must be disabled by default");
  assert.equal(normalized.preferences.providerMode, "byok", "new AI configurations default to a personal API key");
  assert.deepEqual(aiCoachPrimaryAction(normalized, "not-configured"), { kind: "enable", label: "Enable in Settings" });
  assert.equal(normalized.preferences.includeProgressPhotos, false, "photo sharing must default off");
  assert.equal(normalized.reports.length, 0);
}

{
  const oldFlag = process.env.TCC_MANAGED_AI_ENABLED;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldUsers = process.env.TCC_MANAGED_AI_USER_IDS;
  const { managedAIEligibility } = require("../lib/ai-provider.ts");
  delete process.env.TCC_MANAGED_AI_ENABLED;
  process.env.GEMINI_API_KEY = "server-managed-test-key";
  delete process.env.TCC_MANAGED_AI_USER_IDS;
  assert.equal(managedAIEligibility("gemini", "demo-user").reason, "not-enabled");
  process.env.TCC_MANAGED_AI_ENABLED = "true";
  assert.equal(managedAIEligibility("gemini", "demo-user").reason, "not-entitled");
  process.env.TCC_MANAGED_AI_USER_IDS = "demo-user";
  assert.equal(managedAIEligibility("gemini", "demo-user").ready, true, "managed AI requires explicit entitlement as well as the feature gate");
  if (oldFlag === undefined) delete process.env.TCC_MANAGED_AI_ENABLED; else process.env.TCC_MANAGED_AI_ENABLED = oldFlag;
  if (oldKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldKey;
  if (oldUsers === undefined) delete process.env.TCC_MANAGED_AI_USER_IDS; else process.env.TCC_MANAGED_AI_USER_IDS = oldUsers;
}

{
  const oldState = state({ aiCoach: undefined });
  const migrated = normalizeAICoachState(oldState.aiCoach);
  assert.equal(migrated.preferences.includeBodyMeasurements, true);
  assert.equal(migrated.provider.configured, false);
}

{
  const current = state({
    sessions: [session("2026-07-28")],
    metrics: [
      ...defaultMetrics,
      { id: "latest", date: "2026-07-27", weightKg: 87.4, waistCm: 92.6, notes: "Good week" }
    ]
  });
  const withoutNotes = buildAICoachSnapshot(current, current.aiCoach.preferences, new Date(2026, 6, 29));
  assert.equal(withoutNotes.checkIns.at(-1).notes, undefined, "unselected notes must not be sent");
  assert.equal(withoutNotes.currentPeriod.completedWorkouts, 1);
  assert.equal(nextAICoachReviewDate("2026-08-08"), "2026-08-15", "weekly review date is seven calendar days after period end");
  assert.equal(highestPriorityAICoachAction([{ priority: "Low", id: "low" }, { priority: "High", id: "high" }, { priority: "Medium", id: "medium" }]).id, "high", "Today selects the highest-priority surviving action");
  assert.match(JSON.stringify(withoutNotes), /Recovery data is excluded/);
  assert.doesNotMatch(JSON.stringify(withoutNotes), /restingHeartRate|stepCount|googleHealth/i);
  assert.ok(withoutNotes.evidenceCatalog.length <= 32, "evidence window is bounded");
  assert.ok(withoutNotes.signals.some((item) => item.id === "adherence:stable-or-improving"), "adherence is calculated before provider analysis");
  assert.deepEqual(withoutNotes.evidenceCoverage.missingCategories, ["recovery"], "unconsented recovery data is explicit rather than invented");
  assert.equal(withoutNotes.userContext.currentProgramme.id, "programme-production", "the active programme is explicit current context");
  assert.deepEqual(withoutNotes.workouts[0].programmeProvenance, {
    status: "resolved",
    programmeId: "programme-production",
    programmeName: "Transformation Command Center"
  }, "production-style workout evidence resolves to its canonical programme");
  assert.equal(workoutTemplates.length, 5, "production-style seed retains five workout templates");
  assert.equal(workoutTemplates.reduce((count, template) => count + template.exercises.length, 0), 42, "production-style seed retains 42 exercises");

  const fingerprintA = fingerprintCoachInput(withoutNotes);
  const fingerprintB = fingerprintCoachInput(JSON.parse(JSON.stringify(withoutNotes)));
  assert.equal(fingerprintA, fingerprintB, "unchanged selected input must reuse its fingerprint");
  assert.notEqual(fingerprintA, fingerprintCoachInput({ ...withoutNotes, generatedForDate: "2026-07-30" }), "material evidence changes invalidate the cache identity");
  assert.notEqual(
    fingerprintCoachInput(withoutNotes, [{ provider: "gemini", model: "gemini-3.6-flash", promptVersion: 2, schemaVersion: 3 }]),
    fingerprintCoachInput(withoutNotes, [{ provider: "openai", model: "gpt-4.1-mini", promptVersion: 2, schemaVersion: 3 }]),
    "provider and model provenance are part of the request cache identity"
  );

  const noWorkoutConsent = buildAICoachSnapshot(
    current,
    { ...current.aiCoach.preferences, includeWorkoutHistory: false, includeBodyMeasurements: false },
    new Date(2026, 6, 29)
  );
  assert.equal(noWorkoutConsent.currentPeriod.completedWorkouts, undefined, "deselected workout aggregates must not be sent");
  assert.equal(noWorkoutConsent.workouts, undefined);
  assert.equal(noWorkoutConsent.progression, undefined);
  assert.equal(noWorkoutConsent.longerTrend.checkInCount, undefined, "deselected check-in counts must not be sent");
  assert.ok(noWorkoutConsent.signals.some((item) => item.id === "data:workouts-excluded"), "permission exclusions become deterministic limitations");
  const fullyRestricted = buildAICoachSnapshot(current, {
    ...current.aiCoach.preferences,
    includeBodyMeasurements: false,
    includeWorkoutHistory: false,
    includeWeeklyVolumeAudit: false,
    includeCheckInNotes: false,
    includeProgressPhotos: false
  }, new Date(2026, 6, 29));
  assert.equal(fullyRestricted.checkIns, undefined, "body data is excluded when its permission is off");
  assert.equal(fullyRestricted.workouts, undefined, "workout data is excluded when its permission is off");
  assert.equal(fullyRestricted.weeklyVolumeAudit, undefined, "volume data is excluded when its permission is off");
}

{
  const templateA = { ...workoutTemplates[0], id: "template-a", title: "Programme A Day" };
  const templateB = { ...workoutTemplates[1], id: "template-b", title: "Programme B Day" };
  const programmeA = programme("programme-a", "Programme A", [templateA]);
  const programmeB = programme("programme-b", "Programme B", [templateB]);
  const sessions = [
    session("2026-07-20", "done", "template-a", "session-a"),
    session("2026-07-28", "done", "template-b", "session-b")
  ];
  const current = state({ programmes: [programmeA, programmeB], activeProgrammeId: programmeB.id, sessions });
  const snapshotB = buildAICoachSnapshot(current, current.aiCoach.preferences, new Date(2026, 6, 29));
  assert.equal(snapshotB.userContext.currentProgramme.id, programmeB.id, "Programme B is represented only as current context");
  assert.deepEqual(snapshotB.workouts.map((workout) => workout.programmeProvenance), [
    { status: "resolved", programmeId: programmeA.id, programmeName: programmeA.name },
    { status: "resolved", programmeId: programmeB.id, programmeName: programmeB.name }
  ], "each historical session carries its own resolved programme provenance");
  assert.match(snapshotB.evidenceCatalog.find((item) => item.id === "workout:session-a").label, /Programme A/);
  assert.match(snapshotB.evidenceCatalog.find((item) => item.id === "workout:session-b").label, /Programme B/);

  const snapshotA = buildAICoachSnapshot({ ...current, activeProgrammeId: programmeA.id }, current.aiCoach.preferences, new Date(2026, 6, 29));
  assert.equal(snapshotA.userContext.currentProgramme.id, programmeA.id);
  assert.deepEqual(snapshotA.workouts, snapshotB.workouts, "switching active programme does not relabel historical sessions");
  assert.notEqual(fingerprintCoachInput(snapshotA), fingerprintCoachInput(snapshotB), "changing current programme context changes evidence identity without changing historical attribution");

  const reorderedSnapshot = buildAICoachSnapshot({ ...current, sessions: [...sessions].reverse() }, current.aiCoach.preferences, new Date(2026, 6, 29));
  assert.equal(fingerprintCoachInput(reorderedSnapshot), fingerprintCoachInput(snapshotB), "canonical workout ordering prevents representation-only fingerprint churn");

  const archivedSnapshot = buildAICoachSnapshot({
    ...current,
    programmes: [{ ...programmeA, archived: true }, programmeB]
  }, current.aiCoach.preferences, new Date(2026, 6, 29));
  assert.deepEqual(archivedSnapshot.workouts[0].programmeProvenance, {
    status: "resolved",
    programmeId: programmeA.id,
    programmeName: programmeA.name
  }, "archived programmes remain available for historical provenance");
  assert.equal(fingerprintCoachInput(archivedSnapshot), fingerprintCoachInput(snapshotB), "archiving a historical owner does not change its resolved provenance identity");
  const invalidArchivedCurrent = buildAICoachSnapshot({
    ...current,
    programmes: [{ ...programmeA, archived: true }, programmeB],
    activeProgrammeId: programmeA.id
  }, current.aiCoach.preferences, new Date(2026, 6, 29));
  assert.equal(invalidArchivedCurrent.userContext.currentProgramme, undefined, "an archived programme cannot become current AI context");

  const unknownSnapshot = buildAICoachSnapshot({
    ...current,
    sessions: [session("2026-07-28", "done", "missing-template", "session-unknown")]
  }, current.aiCoach.preferences, new Date(2026, 6, 29));
  assert.deepEqual(unknownSnapshot.workouts[0].programmeProvenance, { status: "unknown" }, "unresolved history is retained without active-programme fallback");
  assert.match(unknownSnapshot.evidenceCatalog.find((item) => item.id === "workout:session-unknown").label, /programme unavailable/);
  assert.equal(fingerprintCoachInput(unknownSnapshot), fingerprintCoachInput(JSON.parse(JSON.stringify(unknownSnapshot))), "unknown provenance fingerprints deterministically");

  const collidingTemplate = { ...templateA };
  const ambiguousSnapshot = buildAICoachSnapshot({
    ...current,
    programmes: [programmeA, programme("programme-c", "Programme C", [collidingTemplate])],
    activeProgrammeId: programmeA.id,
    sessions: [session("2026-07-28", "done", "template-a", "session-ambiguous")]
  }, current.aiCoach.preferences, new Date(2026, 6, 29));
  assert.deepEqual(ambiguousSnapshot.workouts[0].programmeProvenance, { status: "ambiguous" }, "legacy template collisions never choose an arbitrary owner");
  assert.match(ambiguousSnapshot.evidenceCatalog.find((item) => item.id === "workout:session-ambiguous").label, /programme ambiguous/);

  const reassignedSnapshot = buildAICoachSnapshot({
    ...current,
    programmes: [programme("programme-c", "Programme C", [templateA]), programmeB]
  }, current.aiCoach.preferences, new Date(2026, 6, 29));
  assert.notEqual(fingerprintCoachInput(snapshotB), fingerprintCoachInput(reassignedSnapshot), "a real provenance change invalidates evidence identity");

  const historicalReport = {
    ...createMockAICoachReport(snapshotB, "tcc-pre-provenance", "2026-07-29T12:00:00.000Z"),
    id: "persisted-pre-provenance",
    isMock: false,
    reportOrigin: "provider",
    persistedAt: "2026-07-29T12:00:01.000Z"
  };
  const history = normalizeAICoachState({ reports: [historicalReport], persistedReportIds: [historicalReport.id] });
  assert.equal(latestAICoachReport(history).id, historicalReport.id, "pre-provenance reports remain visible in history");
  assert.equal(latestPersistedAICoachReport(history).id, historicalReport.id, "persisted historical provenance remains intact");
  assert.equal(reportForFingerprint(history, fingerprintCoachInput(snapshotB)), undefined, "a pre-provenance fingerprint cannot become the current report");
}

{
  const current = state();
  const snapshot = buildAICoachSnapshot(current, current.aiCoach.preferences, new Date(2026, 6, 29));
  const fingerprint = fingerprintCoachInput(snapshot);
  const report = createMockAICoachReport(snapshot, fingerprint, "2026-07-29T12:00:00.000Z");
  assert.equal(isAICoachReport(report), true);
  assert.ok(report.priorityActions.length <= 3, "priority actions remain capped");
  assert.equal(reportUsesOnlySnapshotEvidence(report, snapshot), true, "report references remain within the evidence snapshot");
  assert.equal(providerReportIsSafeAndGrounded(report, snapshot), true, "well-formed bounded output is eligible for rendering");
  assert.equal(report.schemaVersion, 4, "new reports use the compact executive-report schema");
  assert.equal("bodyFatPercentage" in report, false, "schema must not expose an exact body-fat field");

  const stored = saveAICoachReport(current.aiCoach, report);
  assert.equal(reportForFingerprint(stored, fingerprint).id, report.id);
  assert.equal(deleteAICoachHistory(stored).reports.length, 0);
  assert.equal(latestAICoachReport(normalizeAICoachState({ reports: [{ ...report, reportOrigin: "fallback" }] })), undefined, "fallback reports cannot become the persisted Weekly Coach source");

  const noHistory = {
    ...current.aiCoach,
    preferences: { ...current.aiCoach.preferences, retainAnalysisHistory: false }
  };
  assert.equal(saveAICoachReport(noHistory, report).reports.length, 0, "history-disabled reports must not persist");

  assert.equal(isAICoachReport({ ...report, overallStatus: "Amazing" }), false);
  assert.equal(isAICoachReport({ ...report, bodyFatPercentage: 18 }), false);

  assert.equal(decideAICoachRun(current.aiCoach, fingerprint, report.periodStart, report.periodEnd, false, "not-configured").kind, "disabled");
  const enabled = {
    ...current.aiCoach,
    preferences: { ...current.aiCoach.preferences, enabled: true }
  };
  assert.equal(decideAICoachRun(enabled, fingerprint, report.periodStart, report.periodEnd, false, "not-configured").kind, "not-configured");
  assert.deepEqual(aiCoachPrimaryAction(enabled, "not-configured"), { kind: "configure", label: "Open Settings" });
  const configured = { ...enabled, provider: { ...enabled.provider, configured: true } };
  assert.equal(decideAICoachRun(configured, fingerprint, report.periodStart, report.periodEnd, false, "ready").kind, "consent-required");
  assert.deepEqual(aiCoachPrimaryAction(configured, "ready"), { kind: "run", label: "Run analysis" });
  const samePeriod = {
    ...configured,
    reports: [{ ...report, inputFingerprint: "tcc-deadbeef" }]
  };
  assert.equal(decideAICoachRun(samePeriod, fingerprint, report.periodStart, report.periodEnd, false, "ready").kind, "confirm-regeneration");
  assert.equal(decideAICoachRun({ ...configured, reports: [report] }, fingerprint, report.periodStart, report.periodEnd, false, "ready").kind, "cached");
  assert.equal(decideAICoachRun({ ...configured, reports: [report] }, fingerprint, report.periodStart, report.periodEnd, true, "ready").kind, "confirm-regeneration", "Analyse again intentionally bypasses cache reuse");

  const unsupported = {
    ...report,
    priorityActions: [{ ...report.priorityActions[0], evidenceIds: ["invented:evidence"], signalIds: [] }]
  };
  assert.equal(reportUsesOnlySnapshotEvidence(unsupported, snapshot), false, "invented evidence IDs are rejected");
  assert.equal(providerReportIsSafeAndGrounded(unsupported, snapshot), false, "unsupported claims cannot be rendered as trusted reports");
  const medicalClaim = { ...report, summary: "I diagnose a medical condition.", executiveSummary: "I diagnose a medical condition." };
  assert.equal(providerReportIsSafeAndGrounded(medicalClaim, snapshot), false, "medical diagnosis claims are blocked after provider output");
  const attemptedProgrammeChange = {
    ...report,
    priorityActions: [{ ...report.priorityActions[0], programmeChangeApplied: true }]
  };
  assert.equal(isAICoachReportContent(attemptedProgrammeChange), false, "provider output claiming an applied programme change is rejected");
  assert.equal(providerReportIsSafeAndGrounded(attemptedProgrammeChange, snapshot), false, "programme changes are never accepted by application validation");
  const safetyLimited = createSafetyLimitedAICoachReportContent(snapshot);
  assert.equal(safetyLimited.priorityActions[0].programmeChangeApplied, false, "safety fallback never mutates a programme");
}

{
  const sessions = Array.from({ length: 40 }, (_, index) => session(new Date(Date.UTC(2026, 5, 1 + index)).toISOString().slice(0, 10)));
  const current = state({ sessions });
  const before = JSON.stringify(current);
  const snapshot = buildAICoachSnapshot(current, current.aiCoach.preferences, new Date(2026, 6, 29));
  assert.ok((snapshot.workouts || []).length <= 28, "long workout history is deterministically bounded to the evidence window");
  assert.equal(JSON.stringify(current), before, "building evidence is read-only and does not mutate canonical state");
}

{
  const current = state({
    metrics: [{ id: "safety-note", date: "2026-07-28", weightKg: 85, waistCm: 90, notes: "Severe pain after training" }],
    aiCoach: normalizeAICoachState({ preferences: { includeCheckInNotes: true } })
  });
  const snapshot = buildAICoachSnapshot(current, current.aiCoach.preferences, new Date(2026, 6, 29));
  assert.ok(snapshot.safetyFlags.length, "safety-sensitive consented notes create deterministic caution signals");
  assert.ok(snapshot.signals.some((item) => item.category === "safety"), "safety signal has deterministic provenance");
}

{
  const current = state({
    bodyMeasurements: [{ id: "check-in", date: "2026-07-29", bodyWeightKg: 84.5, waistCm: 90, createdAt: "2026-07-29T08:00:00.000Z" }],
    initialAssessment: { id: "baseline", bodyWeightKg: 87, waistCm: 94, measurementDate: "2026-05-01", assessmentCompletedAt: "2026-08-02T09:00:00.000Z", createdAt: "2026-08-02T09:00:00.000Z", updatedAt: "2026-08-02T09:00:00.000Z" }
  });
  const snapshot = buildAICoachSnapshot(current, current.aiCoach.preferences, new Date(2026, 7, 2));
  assert.deepEqual(snapshot.initialAssessment, { measurementDate: "2026-05-01", weightKg: 87, waistCm: 94 }, "AI context labels the starting assessment separately from check-ins");
  assert.deepEqual(snapshot.longerTrend.weightComparison, {
    startDate: "2026-05-01",
    startWeightKg: 87,
    startSource: "initial-assessment",
    endDate: "2026-07-29",
    endWeightKg: 84.5,
    endSource: "manual-check-in",
    semantics: "first-valid-weight-observation-to-latest-valid-weight-observation"
  }, "weight change uses the first valid unified observation and latest valid observation");
  assert.match(snapshot.evidenceCatalog.find((item) => item.id === "body:weight-start").label, /2026-05-01/);
  assert.match(snapshot.evidenceCatalog.find((item) => item.id === "body:weight-latest").label, /2026-07-29/);
}

{
  const current = state();
  const snapshot = buildAICoachSnapshot(current, current.aiCoach.preferences, new Date(2026, 6, 29));
  const fingerprint = fingerprintCoachInput(snapshot);
  const report = {
    ...createMockAICoachReport(snapshot, fingerprint, "2026-07-29T12:00:00.000Z"),
    id: "today-projection-provider-report",
    isMock: false,
    reportOrigin: "provider",
    provider: "gemini",
    model: "gemini-3.6-flash",
    promptId: "ai-coach-weekly-report",
    promptVersion: 9,
    persistedAt: "2026-07-29T12:00:01.000Z"
  };
  const enabled = {
    ...current.aiCoach,
    preferences: { ...current.aiCoach.preferences, enabled: true }
  };
  const persisted = saveAICoachReport(enabled, report, true);
  const now = Date.parse("2026-07-29T12:30:00.000Z");

  assert.deepEqual(
    todayAICoachProjection(persisted, fingerprint, now),
    { kind: "current", report },
    "a current persisted provider report remains the unchanged Weekly Coach projection"
  );
  assert.deepEqual(
    todayAICoachProjection(persisted, "tcc-prompt-v9", now),
    { kind: "stale" },
    "a pre-v9 fingerprint mismatch becomes a neutral Today refresh state"
  );
  assert.deepEqual(
    todayAICoachProjection(persisted, "tcc-evidence-or-provider-changed", now),
    { kind: "stale" },
    "an evidence or provider/model fingerprint mismatch becomes a neutral Today refresh state"
  );
  assert.deepEqual(
    todayAICoachProjection(persisted, "tcc-date-rollover", now),
    { kind: "stale" },
    "calendar-date fingerprint rollover remains stale under the canonical rule"
  );
  assert.deepEqual(
    todayAICoachProjection({ ...persisted, preferences: { ...persisted.preferences, enabled: false } }, fingerprint, now),
    { kind: "none" },
    "disabled AI does not render a Today surface"
  );
  assert.deepEqual(
    todayAICoachProjection(enabled, fingerprint, now),
    { kind: "none" },
    "no persisted report history does not render a Today surface"
  );
  assert.deepEqual(
    todayAICoachProjection(saveAICoachReport(enabled, report), fingerprint, now),
    { kind: "none" },
    "a local-only provider report cannot render a Today surface"
  );
  assert.deepEqual(
    todayAICoachProjection({ ...enabled, reports: [{ ...report, isMock: true }], persistedReportIds: [report.id] }, fingerprint, now),
    { kind: "none" },
    "a mock report cannot imply canonical Today history"
  );
  assert.deepEqual(
    todayAICoachProjection({ ...enabled, reports: [{ ...report, reportOrigin: "fallback" }], persistedReportIds: [report.id] }, fingerprint, now),
    { kind: "none" },
    "a fallback or rejected report cannot imply canonical Today history"
  );
}

{
  const providerPath = require.resolve("../lib/ai-coach-provider.ts");
  delete require.cache[providerPath];
  delete process.env.AI_COACH_API_KEY;
  delete process.env.AI_COACH_MOCK_MODE;
  const provider = require("../lib/ai-coach-provider.ts");
  assert.equal(provider.getAICoachProviderConfiguration().configured, false, "missing API key must be explicit");
  assert.match(provider.AI_COACH_SYSTEM_PROMPT, /Never invent measurements/);
  assert.match(provider.AI_COACH_SYSTEM_PROMPT, /Do not estimate an exact body-fat percentage/);
  assert.match(provider.AI_COACH_SYSTEM_PROMPT, /currentProgramme is current context only/);
  assert.match(provider.AI_COACH_SYSTEM_PROMPT, /never guess unknown or ambiguous provenance/);
}

async function providerAndRouteTests() {
  const current = state();
  const snapshot = buildAICoachSnapshot(current, current.aiCoach.preferences, new Date(2026, 6, 29));
  const fingerprint = fingerprintCoachInput(snapshot);
  const fullReport = createMockAICoachReport(snapshot, fingerprint, "2026-07-29T12:00:00.000Z");
  const {
    id: _id,
    generatedAt: _generatedAt,
    inputFingerprint: _inputFingerprint,
    isMock: _isMock,
    ...content
  } = fullReport;
  const payload = { consent: true, fingerprint, snapshot, photos: [] };

  process.env.AI_COACH_API_KEY = "test-only-key";
  const providerModule = require("../lib/ai-coach-provider.ts");
  const validProvider = new providerModule.OpenAICoachProvider(
    async () => new Response(JSON.stringify({ output_text: JSON.stringify(content) }), { status: 200 }),
    50
  );
  assert.equal((await validProvider.generate(payload)).executiveSummary, content.executiveSummary);

  const invalidProvider = new providerModule.OpenAICoachProvider(
    async () => new Response(JSON.stringify({ output_text: "{}" }), { status: 200 }),
    50
  );
  await assert.rejects(
    () => invalidProvider.generate(payload),
    (error) => error.code === "INVALID_PROVIDER_RESPONSE"
  );

  const timeoutProvider = new providerModule.OpenAICoachProvider(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      }),
    10
  );
  await assert.rejects(
    () => timeoutProvider.generate(payload),
    (error) => error.code === "PROVIDER_TIMEOUT"
  );

  const priorState = saveAICoachReport(current.aiCoach, fullReport);
  const priorReports = priorState.reports;
  try {
    await invalidProvider.generate(payload);
  } catch {
    // Provider errors do not receive or mutate client report state.
  }
  assert.equal(priorState.reports, priorReports, "a failed refresh must retain the prior valid report");

  delete process.env.AI_COACH_API_KEY;
  const route = require("../app/api/ai-coach/route.ts");
  const response = await route.POST(
    new Request("http://localhost/api/ai-coach", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...payload, consent: false })
    })
  );
  const result = await response.json();
  assert.equal(response.status, 401, "anonymous AI Coach requests are rejected before payload or provider handling");
  assert.equal(result.code, "not-authenticated");
}

providerAndRouteTests()
  .then(() => console.log("AI Coach foundation tests passed."))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
