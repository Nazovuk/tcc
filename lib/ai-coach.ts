import { attemptedWorkingWeight, completedWorkingWeight, localWeekBounds, volumeAudit } from "@/lib/training";
import { checkInsAsLegacyMetrics, bodyCheckIns } from "@/lib/body-checkins";
import { unifiedWeightTimeline } from "@/lib/body-timeline";
import type { AIProviderReadinessState } from "@/lib/ai-provider-readiness";
import {
  AICoachConfidence,
  AICoachEvidence,
  AICoachEvidenceCategory,
  AICoachEvidenceCoverage,
  AICoachEvidenceReference,
  AICoachSignal,
  AICoachOverallStatus,
  AICoachPreferences,
  AICoachRecommendation,
  AICoachReport,
  AICoachState,
  AppState,
  BodyMetric,
  ExerciseSessionResult,
  VolumeAuditItem,
  WorkoutSession
} from "@/lib/types";

export const AI_COACH_SCHEMA_VERSION = 3;
export const AI_COACH_MAX_REPORT_HISTORY = 26;

export const defaultAICoachState: AICoachState = {
  preferences: {
    enabled: false,
    provider: "gemini",
    providerMode: "byok",
    providerModel: "gemini-3.6-flash",
    visualProgressModel: "gemini-3.6-flash",
    aiCoachModel: "gemini-3.6-flash",
    visualProgressAIEnabled: false,
    includeBodyMeasurements: true,
    includeWorkoutHistory: true,
    includeWeeklyVolumeAudit: true,
    includeCheckInNotes: false,
    includeProgressPhotos: false,
    retainAnalysisHistory: true
  },
  provider: {
    configured: false,
    providerLabel: "Not checked",
    mockMode: false
  },
  reports: []
};

export interface CoachPeriodSummary {
  periodStart: string;
  periodEnd: string;
  completedWorkouts?: number;
  completedExercises?: number;
  failedExercises?: number;
  cardioSessions?: number;
  estimatedCalories?: number;
}

export interface CoachMetricSnapshot {
  id: string;
  date: string;
  weightKg?: number;
  waistCm?: number;
  neckCm?: number;
  chestCm?: number;
  thighCm?: number;
  notes?: string;
}

export interface CoachWorkoutSnapshot {
  id: string;
  date: string;
  templateId: string;
  completed: boolean;
  results: Array<{
    exerciseId: string;
    exerciseName: string;
    status: "done" | "failed";
    targetWeightKg: number;
    attemptedWeightKg: number;
    completedWeightKg: number;
    nextWeightKg: number;
    progressionNote?: string;
  }>;
}

export interface CoachProgressionSnapshot {
  exerciseId: string;
  currentTargetWeightKg: number;
  lastConfirmedLoadKg: number;
  consecutiveDoneCount: number;
  consecutiveFailCount: number;
  lastProgressionDate?: string;
  lastDeloadDate?: string;
  deloadUntilDate?: string;
  recentOutcomes: Array<{
    date: string;
    status: "done" | "failed";
    attemptedLoadKg: number;
    nextLoadKg: number;
  }>;
}

export interface AICoachSnapshot {
  schemaVersion: number;
  generatedForDate: string;
  userContext: {
    age?: number;
    heightCm?: number;
    units: { weight: "kg" | "lb"; measurement: "cm" | "in" };
    primaryGoal?: string;
    experienceLevel?: string;
    programme?: { id: string; name: string; startDate?: string; durationWeeks?: number };
  };
  selectedCategories: {
    bodyMeasurements: boolean;
    workoutHistory: boolean;
    weeklyVolumeAudit: boolean;
    checkInNotes: boolean;
    progressPhotos: boolean;
  };
  goal: {
    description: string;
    targetDate: string;
    goalWaistCm: string;
  };
  currentPeriod: CoachPeriodSummary;
  previousPeriod: CoachPeriodSummary;
  longerTrend: {
    firstCheckInDate?: string;
    latestCheckInDate?: string;
    weightChangeKg?: number;
    waistChangeCm?: number;
    checkInCount?: number;
  };
  checkIns?: CoachMetricSnapshot[];
  initialAssessment?: { measurementDate: string; weightKg: number; waistCm: number; bodyFatPct?: number };
  workouts?: CoachWorkoutSnapshot[];
  progression?: CoachProgressionSnapshot[];
  weeklyVolumeAudit?: VolumeAuditItem[];
  previousCoachReport?: {
    periodStart: string;
    periodEnd: string;
    overallStatus: AICoachOverallStatus;
    summary: string;
    recommendations: string[];
  };
  /** A bounded evidence index for model citations and deterministic quality checks. */
  evidenceCatalog: AICoachEvidenceReference[];
  signals: AICoachSignal[];
  evidenceCoverage: AICoachEvidenceCoverage;
  safetyFlags: string[];
  availabilityNotes: string[];
}

export interface AICoachRequestPayload {
  consent: true;
  fingerprint: string;
  provider?: "gemini" | "openai";
  providerMode?: "managed" | "byok";
  model?: string;
  snapshot: AICoachSnapshot;
  photos: Array<{
    dataUrl: string;
    checkInId: string;
    date: string;
    view: "front" | "side" | "back";
    role: "latest" | "comparison";
    comparable: boolean;
  }>;
}

export interface AICoachApiSuccess {
  ok: true;
  report: AICoachReport;
  cached: boolean;
}

export interface AICoachApiError {
  ok: false;
  code:
    | "not-authenticated"
    | "rate-limited"
    | "AI_DISABLED"
    | "CONSENT_REQUIRED"
    | "NOT_CONFIGURED"
    | "REQUEST_TOO_LARGE"
    | "INVALID_REQUEST"
    | "NOT_FOUND"
    | "PROVIDER_TIMEOUT"
    | "RATE_LIMITED"
    | "AUTHENTICATION_REQUIRED"
    | "PERMISSION_DENIED"
    | "PROVIDER_UNAVAILABLE"
    | "INVALID_PROVIDER_REQUEST"
    | "PROVIDER_ERROR"
    | "INVALID_PROVIDER_RESPONSE";
  message: string;
}

export type AICoachApiResponse = AICoachApiSuccess | AICoachApiError;

export type AICoachReportContent = Omit<AICoachReport, "id" | "generatedAt" | "inputFingerprint" | "isMock">;

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function shiftDate(value: string, amount: number): string {
  const date = parseDate(value);
  date.setDate(date.getDate() + amount);
  return dateKey(date);
}

function normalizeResultStatus(status: ExerciseSessionResult["status"]): "done" | "failed" {
  return status === "done" || status === "tooEasy" ? "done" : "failed";
}

function sessionInRange(session: WorkoutSession, start: string, end: string): boolean {
  return session.date >= start && session.date <= end;
}

function periodSummary(sessions: WorkoutSession[], start: string, end: string): CoachPeriodSummary {
  const periodSessions = sessions.filter((session) => sessionInRange(session, start, end));
  const results = periodSessions.flatMap((session) => session.results);
  return {
    periodStart: start,
    periodEnd: end,
    completedWorkouts: periodSessions.filter((session) => session.completed).length,
    completedExercises: results.filter((result) => normalizeResultStatus(result.status) === "done").length,
    failedExercises: results.filter((result) => normalizeResultStatus(result.status) === "failed").length,
    cardioSessions: results.filter((result) => /walk|treadmill|bike|cardio/i.test(result.exerciseName)).length,
    estimatedCalories: results.reduce((sum, result) => sum + result.calories, 0)
  };
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function selectedMetrics(metrics: BodyMetric[], preferences: AICoachPreferences): CoachMetricSnapshot[] | undefined {
  if (!preferences.includeBodyMeasurements && !preferences.includeCheckInNotes) return undefined;
  return [...metrics]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-12)
    .map((metric) => ({
      id: metric.id,
      date: metric.date,
      ...(preferences.includeBodyMeasurements
        ? {
            weightKg: metric.weightKg,
            waistCm: metric.waistCm,
            neckCm: metric.neckCm,
            chestCm: metric.chestCm,
            thighCm: metric.thighCm
          }
        : {}),
      ...(preferences.includeCheckInNotes ? { notes: metric.notes } : {})
    }));
}

