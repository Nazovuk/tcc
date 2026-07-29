const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const {
  buildAICoachSnapshot,
  createMockAICoachReport,
  defaultAICoachState,
  deleteAICoachHistory,
  fingerprintCoachInput,
  isAICoachReport,
  normalizeAICoachState,
  reportForFingerprint,
  saveAICoachReport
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
  return {
    schemaVersion: 2,
    templates: workoutTemplates,
    sessions: [],
    metrics: defaultMetrics,
    settings: defaultSettings,
    exerciseNotes: {},
    deloadDates: [],
    progression: buildInitialProgressionForTests(workoutTemplates),
    aiCoach: normalizeAICoachState(),
    ...overrides
  };
}

function session(date, status = "done") {
  return {
    id: `session-${date}`,
    templateId: "upper-strength",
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

{
  const normalized = normalizeAICoachState();
  assert.equal(normalized.preferences.enabled, false, "AI must be disabled by default");
  assert.equal(normalized.preferences.includeProgressPhotos, false, "photo sharing must default off");
  assert.equal(normalized.reports.length, 0);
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
  assert.match(JSON.stringify(withoutNotes), /No sleep, HRV/);
  assert.doesNotMatch(JSON.stringify(withoutNotes), /restingHeartRate|stepCount|googleHealth/i);

  const fingerprintA = fingerprintCoachInput(withoutNotes);
  const fingerprintB = fingerprintCoachInput(JSON.parse(JSON.stringify(withoutNotes)));
  assert.equal(fingerprintA, fingerprintB, "unchanged selected input must reuse its fingerprint");
}

{
  const current = state();
  const snapshot = buildAICoachSnapshot(current, current.aiCoach.preferences, new Date(2026, 6, 29));
  const fingerprint = fingerprintCoachInput(snapshot);
  const report = createMockAICoachReport(snapshot, fingerprint, "2026-07-29T12:00:00.000Z");
  assert.equal(isAICoachReport(report), true);
  assert.equal(report.photoAssessment.included, false);
  assert.equal("bodyFatPercentage" in report, false, "schema must not expose an exact body-fat field");

  const stored = saveAICoachReport(current.aiCoach, report);
  assert.equal(reportForFingerprint(stored, fingerprint).id, report.id);
  assert.equal(deleteAICoachHistory(stored).reports.length, 0);

  const noHistory = {
    ...current.aiCoach,
    preferences: { ...current.aiCoach.preferences, retainAnalysisHistory: false }
  };
  assert.equal(saveAICoachReport(noHistory, report).reports.length, 0, "history-disabled reports must not persist");

  assert.equal(isAICoachReport({ ...report, overallStatus: "Amazing" }), false);
  assert.equal(isAICoachReport({ ...report, bodyFatPercentage: 18 }), false);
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
}

console.log("AI Coach foundation tests passed.");

