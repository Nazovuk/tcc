import { attemptedWorkingWeight, completedWorkingWeight, localWeekBounds, volumeAudit } from "@/lib/training";
import { checkInsAsLegacyMetrics, bodyCheckIns } from "@/lib/body-checkins";
import { unifiedWeightTimeline } from "@/lib/body-timeline";
import {
  AICoachConfidence,
  AICoachEvidence,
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

export const AI_COACH_SCHEMA_VERSION = 2;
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
  const previousReport = [...state.aiCoach.reports]
    .filter((report) => report.periodEnd < periodStart)
    .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))
    .at(0);

  return {
    schemaVersion: AI_COACH_SCHEMA_VERSION,
    generatedForDate: todayKey,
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
    currentPeriod: preferences.includeWorkoutHistory
      ? periodSummary(state.sessions, periodStart, todayKey)
      : { periodStart, periodEnd: todayKey },
    previousPeriod: preferences.includeWorkoutHistory
      ? periodSummary(state.sessions, previousStart, previousEnd)
      : { periodStart: previousStart, periodEnd: previousEnd },
    longerTrend: {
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
    },
    checkIns: selectedMetrics(canonicalMetrics, preferences),
    initialAssessment: preferences.includeBodyMeasurements && baselineObservation && state.initialAssessment
      ? { measurementDate: baselineObservation.date, weightKg: baselineObservation.weightKg, waistCm: state.initialAssessment.waistCm, ...(typeof state.initialAssessment.bodyFatPct === "number" ? { bodyFatPct: state.initialAssessment.bodyFatPct } : {}) }
      : undefined,
    workouts: selectedWorkouts(state.sessions, periodStart, todayKey, preferences),
    progression: selectedProgression(state, preferences),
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
    availabilityNotes: [
      "TCC has no Google Health connection in this version.",
      "No sleep, HRV, resting heart rate or imported step data is available.",
      "Football or other activity is available only when manually represented in workout history.",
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

export function aiCoachPrimaryAction(state: AICoachState): {
  kind: "enable" | "configure" | "run";
  label: string;
} {
  if (!state.preferences.enabled) return { kind: "enable", label: "Enable in Settings" };
  if (!state.provider.configured) return { kind: "configure", label: "Open Settings" };
  return { kind: "run", label: "Run analysis" };
}

export function decideAICoachRun(
  state: AICoachState,
  fingerprint: string,
  periodStart: string,
  periodEnd: string
): AICoachRunDecision {
  if (!state.preferences.enabled) return { kind: "disabled" };
  if (!state.provider.configured) return { kind: "not-configured" };
  const cached = reportForFingerprint(state, fingerprint);
  if (cached) return { kind: "cached", report: cached };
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
  return Boolean(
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
      !("bodyFatPercentage" in report)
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
    isMock: false
  });
}

export function createMockAICoachReport(
  snapshot: AICoachSnapshot,
  fingerprint: string,
  generatedAt: string,
  photos: AICoachRequestPayload["photos"] = []
): AICoachReport {
  const hasBodyTrend = typeof snapshot.longerTrend.waistChangeCm === "number";
  const hasTraining = Boolean(snapshot.workouts?.length);
  return {
    id: `mock-${fingerprint}`,
    generatedAt,
    periodStart: snapshot.currentPeriod.periodStart,
    periodEnd: snapshot.currentPeriod.periodEnd,
    overallStatus: hasBodyTrend || hasTraining ? "Slow progress" : "Insufficient data",
    confidence: hasBodyTrend && hasTraining ? "Moderate" : "Low",
    summary: hasBodyTrend || hasTraining
      ? "Mock analysis: available TCC signals support maintaining the current plan while collecting another consistent week."
      : "Mock analysis: there is not enough completed TCC data for a reliable weekly assessment.",
    evidence: [
      {
        kind: "Calculated TCC metric",
        statement: `${snapshot.currentPeriod.completedWorkouts ?? 0} completed workouts were recorded in the current seven-day period.`,
        source: "TCC workout history"
      },
      {
        kind: hasBodyTrend ? "Observed fact" : "Missing evidence",
        statement: hasBodyTrend
          ? `Recorded waist change across available check-ins is ${snapshot.longerTrend.waistChangeCm} cm.`
          : "No consented waist trend is available.",
        source: "TCC check-ins"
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
        recommendation: "Keep the current programme unchanged for the next seven days.",
        reason: "The smallest justified action is to collect another consistent week before changing programme variables.",
        evidenceUsed: ["Current-period adherence", "Available check-in trend"],
        priority: "Medium",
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
    inputFingerprint: fingerprint,
    isMock: true
  };
}