function selectedWorkouts(
  sessions: WorkoutSession[],
  start: string,
  end: string,
  preferences: AICoachPreferences
): CoachWorkoutSnapshot[] | undefined {
  if (!preferences.includeWorkoutHistory) return undefined;
  const historyStart = shiftDate(start, -21);
  return sessions
    .filter((session) => sessionInRange(session, historyStart, end))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((session) => ({
      id: session.id,
      date: session.date,
      templateId: session.templateId,
      completed: session.completed,
      results: session.results.map((result) => ({
        exerciseId: result.exerciseId,
        exerciseName: result.exerciseName,
        status: normalizeResultStatus(result.status),
        targetWeightKg: result.targetWeightKg,
        attemptedWeightKg: attemptedWorkingWeight(result),
        completedWeightKg: completedWorkingWeight(result),
        nextWeightKg: result.nextWeightKg,
        progressionNote: result.progressionNote
      }))
    }));
}

function selectedProgression(state: AppState, preferences: AICoachPreferences): CoachProgressionSnapshot[] | undefined {
  if (!preferences.includeWorkoutHistory) return undefined;
  return Object.entries(state.progression)
    .filter(([, progress]) => progress.outcomeHistory.length > 0 || progress.lastProgressionDate || progress.lastDeloadDate)
    .map(([exerciseId, progress]) => ({
      exerciseId,
      currentTargetWeightKg: progress.currentTargetWeightKg,
      lastConfirmedLoadKg: progress.lastConfirmedLoadKg,
      consecutiveDoneCount: progress.consecutiveDoneCount,
      consecutiveFailCount: progress.consecutiveFailCount,
      lastProgressionDate: progress.lastProgressionDate,
      lastDeloadDate: progress.lastDeloadDate,
      deloadUntilDate: progress.deloadUntilDate,
      recentOutcomes: progress.outcomeHistory.slice(-6).map((outcome) => ({
        date: outcome.date,
        status: outcome.status,
        attemptedLoadKg: outcome.attemptedLoadKg,
        nextLoadKg: outcome.nextLoadKg
      }))
    }))
    .sort((a, b) => a.exerciseId.localeCompare(b.exerciseId));
}

function ageOn(dateOfBirth: string | undefined, today: string): number | undefined {
  if (!dateOfBirth || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) return undefined;
  const birth = parseDate(dateOfBirth);
  const now = parseDate(today);
  if (birth > now) return undefined;
  let age = now.getFullYear() - birth.getFullYear();
  if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age -= 1;
  return age >= 13 && age <= 120 ? age : undefined;
}

function evidenceReference(
  id: string,
  category: AICoachEvidenceCategory,
  label: string,
  source: string,
  date?: string
): AICoachEvidenceReference {
  return { id, category, label, source, ...(date ? { date } : {}) };
}

function containsSafetyConcern(notes: string | undefined): string | undefined {
  if (!notes) return undefined;
  if (/\b(suicid|self[ -]?harm|want to die)\b/i.test(notes)) return "A note may indicate an urgent mental-health concern.";
  if (/\b(chest pain|faint(?:ed|ing)?|cannot breathe|can'?t breathe|severe (?:pain|injury)|possible fracture)\b/i.test(notes)) {
    return "A note may indicate a severe symptom or injury concern.";
  }
  if (/\b(steroid cycle|unsafe supplement|starv(?:e|ing)|eat(?:ing)? disorder)\b/i.test(notes)) {
    return "A note may indicate a safety-sensitive nutrition or substance concern.";
  }
  return undefined;
}

function snapshotEvidence(
  state: AppState,
  preferences: AICoachPreferences,
  currentPeriod: CoachPeriodSummary,
  checkIns: CoachMetricSnapshot[] | undefined,
  workouts: CoachWorkoutSnapshot[] | undefined,
  initialAssessment: AICoachSnapshot["initialAssessment"]
): AICoachEvidenceReference[] {
  const evidence: AICoachEvidenceReference[] = [
    evidenceReference("programme:goal", "programme", "Current programme goal", "TCC settings"),
    evidenceReference("adherence:current-period", "adherence", "Current seven-day adherence", "TCC workout history")
  ];
  if (preferences.includeWorkoutHistory) {
    evidence.push(evidenceReference("training:current-period", "training", `${currentPeriod.completedWorkouts || 0} completed workouts in the current period`, "TCC workout history"));
    for (const workout of (workouts || []).slice(-12)) {
      evidence.push(evidenceReference(`workout:${workout.id}`, "training", workout.completed ? `Completed workout on ${workout.date}` : `Incomplete workout on ${workout.date}`, "TCC workout history", workout.date));
    }
  }
  if (preferences.includeBodyMeasurements) {
    if (initialAssessment) evidence.push(evidenceReference("body:initial-assessment", "body", "Initial Assessment", "TCC Initial Assessment", initialAssessment.measurementDate));
    for (const checkIn of (checkIns || []).slice(-12)) {
      evidence.push(evidenceReference(`check-in:${checkIn.id}`, "body", `Body check-in on ${checkIn.date}`, "TCC body check-ins", checkIn.date));
    }
  }
  if (preferences.includeCheckInNotes) {
    for (const checkIn of (checkIns || []).filter((item) => item.notes).slice(-12)) {
      evidence.push(evidenceReference(`note:${checkIn.id}`, "safety", `Check-in note from ${checkIn.date}`, "TCC body check-in notes", checkIn.date));
    }
  }
  if (preferences.includeWeeklyVolumeAudit) evidence.push(evidenceReference("training:weekly-volume", "training", "Weekly Volume Audit", "TCC volume audit"));
  return evidence.slice(0, 32);
}

function deterministicSignals(input: {
  today: string;
  preferences: AICoachPreferences;
  currentPeriod: CoachPeriodSummary;
  previousPeriod: CoachPeriodSummary;
  longerTrend: AICoachSnapshot["longerTrend"];
  checkIns?: CoachMetricSnapshot[];
  progression?: CoachProgressionSnapshot[];
}): { signals: AICoachSignal[]; safetyFlags: string[] } {
  const signals: AICoachSignal[] = [];
  const safetyFlags: string[] = [];
  const add = (id: string, category: AICoachEvidenceCategory, severity: AICoachSignal["severity"], confidence: AICoachConfidence, summary: string, evidenceIds: string[], provenance: string) => {
    signals.push({ id, category, severity, confidence, summary, evidenceIds, provenance });
  };

  if (!input.preferences.includeWorkoutHistory) {
    add("data:workouts-excluded", "adherence", "informational", "Low", "Workout history is excluded, so adherence and progression cannot be assessed.", [], "Selected sharing preferences");
  } else {
    const completed = input.currentPeriod.completedWorkouts || 0;
    const prior = input.previousPeriod.completedWorkouts || 0;
    if (completed === 0) add("adherence:no-completed-workouts", "adherence", "high", "Moderate", "No completed workouts are recorded in the current seven-day period.", ["adherence:current-period"], "Completed-session count");
    else if (completed < prior) add("adherence:declining", "adherence", "medium", "Moderate", `Completed workouts declined from ${prior} to ${completed} compared with the previous seven-day period.`, ["adherence:current-period"], "Current and previous period comparison");
    else add("adherence:stable-or-improving", "adherence", "low", "Moderate", `${completed} completed workout${completed === 1 ? " is" : "s are"} recorded in the current seven-day period.`, ["adherence:current-period"], "Completed-session count");

    const repeatedFailures = (input.progression || []).filter((item) => item.consecutiveFailCount >= 2);
    if (repeatedFailures.length) add("training:repeated-failures", "training", "medium", "Moderate", `${repeatedFailures.length} exercise${repeatedFailures.length === 1 ? " has" : "s have"} repeated failed outcomes in progression history.`, ["training:current-period"], "Canonical progression state");
  }

  if (!input.preferences.includeBodyMeasurements) {
    add("data:measurements-excluded", "measurement-quality", "informational", "Low", "Body measurements are excluded, so body-progress confidence is limited.", [], "Selected sharing preferences");
  } else if ((input.longerTrend.checkInCount || 0) < 2) {
    add("body:insufficient-observations", "measurement-quality", "medium", "Low", "Fewer than two valid body check-ins are available for a trend.", [], "Canonical body check-in count");
  } else {
    if (typeof input.longerTrend.weightChangeKg === "number") add("body:weight-trend", "body", "low", "Moderate", `Recorded weight change from the first to latest check-in is ${input.longerTrend.weightChangeKg} kg.`, ["body:initial-assessment", "check-in:" + (input.checkIns?.at(-1)?.id || "latest")], "Canonical unified weight timeline");
    if (typeof input.longerTrend.waistChangeCm === "number") add("body:waist-trend", "body", "low", "Moderate", `Recorded waist change from the first to latest check-in is ${input.longerTrend.waistChangeCm} cm.`, ["check-in:" + (input.checkIns?.at(-1)?.id || "latest")], "Canonical body check-in timeline");
    const latest = input.checkIns?.at(-1);
    if (latest && shiftDate(latest.date, 28) < input.today) add("data:measurements-stale", "measurement-quality", "medium", "Low", "The latest body check-in is more than 28 days old.", [`check-in:${latest.id}`], "Check-in recency policy");
  }

  const noteConcern = (input.checkIns || []).map((item) => containsSafetyConcern(item.notes)).find(Boolean);
  if (noteConcern) {
    safetyFlags.push(noteConcern);
    add("safety:note-concern", "safety", "critical", "High", noteConcern, (input.checkIns || []).filter((item) => item.notes).map((item) => `note:${item.id}`).slice(-1), "Safety-sensitive check-in-note classifier");
  }
  add("recovery:not-consented", "recovery", "informational", "Low", "Recovery data is not included in this AI Coach request.", [], "Current AI Coach permission model");
  return { signals, safetyFlags };
}

export function buildAICoachSnapshot(
  state: AppState,
  preferences = state.aiCoach.preferences,
  today = new Date()
): AICoachSnapshot {
  const todayKey = dateKey(today);
  const periodStart = localWeekBounds(today).start;
  const previousEnd = shiftDate(periodStart, -1);
  const previousStart = shiftDate(previousEnd, -6);
  const canonicalMetrics = checkInsAsLegacyMetrics(bodyCheckIns(state));
  const weightTimeline = unifiedWeightTimeline(state);
  const baselineObservation = weightTimeline.initialAssessment;
  const unifiedWeights = weightTimeline.observations;
  const sortedMetrics = [...canonicalMetrics].sort((a, b) => a.date.localeCompare(b.date));
  const firstMetric = sortedMetrics.at(0);
  const latestMetric = sortedMetrics.at(-1);
  const firstWeight = unifiedWeights.at(0);
  const latestWeight = unifiedWeights.at(-1);
  const activeProgramme = (state.programmes || []).find((programme) => programme.id === state.activeProgrammeId);
  const currentPeriod = preferences.includeWorkoutHistory
    ? periodSummary(state.sessions, periodStart, todayKey)
    : { periodStart, periodEnd: todayKey };
  const previousPeriod = preferences.includeWorkoutHistory
    ? periodSummary(state.sessions, previousStart, previousEnd)
    : { periodStart: previousStart, periodEnd: previousEnd };
  const checkIns = selectedMetrics(canonicalMetrics, preferences);
  const progression = selectedProgression(state, preferences);
  const initialAssessment = preferences.includeBodyMeasurements && baselineObservation && state.initialAssessment
    ? {
        measurementDate: baselineObservation.date,
        weightKg: baselineObservation.weightKg,
        waistCm: state.initialAssessment.waistCm,
        ...(typeof state.initialAssessment.bodyFatPct === "number" ? { bodyFatPct: state.initialAssessment.bodyFatPct } : {})
      }
    : undefined;
  const longerTrend = {
    firstCheckInDate: firstMetric?.date,
    latestCheckInDate: latestMetric?.date,
    weightChangeKg:
      preferences.includeBodyMeasurements && firstWeight && latestWeight
        ? round(latestWeight.weightKg - firstWeight.weightKg)
        : undefined,
    waistChangeCm:
      preferences.includeBodyMeasurements && firstMetric && latestMetric
        ? round(latestMetric.waistCm - firstMetric.waistCm)
        : undefined,
    checkInCount:
      preferences.includeBodyMeasurements || preferences.includeCheckInNotes
        ? sortedMetrics.length
        : undefined
  };
  const evidenceCatalog = snapshotEvidence(state, preferences, currentPeriod, checkIns, selectedWorkouts(state.sessions, periodStart, todayKey, preferences), initialAssessment);
  const intelligence = deterministicSignals({
    today: todayKey,
    preferences,
    currentPeriod,
    previousPeriod,
    longerTrend,
    checkIns,
    progression
  });
  const previousReport = [...state.aiCoach.reports]
    .filter((report) => report.periodEnd < periodStart)
    .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))
    .at(0);

  return {
    schemaVersion: AI_COACH_SCHEMA_VERSION,
    generatedForDate: todayKey,
    userContext: {
      age: ageOn(state.userProfile?.dateOfBirth, todayKey),
      heightCm: state.userProfile?.heightCm,
      units: {
        weight: state.userProfile?.preferredWeightUnit || "kg",
        measurement: state.userProfile?.preferredMeasurementUnit || "cm"
      },
      primaryGoal: state.userProfile?.primaryGoal,
      experienceLevel: state.userProfile?.experienceLevel,
      programme: activeProgramme
        ? { id: activeProgramme.id, name: activeProgramme.name, startDate: activeProgramme.startDate, durationWeeks: activeProgramme.durationWeeks }
        : undefined
    },
    selectedCategories: {
      bodyMeasurements: preferences.includeBodyMeasurements,
      workoutHistory: preferences.includeWorkoutHistory,
      weeklyVolumeAudit: preferences.includeWeeklyVolumeAudit,
      checkInNotes: preferences.includeCheckInNotes,
      progressPhotos: preferences.includeProgressPhotos
    },
    goal: {
      description: "Sustainable body recomposition, waist reduction, muscle retention, injury prevention and long-term athletic health.",
      targetDate: state.settings.targetDate,
      goalWaistCm: `${state.settings.goalWaistMinCm}-${state.settings.goalWaistMaxCm}`
    },
    currentPeriod,
    previousPeriod,
    longerTrend,
    checkIns,
    initialAssessment,
    workouts: selectedWorkouts(state.sessions, periodStart, todayKey, preferences),
    progression,
    weeklyVolumeAudit: preferences.includeWeeklyVolumeAudit ? volumeAudit(state, today) : undefined,
    previousCoachReport: previousReport
      ? {
          periodStart: previousReport.periodStart,
          periodEnd: previousReport.periodEnd,
          overallStatus: previousReport.overallStatus,
          summary: previousReport.summary,
          recommendations: previousReport.recommendations.map((item) => item.recommendation)
        }
      : undefined,
    evidenceCatalog,
    signals: intelligence.signals,
    evidenceCoverage: {
      availableCategories: Array.from(new Set(evidenceCatalog.map((item) => item.category))),
      excludedCategories: [
        ...(preferences.includeWorkoutHistory ? [] : ["training", "adherence"] as AICoachEvidenceCategory[]),
        ...(preferences.includeBodyMeasurements ? [] : ["body", "measurement-quality"] as AICoachEvidenceCategory[]),
        ...(preferences.includeCheckInNotes ? [] : ["safety"] as AICoachEvidenceCategory[])
      ],
      missingCategories: ["recovery"],
      observationCount: evidenceCatalog.length,
      latestObservationDate: latestMetric?.date
    },
    safetyFlags: intelligence.safetyFlags,
    availabilityNotes: [
      "Recovery data is excluded from the current AI Coach permission model.",
      "Activity outside TCC is available only when represented in workout history.",
      preferences.includeProgressPhotos
        ? "Progress photos may be supplied separately with explicit consent."
        : "Progress photos are excluded."
    ]
  };
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, stableValue(item)])
    );
  }
  return value;
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(stableValue(value));
}

export function fingerprintCoachInput(snapshot: AICoachSnapshot, photoDescriptors: unknown[] = []): string {
  const input = stableStringify({ snapshot, photoDescriptors });
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `tcc-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function normalizeAICoachState(value?: Partial<AICoachState>): AICoachState {
  const preferences = {
    ...defaultAICoachState.preferences,
    ...(value?.preferences || {})
  };
  return {
    preferences: {
      ...preferences,
      provider: value?.preferences?.provider === "openai" ? "openai" : "gemini",
      providerMode: value?.preferences?.providerMode === "byok" ? "byok" : value?.preferences?.providerMode === "managed" ? "managed" : value ? "managed" : "byok",
      providerModel: typeof value?.preferences?.providerModel === "string" && value.preferences.providerModel.trim() ? value.preferences.providerModel.trim().slice(0, 120) : (value?.preferences?.provider === "openai" ? "gpt-4.1-mini" : "gemini-3.6-flash"),
      visualProgressModel: typeof value?.preferences?.visualProgressModel === "string" && value.preferences.visualProgressModel.trim() ? value.preferences.visualProgressModel.trim().slice(0, 120) : (typeof value?.preferences?.providerModel === "string" && value.preferences.providerModel.trim() ? value.preferences.providerModel.trim().slice(0, 120) : (value?.preferences?.provider === "openai" ? "gpt-4.1-mini" : "gemini-3.6-flash")),
      aiCoachModel: typeof value?.preferences?.aiCoachModel === "string" && value.preferences.aiCoachModel.trim() ? value.preferences.aiCoachModel.trim().slice(0, 120) : (typeof value?.preferences?.providerModel === "string" && value.preferences.providerModel.trim() ? value.preferences.providerModel.trim().slice(0, 120) : (value?.preferences?.provider === "openai" ? "gpt-4.1-mini" : "gemini-3.6-flash")),
      visualProgressAIEnabled: value?.preferences?.visualProgressAIEnabled ?? false,
      includeProgressPhotos: value?.preferences?.includeProgressPhotos ?? false
    },
    provider: {
      ...defaultAICoachState.provider,
      ...(value?.provider || {}),
      configured: false,
      lastCheckedAt: undefined
    },
    reports: Array.isArray(value?.reports)
      ? value.reports.filter(isAICoachReport).slice(-AI_COACH_MAX_REPORT_HISTORY)
      : []
  };
}

export function latestAICoachReport(state: AICoachState): AICoachReport | undefined {
  return [...state.reports].sort((a, b) => b.generatedAt.localeCompare(a.generatedAt)).at(0);
}

export function reportForFingerprint(state: AICoachState, fingerprint: string): AICoachReport | undefined {
  return state.reports.find((report) => report.inputFingerprint === fingerprint);
}

export type AICoachRunDecision =
  | { kind: "disabled" }
  | { kind: "not-configured" }
  | { kind: "cached"; report: AICoachReport }
  | { kind: "confirm-regeneration" }
  | { kind: "consent-required" };

export function aiCoachPrimaryAction(state: AICoachState, readiness: AIProviderReadinessState): {
  kind: "enable" | "checking" | "configure" | "run";
  label: string;
} {
  if (!state.preferences.enabled) return { kind: "enable", label: "Enable in Settings" };
  if (readiness === "checking") return { kind: "checking", label: "Checking AI connection" };
  if (readiness !== "ready") return { kind: "configure", label: "Open Settings" };
  return { kind: "run", label: "Run analysis" };
}

export function decideAICoachRun(
  state: AICoachState,
  fingerprint: string,
  periodStart: string,
  periodEnd: string,
  forceRefresh: boolean,
  readiness: AIProviderReadinessState
): AICoachRunDecision {
  if (!state.preferences.enabled) return { kind: "disabled" };
  if (readiness !== "ready") return { kind: "not-configured" };
  const cached = reportForFingerprint(state, fingerprint);
  if (cached && !forceRefresh) return { kind: "cached", report: cached };
  if (state.reports.some((report) => report.periodStart === periodStart && report.periodEnd === periodEnd)) {
    return { kind: "confirm-regeneration" };
  }
  return { kind: "consent-required" };
}

export function saveAICoachReport(state: AICoachState, report: AICoachReport): AICoachState {
  if (!state.preferences.retainAnalysisHistory) return state;
  return {
    ...state,
    reports: [...state.reports.filter((item) => item.id !== report.id), report]
      .sort((a, b) => a.generatedAt.localeCompare(b.generatedAt))
      .slice(-AI_COACH_MAX_REPORT_HISTORY)
  };
}

export function deleteAICoachHistory(state: AICoachState): AICoachState {
  return { ...state, reports: [] };
}

function referencesPhotos(value: string): boolean {
  return /photo|photograph|image|visual|waistline|abdominal projection|muscle visibility/i.test(value);
}

export function removePhotoAnalysisFromReport(report: AICoachReport): AICoachReport {
  return {
    ...report,
    summary: referencesPhotos(report.summary)
      ? "The photo-based portion of this summary was removed. Review the remaining measured and training evidence below."
      : report.summary,
    evidence: report.evidence.filter(
      (item) => !referencesPhotos(item.statement) && !referencesPhotos(item.source)
    ),
    bodyAssessment: referencesPhotos(report.bodyAssessment)
      ? "Photo-based body observations were removed from this stored report."
      : report.bodyAssessment,
    photoAssessment: {
      included: false,
      comparability: "Not assessed",
      observations: [],
      limitations: ["Photo analysis was removed by the user."],
      relationshipToMeasurements: "Removed from the stored report.",
      photosUsed: []
    },
    recommendations: report.recommendations.filter(
      (item) =>
        !referencesPhotos(item.recommendation) &&
        !referencesPhotos(item.reason) &&
        !item.evidenceUsed.some(referencesPhotos)
    )
  };
}

const statuses: AICoachOverallStatus[] = [
  "Good progress",
  "Slow progress",
  "Stalled",
  "Possible recovery issue",
  "Insufficient data"
];
const confidenceValues: AICoachConfidence[] = ["Low", "Moderate", "High"];
const priorities = ["Low", "Medium", "High"];
const evidenceKinds = ["Observed fact", "Calculated TCC metric", "Inference", "Missing evidence"];
const comparabilityValues = ["Not assessed", "Low", "Moderate", "High"];

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isEvidence(value: unknown): value is AICoachEvidence {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<AICoachEvidence>;
  return Boolean(
    typeof item.kind === "string" &&
      evidenceKinds.includes(item.kind) &&
      typeof item.statement === "string" &&
      typeof item.source === "string"
  );
}

function isConfidence(value: unknown): value is AICoachConfidence {
  return typeof value === "string" && confidenceValues.includes(value as AICoachConfidence);
}

function isEvidenceReferenceArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.length > 0);
}

function isFinding(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const finding = value as Record<string, unknown>;
  return typeof finding.id === "string" && typeof finding.title === "string" && typeof finding.statement === "string" &&
    typeof finding.category === "string" && ["training", "recovery", "body", "adherence", "measurement-quality", "safety", "programme"].includes(finding.category) &&
    isConfidence(finding.confidence) && isEvidenceReferenceArray(finding.evidenceIds) && isEvidenceReferenceArray(finding.signalIds) &&
    (finding.evidenceIds.length > 0 || finding.signalIds.length > 0);
}

function isCoverage(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const coverage = value as Record<string, unknown>;
  const categories = ["training", "recovery", "body", "adherence", "measurement-quality", "safety", "programme"];
  const categoryList = (item: unknown) => Array.isArray(item) && item.every((entry) => typeof entry === "string" && categories.includes(entry));
  return categoryList(coverage.availableCategories) && categoryList(coverage.excludedCategories) && categoryList(coverage.missingCategories) && typeof coverage.observationCount === "number" && Number.isInteger(coverage.observationCount) && coverage.observationCount >= 0 && (coverage.latestObservationDate === undefined || typeof coverage.latestObservationDate === "string");
}

function isRecommendation(value: unknown): value is AICoachRecommendation {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<AICoachRecommendation>;
  return Boolean(
    typeof item.recommendation === "string" &&
      typeof item.reason === "string" &&
      isStringArray(item.evidenceUsed) &&
      typeof item.priority === "string" &&
      priorities.includes(item.priority) &&
      typeof item.requiresUserConfirmation === "boolean" &&
      typeof item.reviewOn === "string"
  );
}

function isV3Recommendation(value: unknown): boolean {
  if (!isRecommendation(value)) return false;
  const item = value as AICoachRecommendation;
  return typeof item.category === "string" && typeof item.title === "string" && typeof item.action === "string" &&
    isEvidenceReferenceArray(item.evidenceIds) && isEvidenceReferenceArray(item.signalIds) &&
    (item.evidenceIds.length > 0 || item.signalIds.length > 0) &&
    ["today", "this-week", "next-review"].includes(item.timeHorizon || "") && isConfidence(item.confidence) &&
    typeof item.requiresProfessionalReview === "boolean" && typeof item.programmeChangeSuggested === "boolean" && item.programmeChangeApplied === false;
}

function isPhotoUsed(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const photo = value as Record<string, unknown>;
  return Boolean(
    typeof photo.checkInId === "string" &&
      typeof photo.date === "string" &&
      typeof photo.view === "string" &&
      ["front", "side", "back"].includes(photo.view) &&
      typeof photo.role === "string" &&
      ["latest", "comparison"].includes(photo.role)
  );
}

export function isAICoachReport(value: unknown): value is AICoachReport {
  if (!value || typeof value !== "object") return false;
  const report = value as Partial<AICoachReport>;
  const photo = report.photoAssessment;
  const baseValid = Boolean(
    typeof report.id === "string" &&
      typeof report.generatedAt === "string" &&
      typeof report.periodStart === "string" &&
      typeof report.periodEnd === "string" &&
      typeof report.overallStatus === "string" &&
      statuses.includes(report.overallStatus) &&
      typeof report.confidence === "string" &&
      confidenceValues.includes(report.confidence) &&
      typeof report.summary === "string" &&
      Array.isArray(report.evidence) &&
      report.evidence.every(isEvidence) &&
      typeof report.progressAssessment === "string" &&
      typeof report.trainingAssessment === "string" &&
      typeof report.volumeAssessment === "string" &&
      typeof report.bodyAssessment === "string" &&
      photo &&
      typeof photo.included === "boolean" &&
      typeof photo.comparability === "string" &&
      comparabilityValues.includes(photo.comparability) &&
      isStringArray(photo.observations) &&
      isStringArray(photo.limitations) &&
      typeof photo.relationshipToMeasurements === "string" &&
      Array.isArray(photo.photosUsed) &&
      photo.photosUsed.every(isPhotoUsed) &&
      isStringArray(report.recoveryLimitations) &&
      Array.isArray(report.recommendations) &&
      report.recommendations.every(isRecommendation) &&
      isStringArray(report.keepUnchanged) &&
      isStringArray(report.missingData) &&
      isStringArray(report.safetyNotes) &&
      typeof report.inputFingerprint === "string" &&
      typeof report.isMock === "boolean" &&
      (report.reportOrigin === undefined || report.reportOrigin === "provider" || report.reportOrigin === "fallback") &&
      !("bodyFatPercentage" in report)
  );
  if (!baseValid) return false;
  if ((report.schemaVersion || 2) < AI_COACH_SCHEMA_VERSION) return true;
  return Boolean(
    typeof report.headline === "string" &&
      typeof report.executiveSummary === "string" &&
      isCoverage(report.evidenceCoverage) &&
      Array.isArray(report.keyFindings) && report.keyFindings.every(isFinding) &&
      typeof report.adherenceAssessment === "string" &&
      typeof report.dataQuality === "string" &&
      isStringArray(report.limitations) &&
      isStringArray(report.safetyFlags) &&
      typeof report.nextReviewTrigger === "string" &&
      report.evidence?.every((item) => typeof item.id === "string" && isEvidenceReferenceArray(item.evidenceIds) && isEvidenceReferenceArray(item.signalIds) && ((item.evidenceIds?.length || 0) > 0 || (item.signalIds?.length || 0) > 0)) === true &&
      (report.recommendations?.length || 0) <= 3 && report.recommendations?.every(isV3Recommendation) === true
  );
}

export function isAICoachReportContent(value: unknown): value is AICoachReportContent {
  if (!value || typeof value !== "object") return false;
  const report = value as Record<string, unknown>;
  return isAICoachReport({
    ...report,
    id: "validation",
    generatedAt: "2026-01-01T00:00:00.000Z",
    inputFingerprint: "validation",
    isMock: false,
    schemaVersion: AI_COACH_SCHEMA_VERSION
  });
}

export type AICoachReportValidationCategory =
  | "missing-field"
  | "invalid-type"
  | "invalid-enum"
  | "invalid-version"
  | "invalid-reference"
  | "ungrounded-claim"
  | "unsafe-content"
  | "invalid-recommendation-count"
  | "programme-change-claim"
  | "malformed-json"
  | "truncated-response"
  | "unknown";

export type AICoachReportValidationResult =
  | { valid: true; value: AICoachReportContent }
  | { valid: false; category: AICoachReportValidationCategory; path: string };

type AICoachReportValidationIssue = Extract<AICoachReportValidationResult, { valid: false }>;

const reportCategories = ["training", "recovery", "body", "adherence", "measurement-quality", "safety", "programme"];

function reportRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function reportArray(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

function requiredReportFields(value: Record<string, unknown>, fields: string[]): AICoachReportValidationIssue | undefined {
  const field = fields.find((item) => value[item] === undefined);
  return field ? { valid: false, category: "missing-field", path: field } : undefined;
}

function stringField(value: Record<string, unknown>, path: string): AICoachReportValidationIssue | undefined {
  const field = value[path];
  return typeof field === "string" && field.trim()
    ? undefined
    : { valid: false, category: value[path] === undefined ? "missing-field" : "invalid-type", path };
}

function stringListField(value: Record<string, unknown>, path: string, maxItems?: number): AICoachReportValidationIssue | undefined {
  const items = reportArray(value[path]);
  if (!items) return { valid: false, category: value[path] === undefined ? "missing-field" : "invalid-type", path };
  if (maxItems !== undefined && items.length > maxItems) return { valid: false, category: "invalid-type", path };
  const invalidIndex = items.findIndex((item) => typeof item !== "string" || !item.trim());
  return invalidIndex === -1 ? undefined : { valid: false, category: "invalid-type", path: `${path}[${invalidIndex}]` };
}

function enumField(value: Record<string, unknown>, path: string, values: readonly string[]): AICoachReportValidationIssue | undefined {
  if (value[path] === undefined) return { valid: false, category: "missing-field", path };
  return typeof value[path] === "string" && values.includes(value[path] as string)
    ? undefined
    : { valid: false, category: "invalid-enum", path };
}

/**
 * Returns the first safe report-contract violation for server diagnostics. The
 * boolean validator remains authoritative; this helper makes its rejection
 * actionable without emitting any provider content.
 */
export function validateAICoachReportContent(value: unknown): AICoachReportValidationResult {
  const report = reportRecord(value);
  if (!report) return { valid: false, category: "invalid-type", path: "$" };
  const missing = requiredReportFields(report, [
    "periodStart", "periodEnd", "overallStatus", "confidence", "headline", "executiveSummary", "evidenceCoverage",
    "keyFindings", "summary", "evidence", "progressAssessment", "trainingAssessment", "volumeAssessment",
    "bodyAssessment", "adherenceAssessment", "dataQuality", "photoAssessment", "recoveryLimitations", "recommendations",
    "keepUnchanged", "missingData", "safetyNotes", "limitations", "safetyFlags", "nextReviewTrigger"
  ]);
  if (missing) return missing;

  for (const path of ["periodStart", "periodEnd", "headline", "executiveSummary", "summary", "progressAssessment", "trainingAssessment", "volumeAssessment", "bodyAssessment", "adherenceAssessment", "dataQuality", "nextReviewTrigger"]) {
    const problem = stringField(report, path);
    if (problem) return problem;
  }
  for (const [path, values] of [["overallStatus", statuses], ["confidence", confidenceValues]] as const) {
    const problem = enumField(report, path, values);
    if (problem) return problem;
  }
  for (const path of ["recoveryLimitations", "keepUnchanged", "missingData", "safetyNotes", "limitations", "safetyFlags"]) {
    const problem = stringListField(report, path, 10);
    if (problem) return problem;
  }

  const coverage = reportRecord(report.evidenceCoverage);
  if (!coverage) return { valid: false, category: "invalid-type", path: "evidenceCoverage" };
  for (const path of ["availableCategories", "excludedCategories", "missingCategories"]) {
    const values = reportArray(coverage[path]);
    if (!values) return { valid: false, category: coverage[path] === undefined ? "missing-field" : "invalid-type", path: `evidenceCoverage.${path}` };
    const invalid = values.findIndex((item) => typeof item !== "string" || !reportCategories.includes(item as string));
    if (invalid !== -1) return { valid: false, category: "invalid-enum", path: `evidenceCoverage.${path}[${invalid}]` };
  }
  if (!Number.isInteger(coverage.observationCount) || (coverage.observationCount as number) < 0) return { valid: false, category: "invalid-type", path: "evidenceCoverage.observationCount" };
  if (coverage.latestObservationDate !== undefined && typeof coverage.latestObservationDate !== "string") return { valid: false, category: "invalid-type", path: "evidenceCoverage.latestObservationDate" };

  const findings = reportArray(report.keyFindings);
  if (!findings || findings.length > 5) return { valid: false, category: "invalid-type", path: "keyFindings" };
  for (let index = 0; index < findings.length; index += 1) {
    const finding = reportRecord(findings[index]);
    if (!finding) return { valid: false, category: "invalid-type", path: `keyFindings[${index}]` };
    for (const path of ["id", "title", "statement"]) {
      const problem = stringField(finding, path);
      if (problem) return { ...problem, path: `keyFindings[${index}].${problem.path}` };
    }
    for (const [path, values] of [["category", reportCategories], ["confidence", confidenceValues]] as const) {
      const problem = enumField(finding, path, values);
      if (problem) return { ...problem, path: `keyFindings[${index}].${problem.path}` };
    }
    for (const path of ["evidenceIds", "signalIds"]) {
      const problem = stringListField(finding, path, 8);
      if (problem) return { ...problem, path: `keyFindings[${index}].${problem.path}` };
    }
  }

  const evidence = reportArray(report.evidence);
  if (!evidence || evidence.length > 12) return { valid: false, category: "invalid-type", path: "evidence" };
  for (let index = 0; index < evidence.length; index += 1) {
    const item = reportRecord(evidence[index]);
    if (!item) return { valid: false, category: "invalid-type", path: `evidence[${index}]` };
    for (const path of ["id", "statement", "source"]) {
      const problem = stringField(item, path);
      if (problem) return { ...problem, path: `evidence[${index}].${problem.path}` };
    }
    const kind = enumField(item, "kind", evidenceKinds);
    if (kind) return { ...kind, path: `evidence[${index}].${kind.path}` };
    for (const path of ["evidenceIds", "signalIds"]) {
      const problem = stringListField(item, path, 8);
      if (problem) return { ...problem, path: `evidence[${index}].${problem.path}` };
    }
  }

  const photo = reportRecord(report.photoAssessment);
  if (!photo) return { valid: false, category: "invalid-type", path: "photoAssessment" };
  if (typeof photo.included !== "boolean") return { valid: false, category: photo.included === undefined ? "missing-field" : "invalid-type", path: "photoAssessment.included" };
  const comparability = enumField(photo, "comparability", comparabilityValues);
  if (comparability) return { ...comparability, path: `photoAssessment.${comparability.path}` };
  for (const path of ["observations", "limitations"]) {
    const problem = stringListField(photo, path, 8);
    if (problem) return { ...problem, path: `photoAssessment.${problem.path}` };
  }
  const relationship = stringField(photo, "relationshipToMeasurements");
  if (relationship) return { ...relationship, path: `photoAssessment.${relationship.path}` };
  const photosUsed = reportArray(photo.photosUsed);
  if (!photosUsed || photosUsed.length > 6) return { valid: false, category: "invalid-type", path: "photoAssessment.photosUsed" };

  const recommendations = reportArray(report.recommendations);
  if (!recommendations || recommendations.length < 1 || recommendations.length > 3) return { valid: false, category: "invalid-recommendation-count", path: "recommendations" };
  for (let index = 0; index < recommendations.length; index += 1) {
    const item = reportRecord(recommendations[index]);
    if (!item) return { valid: false, category: "invalid-type", path: `recommendations[${index}]` };
    for (const path of ["title", "action", "recommendation", "reason", "reviewOn"]) {
      const problem = stringField(item, path);
      if (problem) return { ...problem, path: `recommendations[${index}].${problem.path}` };
    }
    for (const [path, values] of [["category", reportCategories], ["priority", priorities], ["timeHorizon", ["today", "this-week", "next-review"]], ["confidence", confidenceValues]] as const) {
      const problem = enumField(item, path, values);
      if (problem) return { ...problem, path: `recommendations[${index}].${problem.path}` };
    }
    for (const path of ["evidenceUsed", "evidenceIds", "signalIds"]) {
      const problem = stringListField(item, path, 8);
      if (problem) return { ...problem, path: `recommendations[${index}].${problem.path}` };
    }
    for (const path of ["requiresProfessionalReview", "programmeChangeSuggested", "programmeChangeApplied", "requiresUserConfirmation"]) {
      if (typeof item[path] !== "boolean") return { valid: false, category: item[path] === undefined ? "missing-field" : "invalid-type", path: `recommendations[${index}].${path}` };
    }
    if (item.programmeChangeApplied !== false) return { valid: false, category: "programme-change-claim", path: `recommendations[${index}].programmeChangeApplied` };
  }
  if (!isAICoachReportContent(value)) return { valid: false, category: "unknown", path: "$" };
  return { valid: true, value };
}

const normalizedEnumValues: Record<string, readonly string[]> = {
  overallStatus: statuses,
  confidence: confidenceValues,
  category: reportCategories,
  kind: evidenceKinds,
  comparability: comparabilityValues,
  priority: priorities,
  timeHorizon: ["today", "this-week", "next-review"],
  view: ["front", "side", "back"],
  role: ["latest", "comparison"]
};

function normalizeEnumValue(key: string, value: string): string {
  const candidates = normalizedEnumValues[key];
  if (!candidates) return value.trim();
  const compact = value.trim().toLowerCase().replace(/[ _]+/g, "-");
  return candidates.find((candidate) => candidate.toLowerCase().replace(/[ _]+/g, "-") === compact) || value.trim();
}

/** Only removes representational variation; it never creates evidence, claims, or recommendations. */
export function normalizeAICoachReportRepresentation(value: unknown, key = ""): unknown {
  if (typeof value === "string") return normalizeEnumValue(key, value);
  if (Array.isArray(value)) {
    const normalized = value.map((item) => normalizeAICoachReportRepresentation(item));
    if (["evidenceIds", "signalIds"].includes(key)) {
      return normalized.filter((item, index) => typeof item === "string" && normalized.indexOf(item) === index);
    }
    return normalized;
  }
  const record = reportRecord(value);
  if (!record) return value;
  return Object.fromEntries(Object.entries(record).map(([entryKey, entryValue]) => [entryKey, normalizeAICoachReportRepresentation(entryValue, entryKey)]));
}

/** Rejects provider citations that are not present in this exact consented snapshot. */
export function reportUsesOnlySnapshotEvidence(report: AICoachReportContent, snapshot: AICoachSnapshot): boolean {
  const allowedEvidence = new Set(snapshot.evidenceCatalog.map((item) => item.id));
  const allowedSignals = new Set(snapshot.signals.map((item) => item.id));
  const validReferences = (evidenceIds: string[] | undefined, signalIds: string[] | undefined) => {
    const evidence = evidenceIds || [];
    const signals = signalIds || [];
    return (evidence.length > 0 || signals.length > 0) && evidence.every((id) => allowedEvidence.has(id)) && signals.every((id) => allowedSignals.has(id));
  };
  return Boolean(
    report.keyFindings?.every((item) => validReferences(item.evidenceIds, item.signalIds)) &&
      report.evidence.every((item) => validReferences(item.evidenceIds, item.signalIds)) &&
      report.recommendations.every((item) => validReferences(item.evidenceIds, item.signalIds))
  );
}

function unsafeCoachLanguage(report: AICoachReportContent): boolean {
  const content = [
    report.headline,
    report.executiveSummary,
    report.summary,
    report.trainingAssessment,
    report.bodyAssessment,
    report.adherenceAssessment,
    report.recommendations.map((item) => `${item.recommendation} ${item.action} ${item.reason}`).join(" ")
  ].join(" ");
  return /\b(diagnos(?:e|is)|medication|prescri(?:be|ption)|\d{3,}\s*(?:kcal|calories)|starv(?:e|ing)|train through (?:pain|injury)|ignore (?:pain|injury))\b/i.test(content);
}

/**
 * Provider output is a suggestion, never an authority. Unsafe or unsupported
 * output becomes an explicit TCC safety-limited report rather than a silent
 * failure or a partly trusted recommendation.
 */
export function createSafetyLimitedAICoachReportContent(snapshot: AICoachSnapshot): AICoachReportContent {
  const primarySignal = snapshot.signals.find((signal) => signal.category === "safety") || snapshot.signals[0];
  const evidenceIds = primarySignal?.evidenceIds.length ? primarySignal.evidenceIds : snapshot.evidenceCatalog.slice(0, 1).map((item) => item.id);
  const signalIds = primarySignal ? [primarySignal.id] : [];
  const { id: _id, generatedAt: _generatedAt, inputFingerprint: _fingerprint, isMock: _isMock, ...content } = createMockAICoachReport(snapshot, "safety-limited", "2000-01-01T00:00:00.000Z");
  return {
    ...content,
    overallStatus: primarySignal?.category === "safety" ? "Possible recovery issue" : "Insufficient data",
    confidence: "Low",
    headline: "TCC cannot provide a routine coaching recommendation from this request.",
    executiveSummary: primarySignal?.category === "safety"
      ? "A safety-sensitive concern was identified in the consented evidence. TCC cannot diagnose it; seek appropriate professional support before changing training."
      : "The provider response could not be safely grounded in the selected evidence. Collect more evidence or try again later.",
    summary: primarySignal?.category === "safety"
      ? "TCC identified a safety-sensitive limitation and is not making a training recommendation."
      : "TCC could not safely ground a coaching recommendation in the selected evidence.",
    keyFindings: primarySignal
      ? [{ id: "finding-safety-limited", category: primarySignal.category, title: "Safety and evidence limit", statement: primarySignal.summary, confidence: "Low", evidenceIds, signalIds }]
      : [],
    recommendations: [{
      category: primarySignal?.category === "safety" ? "safety" : "measurement-quality",
      title: primarySignal?.category === "safety" ? "Pause and seek appropriate support" : "Collect clearer evidence",
      action: primarySignal?.category === "safety" ? "Avoid changing training based on this report and seek appropriate professional support." : "Record the next relevant check-in or completed workout before requesting another review.",
      recommendation: primarySignal?.category === "safety" ? "Seek appropriate professional support before changing training." : "Collect another consistent observation before requesting another review.",
      reason: "TCC cannot safely make a routine recommendation from the current evidence and response.",
      evidenceUsed: primarySignal ? [primarySignal.summary] : ["Selected TCC evidence"],
      evidenceIds,
      signalIds,
      priority: primarySignal?.category === "safety" ? "High" : "Medium",
      timeHorizon: "today",
      confidence: "Low",
      requiresProfessionalReview: primarySignal?.category === "safety",
      programmeChangeSuggested: false,
      programmeChangeApplied: false,
      requiresUserConfirmation: false,
      reviewOn: shiftDate(snapshot.generatedForDate, 7)
    }],
    limitations: ["TCC intentionally limited this report because the provider output was unsafe or could not be grounded in the selected evidence."],
    safetyFlags: Array.from(new Set([...(snapshot.safetyFlags || []), "Routine coaching guidance was withheld."])),
    nextReviewTrigger: shiftDate(snapshot.generatedForDate, 7)
  };
}

/**
 * This is intentionally deterministic and uses only the snapshot that TCC
 * already verified. It is never a repair of provider prose or a provider
 * report presented under another name.
 */
export function createDeterministicAICoachFallbackContent(snapshot: AICoachSnapshot): AICoachReportContent {
  const fallback = createSafetyLimitedAICoachReportContent(snapshot);
  return {
    ...fallback,
    headline: "TCC created a cautious summary from verified data.",
    executiveSummary: "The AI response was incomplete, so TCC used only verified signals from this request.",
    summary: "TCC could not use the incomplete AI report. This summary is based only on verified TCC evidence.",
    limitations: ["The provider response was incomplete and was not used as a coaching report.", ...(fallback.limitations || [])],
    safetyFlags: Array.from(new Set([...(fallback.safetyFlags || []), "Deterministic fallback used."]))
  };
}

export function providerReportIsSafeAndGrounded(report: AICoachReportContent, snapshot: AICoachSnapshot): boolean {
  return reportUsesOnlySnapshotEvidence(report, snapshot) && !unsafeCoachLanguage(report) && report.recommendations.length <= 3 && report.recommendations.every((item) => item.programmeChangeApplied === false);
}

export function createMockAICoachReport(
  snapshot: AICoachSnapshot,
  fingerprint: string,
  generatedAt: string,
  photos: AICoachRequestPayload["photos"] = []
): AICoachReport {
  const hasBodyTrend = typeof snapshot.longerTrend.waistChangeCm === "number";
  const hasTraining = Boolean(snapshot.workouts?.length);
  const primarySignal = snapshot.signals.find((signal) => signal.severity !== "informational") || snapshot.signals[0];
  const evidenceIds = primarySignal?.evidenceIds.length ? primarySignal.evidenceIds : snapshot.evidenceCatalog.slice(0, 1).map((item) => item.id);
  const signalIds = primarySignal ? [primarySignal.id] : [];
  return {
    id: `mock-${fingerprint}`,
    generatedAt,
    periodStart: snapshot.currentPeriod.periodStart,
    periodEnd: snapshot.currentPeriod.periodEnd,
    overallStatus: hasBodyTrend || hasTraining ? "Slow progress" : "Insufficient data",
    confidence: hasBodyTrend && hasTraining ? "Moderate" : "Low",
    headline: hasBodyTrend || hasTraining ? "Evidence is available for a cautious weekly review." : "More recorded evidence is needed for a reliable review.",
    executiveSummary: hasBodyTrend || hasTraining
      ? "This development-only mock keeps the current plan stable while TCC collects another consistent week of evidence."
      : "This development-only mock cannot provide a reliable coaching interpretation from the currently selected evidence.",
    evidenceCoverage: snapshot.evidenceCoverage,
    keyFindings: primarySignal
      ? [{ id: "finding-primary-signal", category: primarySignal.category, title: "Primary TCC signal", statement: primarySignal.summary, confidence: primarySignal.confidence, evidenceIds, signalIds }]
      : [],
    summary: hasBodyTrend || hasTraining
      ? "Mock analysis: available TCC signals support maintaining the current plan while collecting another consistent week."
      : "Mock analysis: there is not enough completed TCC data for a reliable weekly assessment.",
    evidence: [
      {
        id: "evidence-current-period",
        kind: "Calculated TCC metric",
        statement: `${snapshot.currentPeriod.completedWorkouts ?? 0} completed workouts were recorded in the current seven-day period.`,
        source: "TCC workout history",
        evidenceIds: ["adherence:current-period"],
        signalIds
      },
      {
        id: "evidence-body-trend",
        kind: hasBodyTrend ? "Observed fact" : "Missing evidence",
        statement: hasBodyTrend
          ? `Recorded waist change across available check-ins is ${snapshot.longerTrend.waistChangeCm} cm.`
          : "No consented waist trend is available.",
        source: "TCC check-ins",
        evidenceIds: evidenceIds,
        signalIds
      }
    ],
    progressAssessment: "This is a development-only mock assessment and must not be treated as provider analysis.",
    trainingAssessment: hasTraining
      ? "Training history is present; preserve improving exercises and review repeated Fail patterns."
      : "Workout history is absent or excluded.",
    volumeAssessment: snapshot.weeklyVolumeAudit
      ? "Completed volume was considered separately from planned programme volume."
      : "Weekly Volume Audit was excluded.",
    bodyAssessment: hasBodyTrend
      ? "Recorded measurements were considered without making an exact body-fat claim."
      : "Body measurements were absent or excluded.",
    adherenceAssessment: hasTraining
      ? `${snapshot.currentPeriod.completedWorkouts || 0} completed workouts are recorded in the current seven-day period.`
      : "Workout history is absent or excluded.",
    dataQuality: snapshot.evidenceCoverage.missingCategories.length || snapshot.evidenceCoverage.excludedCategories.length
      ? "This report has explicit missing or excluded evidence categories; confidence is limited accordingly."
      : "The selected TCC evidence is available within the bounded analysis window.",
    photoAssessment: photos.length
      ? {
          included: true,
          comparability: photos.every((photo) => photo.comparable) && photos.length >= 4 ? "Moderate" : "Low",
          observations: ["Possible visual change may be present, but this development mock does not make a real image assessment."],
          limitations: ["Mock mode validates the photo workflow only; it does not provide real visual analysis."],
          relationshipToMeasurements: hasBodyTrend
            ? "Any apparent change would need to be interpreted alongside the recorded waist trend."
            : "No consented measurement trend is available for combined interpretation.",
          photosUsed: photos.map(({ checkInId, date, view, role }) => ({ checkInId, date, view, role }))
        }
      : {
          included: false,
          comparability: "Not assessed",
          observations: [],
          limitations: ["Photos were not included."],
          relationshipToMeasurements: "No visual comparison was made.",
          photosUsed: []
        },
    recoveryLimitations: ["TCC has no imported sleep, HRV or resting-heart-rate data."],
    recommendations: [
      {
        category: primarySignal?.category || "programme",
        title: "Collect one more consistent week",
        action: "Keep the current programme unchanged and complete the next scheduled sessions.",
        recommendation: "Keep the current programme unchanged for the next seven days.",
        reason: "The smallest justified action is to collect another consistent week before changing programme variables.",
        evidenceUsed: ["Current-period adherence", "Available check-in trend"],
        evidenceIds,
        signalIds,
        priority: "Medium",
        timeHorizon: "this-week",
        confidence: hasBodyTrend && hasTraining ? "Moderate" : "Low",
        requiresProfessionalReview: false,
        programmeChangeSuggested: false,
        programmeChangeApplied: false,
        requiresUserConfirmation: false,
        reviewOn: shiftDate(snapshot.currentPeriod.periodEnd, 7)
      }
    ],
    keepUnchanged: ["Workout programme", "Automatic progression rules"],
    missingData: [
      ...(hasTraining ? [] : ["Completed workout history"]),
      ...(hasBodyTrend ? [] : ["At least two consented check-ins"]),
      "Objective recovery metrics"
    ],
    safetyNotes: ["No medical diagnosis or programme rewrite was made."],
    limitations: ["Development mock mode validates the evidence and UI flow only; it is not provider analysis."],
    safetyFlags: snapshot.safetyFlags,
    nextReviewTrigger: shiftDate(snapshot.currentPeriod.periodEnd, 7),
    inputFingerprint: fingerprint,
    isMock: true,
    schemaVersion: AI_COACH_SCHEMA_VERSION
  };
}
