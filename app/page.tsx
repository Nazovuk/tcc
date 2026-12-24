"use client";

import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  DatabaseBackup,
  Download,
  Dumbbell,
  Flame,
  HeartPulse,
  Info,
  LineChart,
  Minus,
  Pencil,
  Plus,
  RefreshCcw,
  Settings,
  ShieldCheck,
  Trash2,
  UserRound,
  Undo2,
  X
} from "lucide-react";
import dynamic from "next/dynamic";
import { ChangeEvent, type FormEvent, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AICoachTodayCard } from "@/components/ai-coach";
import { AICoachReportHydrator } from "@/components/ai-coach-report-hydrator";
import { TodayHealthSummary } from "@/components/today-health-summary";
import { CloudSyncController } from "@/components/cloud-sync-controller";
import { useAppStatePersistence } from "@/components/app-state-persistence-controller";
import { appStateStorageKeys, type WorkoutCursor } from "@/lib/app-state-persistence";
import { GoogleHealthAutoSync } from "@/components/google-health-auto-sync";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { WorkoutRescheduleDialog } from "@/components/workout-reschedule-dialog";
import { TccAccessGate } from "@/components/tcc-access-gate";
import { TccBadge, TccPageHeader } from "@/components/tcc-ui";
import { effectiveUnitPreferences, writeUnitPreferences } from "@/lib/unit-preferences";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { clearCloudMutations } from "@/lib/cloud-sync";
import { persistenceDurabilityEvent, publishPersistenceDurability, requestCriticalStateQueue, type PersistenceDurabilityState } from "@/lib/persistence-durability";
import { defaultMetrics, defaultSettings, workoutTemplates } from "@/data/seed";
import { buildAICoachSnapshot, defaultAICoachState, fingerprintCoachInput, normalizeAICoachState, todayAICoachProjection } from "@/lib/ai-coach";
import { AI_COACH_PROMPT_ID, AI_COACH_PROMPT_VERSION } from "@/lib/ai/prompts/ai-coach";
import { providerReadinessLabel, resolveAIProviderReadiness, type ProviderStatus } from "@/lib/ai-provider-readiness";
import { initialAssessmentNeedsDateConfirmation } from "@/lib/body-weight";
import { hasEstablishedTrainingHistory } from "@/lib/initial-assessment";
import { bodyCheckIns, checkInsAsLegacyMetrics, normalizeBodyCheckIns, removeBodyCheckIn } from "@/lib/body-checkins";
import {
  localDateKey,
  addLocalDays,
  parseLocalDate,
  resultNeedsConfirmation,
  templateForDate,
  viewingDateMode,
} from "@/lib/date-context";
import { ExerciseMedia, getExerciseMedia } from "@/lib/exercise-media";
import { backupReminderDue, recordBackupExport, recordMeaningfulChange, snoozeBackupReminder } from "@/lib/backup-reminders";
import { PrescriptionCalibration } from "@/components/prescription-calibration";
import { calibrateProgrammeExercise } from "@/lib/prescription-calibration";
import { exerciseLoadLabel } from "@/lib/exercise-prescription";
import { backupExportFilename, canonicalBackupExport } from "@/lib/backup-restore";
import { createClientId } from "@/lib/client-id";
import { reconcileAllProgrammeProgression } from "@/lib/history-continuity";
import { activeProgramme, activeProgrammeTemplates, allProgrammeTemplates, programmeTrainingMode } from "@/lib/programme";
import { programmeHubData } from "@/lib/programme-hub";
import { lastHistoricalPerformance, lastWorkoutContext, whyTargetText } from "@/lib/workout-context";
import { startScreenWakeLock } from "@/lib/screen-wake-lock";
import { formatRestCountdown, formatRestDuration, isRestTimerComplete, normalizeRestDuration, remainingRestSeconds, type RestTimerState } from "@/lib/rest-timer";
import { deriveWorkoutRecap } from "@/lib/workout-recap";
import { evaluateWorkoutIntegrity, latestVisibleWorkoutIntegrityIssue, type WorkoutIntegrityFinding } from "@/lib/workout-integrity";
import { migratePackage2State } from "@/lib/state-migration";
import { getManualOverrideLoad } from "@/lib/equipment-intelligence";
import { cancelWorkoutReschedule, effectiveWeekSummary, effectiveWorkoutConsistency, nextEffectiveWorkout, resolveEffectiveWorkoutForDate, upsertWorkoutReschedule } from "@/lib/workout-reschedule";
import { transformationSummary } from "@/lib/transformation-summary";
import {
  AppState,
  BodyMetric,
  BodyMeasurement,
  BodyGoal,
  Exercise,
  ExerciseProgressionState,
  PhotoComparabilityMark,
  PhotoConsistency,
  ProgressPhotoView,
  ResultStatus,
  TrainingMode,
  WorkoutSession,
  WorkoutTemplate
} from "@/lib/types";
import {
  applyProgressionResult,
  attemptedWorkingWeight,
  completedWorkingWeight,
  createResult,
  coachReview,
  currentWeekNumber,
  daysUntil,
  effectiveTargetWeight,
  estimateCalories,
  exportCsv,
  initialProgressionState,
  isAutomaticDeloadActive,
  isWeightProgressionEligible,
  normalizeProgressionState,
  navyBodyFatEstimate,
  nextIncompleteExerciseIndex,
  plateauDetected,
  programDeloadReason,
  progressionUndoDelta,
  restoreProgressionFromUndoDelta,
  progressionStatusText,
  startAutomaticDeload,
  strengthRetentionWarnings,
  volumeAudit,
  workingVolumeKg,
  weeksUntil
} from "@/lib/training";
import { plannedWorkoutEnergy } from "@/lib/workout-energy-preview";

const tabs = [
  { id: "today", label: "Today", icon: Dumbbell },
  { id: "calendar", label: "Plan", icon: CalendarDays },
  { id: "dashboard", label: "Progress", icon: LineChart },
  { id: "metrics", label: "Body", icon: HeartPulse },
  { id: "settings", label: "Settings", icon: Settings }
] as const;

type TabId = (typeof tabs)[number]["id"];
type ProgrammeManagementView = "plan" | "library" | "create" | "edit";

function FeatureLoading() {
  return <div role="status" aria-live="polite" aria-busy="true" className="tcc-card text-sm text-white/60">Loading section…</div>;
}

const AccountSettingsPanel = dynamic(() => import("@/components/account-settings").then((module) => module.AccountSettingsPanel), { loading: FeatureLoading, ssr: false });
const AICoachProgressPanel = dynamic(() => import("@/components/ai-coach").then((module) => module.AICoachProgressPanel), { loading: FeatureLoading, ssr: false });
const AICoachSettingsPanel = dynamic(() => import("@/components/ai-coach").then((module) => module.AICoachSettingsPanel), { loading: FeatureLoading, ssr: false });
const BackupRestorePanel = dynamic(() => import("@/components/backup-restore-panel").then((module) => module.BackupRestorePanel), { loading: FeatureLoading, ssr: false });
const BaselineAssessmentSummary = dynamic(() => import("@/components/baseline-assessment-summary").then((module) => module.BaselineAssessmentSummary), { loading: FeatureLoading, ssr: false });
const BodyWeightProgress = dynamic(() => import("@/components/body-weight-progress").then((module) => module.BodyWeightProgress), { loading: FeatureLoading, ssr: false });
const EquipmentProfilesList = dynamic(() => import("@/components/equipment-profiles-list").then((module) => module.EquipmentProfilesList), { loading: FeatureLoading, ssr: false });
const ExternalCoachExportPanel = dynamic(() => import("@/components/external-coach-export").then((module) => module.ExternalCoachExportPanel), { loading: FeatureLoading, ssr: false });
const InitialAssessmentEditor = dynamic(() => import("@/components/initial-assessment-editor").then((module) => module.InitialAssessmentEditor), { loading: FeatureLoading, ssr: false });
const MeasurementEntryEditor = dynamic(() => import("@/components/measurement-entry-editor").then((module) => module.MeasurementEntryEditor), { loading: FeatureLoading, ssr: false });
const MeasurementHistory = dynamic(() => import("@/components/measurement-history").then((module) => module.MeasurementHistory), { loading: FeatureLoading, ssr: false });
const ProfileEditor = dynamic(() => import("@/components/profile-editor").then((module) => module.ProfileEditor), { loading: FeatureLoading, ssr: false });
const ProgrammeHub = dynamic(() => import("@/components/programme-hub").then((module) => module.ProgrammeHub), { loading: FeatureLoading, ssr: false });
const ProgrammeLibrary = dynamic(() => import("@/components/programme-library").then((module) => module.ProgrammeLibrary), { loading: FeatureLoading, ssr: false });
const ProgrammeSetupForm = dynamic(() => import("@/components/programme-library").then((module) => module.ProgrammeSetupForm), { loading: FeatureLoading, ssr: false });
const StrengthProgressDashboard = dynamic(() => import("@/components/strength-progress-dashboard").then((module) => module.StrengthProgressDashboard), { loading: FeatureLoading, ssr: false });
const UnitsEditor = dynamic(() => import("@/components/units-editor").then((module) => module.UnitsEditor), { loading: FeatureLoading, ssr: false });
const VisualProgressPanel = dynamic(() => import("@/components/visual-progress-panel").then((module) => module.VisualProgressPanel), { loading: FeatureLoading, ssr: false });
const VisualProgressManagementSummary = dynamic(() => import("@/components/visual-progress-panel").then((module) => module.VisualProgressManagementSummary), { loading: FeatureLoading, ssr: false });
type MetricDraft = {
  id?: string;
  date: string;
  weightKg: string;
  waistCm: string;
  neckCm: string;
  chestCm: string;
  thighCm: string;
  notes: string;
  photoFront: string;
  photoSide: string;
  photoBack: string;
  photoComparability: PhotoComparabilityMark;
  lightingConsistency: PhotoConsistency;
  postureConsistency: PhotoConsistency;
};
type CheckInNotice = { date: string; kind: "saved" | "updated" | "merged" | "unchanged" | "deleted"; mergedCount?: number };

const defaultReadiness: WorkoutSession["readiness"] = {
  sleep: "average",
  energy: "normal",
  jointPain: false
};

const emptyState: AppState = {
  schemaVersion: 7,
  programmes: [],
  workoutReschedules: [],
  sessions: [],
  metrics: [],
  bodyMeasurements: normalizeBodyCheckIns([], defaultMetrics),
  bodyGoal: undefined,
  settings: defaultSettings,
  exerciseNotes: {},
  deloadDates: [],
  progression: {},
  aiCoach: defaultAICoachState,
  backup: {},
  doneSuccessCount: 0
};

function subscribeToLocalDate() {
  return () => undefined;
}

function serverRenderDate() {
  if (typeof document === "undefined") return localDateKey();
  const value = document.documentElement.dataset.tccInitialDate;
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : localDateKey();
}

export default function Home() {
  return <TccAccessGate><TccApplication /></TccAccessGate>;
}

function TccApplication() {
  const [state, setState] = useState<AppState>(emptyState);
  const latestStateRef = useRef(state);
  const [cloudIsolated, setCloudIsolated] = useState(false);
  const [persistenceDurability, setPersistenceDurability] = useState<PersistenceDurabilityState>("saved");
  const [criticalWorkoutMutationPending, setCriticalWorkoutMutationPending] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>("today");
  const [programmeView, setProgrammeView] = useState<ProgrammeManagementView>("plan");
  const [programmeEntryId, setProgrammeEntryId] = useState<string>();
  const [programmeNotice, setProgrammeNotice] = useState<string>();
  const [initialAssessmentDialogOpen, setInitialAssessmentDialogOpen] = useState(false);
  const [aiProviderRequest, setAiProviderRequest] = useState<number>();
  const [activeIndex, setActiveIndex] = useState(0);
  const [restTimer, setRestTimer] = useState<RestTimerState | null>(null);
  const [restTimerNow, setRestTimerNow] = useState(() => Date.now());
  const [mediaExercise, setMediaExercise] = useState<Exercise | null>(null);
  const [rescheduleRequest, setRescheduleRequest] = useState<{ sourceDate: string; template: WorkoutTemplate }>();
  const initialDate = useSyncExternalStore(subscribeToLocalDate, localDateKey, serverRenderDate);
  const [todayIso, setTodayIso] = useState(initialDate);
  const [viewedDateIso, setViewedDateIso] = useState(initialDate);
  const [pendingResult, setPendingResult] = useState<ResultStatus | null>(null);
  const [workoutResultNotice, setWorkoutResultNotice] = useState<{ exerciseName: string; status: ResultStatus; advanced: boolean }>();
  const [resultCommitInFlight, setResultCommitInFlight] = useState(false);
  const resultInFlightRef = useRef(false);
  const resultNoticeTimeoutRef = useRef<number>();
  latestStateRef.current = state;
  const [lastRecordedContext, setLastRecordedContext] = useState<{
    date: string;
    templateId: string;
    exerciseId: string;
  }>();
  const [metricDraft, setMetricDraft] = useState<MetricDraft>({
    date: latestSundayIso(parseLocalDate(initialDate)),
    weightKg: "88",
    waistCm: "94",
    neckCm: "40",
    chestCm: "",
    thighCm: "",
    notes: "",
    photoFront: "",
    photoSide: "",
    photoBack: "",
    photoComparability: "unknown",
    lightingConsistency: "unknown",
    postureConsistency: "unknown"
  });
  const [checkInNotice, setCheckInNotice] = useState<CheckInNotice>();
  const [backupReminderOpen, setBackupReminderOpen] = useState(false);
  const initialDateRef = useRef(initialDate);
  const hydratePersistedState = useCallback((next: AppState) => {
    setState(next);
    setBackupReminderOpen(backupReminderDue(next));
  }, []);
  const restoreWorkoutCursor = useCallback((cursor: WorkoutCursor) => {
    setActiveIndex(cursor.activeIndex);
  }, []);
  const {
    hasHydratedLocalState,
    replacePersistedState,
    persistWorkoutResultState,
    saveWorkoutCursor,
    clearPersistedState
  } = useAppStatePersistence({
    state,
    cloudIsolated,
    today: todayIso,
    normaliseState: normalizeState,
    onHydrate: hydratePersistedState,
    onRestoreWorkoutCursor: restoreWorkoutCursor
  });

  useEffect(() => () => {
    if (resultNoticeTimeoutRef.current) window.clearTimeout(resultNoticeTimeoutRef.current);
  }, []);

  useEffect(() => {
    const refreshCriticalWorkoutPending = () => {
      try {
        setCriticalWorkoutMutationPending(Boolean(window.localStorage.getItem(appStateStorageKeys.pendingWorkoutResult)));
      } catch {
        setCriticalWorkoutMutationPending(true);
      }
    };
    const onDurability = (event: Event) => {
      const next = (event as CustomEvent<{ state?: PersistenceDurabilityState }>).detail?.state;
      if (next === "committing" || next === "saved" || next === "queued" || next === "degraded") setPersistenceDurability(next);
      refreshCriticalWorkoutPending();
    };
    refreshCriticalWorkoutPending();
    window.addEventListener(persistenceDurabilityEvent, onDurability);
    return () => window.removeEventListener(persistenceDurabilityEvent, onDurability);
  }, []);

  useEffect(() => {
    const previousDate = initialDateRef.current;
    if (previousDate === initialDate) return;
    initialDateRef.current = initialDate;
    setTodayIso(initialDate);
    setViewedDateIso((current) => current === previousDate ? initialDate : current);
    setMetricDraft((current) => current.date === latestSundayIso(parseLocalDate(previousDate))
      ? { ...current, date: latestSundayIso(parseLocalDate(initialDate)) }
      : current);
  }, [initialDate]);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isolateCloudAccount = useCallback(() => {
    setCloudIsolated(true);
    setState(emptyState);
  }, []);

  const today = useMemo(() => parseLocalDate(todayIso), [todayIso]);
  const viewedDate = useMemo(() => parseLocalDate(viewedDateIso), [viewedDateIso]);
  const viewedMode = viewingDateMode(viewedDateIso, today);
  const activeTemplates = activeProgrammeTemplates(state);
  const weekStrip = useMemo(() => programmeHubData(state, todayIso, viewedDateIso).week, [state, todayIso, viewedDateIso]);
  const activeTrainingMode = programmeTrainingMode(activeProgramme(state));
  const viewedOccurrence = resolveEffectiveWorkoutForDate(state, viewedDateIso);
  const viewedTemplate = viewedOccurrence.kind === "authored" || viewedOccurrence.kind === "moved-in" || viewedOccurrence.kind === "moved-away" ? viewedOccurrence.template : undefined;
  const viewedSession = state.sessions.find(
    (session) => session.date === viewedDateIso && session.templateId === viewedTemplate?.id
  );
  const activeExercise = viewedTemplate?.exercises[activeIndex];
  const activeProgress = activeExercise ? state.progression[activeExercise.id] : undefined;
  const completedIds = new Set(viewedSession?.results.map((result) => result.exerciseId) || []);
  const isViewedDeloaded = isAutomaticDeloadActive(activeProgress, viewedDateIso);
  const canonicalCheckIns = bodyCheckIns(state);
  const displayMetrics = checkInsAsLegacyMetrics(canonicalCheckIns);
  const lastAction = viewedSession?.results.at(-1);
  const canUndoLastAction = Boolean(
    lastAction &&
      (viewedMode === "today" ||
        (lastRecordedContext?.date === viewedDateIso &&
          lastRecordedContext.templateId === viewedTemplate?.id &&
          lastRecordedContext.exerciseId === lastAction.exerciseId))
  );
  const latestMetric = [...displayMetrics].sort((a, b) => b.date.localeCompare(a.date))[0];
  const startMetric = [...displayMetrics].sort((a, b) => a.date.localeCompare(b.date))[0];
  const consistency = effectiveWorkoutConsistency(state, today);
  const plateau = plateauDetected(displayMetrics, consistency);
  const coachSnapshot = useMemo(() => buildAICoachSnapshot(state, state.aiCoach.preferences, today), [state, today]);
  const coachFingerprint = useMemo(() => fingerprintCoachInput(coachSnapshot, [{
    provider: state.aiCoach.preferences.provider || "gemini",
    model: state.aiCoach.preferences.aiCoachModel || state.aiCoach.preferences.providerModel || "gemini-3.6-flash",
    promptId: AI_COACH_PROMPT_ID,
    promptVersion: AI_COACH_PROMPT_VERSION,
    schemaVersion: 4
  }]), [coachSnapshot, state.aiCoach.preferences.aiCoachModel, state.aiCoach.preferences.provider, state.aiCoach.preferences.providerModel]);
  const coachProjection = useMemo(
    () => todayAICoachProjection(state.aiCoach, coachFingerprint),
    [coachFingerprint, state.aiCoach]
  );
  const workoutIntegrityFindings = useMemo(() => evaluateWorkoutIntegrity(state, todayIso), [state, todayIso]);
  const workoutIntegrityIssue = useMemo(() => latestVisibleWorkoutIntegrityIssue(
    workoutIntegrityFindings,
    !hasHydratedLocalState || criticalWorkoutMutationPending || persistenceDurability !== "saved"
  ), [criticalWorkoutMutationPending, hasHydratedLocalState, persistenceDurability, workoutIntegrityFindings]);

  useEffect(() => {
    if (!restTimer) return;
    let interval: number | undefined;
    const tick = () => {
      const now = Date.now();
      setRestTimerNow(now);
      if (interval !== undefined && isRestTimerComplete(restTimer, now)) window.clearInterval(interval);
    };
    interval = window.setInterval(tick, 500);
    const onVisibilityChange = () => tick();
    document.addEventListener("visibilitychange", onVisibilityChange);
    tick();
    return () => {
      if (interval !== undefined) window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [restTimer?.durationSeconds, restTimer?.exerciseId, restTimer?.startedAt]);

  useEffect(() => {
    if (!restTimer) return;
    if (!activeExercise) {
      setRestTimer(null);
      return;
    }
    const timerStillBelongsToWorkout = activeTab === "today"
      && viewedMode === "today"
      && viewedOccurrence.kind !== "moved-away"
      && Boolean(viewedTemplate)
      && restTimer.exerciseId === activeExercise.id
      && !viewedSession?.completed;
    if (!timerStillBelongsToWorkout) setRestTimer(null);
  }, [activeExercise, activeTab, restTimer?.exerciseId, viewedMode, viewedOccurrence.kind, viewedSession?.completed, viewedTemplate]);

  useEffect(() => {
    const shouldKeepAwake = activeTab === "today" && viewedMode === "today" && Boolean(viewedTemplate) && viewedOccurrence.kind !== "moved-away" && !viewedSession?.completed && state.settings.keepScreenAwake !== false;
    if (!shouldKeepAwake || typeof navigator === "undefined") return;
    return startScreenWakeLock(navigator, document, true);
  }, [activeTab, state.settings.keepScreenAwake, viewedMode, viewedSession?.completed, viewedOccurrence.kind, viewedTemplate]);

  function updateSetting<K extends keyof AppState["settings"]>(key: K, value: AppState["settings"][K]) {
    setState((current) => ({
      ...current,
      settings: { ...current.settings, [key]: value },
      backup: recordMeaningfulChange(current.backup, new Date().toISOString())
    }));
  }

  function adjustManualTarget(direction: "increase" | "decrease") {
    if (!activeExercise || activeTrainingMode !== "manual" || !isWeightProgressionEligible(activeExercise)) return;
    setState((current) => {
      const programme = activeProgramme(current);
      if (programmeTrainingMode(programme) !== "manual") return current;
      const exercise = activeProgrammeTemplates(current).flatMap((template) => template.exercises).find((item) => item.id === activeExercise.id) || activeExercise;
      const currentProgress = normalizeProgressionState(exercise, current.progression[exercise.id]);
      const nextTarget = getManualOverrideLoad(currentProgress.currentTargetWeightKg, exercise, direction, currentProgress.availableLoadsKg);
      if (nextTarget === currentProgress.currentTargetWeightKg) return current;
      const nextProgression = {
        ...current.progression,
        [exercise.id]: { ...currentProgress, currentTargetWeightKg: nextTarget, newlyIncreased: false, nextSessionPlan: "repeat" as const }
      };
      return {
        ...current,
        progression: nextProgression,
        backup: recordMeaningfulChange(current.backup, new Date().toISOString())
      };
    });
  }

  async function recordResult(status: ResultStatus) {
    setRestTimer(null);
    if (!viewedTemplate || !activeExercise || resultInFlightRef.current) return;
    resultInFlightRef.current = true;
    setResultCommitInFlight(true);
    publishPersistenceDurability("committing");
    const normalizedStatus: ResultStatus = status === "done" ? "done" : "failed";
    const current = latestStateRef.current;
    const history = current.sessions.flatMap((session) => session.results);
    const existing = current.sessions.find(
      (session) => session.date === viewedDateIso && session.templateId === viewedTemplate.id
    );
    if (existing?.results.some((result) => result.exerciseId === activeExercise.id)) {
      resultInFlightRef.current = false;
      setResultCommitInFlight(false);
      publishPersistenceDurability("saved");
      return;
    }
    const previousProgression = current.progression[activeExercise.id] || initialProgressionState(activeExercise);
    const trainingMode = programmeTrainingMode(activeProgramme(current));
    const progressionResult = applyProgressionResult({
      exercise: activeExercise,
      progress: previousProgression,
      status: normalizedStatus,
      today: viewedDateIso,
      history,
      trainingMode
    });
    const projectedHistory = [
      ...history,
      { exerciseId: activeExercise.id, status: normalizedStatus, completedAt: `${viewedDateIso}T12:00:00.000Z` }
    ];
    const nextProgression = { ...current.progression, [activeExercise.id]: progressionResult.progress };
    const nonLoadIds = new Set(activeProgrammeTemplates(current).flatMap((template) => template.exercises).filter((exercise) => exercise.loadKind || exercise.prescriptionKind === "duration").map((exercise) => exercise.id));
    const deloadReason = trainingMode === "progressive" ? programDeloadReason(projectedHistory.filter((result) => !nonLoadIds.has(result.exerciseId)), nextProgression, viewedDateIso) : undefined;
    const programDeload = Boolean(deloadReason);
    const finalProgression = programDeload
      ? applyProgramDeload(activeProgrammeTemplates(current), nextProgression, viewedDateIso)
      : nextProgression;
    const finalExerciseProgression = finalProgression[activeExercise.id] || progressionResult.progress;
    const nextWeightKg = finalExerciseProgression.currentTargetWeightKg;
    const progressionNote = programDeload && !activeExercise.loadKind && activeExercise.prescriptionKind !== "duration" ? `Automatic deload -> ${nextWeightKg} kg` : progressionResult.note;
    const attemptedWeightKg = previousProgression.currentTargetWeightKg;
    const completedWeightKg = normalizedStatus === "done" ? attemptedWeightKg : previousProgression.lastConfirmedLoadKg;
    const result = {
      ...createResult(
        activeExercise,
        normalizedStatus,
        current.settings.bodyweightKg,
        undefined,
        attemptedWeightKg,
        completedWeightKg,
        nextWeightKg,
        progressionNote,
        previousProgression,
        undefined,
        deloadReason || progressionResult.reason,
        progressionUndoDelta(current.progression, finalProgression)
      ),
      completedAt: `${viewedDateIso}T12:00:00.000Z`
    };
    const session: WorkoutSession = existing || {
      id: createClientId(),
      templateId: viewedTemplate.id,
      date: viewedDateIso,
      readiness: defaultReadiness,
      results: [],
      completed: false
    };
    const results = [...session.results.filter((item) => item.exerciseId !== activeExercise.id), result];
    const completed = results.length >= viewedTemplate.exercises.length;
    const nextState: AppState = {
      ...current,
      progression: finalProgression,
      doneSuccessCount: normalizedStatus === "done" ? (current.doneSuccessCount || 0) + 1 : current.doneSuccessCount,
      backup: recordMeaningfulChange(current.backup, new Date().toISOString()),
      sessions: [
        ...current.sessions.filter((item) => item.id !== session.id),
        { ...session, readiness: defaultReadiness, results, completed }
      ]
    };

    const queueDelivery = requestCriticalStateQueue(nextState);
    const durableLocal = persistWorkoutResultState(nextState);
    latestStateRef.current = nextState;
    setState(nextState);
    const durableQueue = durableLocal ? false : await queueDelivery;
    if (!durableLocal && !durableQueue) {
      publishPersistenceDurability("degraded", "This workout result is not safely saved. Keep this tab open and retry.");
      resultInFlightRef.current = false;
      setResultCommitInFlight(false);
      return;
    }
    if (durableQueue) publishPersistenceDurability("queued");
    const completedAfterResult = new Set(completedIds);
    completedAfterResult.add(activeExercise.id);
    const nextIndex = nextIncompleteExerciseIndex(viewedTemplate.exercises, completedAfterResult, activeIndex);
    if (nextIndex !== undefined) setActiveIndex(nextIndex);
    setWorkoutResultNotice({ exerciseName: activeExercise.name, status: normalizedStatus, advanced: nextIndex !== undefined });
    if (resultNoticeTimeoutRef.current) window.clearTimeout(resultNoticeTimeoutRef.current);
    resultNoticeTimeoutRef.current = window.setTimeout(() => setWorkoutResultNotice(undefined), 2400);
    window.setTimeout(() => { resultInFlightRef.current = false; setResultCommitInFlight(false); }, 250);
    setLastRecordedContext({
      date: viewedDateIso,
      templateId: viewedTemplate.id,
      exerciseId: activeExercise.id
    });
  }

  function requestResult(status: ResultStatus) {
    setRestTimer(null);
    if (resultNeedsConfirmation(viewedDateIso, today)) {
      setPendingResult(status);
      return;
    }
    void recordResult(status);
  }

  function undoLastAction() {
    setRestTimer(null);
    if (!viewedTemplate || !viewedSession?.results.length || !canUndoLastAction) return;
    const last = viewedSession.results.at(-1);
    if (!last) return;
    const restoredProgression = last.previousProgression || {
      consecutiveDoneCount: 0,
      consecutiveFailCount: 0,
      currentTargetWeightKg: last.targetWeightKg,
      lastConfirmedLoadKg: last.targetWeightKg,
      previousAttemptedLoadKg: undefined,
      requiredSuccesses: 0,
      loadIncrementKg: 0,
      progressionMode: "none",
      equipmentType: "selectorised-machine",
      minimumLoadKg: 0,
      outcomeHistory: [],
      newlyIncreased: false,
      nextSessionPlan: "repeat",
      tempoProgressionCount: 0
    };
    setState((current) => {
      const restoredMap = last.previousProgressionDelta
        ? restoreProgressionFromUndoDelta(current.progression, last.previousProgressionDelta)
        : last.previousProgressionSnapshot
        ? last.previousProgressionSnapshot
        : {
            ...current.progression,
            [last.exerciseId]: restoredProgression
          };
      return {
        ...current,
        progression: restoredMap,
        sessions: current.sessions.map((session) =>
          session.id === viewedSession.id
            ? { ...session, results: session.results.slice(0, -1), completed: false }
            : session
        )
      };
    });
    setLastRecordedContext(undefined);
    const index = viewedTemplate.exercises.findIndex((exercise) => exercise.id === last.exerciseId);
    if (index >= 0) setActiveIndex(index);
  }

  function addMetric() {
    const date = metricDraft.date || latestSundayIso();
    const sameDateMetrics = displayMetrics.filter((metric) => metric.date === date);
    const existing = displayMetrics.find((metric) => metric.id === metricDraft.id) || sameDateMetrics.at(-1);
    const existingCheckIn = canonicalCheckIns.find((checkIn) => checkIn.id === existing?.id);
    const photoFront = metricDraft.photoFront || existing?.photoFront;
    const photoSide = metricDraft.photoSide || existing?.photoSide;
    const photoBack = metricDraft.photoBack || existing?.photoBack;
    const photoMetadata = Object.fromEntries(
      Object.entries(existing?.photoMetadata || {}).map(([view, metadata]) => [
        view,
        metadata ? { ...metadata } : metadata
      ])
    ) as NonNullable<BodyMetric["photoMetadata"]>;
    ([
      ["front", photoFront],
      ["side", photoSide],
      ["back", photoBack]
    ] as Array<[ProgressPhotoView, string | undefined]>).forEach(([view, photo]) => {
      if (!photo) return;
      photoMetadata[view] = {
        viewType: view,
        captureDate: date,
        checkInId: existing?.id || "",
        userMarkedComparability: metricDraft.photoComparability,
        lightingConsistency: metricDraft.lightingConsistency,
        postureConsistency: metricDraft.postureConsistency
      };
    });
    const metricId = existing?.id || createClientId();
    bodySubmitDiagnostic("submit-entered", metricId, Boolean(metricDraft.id));
    Object.values(photoMetadata).forEach((metadata) => {
      if (metadata) metadata.checkInId = metricId;
    });
    const metric: BodyMetric = {
      id: metricId,
      date,
      updatedAt: new Date().toISOString(),
      cloudUpdatedAt: existing?.cloudUpdatedAt,
      weightKg: Number(metricDraft.weightKg),
      waistCm: Number(metricDraft.waistCm),
      neckCm: metricDraft.neckCm ? Number(metricDraft.neckCm) : undefined,
      chestCm: metricDraft.chestCm ? Number(metricDraft.chestCm) : undefined,
      thighCm: metricDraft.thighCm ? Number(metricDraft.thighCm) : undefined,
      notes: metricDraft.notes || undefined,
      photoFront,
      photoSide,
      photoBack,
      photoMetadata
    };
    const unchanged = existing && bodyMetricFingerprint(existing) === bodyMetricFingerprint(metric);
    const mergedCount = sameDateMetrics.length > 1 ? sameDateMetrics.length : 0;
    if (unchanged) {
      bodySubmitDiagnostic("unchanged", metricId, Boolean(metricDraft.id));
      setCheckInNotice({ date, kind: "unchanged" });
      return;
    }
    setState((current) => ({
      ...current,
      metrics: [],
      bodyMeasurements: [
        ...(current.bodyMeasurements || []).filter((item) => item.id !== metricId),
        {
          ...existingCheckIn,
          id: metricId,
          date,
          bodyWeightKg: metric.weightKg,
          waistCm: metric.waistCm,
          neckCm: metric.neckCm,
          chestCm: metric.chestCm,
          leftThighCm: metric.thighCm,
          notes: metric.notes,
          photoFront: metric.photoFront,
          photoSide: metric.photoSide,
          photoBack: metric.photoBack,
          photoMetadata: metric.photoMetadata,
          createdAt: existingCheckIn?.createdAt || new Date().toISOString(),
          updatedAt: metric.updatedAt,
          cloudUpdatedAt: metric.cloudUpdatedAt
        }
      ],
      backup: recordMeaningfulChange(current.backup, new Date().toISOString())
    }));
    setMetricDraft((draft) => ({ ...draft, id: metricId }));
    setCheckInNotice({ date, kind: mergedCount ? "merged" : existing ? "updated" : "saved", mergedCount });
    bodySubmitDiagnostic("local-update-complete", metricId, Boolean(metricDraft.id));
  }

  function deleteMetric(metric: BodyMetric) {
    const deletedAt = new Date().toISOString();
    setState((current) => ({
      ...current,
      metrics: [],
      bodyMeasurements: (current.bodyMeasurements || []).filter((item) => item.id !== metric.id),
      tombstones: [...(current.tombstones || []).filter((item) => item.clientEntityId !== metric.id), { id: createClientId(), entityType: "body_measurement", clientEntityId: metric.id, deletedAt }],
      backup: recordMeaningfulChange(current.backup, deletedAt)
    }));
    setCheckInNotice({ date: metric.date, kind: "deleted" });
  }

  function download(filename: string, text: string, type: string) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportBackup() {
    const exportedAt = new Date().toISOString();
    const backupState = { ...state, lastBackupAt: exportedAt, backup: recordBackupExport(state.backup, exportedAt) };
    download(backupExportFilename(), JSON.stringify(canonicalBackupExport(backupState, exportedAt), null, 2), "application/json");
    setState(backupState);
    setBackupReminderOpen(false);
  }

  function replaceRestoredBackup(next: AppState): boolean {
    if (!replacePersistedState(next)) return false;
    hydratePersistedState(next);
    return true;
  }

  const calories = viewedTemplate ? plannedWorkoutEnergy(viewedTemplate, state.settings.bodyweightKg) : null;

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "settings") setActiveTab("settings");
  }, []);

  useEffect(() => {
    if (!viewedTemplate || viewedOccurrence.kind === "moved-away" || viewedMode !== "today") return;
    const cursor: WorkoutCursor = {
      date: todayIso,
      templateId: viewedTemplate.id,
      activeIndex
    };
    saveWorkoutCursor(cursor);
  }, [activeIndex, saveWorkoutCursor, todayIso, viewedMode, viewedOccurrence.kind, viewedTemplate]);

  function selectViewedDate(date: string) {
    if (!date) return;
    setRestTimer(null);
    setViewedDateIso(date);
    setActiveIndex(0);
    setPendingResult(null);
    setLastRecordedContext(undefined);
  }

  function startRestTimer(exercise: Exercise) {
    const durationSeconds = normalizeRestDuration(exercise.restSeconds);
    if (!durationSeconds || activeTab !== "today" || viewedMode !== "today" || viewedOccurrence.kind === "moved-away" || viewedSession?.completed) return;
    const startedAt = Date.now();
    setRestTimer({ exerciseId: exercise.id, startedAt, durationSeconds });
    setRestTimerNow(startedAt);
  }

  return (
    <main className="app-shell w-full text-chalk">
      {hasHydratedLocalState ? <CloudSyncController state={state} onHydrate={hydratePersistedState} onAccountIsolation={isolateCloudAccount} /> : null}
      {hasHydratedLocalState ? <AICoachReportHydrator setState={setState} /> : null}
      <GoogleHealthAutoSync selectedDate={viewedDateIso} />
      {persistenceDurability === "degraded" ? <div role="status" className="mx-auto max-w-3xl px-4 pt-2 text-center text-xs text-ember">Not safely saved. Keep this tab open and retry.</div> : null}
      {persistenceDurability === "committing" ? <div role="status" className="mx-auto max-w-3xl px-4 pt-2 text-center text-xs text-white/60">Saving workout result…</div> : null}
      {persistenceDurability === "queued" ? <div role="status" className="mx-auto max-w-3xl px-4 pt-2 text-center text-xs text-white/60">Saving securely…</div> : null}
      <header className="app-header sticky z-20 border-b border-white/[0.07] bg-night/95 pb-2.5 pt-2.5 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("today")}
            aria-label="Go to Today"
            className="tcc-focus -my-1 -ml-1 flex min-h-11 min-w-0 items-center gap-1.5 rounded-md px-1 text-left transition-colors hover:bg-white/[0.04]"
          >
            <div role="img" className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-aqua/30 bg-aqua/10 text-aqua" aria-label={state.userProfile?.avatarDataUrl ? "Saved profile avatar" : "Profile avatar placeholder"}>
              {state.userProfile?.avatarDataUrl ? <img src={state.userProfile.avatarDataUrl} alt="" className="h-full w-full object-cover" /> : <UserRound size={17} aria-hidden="true" />}
            </div>
            <div className="min-w-0 leading-tight">
              <h1 className="text-base font-semibold tracking-[-0.02em] text-chalk">TCC</h1>
              <p className="whitespace-nowrap text-[10px] text-zinc-500">by Nazov Ventures</p>
            </div>
          </button>
          <div className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs">
            <span className="text-white/55">Days left</span>
            <span className="font-semibold text-white tabular-nums">{daysUntil(state.settings.targetDate, today)}</span>
          </div>
        </div>
        {viewedMode !== "today" && (
          <div className="mt-2 flex flex-col items-start gap-2 text-xs sm:flex-row sm:items-center sm:justify-between">
            <span className="text-aqua">
              {viewedMode === "future" ? "Previewing future session" : "Reviewing past session"} ·{" "}
              {formatProgrammeDate(viewedDate)}
            </span>
            <button
              type="button"
              onClick={() => selectViewedDate(todayIso)}
              className="h-9 shrink-0 rounded-md bg-white/[0.08] px-3 font-bold text-white"
            >
              Return to today
            </button>
          </div>
        )}
      </header>

      {activeTab === "today" && (
        <section className="today-performance tcc-reading-width space-y-4 pt-4 pb-40">
          {activeProgramme(state) ? <TodayWeekStrip days={weekStrip} selectedDate={viewedDateIso} onSelectDate={selectViewedDate} onShiftWeek={(amount) => selectViewedDate(addLocalDays(viewedDateIso, amount))} /> : null}
          {workoutIntegrityIssue ? <WorkoutIntegrityWarning finding={workoutIntegrityIssue} onReview={() => selectViewedDate(workoutIntegrityIssue.date)} /> : null}
          <div className="today-workspace">
          <div className="today-execution">
          {viewedOccurrence.kind === "moved-away" ? (
            <MovedAwayCard sourceDate={viewedOccurrence.sourceDate} targetDate={viewedOccurrence.targetDate} template={viewedOccurrence.template} />
          ) : !viewedTemplate ? (
            <RestDayCard
              date={viewedDateIso}
              state={state}
              metrics={displayMetrics}
              viewingMode={viewedMode}
            />
          ) : (
            <>
              <WorkoutHeader
                template={viewedTemplate}
                calories={calories}
                showCalories={state.settings.showCalories}
                completed={viewedSession?.completed || false}
                date={viewedDate}
                viewingMode={viewedMode}
                movedFrom={viewedOccurrence.kind === "moved-in" ? viewedOccurrence.sourceDate : undefined}
              />
              <div className="today-exercise-tools">
                <ProgressPills template={viewedTemplate} completedIds={completedIds} activeIndex={activeIndex} setActiveIndex={(index) => { setRestTimer(null); setActiveIndex(index); }} />
                <button
                  onClick={undoLastAction}
                  disabled={!canUndoLastAction}
                  className="today-undo flex h-12 items-center justify-center gap-2 rounded-lg bg-white/[0.08] text-sm font-bold text-white disabled:opacity-35"
                >
                  <Undo2 size={17} />
                  Undo Last
                </button>
              </div>
              {workoutResultNotice && (
                <p role="status" className="rounded-lg border border-aqua/30 bg-[#18181c] p-3 text-sm font-medium text-zinc-100">
                  {workoutResultNotice.exerciseName}: {workoutResultNotice.status === "done" ? "Done" : "Fail"} logged.{workoutResultNotice.advanced ? " Moving to the next exercise." : " Workout complete."}
                </p>
              )}
              {activeExercise ? (
                <ExerciseCard
                  exercise={activeExercise}
                  progress={activeProgress}
                  sessions={state.sessions}
                  completed={completedIds.has(activeExercise.id)}
                  result={viewedSession?.results.find((result) => result.exerciseId === activeExercise.id)}
                  deloadApplied={isViewedDeloaded}
                  viewedDate={viewedDateIso}
                  trainingMode={activeTrainingMode}
                  onOpenMedia={() => setMediaExercise(activeExercise)}
                  onCalibrate={(value) => { const now = new Date().toISOString(); if (calibrateProgrammeExercise(state, activeExercise!.id, value, now) === state) return false; setState((current) => calibrateProgrammeExercise(current, activeExercise!.id, value, now)); return true; }}
                  onAdjustTarget={adjustManualTarget}
                  onResult={requestResult}
                  resultCommitInFlight={resultCommitInFlight}
                  restTimer={restTimer?.exerciseId === activeExercise.id ? restTimer : null}
                  restTimerNow={restTimerNow}
                  restTimerEnabled={viewedMode === "today" && !viewedSession?.completed}
                  onStartRest={() => startRestTimer(activeExercise)}
                  onEndRest={() => setRestTimer(null)}
                  showDoneHelp={!state.doneHelpDismissed && (state.doneSuccessCount || 0) < 3}
                  onDismissDoneHelp={() => setState((current) => ({ ...current, doneHelpDismissed: true }))}
                  unit={state.userProfile?.preferredWeightUnit || "kg"}
                />
              ) : null}
              {viewedSession?.completed && <WorkoutSummary template={viewedTemplate} session={viewedSession} unit={state.userProfile?.preferredWeightUnit || "kg"} trainingMode={activeTrainingMode} />}
            </>
          )}
          </div>
          <aside className="today-context" aria-label="Daily context">
            <TodayHealthSummary state={state} date={viewedDateIso} isFuture={viewedMode === "future"} />
            <AICoachTodayCard
              report={coachProjection.kind === "current" ? coachProjection.report : undefined}
              showRefreshStatus={coachProjection.kind === "stale"}
              onOpen={() => setActiveTab("dashboard")}
            />
          </aside>
          </div>
        </section>
      )}

      {activeTab === "calendar" && programmeView === "plan" && <ProgrammeHub state={state} today={todayIso} onManageProgrammes={() => setProgrammeView("library")} onMoveWorkout={(day) => { if (day.template) setRescheduleRequest({ sourceDate: day.date, template: day.template }); }} onRestoreMove={(rescheduleId) => setState((current) => ({ ...cancelWorkoutReschedule(current, rescheduleId), backup: recordMeaningfulChange(current.backup, new Date().toISOString()) }))} />}
      {activeTab === "calendar" && programmeView === "library" && <ProgrammeLibrary state={state} today={todayIso} notice={programmeNotice} onBack={() => setProgrammeView("plan")} onCreate={() => { setProgrammeNotice(undefined); setProgrammeView("create"); }} onEdit={(programmeId) => { setProgrammeNotice(undefined); setProgrammeEntryId(programmeId); setProgrammeView("edit"); }} onStateChange={setState} />}
      {activeTab === "calendar" && programmeView === "create" && <ProgrammeSetupForm state={state} mode="create" onBack={() => setProgrammeView("library")} onSaved={(nextState) => { setState(nextState); setProgrammeNotice("Programme created."); setProgrammeView("library"); }} />}
      {activeTab === "calendar" && programmeView === "edit" && <ProgrammeSetupForm state={state} mode="edit" programme={state.programmes.find((programme) => programme.id === programmeEntryId)} onBack={() => setProgrammeView("library")} onSaved={(nextState) => { setState(nextState); setProgrammeNotice("Programme saved."); setProgrammeView("library"); }} />}
      {activeTab === "dashboard" && <StrengthProgressDashboard state={state} setState={setState} today={todayIso} onOpenProgrammes={() => { setActiveTab("calendar"); setProgrammeView("library"); }} onOpenSettings={() => setActiveTab("settings")} onOpenBody={() => setActiveTab("metrics")} onSetVisualBaseline={(checkInId) => setState((current) => ({ ...current, visualProgress: { baselineCheckInId: checkInId }, backup: recordMeaningfulChange(current.backup, new Date().toISOString()) }))} />}
      {activeTab === "metrics" && (
        <MetricsScreen
          state={state}
          metricDraft={metricDraft}
          setMetricDraft={setMetricDraft}
          addMetric={addMetric}
          checkInNotice={checkInNotice}
          deleteMetric={deleteMetric}
          onOpenInitialAssessment={() => setInitialAssessmentDialogOpen(true)}
          onSaveBodyMeasurement={(measurement) => setState((current) => ({ ...current, bodyMeasurements: [...(Array.isArray(current.bodyMeasurements) ? current.bodyMeasurements : []).filter((item) => item.id !== measurement.id), measurement], metrics: [] }))}
          onDeleteBodyMeasurement={(measurement) => setState((current) => {
            const deletedAt = new Date().toISOString();
            return { ...removeBodyCheckIn(current, measurement.id, deletedAt, createClientId()), backup: recordMeaningfulChange(current.backup, deletedAt) };
          })}
          onSetPhotoGuidance={(dismissed) => setState((current) => ({ ...current, settings: { ...current.settings, photoGuidanceDismissed: dismissed } }))}
          onSetVisualBaseline={(checkInId) => setState((current) => ({ ...current, visualProgress: { baselineCheckInId: checkInId }, backup: recordMeaningfulChange(current.backup, new Date().toISOString()) }))}
          onConfigureProvider={() => { setActiveTab("settings"); setAiProviderRequest(Date.now()); }}
          onSaveGoal={(bodyGoal) => setState((current) => ({ ...current, bodyGoal, backup: recordMeaningfulChange(current.backup, new Date().toISOString()) }))}
        />
      )}
      {activeTab === "settings" && (
        <SettingsScreen
          state={state}
          updateSetting={updateSetting}
          download={download}
          exportBackup={exportBackup}
          normalizeBackup={normalizeState}
          replaceBackup={replaceRestoredBackup}
          clearPersistedState={clearPersistedState}
          setState={setState}
          openProviderRequest={aiProviderRequest}
        />
      )}
      {initialAssessmentDialogOpen ? <ResponsiveDialog title="Initial Assessment" description="Record your starting measurements. This is separate from dated check-ins." onClose={() => setInitialAssessmentDialogOpen(false)}><InitialAssessmentEditor state={state} onSave={(initialAssessment) => { setState((current) => ({ ...current, initialAssessment })); setInitialAssessmentDialogOpen(false); }} /></ResponsiveDialog> : null}
      {rescheduleRequest ? <WorkoutRescheduleDialog state={state} today={todayIso} sourceDate={rescheduleRequest.sourceDate} template={rescheduleRequest.template} onClose={() => setRescheduleRequest(undefined)} onSaved={(value) => setState((current) => ({ ...upsertWorkoutReschedule(current, value), backup: recordMeaningfulChange(current.backup, new Date().toISOString()) }))} /> : null}

      {mediaExercise && (
        <ExerciseMediaModal
          exercise={mediaExercise}
          onClose={() => setMediaExercise(null)}
        />
      )}
      {backupReminderOpen && (
        <BackupReminderSheet
          onExport={exportBackup}
          onSnooze={() => {
            setState((current) => ({ ...current, backup: snoozeBackupReminder(current.backup) }));
            setBackupReminderOpen(false);
          }}
          onClose={() => setBackupReminderOpen(false)}
        />
      )}
      {pendingResult && viewedTemplate && activeExercise && (
        <ResultConfirmationDialog
          status={pendingResult}
          date={viewedDate}
          exerciseName={activeExercise.name}
          viewingMode={viewedMode}
          onCancel={() => setPendingResult(null)}
          onConfirm={() => {
            const status = pendingResult;
            setPendingResult(null);
            void recordResult(status);
          }}
        />
      )}

      <nav className="app-bottom-nav fixed inset-x-0 bottom-0 z-30 mx-auto max-w-md border-t border-white/10 bg-[#111114]/90 px-2 pb-2 pt-2 backdrop-blur-xl sm:max-w-lg lg:left-1/2 lg:right-auto lg:mx-0 lg:w-auto lg:max-w-none lg:-translate-x-1/2">
        <div className="grid grid-cols-5 gap-1 safe-bottom">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => { setActiveTab(tab.id); if (tab.id === "calendar") setProgrammeView("plan"); }}
                className={`tcc-focus relative flex h-12 flex-col items-center justify-center rounded-lg text-[11px] font-medium transition lg:w-24 ${
                  isActive ? "bg-[#18181c] text-zinc-100 ring-1 ring-aqua/40" : "text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-200"
                }`}
                aria-label={tab.label}
              >
                <Icon size={18} className={isActive ? "text-aqua" : undefined} />
                <span className="mt-1">{tab.label}</span>
                {isActive ? <span aria-hidden="true" className="absolute bottom-1 h-[2px] w-4 rounded-full bg-aqua" /> : null}
              </button>
            );
          })}
        </div>
      </nav>
    </main>
  );
}

function workoutIntegrityReason(finding: WorkoutIntegrityFinding) {
  if (finding.status === "REVIEW_REQUIRED") return "This workout record is incomplete after saving. Review it before relying on progression.";
  if (finding.reasonCodes.includes("COMPLETED_RESULT_GAP")) return "This completed workout is missing one or more exercise results.";
  if (finding.reasonCodes.includes("PROGRESSION_RESULT_MISMATCH")) return "Recorded progression and workout results do not agree.";
  if (finding.reasonCodes.includes("DUPLICATE_EXERCISE_RESULT")) return "This workout contains a repeated exercise result.";
  if (finding.reasonCodes.includes("SESSION_DATE_MISMATCH")) return "The workout date and recorded result date do not agree.";
  return "This workout record contains inconsistent exercise information.";
}

function WorkoutIntegrityWarning({ finding, onReview }: { finding: WorkoutIntegrityFinding; onReview: () => void }) {
  return <aside role="alert" className="rounded-md border border-ember/35 bg-ember/10 px-3 py-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-bold text-ember">Workout record needs review</p><p className="mt-1 text-white/70">{finding.date} · {finding.templateTitle}</p></div><button type="button" onClick={onReview} className="tcc-focus min-h-11 rounded-md bg-white/[0.09] px-3 font-bold text-white">Review workout</button></div><details className="mt-2 text-xs text-white/60"><summary className="tcc-focus min-h-9 cursor-pointer list-none py-2 font-semibold text-white/70 [&::-webkit-details-marker]:hidden">Why this appeared</summary><p>{workoutIntegrityReason(finding)}</p><p className="mt-1">Expected {finding.expectedResultCount} results · recorded {finding.actualResultCount}</p></details></aside>;
}

function HeroStats({ latest, start, state }: { latest?: BodyMetric; start?: BodyMetric; state: AppState }) {
  const progress = waistProgress(latest, start, state);
  return (
    <div className="grid grid-cols-3 gap-2">
      <StatCard label="Waist" value={`${latest?.waistCm || 94} cm`} tone="moss" />
      <StatCard label="Target" value={`${state.settings.goalWaistMinCm}-${state.settings.goalWaistMaxCm}`} tone="aqua" />
      <StatCard label="Progress" value={progress.label} tone="ember" />
    </div>
  );
}

function WaistMilestoneCard({ latest, start, state }: { latest?: BodyMetric; start?: BodyMetric; state: AppState }) {
  if (!latest || !start) return null;
  const progress = waistProgress(latest, start, state);
  const currentDrop = Math.max(0, start.waistCm - latest.waistCm);
  const toUpperGoal = Math.max(0, latest.waistCm - state.settings.goalWaistMaxCm);
  const toLowerGoal = Math.max(0, latest.waistCm - state.settings.goalWaistMinCm);
  if (currentDrop <= 0) return null;
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
      <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-zinc-500">Waist trend</p>
      <h3 className="mt-1 text-2xl font-bold">{start.waistCm} cm to {latest.waistCm} cm</h3>
      <p className="mt-1 text-sm text-white/65">
        {currentDrop.toFixed(1)} cm down. Progress is {progress.label} toward the 84-86 cm target range.
      </p>
      <p className="mt-1 text-xs text-white/45">
        Remaining: {toUpperGoal.toFixed(1)} cm to 86 cm, {toLowerGoal.toFixed(1)} cm to 84 cm.
      </p>
    </div>
  );
}

function BackupReminderSheet({ onExport, onSnooze, onClose }: { onExport: () => void; onSnooze: () => void; onClose: () => void }) {
  return (
    <div className="app-dialog-backdrop fixed inset-0 z-[60] flex items-end bg-night/75 p-4 backdrop-blur-sm sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-labelledby="backup-reminder-title">
      <div className="w-full max-w-sm rounded-lg border border-white/10 bg-graphite p-5 shadow-glow">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-aqua">Data backup</p>
            <h3 id="backup-reminder-title" className="mt-1 text-xl font-bold">Export your latest TCC data</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close backup reminder" className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/[0.08]"><X size={18} /></button>
        </div>
        <p className="mt-3 text-sm text-white/65">Your locally stored training data has changed since the last JSON export.</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button type="button" onClick={onSnooze} className="h-12 rounded-lg bg-white/[0.08] font-bold">Tomorrow</button>
          <button type="button" onClick={onExport} className="flex h-12 items-center justify-center gap-2 rounded-lg bg-aqua font-bold text-night"><DatabaseBackup size={18} />Export JSON</button>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: string; tone: "moss" | "aqua" | "ember" }) {
  const color = tone === "moss" ? "text-moss" : tone === "aqua" ? "text-aqua" : "text-ember";
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.06] p-3">
      <p className="text-xs text-white/55">{label}</p>
      <p className={`mt-1 text-xl font-bold ${color}`}>{value}</p>
    </div>
  );
}

function RestDayCard({
  date,
  state,
  metrics,
  viewingMode
}: {
  date: string;
  state: AppState;
  metrics: BodyMetric[];
  viewingMode: ReturnType<typeof viewingDateMode>;
}) {
  const nextWorkout = nextEffectiveWorkout(state, date);
  const week = effectiveWeekSummary(state, date);
  const sunday = parseLocalDate(date).getDay() === 0;
  const checkInRecorded = metrics.some((metric) => metric.date === date);
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.06] p-5 shadow-glow">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-aqua/15 text-aqua">
        <ShieldCheck size={30} />
      </div>
      <h2 className="text-2xl font-bold">Rest / Walking Day</h2>
      <p className="mt-2 text-white/65">Choose an easy walk or full rest and protect the quality of the next session.</p>
      <div className="mt-4 space-y-2 text-sm">
        <KpiRow
          label="Next workout"
          value={nextWorkout ? `${nextWorkout.template.title} · ${formatShortDate(nextWorkout.date)}` : "Not scheduled"}
        />
        <KpiRow label="This week" value={`${week.completed} of ${week.planned} sessions completed`} />
      </div>
      {sunday && (
        <p className="mt-4 rounded-lg bg-[#18181c] p-3 text-sm text-zinc-300">
          {checkInRecorded
            ? "Sunday check-in recorded."
            : viewingMode === "future"
              ? "Sunday check-in scheduled: morning weight, waist, and progress photos."
              : "Sunday check-in is due: morning weight, waist, and progress photos."}
        </p>
      )}
    </div>
  );
}

function MovedAwayCard({ sourceDate, targetDate, template }: { sourceDate: string; targetDate: string; template: WorkoutTemplate }) {
  return <div className="rounded-lg border border-aqua/25 bg-aqua/10 p-5 shadow-glow"><p className="text-sm font-semibold text-aqua">Workout moved</p><h2 className="mt-2 text-2xl font-bold">{template.title}</h2><p className="mt-2 text-white/70">This occurrence was moved from {formatShortDate(sourceDate)} to {formatShortDate(targetDate)}.</p><p className="mt-3 text-sm text-white/55">The authored programme schedule is unchanged.</p></div>;
}

function TodayWeekStrip({
  days,
  selectedDate,
  onSelectDate,
  onShiftWeek
}: {
  days: ReturnType<typeof programmeHubData>["week"];
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onShiftWeek: (amount: number) => void;
}) {
  const dateInputRef = useRef<HTMLInputElement>(null);
  const weekLabel = formatWeekRange(days[0]?.date, days.at(-1)?.date);

  function openDatePicker() {
    const input = dateInputRef.current;
    if (!input) return;
    if (typeof input.showPicker === "function") input.showPicker();
    else input.click();
  }

  return (
    <section aria-label="Current training week" className="rounded-lg border border-white/10 bg-iron p-2">
      <div className="mb-2 flex items-center justify-between gap-1">
        <button type="button" onClick={() => onShiftWeek(-7)} aria-label="Previous week" className="tcc-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white/[0.05] text-white/70">
          <ChevronLeft size={17} aria-hidden="true" />
        </button>
        <button type="button" onClick={openDatePicker} aria-label={`Choose date, week ${weekLabel}`} className="tcc-focus flex min-h-9 min-w-0 items-center justify-center gap-1 rounded-md px-2 text-xs font-semibold text-white/70">
          <span className="truncate">{weekLabel}</span>
          <CalendarDays size={14} className="shrink-0 text-aqua" aria-hidden="true" />
        </button>
        <input ref={dateInputRef} type="date" value={selectedDate} onChange={(event) => onSelectDate(event.target.value)} aria-label="Choose date" tabIndex={-1} className="pointer-events-none absolute h-px w-px opacity-0" />
        <button type="button" onClick={() => onShiftWeek(7)} aria-label="Next week" className="tcc-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white/[0.05] text-white/70">
          <ChevronRight size={17} aria-hidden="true" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((day) => {
          const selected = day.date === selectedDate;
          const stateLabel = day.completed ? "Completed" : day.kind === "moved-in" ? `Moved in from ${day.sourceDate}` : day.kind === "moved-away" ? `Moved to ${day.targetDate}` : day.template ? (day.template.optional ? "Optional" : "Scheduled") : "Rest";
          const accessibleLabel = `${day.dayLabel} ${Number(day.date.slice(-2))} ${formatMonthYear(day.date)}, ${stateLabel}${day.isToday ? ", today" : ""}${selected ? ", selected" : ""}`;
          return (
            <button key={day.date} type="button" onClick={() => onSelectDate(day.date)} aria-label={accessibleLabel} aria-pressed={selected} aria-current={day.isToday ? "date" : undefined} title={accessibleLabel} className={`tcc-focus min-w-0 rounded-lg border px-1 py-2 text-center transition-colors ${selected ? "border-aqua/60 bg-[#18181c] text-zinc-100 shadow-[inset_0_-2px_0_#60a5fa]" : day.isToday ? "border-white/15 bg-white/[0.03] text-zinc-100" : "border-transparent bg-transparent text-zinc-400 hover:bg-white/[0.04]"}`}>
              <span className="block text-[10px] font-bold uppercase">{day.dayLabel}</span>
              <span className="block text-sm font-bold">{Number(day.date.slice(-2))}</span>
              <span className="block truncate text-[9px] font-semibold">{day.isToday ? "Today" : day.completed ? "Done" : day.kind === "moved-in" || day.kind === "moved-away" ? "Moved" : day.template ? (day.template.optional ? "Optional" : "Planned") : "Rest"}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function WorkoutHeader({
  template,
  calories,
  showCalories,
  completed,
  date,
  viewingMode,
  movedFrom
}: {
  template: WorkoutTemplate;
  calories: ReturnType<typeof plannedWorkoutEnergy> | null;
  showCalories: boolean;
  completed: boolean;
  date: Date;
  viewingMode: ReturnType<typeof viewingDateMode>;
  movedFrom?: string;
}) {
  const displayDate = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(date);

  return (
    <div className="today-workout-header rounded-lg border border-white/10 bg-iron p-4 shadow-glow">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-aqua">{template.day.toUpperCase()} · {displayDate}</p>
          <h2 className="text-3xl font-bold">{template.title}</h2>
          <p className="mt-2 text-sm text-white/65">{template.focus}</p>
          {movedFrom ? <p className="mt-2 text-xs font-semibold text-aqua">Moved from {formatShortDate(movedFrom)}</p> : null}
          {viewingMode !== "today" && (
            <p className="mt-2 text-xs font-semibold text-aqua">
              {viewingMode === "future" ? "Future preview" : "Past review"}
            </p>
          )}
        </div>
        {completed && <CheckCircle2 className="shrink-0 text-moss" size={30} />}
      </div>
      {showCalories && calories && (
        <section aria-label="Planned calorie estimate" className="mt-4">
          <p className="mb-2 text-xs font-semibold text-white/70">Planned active calories</p>
          <div className="grid grid-cols-3 gap-2 text-center text-sm">
            <MiniMetric label="Lifting" value={calories.strength.kcal} minutes={calories.strength.minutes} />
            <MiniMetric label="Cardio" value={calories.cardio.kcal} minutes={calories.cardio.minutes} />
            <MiniMetric label="Total" value={calories.total} />
          </div>
          <details className="mt-2 text-xs text-white/65">
            <summary className="tcc-focus w-fit cursor-pointer">How this is estimated</summary>
            <p className="mt-1">Based on your body weight and planned exercise time, not a calorie measurement. Lifting includes planned rests and setup. If intensity is not set, the treadmill estimate assumes a comfortable level walk.</p>
          </details>
        </section>
      )}
    </div>
  );
}

function DoneMeaning({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="mt-2 flex items-start gap-2 rounded-lg border border-aqua/20 bg-aqua/10 p-2 text-xs text-cyan-50">
      <Info size={15} className="mt-0.5 shrink-0 text-aqua" />
      <p>Done means all prescribed working sets were completed at or above the minimum repetition target with acceptable form.</p>
      <button type="button" onClick={onDismiss} className="shrink-0 text-aqua underline" aria-label="Dismiss Done help">Hide</button>
    </div>
  );
}

function MiniMetric({ label, value, minutes }: { label: string; value: number | null; minutes?: number | null }) {
  return (
    <div className="rounded-md bg-white/[0.06] px-2 py-2">
      <p className="text-xs text-white/50">{label}</p>
      <p className="font-bold">{value === null ? "Not enough data" : `${value > 0 ? "≈" : ""}${value} kcal`}</p>
      {minutes !== undefined && minutes !== null && minutes > 0 ? <p className="text-xs text-white/65">~{minutes} min</p> : null}
    </div>
  );
}

function ProgressPills({
  template,
  completedIds,
  activeIndex,
  setActiveIndex
}: {
  template: WorkoutTemplate;
  completedIds: Set<string>;
  activeIndex: number;
  setActiveIndex: (index: number) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2 pb-1">
      {template.exercises.map((exercise, index) => (
        <button
          key={exercise.id}
          onClick={() => setActiveIndex(index)}
          className={`h-10 min-w-10 rounded-full border px-3 text-sm font-bold ${
            index === activeIndex
              ? "border-aqua/60 bg-[#18181c] text-zinc-100"
              : completedIds.has(exercise.id)
                ? "border-aqua bg-aqua/15 text-aqua"
                : "border-white/10 bg-white/[0.06] text-white/70"
          }`}
          aria-label={exercise.name}
        >
          {index + 1}
        </button>
      ))}
    </div>
  );
}

function ExerciseCard({
  exercise,
  progress,
  sessions,
  completed,
  result,
  deloadApplied,
  viewedDate,
  trainingMode,
  onOpenMedia,
  onAdjustTarget,
  onCalibrate,
  onResult,
  resultCommitInFlight,
  restTimer,
  restTimerNow,
  restTimerEnabled,
  onStartRest,
  onEndRest,
  showDoneHelp,
  onDismissDoneHelp,
  unit
}: {
  exercise: Exercise;
  progress?: ExerciseProgressionState;
  sessions: WorkoutSession[];
  completed: boolean;
  result?: WorkoutSession["results"][number];
  deloadApplied: boolean;
  viewedDate: string;
  trainingMode: TrainingMode;
  onOpenMedia: () => void;
  onCalibrate: (value: number) => boolean;
  onAdjustTarget: (direction: "increase" | "decrease") => void;
  onResult: (status: ResultStatus) => void;
  resultCommitInFlight: boolean;
  restTimer: RestTimerState | null;
  restTimerNow: number;
  restTimerEnabled: boolean;
  onStartRest: () => void;
  onEndRest: () => void;
  showDoneHelp: boolean;
  onDismissDoneHelp: () => void;
  unit: "kg" | "lb";
}) {
  const lastPerformance = lastHistoricalPerformance(sessions, exercise.id, viewedDate, workoutTemplates.flatMap((template) => template.exercises));
  const media = getExerciseMedia(exercise);
  const targetWeight = effectiveTargetWeight(exercise, progress);
  const displaySets = deloadApplied ? deloadSets(exercise) : exercise.targetSets;
  const statusText = trainingMode === "manual" && isWeightProgressionEligible(exercise)
    ? "Manual mode · TCC will not change this target automatically."
    : progressionStatusText(exercise, progress, viewedDate);
  const targetLabel = exerciseLoadLabel(exercise, targetWeight);
  const targetReason = whyTargetText(exercise, progress, trainingMode, viewedDate);
  const restDuration = normalizeRestDuration(exercise.restSeconds);
  const restRemaining = restTimer ? remainingRestSeconds(restTimer, restTimerNow) : 0;
  const restComplete = Boolean(restTimer && isRestTimerComplete(restTimer, restTimerNow));

  return (
    <div className={`today-exercise rounded-xl border bg-[#111114] p-5 ${completed ? "border-aqua/40" : "border-white/[0.07]"}`}>
      <div className="today-exercise-identity mb-4 flex gap-3">
        <button
          type="button"
          onClick={onOpenMedia}
          className="relative h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-white/[0.06] text-left focus:outline-none focus:ring-2 focus:ring-moss"
          aria-label={`Open ${exercise.name} movement demonstration`}
        >
          {media.thumbnailSrc ? (
            <img src={media.thumbnailSrc} alt={media.alt} loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-aqua" aria-label={media.alt}>
              <Dumbbell size={28} />
            </span>
          )}
          <span className="absolute bottom-1 right-1 rounded bg-night/80 px-1.5 py-0.5 text-[10px] font-bold text-aqua">
            View
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-sm capitalize text-aqua">{exercise.muscleGroup}</p>
          <h3 className="text-2xl font-bold leading-tight">{exercise.name}</h3>
          <p className="mt-1 text-sm text-white/60">{exercise.note}</p>
        </div>
      </div>
      {exercise.calibrationRequired ? <PrescriptionCalibration key={exercise.id} exercise={exercise} onSave={onCalibrate} /> : null}
      {lastPerformance && (
        <div className="today-last-time mb-3 rounded-lg border border-aqua/20 bg-aqua/10 p-3 text-sm text-white/75">
          <span className="font-bold text-aqua">{lastWorkoutContext(exercise, lastPerformance, unit)}</span>
        </div>
      )}
      {deloadApplied && (
        <div className="today-deload mb-3 rounded-lg border border-aqua/30 bg-aqua/10 p-3 text-sm text-cyan-50">
          Deload active: displaying reduced sets/load and holding progression steady today.
        </div>
      )}

      {exercise.prescriptionKind === "duration" ? <div className="today-targets grid grid-cols-1 gap-2 text-sm"><TargetBox label="Duration" value={`${result?.targetDurationMinutes ?? exercise.targetDurationMinutes} minutes`} /></div> : <div data-load-description={targetLabel !== "Bodyweight" && !/^\d+(?:\.\d+)? kg$/.test(targetLabel)} className="today-targets grid grid-cols-3 gap-2 text-sm">
        <div className="rounded-lg bg-night/55 p-3">
          <p className="text-xs text-white/55">{exercise.loadKind ? "Prescription" : exercise.calibrationRequired ? "Initial target" : "Target weight"}</p>
          {trainingMode === "manual" && isWeightProgressionEligible(exercise) ? (
            <div className="mt-2 flex items-center justify-between gap-1">
              <button type="button" onClick={() => onAdjustTarget("decrease")} className="flex h-9 w-9 items-center justify-center rounded-md bg-white/[0.09] text-aqua focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua" aria-label={`Decrease ${exercise.name} target weight`}><Minus size={16} /></button>
              <strong className="text-center text-sm">{targetLabel}</strong>
              <button type="button" onClick={() => onAdjustTarget("increase")} className="flex h-9 w-9 items-center justify-center rounded-md bg-white/[0.09] text-aqua focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua" aria-label={`Increase ${exercise.name} target weight`}><Plus size={16} /></button>
            </div>
          ) : <strong className={`mt-1 block text-sm ${targetLabel === "Bodyweight" ? "today-bodyweight" : ""}`}>{targetLabel}</strong>}
        </div>
        <TargetBox label="Sets" value={`${displaySets}`} />
        <TargetBox label="Reps" value={exercise.targetReps} />
      </div>}
      <div className="today-status mt-3 rounded-lg bg-white/[0.05] px-3 py-2 text-xs text-white/70">
        {completed && result?.progressionNote ? result.progressionNote : statusText}
      </div>
      {targetReason && (
        <p className="today-reason mt-2 text-xs text-white/60"><span className="font-semibold text-aqua">Why this target:</span> {targetReason}</p>
      )}

      {restDuration && restTimerEnabled ? (
        <div className={`mt-3 rounded-lg p-3 ${restComplete ? "bg-aqua/15 ring-1 ring-aqua/40" : restTimer ? "bg-aqua/10 ring-1 ring-aqua/30" : "bg-[#18181c]"}`} aria-label="Rest timer">
          {restTimer ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className={`font-bold tabular-nums ${restComplete ? "text-moss" : "text-aqua"}`} aria-label={restComplete ? "Rest complete" : `Rest ${formatRestCountdown(restRemaining)}`}>
                  {restComplete ? "Rest complete" : `Rest ${formatRestCountdown(restRemaining)}`}
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={onStartRest} className="tcc-focus min-h-11 rounded-md bg-white/[0.09] px-3 text-xs font-bold text-white">Restart</button>
                  <button type="button" onClick={onEndRest} className="tcc-focus min-h-11 rounded-md border border-white/15 px-3 text-xs font-bold text-white/75">End</button>
                </div>
              </div>
              <span className="sr-only" role="status" aria-live="polite">{restComplete ? "Rest complete" : "Rest started"}</span>
            </>
          ) : (
            <button type="button" onClick={onStartRest} className="tcc-focus flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm font-bold text-white/80">
              <span>Start rest</span>
              <span className="text-aqua">{formatRestDuration(restDuration)}</span>
            </button>
          )}
        </div>
      ) : null}

      <div className="mt-4 grid grid-cols-2 gap-2">
        <ActionButton label="Done" tone="moss" disabled={completed || resultCommitInFlight || activeCalibration(exercise)} onClick={() => onResult("done")} />
        <ActionButton label="Fail" tone="dark" disabled={completed || resultCommitInFlight || activeCalibration(exercise)} onClick={() => onResult("failed")} />
      </div>
      {!completed && showDoneHelp && <DoneMeaning onDismiss={onDismissDoneHelp} />}
      <details className="mt-2 text-xs text-white/55">
        <summary className="inline-flex cursor-pointer items-center gap-1 text-aqua"><Info size={14} /> Done help</summary>
        <p className="mt-1">Use Done only when the prescribed working sets and minimum reps were completed with acceptable form.</p>
      </details>
      {completed && (
        <div className="mt-3">
          <p className="flex items-center gap-2 rounded-lg bg-[#18181c] p-3 text-sm font-medium text-zinc-200">
            <CheckCircle2 size={17} />
            Result logged for this session.
          </p>
        </div>
      )}
    </div>
  );
}

function activeCalibration(exercise: Exercise): boolean { return Boolean(exercise.calibrationRequired); }

function ResultConfirmationDialog({
  status,
  date,
  exerciseName,
  viewingMode,
  onCancel,
  onConfirm
}: {
  status: ResultStatus;
  date: Date;
  exerciseName: string;
  viewingMode: ReturnType<typeof viewingDateMode>;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="app-dialog-backdrop fixed inset-0 z-[60] flex items-center justify-center bg-night/90 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-lg border border-white/10 bg-graphite p-5 shadow-glow">
        <p className="text-xs uppercase tracking-[0.15em] text-aqua">
          {viewingMode === "future" ? "Future session" : "Past session"}
        </p>
        <h3 className="mt-1 text-xl font-bold">Record {status === "done" ? "Done" : "Fail"}?</h3>
        <p className="mt-2 text-sm text-white/65">
          This will record {exerciseName} for {formatProgrammeDate(date)} and update progression from that result.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button type="button" onClick={onCancel} className="h-12 rounded-lg bg-white/[0.08] font-bold">
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className="h-12 rounded-lg bg-chalk font-semibold text-night">
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}

function ExerciseMediaModal({ exercise, onClose }: { exercise: Exercise; onClose: () => void }) {
  const media = getExerciseMedia(exercise);
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);
  return (
    <div
      className="app-fullscreen-sheet fixed inset-0 z-50 flex bg-night/90 backdrop-blur-sm sm:items-center sm:justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exercise-media-title"
    >
      <div className="h-[100dvh] w-full overflow-y-auto border border-white/10 bg-graphite pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-glow sm:h-auto sm:max-h-[96vh] sm:max-w-lg sm:rounded-lg">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/10 bg-graphite/95 p-4 pt-[calc(env(safe-area-inset-top)+1rem)] backdrop-blur sm:pt-4">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.16em] text-aqua">Exercise Guide</p>
            <h3 id="exercise-media-title" className="truncate text-xl font-bold">{exercise.name}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/[0.08] text-white"
            aria-label="Close movement demonstration"
            title="Close"
          >
            <X size={20} />
          </button>
        </div>
        <div className="p-4">
          <div className="overflow-hidden rounded-lg border border-white/10 bg-night">
            {media.guideSrc ? (
              <img src={media.guideSrc} alt={media.alt} loading="lazy" className="h-auto w-full object-contain motion-reduce:transition-none" />
            ) : (
              <div className="flex min-h-64 flex-col items-center justify-center gap-3 p-6 text-center text-white/60">
                <Dumbbell size={34} className="text-aqua" />
                <p>Reference image pending</p>
              </div>
            )}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
            <TargetBox label="Primary" value={media.primaryMuscles.join(", ")} />
            <TargetBox label="Equipment" value={media.equipment.join(", ")} />
          </div>
          <div className="mt-4 rounded-lg bg-white/[0.06] p-4">
            <h4 className="font-bold text-moss">Form cues</h4>
            <ul className="mt-2 space-y-2 text-sm text-white/70">
              {media.formCues.slice(0, 3).map((cue) => (
                <li key={cue}>{cue}</li>
              ))}
            </ul>
          </div>
          <p className="mt-3 text-xs text-white/45">
            {media.attribution.licence}. {media.attribution.note}
          </p>
          {media.qualityStatus === "incomplete" && (
            <p className="mt-2 rounded-md border border-ember/25 bg-ember/10 p-3 text-xs text-ember">
              This exercise does not yet have a supplied visual reference.
            </p>
          )}
        </div>
      </div>
      <button className="absolute inset-0 -z-10 cursor-default" aria-label="Close movement demonstration backdrop" onClick={onClose} />
    </div>
  );
}

function ExerciseIllustration({ exercise }: { exercise: Exercise }) {
  const name = exercise.name.toLowerCase();

  if (exercise.type === "cardio" || name.includes("walk") || name.includes("treadmill")) {
    return <WalkingIcon />;
  }
  if (exercise.muscleGroup === "recovery" || name.includes("chin tuck") || name.includes("wall slide") || name.includes("doorway")) {
    return <CoreIcon />;
  }
  if (name.includes("lateral raise") || name.includes("face pull")) {
    return <LateralRaiseIcon />;
  }
  if (name.includes("curl")) {
    return <CurlIcon />;
  }
  if (name.includes("pushdown") || name.includes("triceps")) {
    return <PushdownIcon />;
  }
  if (name.includes("press") || name.includes("bench") || name.includes("push-up")) {
    return <PressIcon />;
  }
  if (name.includes("row") || name.includes("pulldown") || name.includes("hang") || name.includes("scapular")) {
    return <PullIcon />;
  }
  if (name.includes("leg") || name.includes("deadlift") || name.includes("rdl") || name.includes("calf") || name.includes("squat") || name.includes("lunge") || name.includes("step-up") || name.includes("glute")) {
    return <LegIcon />;
  }
  if (name.includes("crunch") || exercise.type === "core") {
    return <CoreIcon />;
  }
  return <Dumbbell size={34} />;
}

function SvgFrame({ children }: { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 64 64" className="h-14 w-14" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

function LateralRaiseIcon() {
  return (
    <SvgFrame>
      <circle cx="32" cy="17" r="5" />
      <path d="M32 23v16" />
      <path d="M30 29 14 22" />
      <path d="M34 29 50 22" />
      <path d="M14 22h-7" />
      <path d="M50 22h7" />
      <path d="M28 39 22 54" />
      <path d="M36 39 42 54" />
    </SvgFrame>
  );
}

function CurlIcon() {
  return (
    <SvgFrame>
      <circle cx="31" cy="14" r="5" />
      <path d="M31 20v15" />
      <path d="M29 27 18 37" />
      <path d="M18 37l7 7" />
      <path d="M13 42l9 9" />
      <path d="M34 27h14" />
      <path d="M48 27v9" />
      <path d="M27 35 22 52" />
      <path d="M35 35 42 52" />
    </SvgFrame>
  );
}

function PushdownIcon() {
  return (
    <SvgFrame>
      <circle cx="32" cy="13" r="5" />
      <path d="M32 19v16" />
      <path d="M24 24h16" />
      <path d="M23 28v15" />
      <path d="M41 28v15" />
      <path d="M18 43h10" />
      <path d="M36 43h10" />
      <path d="M28 35 23 53" />
      <path d="M36 35 41 53" />
    </SvgFrame>
  );
}

function PressIcon() {
  return (
    <SvgFrame>
      <path d="M13 18h38" />
      <path d="M18 14v8" />
      <path d="M46 14v8" />
      <path d="M24 34h16" />
      <path d="M22 30 14 22" />
      <path d="M42 30 50 22" />
      <path d="M26 38 18 52" />
      <path d="M38 38 46 52" />
      <circle cx="32" cy="29" r="5" />
    </SvgFrame>
  );
}

function PullIcon() {
  return (
    <SvgFrame>
      <path d="M13 14h38" />
      <circle cx="32" cy="24" r="5" />
      <path d="M32 30v14" />
      <path d="M20 18 28 34" />
      <path d="M44 18 36 34" />
      <path d="M28 44 22 55" />
      <path d="M36 44 42 55" />
    </SvgFrame>
  );
}

function LegIcon() {
  return (
    <SvgFrame>
      <circle cx="28" cy="13" r="5" />
      <path d="M28 19 40 31" />
      <path d="M40 31 31 40" />
      <path d="M31 40 45 53" />
      <path d="M31 27 19 38" />
      <path d="M19 38 16 54" />
      <path d="M13 54h12" />
      <path d="M40 53h12" />
    </SvgFrame>
  );
}

function CoreIcon() {
  return (
    <SvgFrame>
      <circle cx="22" cy="18" r="5" />
      <path d="M27 22c9 0 15 5 18 14" />
      <path d="M18 25c5 9 13 14 26 15" />
      <path d="M14 42h34" />
      <path d="M29 39 19 53" />
      <path d="M39 41 49 53" />
    </SvgFrame>
  );
}

function WalkingIcon() {
  return (
    <SvgFrame>
      <circle cx="31" cy="12" r="5" />
      <path d="M30 18 24 33" />
      <path d="M24 33 13 44" />
      <path d="M24 33 36 40" />
      <path d="M36 40 43 54" />
      <path d="M30 23 42 26" />
      <path d="M23 26 15 22" />
      <path d="M9 54h12" />
      <path d="M38 54h14" />
    </SvgFrame>
  );
}

function TargetBox({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-white/[0.06] p-3">
      <p className="flex items-center gap-1 text-xs text-white/50">
        {icon}
        {label}
      </p>
      <p className="mt-1 text-lg font-bold">{value}</p>
    </div>
  );
}

function ActionButton({
  label,
  tone,
  disabled,
  onClick
}: {
  label: string;
  tone: "moss" | "aqua" | "ember" | "dark";
  disabled?: boolean;
  onClick: () => void;
}) {
  const styles = {
    moss: "bg-chalk text-night",
    aqua: "bg-aqua text-night",
    ember: "bg-ember text-night",
    dark: "border border-white/10 bg-white/[0.05] text-white"
  };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`h-14 rounded-lg text-base font-bold ${styles[tone]} disabled:cursor-not-allowed disabled:opacity-45`}
    >
      {label}
    </button>
  );
}

function WorkoutSummary({ template, session, unit, trainingMode }: { template: WorkoutTemplate; session: WorkoutSession; unit: "kg" | "lb"; trainingMode: TrainingMode }) {
  const recap = deriveWorkoutRecap(template, session, unit, trainingMode);
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
      <h3 className="text-xl font-semibold tracking-[-0.02em] text-zinc-100">Workout complete</h3>
      <p className="mt-1 text-sm text-white/70">{template.title} · {formatLongDate(session.date)}</p>
      <p className="mt-3 text-base font-bold text-white" aria-label="Workout result summary">{recap.summary}</p>
      <p className="mt-2 text-sm text-white/70">Estimated calories: <span className="font-bold text-white">{recap.calories}</span></p>
      {recap.workingVolume && <p className="mt-1 text-sm text-white/70">Completed working volume: <span className="font-bold text-white">{recap.workingVolume}</span></p>}
      <div className="mt-3 space-y-2">
        {recap.rows.map((row) => (
          <p key={`${row.exerciseId}:${row.detail}`} className="rounded-md bg-night/40 p-2 text-sm text-white/70">
            <span className="font-semibold text-white">{row.exerciseName}</span> · {row.detail}
            {row.nextTarget ? <><br /><span className="text-aqua">Next: {row.nextTarget}{row.nextTargetReason ? ` · ${row.nextTargetReason}` : ""}</span></> : null}
          </p>
        ))}
      </div>
    </div>
  );
}

function CalendarScreen({ templates }: { templates: WorkoutTemplate[] }) {
  const week = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
  return (
    <section className="space-y-3 pt-4">
      <h2 className="text-2xl font-bold">Weekly Plan</h2>
      {week.map((day) => {
        const template = templates.find((item) => item.day === day);
        return (
          <div key={day} className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.16em] text-aqua">{day}</p>
                <h3 className="text-xl font-bold">{template?.title || "Rest / Walking Day"}</h3>
                <p className="mt-1 text-sm text-white/60">{template?.focus || "Recovery, steps, and Sunday check-in if applicable."}</p>
              </div>
              {template?.optional && <span className="rounded-full bg-ember/15 px-2 py-1 text-xs text-ember">Optional</span>}
            </div>
          </div>
        );
      })}
    </section>
  );
}

function DashboardScreen({
  state,
  consistency,
  plateau,
  latestMetric,
  startMetric,
  setState,
  currentDate,
  onOpenSettings
}: {
  state: AppState;
  consistency: number;
  plateau: boolean;
  latestMetric?: BodyMetric;
  startMetric?: BodyMetric;
  setState: React.Dispatch<React.SetStateAction<AppState>>;
  currentDate: Date;
  onOpenSettings: () => void;
}) {
  const bodyFat = latestMetric ? navyBodyFatEstimate(latestMetric, state.settings.heightCm) : null;
  const waistDrop = latestMetric && startMetric ? startMetric.waistCm - latestMetric.waistCm : 0;
  const cardioDone = state.sessions.reduce((sum, session) => sum + session.results.filter((result) => result.exerciseName.includes("Treadmill") || result.exerciseName.includes("Walk")).length, 0);
  const totalCalories = state.sessions.reduce((sum, session) => sum + session.results.reduce((inner, result) => inner + result.calories, 0), 0);
  const audit = volumeAudit(state, currentDate);
  const auditInProgress = audit.some((item) => item.status === "In progress");
  const coachNotes = coachReview(state, consistency, currentDate);
  const strengthWarnings = strengthRetentionWarnings(state);
  const completedWorkouts = state.sessions.filter((session) => session.completed).length;
  const strengthProgressionSessions = state.sessions.filter((session) =>
    session.results.some((result) => result.status === "done" && result.nextWeightKg > result.targetWeightKg)
  ).length;
  const transformation = transformationSummary(checkInsAsLegacyMetrics(bodyCheckIns(state)), state.settings.goalWaistMinCm, state.settings.goalWaistMaxCm);

  return (
    <section className="space-y-4 pt-4">
      <h2 className="text-2xl font-bold">Progress Dashboard</h2>
      <AICoachProgressPanel state={state} setState={setState} onOpenSettings={onOpenSettings} />
      <TransformationSummaryCard summary={transformation} state={state} bodyFat={bodyFat} consistency={consistency} weeksLeft={weeksUntil(state.settings.targetDate, currentDate)} />
      <div className="grid grid-cols-2 gap-2">
        <StatCard label="Current week" value={`${currentWeekNumber(new Date("2026-05-24"), currentDate)}`} tone="aqua" />
        <StatCard label="Weeks left" value={`${weeksUntil(state.settings.targetDate, currentDate)}`} tone="moss" />
        <StatCard label="Consistency" value={`${consistency}%`} tone="moss" />
        <StatCard label="Est. body fat" value={bodyFat ? `${bodyFat}%` : "Add neck"} tone="ember" />
      </div>
      <div className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
        <h3 className="font-bold">KPI hierarchy</h3>
        <div className="mt-3 space-y-2 text-sm">
          <KpiRow label="1. Waist reduction" value={`${waistDrop.toFixed(1)} cm down`} />
          <KpiRow label="2. Visual comparison" value="Sunday photos" />
          <KpiRow label="3. Training consistency" value={`${consistency}%`} />
          <KpiRow label="4. Completed workouts" value={`${completedWorkouts}`} />
          <KpiRow label="5. Strength progression" value={`${strengthProgressionSessions} sessions`} />
          <KpiRow label="6. Scale weight" value={`${latestMetric?.weightKg || 88} kg`} />
        </div>
      </div>
      {plateau && (
        <div className="rounded-lg border border-ember/30 bg-ember/10 p-4">
          <h3 className="font-bold text-ember">Potential plateau detected.</h3>
          <p className="mt-2 text-sm text-white/70">
            Suggested adjustments: add 1000 steps, add 5 minutes cardio, reduce calories by 100-150, improve sleep,
            review hidden calories, and check stress/recovery.
          </p>
        </div>
      )}
      {strengthWarnings.length > 0 && (
        <div className="rounded-lg border border-ember/30 bg-ember/10 p-4">
          <h3 className="font-bold text-ember">Strength Retention Watch</h3>
          <div className="mt-3 space-y-2 text-sm text-white/75">
            {strengthWarnings.map((warning) => (
              <p key={warning} className="rounded-md bg-night/60 p-3">{warning}</p>
            ))}
          </div>
        </div>
      )}
      <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
        <h3 className="font-semibold text-zinc-100">TCC Rule-Based Review</h3>
        <p className="mt-1 text-xs text-white/50">Calculated locally from simple app rules; this is not AI analysis.</p>
        <div className="mt-3 space-y-2 text-sm text-white/75">
          {coachNotes.map((note) => (
            <p key={note} className="rounded-md bg-night/60 p-3">{note}</p>
          ))}
        </div>
      </div>
      <div className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
        <h3 className="font-bold">Weekly Volume Audit</h3>
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          {audit.map((item) => (
            <VolumeAuditRow key={item.group} item={item} />
          ))}
        </div>
        {auditInProgress && <p className="mt-3 text-xs text-white/55">In progress means remaining scheduled sessions may still contribute to this muscle group.</p>}
        <p className="mt-3 text-xs text-white/45">
          Upper body volume stays stable. Lower body now has one heavy strength day plus a low-fatigue Saturday pump for development and recovery.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <StatCard label="Workout calories" value={`${totalCalories}`} tone="ember" />
        <StatCard label="Cardio sessions" value={`${cardioDone}`} tone="aqua" />
      </div>
    </section>
  );
}

function VolumeAuditRow({ item }: { item: ReturnType<typeof volumeAudit>[number] }) {
  const displayStatus = item.status === "Insufficient completed data" ? "Insufficient data" : item.status;
  const tone =
    item.status === "On target"
      ? "border-aqua/30 bg-[#18181c] text-zinc-100"
      : item.status === "In progress"
        ? "border-aqua/25 bg-aqua/10 text-aqua"
      : item.status === "Low" || item.status === "Potentially excessive"
        ? "border-ember/25 bg-ember/10 text-ember"
        : item.status === "Insufficient completed data"
          ? "border-white/10 bg-white/[0.05] text-white/70"
          : "border-aqua/25 bg-aqua/10 text-aqua";
  return (
    <div className={`rounded-md border p-3 ${tone}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold">{item.label}</span>
        <span className="text-xs">{displayStatus}</span>
      </div>
      <p className="mt-1 text-xs text-white/65">
        {item.effectiveSets} effective / {item.target}
      </p>
      <p className="mt-1 text-xs text-white/65">
        {item.weeklyFrequency} session{item.weeklyFrequency === 1 ? "" : "s"} · {displayStatus}
      </p>
      <details className="mt-2 text-xs text-white/55">
        <summary className="cursor-pointer text-white/65">Details</summary>
        <div className="mt-2 space-y-1">
          <p>{item.completedDirectSets} completed direct + {item.completedIndirectSets} indirect-equivalent</p>
          <p>{item.plannedDirectSets} planned direct sets</p>
          <p>{item.interpretation}</p>
          {item.contributingExercises.length > 0 && <p>{item.contributingExercises.join(", ")}</p>}
        </div>
      </details>
    </div>
  );
}

function TransformationSummaryCard({
  summary,
  state,
  bodyFat,
  consistency,
  weeksLeft
}: {
  summary: ReturnType<typeof transformationSummary>;
  state: AppState;
  bodyFat: number | null;
  consistency: number;
  weeksLeft: number;
}) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-5">
      <div className="flex items-start justify-between gap-3">
        <div><p className="text-[11px] font-medium uppercase tracking-[0.06em] text-zinc-500">Transformation summary</p><h3 className="mt-1 font-semibold text-zinc-100">Waist target {state.settings.goalWaistMinCm}-{state.settings.goalWaistMaxCm} cm</h3></div>
        <span className="text-xs text-white/55">{weeksLeft} weeks left</span>
      </div>
      {summary.state === "insufficient" ? (
        <p className="mt-3 text-sm text-white/65">{summary.message}</p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <TargetBox label="Current / baseline" value={`${summary.current} / ${summary.baseline} cm`} />
          <TargetBox label="Change" value={`${summary.change > 0 ? "+" : ""}${summary.change} cm`} />
          <TargetBox label="Goal progress" value={`${summary.progressPercent}%`} />
          <TargetBox label="Remaining" value={summary.state === "above" ? `${summary.remainingCm} cm` : summary.state === "inside" ? "In range" : "Below range"} />
          <TargetBox label="Trend" value={summary.trend} />
          <TargetBox label="Est. body fat" value={bodyFat ? `${bodyFat}%` : "Add neck"} />
        </div>
      )}
      <p className="mt-3 text-xs text-white/55">Consistency {consistency}% · Trend uses recorded waist measurements only.</p>
    </div>
  );
}

function KpiRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md bg-night/60 px-3 py-2">
      <span className="capitalize text-white/60">{label}</span>
      <span className="font-bold">{value}</span>
    </div>
  );
}

function MetricsScreen({
  state,
  metricDraft,
  setMetricDraft,
  addMetric,
  checkInNotice,
  deleteMetric,
  onOpenInitialAssessment,
  onSaveBodyMeasurement,
  onDeleteBodyMeasurement,
  onSetPhotoGuidance,
  onSetVisualBaseline,
  onConfigureProvider,
  onSaveGoal
}: {
  state: AppState;
  metricDraft: MetricDraft;
  setMetricDraft: (value: MetricDraft) => void;
  addMetric: () => void;
  checkInNotice?: CheckInNotice;
  deleteMetric: (metric: BodyMetric) => void;
  onOpenInitialAssessment: () => void;
  onSaveBodyMeasurement: (measurement: BodyMeasurement) => void;
  onDeleteBodyMeasurement: (measurement: BodyMeasurement) => void;
  onSetPhotoGuidance: (dismissed: boolean) => void;
  onSetVisualBaseline: (checkInId: string | null) => void;
  onConfigureProvider: () => void;
  onSaveGoal: (goal: BodyGoal) => void;
}) {
  const [validationMessage, setValidationMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [editingMetricId, setEditingMetricId] = useState<string>();
  const [measurementEditorOpen, setMeasurementEditorOpen] = useState(false);
  const [editingMeasurement, setEditingMeasurement] = useState<BodyMeasurement>();
  const [deletingMeasurement, setDeletingMeasurement] = useState<BodyMeasurement>();
  const [deletingCheckIn, setDeletingCheckIn] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [checkInMessage, setCheckInMessage] = useState<string>();
  const checkInFormRef = useRef<HTMLFormElement>(null);
  const canonicalMetrics = checkInsAsLegacyMetrics(bodyCheckIns(state));
  const sorted = [...canonicalMetrics].sort((a, b) => b.date.localeCompare(a.date));
  const existingForDate = canonicalMetrics.find((metric) => metric.id === metricDraft.id) || canonicalMetrics.find((metric) => metric.date === metricDraft.date);

  useEffect(() => {
    bodyEditDiagnostic("history-rendered", metricDraft.id, { historyCount: sorted.length });
  }, [metricDraft.id, sorted.length]);

  useEffect(() => {
    if (!metricDraft.id || metricDraft.id !== editingMetricId) return;
    bodyEditDiagnostic("form-hydrated", metricDraft.id);
    checkInFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    const dateControl = checkInFormRef.current?.querySelector<HTMLInputElement>('input[type="date"]');
    dateControl?.focus({ preventScroll: true });
    bodyEditDiagnostic("form-rendered", metricDraft.id);
  }, [editingMetricId, metricDraft.id]);

  function applyDate(value: string) {
    const existing = canonicalMetrics.find((metric) => metric.date === value);
    setMetricDraft({
      id: existing?.id,
      date: value,
      weightKg: existing ? String(existing.weightKg) : metricDraft.weightKg,
      waistCm: existing ? String(existing.waistCm) : metricDraft.waistCm,
      neckCm: existing?.neckCm ? String(existing.neckCm) : metricDraft.neckCm,
      chestCm: existing?.chestCm ? String(existing.chestCm) : metricDraft.chestCm,
      thighCm: existing?.thighCm ? String(existing.thighCm) : metricDraft.thighCm,
      notes: existing?.notes || "",
      photoFront: existing?.photoFront || "",
      photoSide: existing?.photoSide || "",
      photoBack: existing?.photoBack || "",
      photoComparability: existing?.photoMetadata?.front?.userMarkedComparability || "unknown",
      lightingConsistency: existing?.photoMetadata?.front?.lightingConsistency || "unknown",
      postureConsistency: existing?.photoMetadata?.front?.postureConsistency || "unknown"
    });
  }

  function editMetric(metric: BodyMetric) {
    bodyEditDiagnostic("edit-handler-entered", metric.id);
    bodyEditDiagnostic("record-located", metric.id);
    setEditingMetricId(metric.id);
    setMetricDraft({
      id: metric.id,
      date: metric.date,
      weightKg: Number.isFinite(metric.weightKg) ? String(metric.weightKg) : "",
      waistCm: Number.isFinite(metric.waistCm) ? String(metric.waistCm) : "",
      neckCm: metric.neckCm === undefined ? "" : String(metric.neckCm),
      chestCm: metric.chestCm === undefined ? "" : String(metric.chestCm),
      thighCm: metric.thighCm === undefined ? "" : String(metric.thighCm),
      notes: metric.notes || "",
      photoFront: metric.photoFront || "",
      photoSide: metric.photoSide || "",
      photoBack: metric.photoBack || "",
      photoComparability: metric.photoMetadata?.front?.userMarkedComparability || "unknown",
      lightingConsistency: metric.photoMetadata?.front?.lightingConsistency || "unknown",
      postureConsistency: metric.photoMetadata?.front?.postureConsistency || "unknown"
    });
    bodyEditDiagnostic("draft-update-requested", metric.id);
  }

  async function updatePhoto(key: "photoFront" | "photoSide" | "photoBack", file?: File) {
    if (!file) return;
    const photo = await resizePhoto(file);
    setMetricDraft({ ...metricDraft, [key]: photo });
  }

  function submitMetric(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (!metricDraft.date || !Number.isFinite(Number(metricDraft.weightKg)) || !Number.isFinite(Number(metricDraft.waistCm))) {
      setValidationMessage("Enter a valid date, weight, and waist measurement before saving.");
      return;
    }
    setValidationMessage("");
    setSubmitting(true);
    addMetric();
    window.setTimeout(() => setSubmitting(false), 0);
  }

  async function deleteCheckIn() {
    if (!deletingMeasurement || deletingCheckIn) return;
    setDeletingCheckIn(true);
    setDeleteError("");
    try {
      const response = await fetch(`/api/body-checkins/${encodeURIComponent(deletingMeasurement.id)}`, { method: "DELETE" });
      const payload = await response.json().catch(() => ({})) as { cleanupIncomplete?: boolean; error?: { message?: string } };
      if (!response.ok) throw new Error(payload.error?.message || "The check-in could not be deleted. Please try again.");
      onDeleteBodyMeasurement(deletingMeasurement);
      setCheckInMessage(payload.cleanupIncomplete ? "The check-in was deleted, but one photo could not be cleaned up." : `Check-in deleted for ${deletingMeasurement.date}.`);
      setDeletingMeasurement(undefined);
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : "The check-in could not be deleted. Please try again.");
    } finally {
      setDeletingCheckIn(false);
    }
  }

  return (
    <section className="tcc-dashboard-width space-y-4 pt-4 pb-40">
      <TccPageHeader title="Body" description="Keep your baseline and dated measurements together in one place." action={<button type="button" onClick={() => { setCheckInMessage(undefined); setEditingMeasurement(undefined); setMeasurementEditorOpen(true); }} className="tcc-btn tcc-btn-primary tcc-focus">Add Check-in</button>} />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="lg:col-span-2"><BodyWeightProgress state={state} today={localDateKey()} onSaveGoal={onSaveGoal} /></div>
        <VisualProgressManagementSummary state={state} onManage={() => { setCheckInMessage(undefined); setEditingMeasurement(undefined); setMeasurementEditorOpen(true); }} />
        <BaselineAssessmentSummary state={state} onOpenEditor={onOpenInitialAssessment} />
        <div className="lg:col-span-2"><MeasurementHistory state={state} onAddMeasurement={() => { setCheckInMessage(undefined); setEditingMeasurement(undefined); setMeasurementEditorOpen(true); }} onOpenMeasurement={(measurement) => { setCheckInMessage(undefined); setEditingMeasurement(measurement); setMeasurementEditorOpen(true); }} showAddAction={false} /></div>
      </div>
      {checkInMessage ? <p role="status" className="rounded-lg border border-aqua/30 bg-[#18181c] p-3 text-sm font-medium text-zinc-100">{checkInMessage}</p> : null}
      {measurementEditorOpen ? <ResponsiveDialog title={editingMeasurement ? "Edit Check-in" : "Add Check-in"} description="Record measurements, notes and optional private progress photos together." onClose={() => setMeasurementEditorOpen(false)}><MeasurementEntryEditor state={state} measurement={editingMeasurement} onGuidanceDismissedChange={onSetPhotoGuidance} onMeasurementsSaved={onSaveBodyMeasurement} onSave={async (measurement) => { await onSaveBodyMeasurement(measurement); setCheckInMessage(editingMeasurement ? `Check-in updated for ${measurement.date}.` : `Check-in saved for ${measurement.date}.`); setMeasurementEditorOpen(false); setEditingMeasurement(undefined); }} onRequestDelete={(measurement) => { setMeasurementEditorOpen(false); setEditingMeasurement(undefined); setDeleteError(""); setDeletingMeasurement(measurement); }} onCancel={() => { setMeasurementEditorOpen(false); setEditingMeasurement(undefined); }} /></ResponsiveDialog> : null}
      {deletingMeasurement ? <ResponsiveDialog title="Delete check-in" description={`Delete this check-in? Measurements, notes and all private progress photos from ${formatLongDate(deletingMeasurement.date)} will be permanently removed.`} onClose={() => { if (!deletingCheckIn) setDeletingMeasurement(undefined); }} footer={<div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setDeletingMeasurement(undefined)} disabled={deletingCheckIn} className="tcc-btn tcc-btn-secondary tcc-focus h-11">Cancel</button><button type="button" onClick={() => void deleteCheckIn()} disabled={deletingCheckIn} className="tcc-btn tcc-focus h-11 bg-ember text-white disabled:opacity-55">{deletingCheckIn ? "Deleting..." : "Delete check-in"}</button></div>}><p className="text-sm text-white/70">This cannot be undone.</p>{deleteError ? <p role="alert" className="mt-3 text-sm text-ember">{deleteError}</p> : null}</ResponsiveDialog> : null}
      {false && <details className="rounded-lg border border-white/10 bg-white/[0.05] p-4">
        <summary className="advanced-checkin-summary flex min-h-14 cursor-pointer items-start gap-3 rounded-md px-1 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua">
          <ChevronRight size={19} className="advanced-checkin-chevron mt-0.5 shrink-0 text-aqua" aria-hidden="true" />
          <span className="min-w-0">
            <span className="block font-bold text-white">Photos &amp; Advanced Check-in</span>
            <span className="mt-1 block text-sm text-white/60">Weekly measurements, progress photos, notes, and photo-consistency tools.</span>
          </span>
        </summary>
        <div className="mt-4 space-y-4">
        <details className="rounded-lg border border-white/10 bg-white/[0.05] p-3 text-sm text-white/65">
          <summary className="cursor-pointer font-semibold text-white">Photo consistency guide</summary>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          {["Same location", "Same lighting", "Same camera height", "Same distance", "Same orientation", "Same posture", "Similar clothing", "Morning before food"].map((item) => (
            <p key={item} className="rounded-md bg-night/55 p-2">{item}</p>
          ))}
          </div>
        </details>
        <form ref={checkInFormRef} onSubmit={submitMetric} noValidate>
      {editingMetricId && existingForDate?.id === editingMetricId && (
        <p role="status" className="mb-3 rounded-lg border border-aqua/30 bg-aqua/10 p-3 text-sm font-semibold text-aqua">
          Editing this historical check-in. Update the values below, then select Update Check-In.
        </p>
      )}
      <label className="block rounded-lg border border-aqua/20 bg-aqua/10 p-3 text-sm">
        <span className="text-aqua">Check-in Sunday</span>
        <input
          type="date"
          value={metricDraft.date}
          onChange={(event) => applyDate(event.target.value)}
          className="mt-2 h-12 w-full rounded-lg border border-white/10 bg-night px-3 text-lg font-bold outline-none focus:border-aqua"
        />
      </label>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <InputBox label="Morning weight kg" value={metricDraft.weightKg} onChange={(value) => setMetricDraft({ ...metricDraft, weightKg: value })} />
        <InputBox label="Waist cm" value={metricDraft.waistCm} onChange={(value) => setMetricDraft({ ...metricDraft, waistCm: value })} />
        <InputBox label="Neck cm" value={metricDraft.neckCm} onChange={(value) => setMetricDraft({ ...metricDraft, neckCm: value })} />
        <InputBox label="Chest cm" value={metricDraft.chestCm} onChange={(value) => setMetricDraft({ ...metricDraft, chestCm: value })} />
        <InputBox label="Thigh cm" value={metricDraft.thighCm} onChange={(value) => setMetricDraft({ ...metricDraft, thighCm: value })} />
      </div>
      <textarea
        value={metricDraft.notes}
        onChange={(event) => setMetricDraft({ ...metricDraft, notes: event.target.value })}
        placeholder="Recovery, sleep, cravings, stress, injuries"
        className="min-h-24 w-full rounded-lg border border-white/[0.07] bg-[#18181c] p-3 outline-none focus:border-aqua"
      />
      <div className="grid grid-cols-3 gap-2">
        <PhotoInput label="Front" value={metricDraft.photoFront} onChange={(file) => updatePhoto("photoFront", file)} />
        <PhotoInput label="Side" value={metricDraft.photoSide} onChange={(file) => updatePhoto("photoSide", file)} />
        <PhotoInput label="Back" value={metricDraft.photoBack} onChange={(file) => updatePhoto("photoBack", file)} />
      </div>
      <details className="rounded-lg border border-white/10 bg-white/[0.05] p-3">
        <summary className="cursor-pointer text-sm font-semibold">Photo comparison metadata</summary>
        <div className="mt-3 space-y-2">
          <label className="flex min-h-12 items-center justify-between gap-3 rounded-md bg-night/55 p-3 text-sm">
            Comparable setup
            <input
              type="checkbox"
              checked={metricDraft.photoComparability === "comparable"}
              onChange={(event) => setMetricDraft({
                ...metricDraft,
                photoComparability: event.target.checked ? "comparable" : "unknown"
              })}
              className="h-5 w-5 accent-[#60a5fa]"
            />
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <PhotoConsistencySelect
              label="Lighting"
              value={metricDraft.lightingConsistency}
              onChange={(value) => setMetricDraft({ ...metricDraft, lightingConsistency: value })}
            />
            <PhotoConsistencySelect
              label="Posture"
              value={metricDraft.postureConsistency}
              onChange={(value) => setMetricDraft({ ...metricDraft, postureConsistency: value })}
            />
          </div>
        </div>
      </details>
      <button type="submit" disabled={submitting} className="flex h-14 w-full items-center justify-center gap-2 rounded-lg bg-chalk font-semibold text-night disabled:opacity-55">
        <CheckCircle2 size={20} />
        {submitting ? "Saving..." : existingForDate ? "Update Check-In" : "Save Check-In"}
      </button>
      {validationMessage && <p role="alert" className="mt-3 rounded-lg border border-ember/30 bg-ember/10 p-3 text-sm font-semibold text-ember">{validationMessage}</p>}
        </form>
        <div className="space-y-2">
        {sorted.map((metric) => (
          <div key={metric.id} className="rounded-lg border border-white/10 bg-white/[0.06] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold">{metric.date}</p>
              <div className="flex items-center gap-1"><p className="text-sm text-aqua">Est. body fat {navyBodyFatEstimate(metric, state.settings.heightCm) || "n/a"}%</p><button type="button" onPointerDown={() => bodyEditDiagnostic("pointer-received", metric.id)} onClick={() => { bodyEditDiagnostic("react-click-received", metric.id); editMetric(metric); }} className="flex h-9 w-9 items-center justify-center rounded-md bg-white/[0.08] text-aqua" aria-label={`Edit check-in for ${metric.date}`}><Pencil size={15} /></button><button type="button" onClick={() => { if (window.confirm(`Delete the body check-in for ${formatLongDate(metric.date)}? This will remove the measurement from synced devices. Local progress photos are handled separately.`)) deleteMetric(metric); }} className="flex h-9 w-9 items-center justify-center rounded-md bg-ember/10 text-ember" aria-label={`Delete check-in for ${metric.date}`}><Trash2 size={15} /></button></div>
            </div>
            <p className="mt-1 text-sm text-white/65">Waist {metric.waistCm} cm, weight {metric.weightKg} kg</p>
            {metric.notes && <p className="mt-2 text-sm text-white/55">{metric.notes}</p>}
            {(metric.photoFront || metric.photoSide || metric.photoBack) && (
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                  ["Front", metric.photoFront],
                  ["Side", metric.photoSide],
                  ["Back", metric.photoBack]
                ].map(([label, photo]) => (
                  <div key={label} className="aspect-[3/4] overflow-hidden rounded-md bg-night/70">
                    {photo ? (
                      <img src={photo} alt={`${label} progress`} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-white/40">{label}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        </div>
        </div>
      </details>}
    </section>
  );
}

function PhotoInput({ label, value, onChange }: { label: string; value: string; onChange: (file?: File) => void }) {
  return (
    <label className="relative flex aspect-[3/4] cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-dashed border-white/20 bg-white/[0.04] text-sm text-white/50">
      {value ? (
        <img src={value} alt={`${label} check-in`} className="h-full w-full object-cover" />
      ) : (
        <span>{label} photo</span>
      )}
      <input
        type="file"
        accept="image/*"
        className="absolute inset-0 opacity-0"
        onChange={(event) => onChange(event.target.files?.[0])}
      />
    </label>
  );
}

function PhotoConsistencySelect({
  label,
  value,
  onChange
}: {
  label: string;
  value: PhotoConsistency;
  onChange: (value: PhotoConsistency) => void;
}) {
  return (
    <label className="block rounded-md bg-night/55 p-3 text-sm">
      <span className="text-white/55">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as PhotoConsistency)}
        className="mt-2 h-10 w-full rounded-md border border-white/10 bg-night px-2"
      >
        <option value="unknown">Not marked</option>
        <option value="consistent">Consistent</option>
        <option value="different">Different</option>
      </select>
    </label>
  );
}

function InputBox({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block rounded-lg bg-white/[0.06] p-3 text-sm">
      <span className="text-white/55">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 h-11 w-full rounded-lg border border-white/[0.07] bg-night px-3 font-semibold tabular-nums outline-none focus:border-aqua"
      />
    </label>
  );
}

function SettingsScreen({
  state,
  updateSetting,
  download,
  exportBackup,
  normalizeBackup,
  replaceBackup,
  clearPersistedState,
  setState,
  openProviderRequest
}: {
  state: AppState;
  updateSetting: <K extends keyof AppState["settings"]>(key: K, value: AppState["settings"][K]) => void;
  download: (filename: string, text: string, type: string) => void;
  exportBackup: () => void;
  normalizeBackup: (value: Partial<AppState>) => AppState;
  replaceBackup: (value: AppState) => boolean;
  clearPersistedState: () => void;
  setState: React.Dispatch<React.SetStateAction<AppState>>;
  openProviderRequest?: number;
}) {
  const [dialog, setDialog] = useState<"profile" | "units" | "assessment" | "equipment" | "training" | "ai" | "backup" | "export" | "privacy" | null>(null);
  const [aiProviderStatus, setAiProviderStatus] = useState<ProviderStatus>();
  const [aiProviderStatusFailed, setAiProviderStatusFailed] = useState(false);
  useEffect(() => { if (openProviderRequest) setDialog("ai"); }, [openProviderRequest]);
  useEffect(() => {
    let active = true;
    setAiProviderStatusFailed(false);
    fetch("/api/ai-provider", { cache: "no-store" })
      .then((response) => response.ok ? response.json() as Promise<ProviderStatus> : Promise.reject(new Error("provider-status")))
      .then((value) => { if (active) setAiProviderStatus(value); })
      .catch(() => { if (active) setAiProviderStatusFailed(true); });
    return () => { active = false; };
  }, [state.aiCoach.preferences.provider, state.aiCoach.preferences.providerMode, state.aiCoach.preferences.visualProgressModel, state.aiCoach.preferences.aiCoachModel]);
  const preferences = effectiveUnitPreferences(state);
  const profileComplete = Boolean(state.userProfile?.heightCm && state.userProfile.primaryGoal && state.userProfile.experienceLevel);
  const assessment = state.initialAssessment;
  const backupAt = state.backup?.lastExportAt || state.lastBackupAt;
  const profileSummary = state.userProfile?.displayName || "Personal details and training preferences";
  const establishedUser = hasEstablishedTrainingHistory(state);
  const assessmentNeedsDate = initialAssessmentNeedsDateConfirmation(state);
  const assessmentStatus = assessmentNeedsDate ? "Needs date" : assessment ? "Complete" : establishedUser ? "Skipped" : "Not set";
  const assessmentSummary = assessment ? (assessmentNeedsDate ? "Confirm the date these starting measurements were taken" : `${assessment.bodyWeightKg} kg · ${assessment.waistCm} cm waist`) : establishedUser ? "Existing training and measurement history found" : "No baseline recorded";
  const equipmentSummary = state.equipmentProfiles?.length ? `${state.equipmentProfiles.length} equipment profile${state.equipmentProfiles.length === 1 ? "" : "s"}` : "No equipment profiles";
  const selectedProvider = state.aiCoach.preferences.provider || "gemini";
  const aiEnabled = Boolean(state.aiCoach.preferences.enabled || state.aiCoach.preferences.visualProgressAIEnabled);
  const providerReadiness = resolveAIProviderReadiness(state.aiCoach.preferences, aiProviderStatus, aiProviderStatusFailed);
  const aiStatus = !aiEnabled ? "Off" : providerReadinessLabel(providerReadiness);
  const providerLabel = selectedProvider === "gemini" ? "Google Gemini" : "OpenAI";
  const saveProfile = (userProfile: NonNullable<AppState["userProfile"]>) => { setState((current) => ({ ...current, userProfile })); setDialog(null); };
  const saveUnits = (preferencesValue: Parameters<typeof writeUnitPreferences>[1]) => { setState((current) => writeUnitPreferences(current, preferencesValue)); setDialog(null); };
  const saveAssessment = (initialAssessment: NonNullable<AppState["initialAssessment"]>) => { setState((current) => ({ ...current, initialAssessment })); setDialog(null); };
  async function clearLocalDeviceData() {
    if (!window.confirm("Clear this browser's local TCC data? Export a backup first if you may need it.")) return;
    const client = createSupabaseBrowserClient();
    if (client) { const { data } = await client.auth.getUser(); if (data.user) await clearCloudMutations(data.user.id); }
    clearPersistedState();
    window.location.reload();
  }
  const badge = (value: string) => value === "On" || value === "Ready" ? <TccBadge tone="success">{value}</TccBadge> : value === "Needs attention" || value === "Needs date" || value === "Incomplete" ? <TccBadge tone="attention">{value}</TccBadge> : value === "Complete" ? <TccBadge tone="active">Complete</TccBadge> : value === "Not set" || value === "Off" ? <TccBadge tone="neutral">{value}</TccBadge> : null;
  return <section className="tcc-reading-width pb-40 pt-4">
    <div className="settings-screen w-full max-w-[60rem] space-y-3">
    <TccPageHeader title="Settings" description="Your account, preferences and data controls." />
    <AccountSettingsPanel compact state={state} onHydrate={setState} onExportBackup={exportBackup} />
    <SettingsGroup title="Personal settings">
      <SettingsRow icon={<ShieldCheck size={17} />} title="Profile" summary={profileSummary} status={profileComplete ? "Complete" : "Incomplete"} onClick={() => setDialog("profile")} badge={badge} />
      <SettingsRow icon={<Settings size={17} />} title="Units" summary={`${preferences.weightUnit === "kg" ? "Kilograms" : "Pounds"} · ${preferences.measurementUnit === "cm" ? "Metric" : "Imperial"}`} status="Configured" onClick={() => setDialog("units")} badge={badge} />
      <SettingsRow icon={<LineChart size={17} />} title="Initial Assessment" summary={assessmentSummary} status={assessmentStatus} onClick={() => setDialog("assessment")} badge={badge} />
      <SettingsRow icon={<Dumbbell size={17} />} title="Equipment environments" summary={equipmentSummary} status={state.equipmentProfiles?.length ? "Configured" : "Not set"} onClick={() => setDialog("equipment")} badge={badge} />
      <SettingsRow icon={<Settings size={17} />} title="Training preferences" summary="Calories, bodyweight and workout defaults" status="Configured" onClick={() => setDialog("training")} badge={badge} />
      <SettingsRow icon={<Info size={17} />} title="Photo guidance" summary="Show the setup guide before camera capture" status={state.settings.photoGuidanceDismissed ? "Hidden" : "Shown"} onClick={() => updateSetting("photoGuidanceDismissed", !state.settings.photoGuidanceDismissed)} badge={badge} />
    </SettingsGroup>
    <SettingsGroup title="AI & privacy">
      <SettingsRow icon={<HeartPulse size={17} />} title="AI Coach" summary={providerLabel} status={aiStatus} onClick={() => setDialog("ai")} badge={badge} />
      <SettingsRow icon={<ShieldCheck size={17} />} title="Privacy & Deletion" summary="Privacy, account deletion and data controls" status="Manage" onClick={() => setDialog("privacy")} badge={badge} />
    </SettingsGroup>
    <SettingsGroup title="Data management">
      <SettingsRow icon={<DatabaseBackup size={17} />} title="Backup & Restore" summary={backupAt ? `Last backup ${new Date(backupAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "Create or restore a backup"} status={backupAt ? "Available" : "Not set"} onClick={() => setDialog("backup")} badge={badge} />
      <SettingsRow icon={<Download size={17} />} title="Data Export" summary="Export selected data for external review" status="Available" onClick={() => setDialog("export")} badge={badge} />
    </SettingsGroup>
    {dialog === "profile" ? <ResponsiveDialog title="Profile" description="Personal details and training preferences." onClose={() => setDialog(null)}><ProfileEditor profile={state.userProfile} onSave={saveProfile} /></ResponsiveDialog> : null}
    {dialog === "units" ? <ResponsiveDialog title="Units" description="Choose how measurements are displayed. Stored source values are unchanged." onClose={() => setDialog(null)}><UnitsEditor state={state} onSave={saveUnits} /></ResponsiveDialog> : null}
    {dialog === "assessment" ? <ResponsiveDialog title="Initial Assessment" description="Record your starting measurements. This is separate from dated check-ins." onClose={() => setDialog(null)}><InitialAssessmentEditor state={state} onSave={saveAssessment} /></ResponsiveDialog> : null}
    {dialog === "equipment" ? <ResponsiveDialog title="Equipment environments" description="Create reusable profiles for your gym, home or travel equipment." onClose={() => setDialog(null)}><EquipmentProfilesList profiles={state.equipmentProfiles || []} programmeReferenceCount={(profileId) => ({ programmes: state.programmes.filter((programme) => programme.equipmentProfileId === profileId).length, workoutDays: state.programmes.reduce((count, programme) => count + programme.templates.filter((template) => template.equipmentProfileId === profileId).length, 0) })} onSave={(profile) => setState((current) => ({ ...current, equipmentProfiles: [...(current.equipmentProfiles || []).filter((item) => item.id !== profile.id), profile] }))} onDelete={(profileId) => setState((current) => ({ ...current, equipmentProfiles: (current.equipmentProfiles || []).filter((profile) => profile.id !== profileId) }))} /></ResponsiveDialog> : null}
    {dialog === "training" ? <ResponsiveDialog title="Training preferences" description="Adjust the defaults used by workout summaries." onClose={() => setDialog(null)}><div className="space-y-3"><div className="grid grid-cols-2 gap-2"><SettingNumber label="Bodyweight kg" value={state.settings.bodyweightKg} onChange={(value) => updateSetting("bodyweightKg", value)} /><SettingNumber label="Height cm" value={state.settings.heightCm} onChange={(value) => updateSetting("heightCm", value)} /><SettingNumber label="Treadmill incline" value={state.settings.treadmillIncline} onChange={(value) => updateSetting("treadmillIncline", value)} /><SettingNumber label="Leg press jump kg" value={state.settings.legPressIncrementKg} onChange={(value) => updateSetting("legPressIncrementKg", value)} /></div><button type="button" onClick={() => updateSetting("showCalories", !state.settings.showCalories)} className={`flex h-11 w-full items-center justify-between rounded-md px-3 font-semibold ${state.settings.showCalories ? "bg-chalk text-night" : "bg-[#18181c] text-zinc-200"}`}>Show estimated calories<ChevronRight size={18} /></button><button type="button" onClick={() => updateSetting("keepScreenAwake", state.settings.keepScreenAwake === false)} className={`flex h-11 w-full items-center justify-between rounded-md px-3 font-semibold ${state.settings.keepScreenAwake !== false ? "bg-chalk text-night" : "bg-[#18181c] text-zinc-200"}`}>Keep screen awake during workouts<ChevronRight size={18} /></button></div></ResponsiveDialog> : null}
    {dialog === "ai" ? <ResponsiveDialog title="AI Coach" description="Control AI analysis and shared information." onClose={() => setDialog(null)}><AICoachSettingsPanel state={state} setState={setState} openProviderRequest={openProviderRequest} /></ResponsiveDialog> : null}
    {dialog === "backup" ? <ResponsiveDialog title="Backup & Restore" description="Create or restore a protected copy of your TCC data." onClose={() => setDialog(null)}><div className="space-y-3"><div className="grid grid-cols-2 gap-2"><button type="button" onClick={exportBackup} className="flex h-11 items-center justify-center gap-2 rounded-md bg-aqua font-bold text-night"><Download size={16} />Export JSON</button><button type="button" onClick={() => download("body-metrics.csv", exportCsv(checkInsAsLegacyMetrics(bodyCheckIns(state))), "text/csv")} className="flex h-11 items-center justify-center gap-2 rounded-md bg-white/[0.08] font-bold text-white"><Download size={16} />Export CSV</button></div><BackupRestorePanel state={state} normalize={normalizeBackup} onReplace={replaceBackup} /></div></ResponsiveDialog> : null}
    {dialog === "export" ? <ResponsiveDialog title="Data Export" description="Select data for external review. TCC does not analyse this export." onClose={() => setDialog(null)}><ExternalCoachExportPanel state={state} /></ResponsiveDialog> : null}
    {dialog === "privacy" ? <ResponsiveDialog title="Privacy & Deletion" description="Review privacy information and manage local or cloud data." onClose={() => setDialog(null)}><div className="space-y-3"><div className="flex flex-wrap gap-3 text-sm text-aqua"><a href="/privacy" className="underline">Privacy</a><a href="/terms" className="underline">Terms</a><a href="/deletion" className="underline">Deletion instructions</a></div><p className="rounded-md bg-night/55 p-3 text-sm text-white/65">Local TCC data and cloud account data are managed separately. Google Health connection controls remain in Accounts &amp; Connections.</p><p className="rounded-md border border-white/10 bg-night/55 p-3 text-sm text-white/65"><span className="font-semibold text-white">Progress photos</span><br />Stored privately in your TCC account and excluded from backups. No AI provider receives them in this sprint.</p><button type="button" onClick={() => void clearLocalDeviceData()} className="h-11 w-full rounded-md border border-ember/35 bg-ember/10 font-bold text-ember">Clear local device data</button></div></ResponsiveDialog> : null}
    </div>
  </section>;
}

function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) { return <section className="space-y-1.5" aria-labelledby={`${title.replace(/[^a-z]+/gi, "-").toLowerCase()}-heading`}><h3 id={`${title.replace(/[^a-z]+/gi, "-").toLowerCase()}-heading`} className="px-1 pt-2 text-xs font-bold uppercase tracking-[0.14em] text-aqua">{title}</h3><div className="divide-y divide-white/10 rounded-md border border-white/10 bg-white/[0.045] px-2">{children}</div></section>; }
function SettingsRow({ icon, title, summary, status, onClick, badge }: { icon: React.ReactNode; title: string; summary: string; status: string; onClick: () => void; badge: (value: string) => React.ReactNode }) { const statusBadge = badge(status); return <button type="button" onClick={onClick} className="tcc-focus tcc-row-interactive flex min-h-14 w-full items-center gap-2.5 rounded-md px-1.5 py-2 text-left"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-aqua/10 text-aqua" aria-hidden="true">{icon}</span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-white sm:text-base">{title}</span><span className="block truncate text-xs text-white/55">{summary}</span></span>{statusBadge ? <span className="shrink-0">{statusBadge}</span> : null}<ChevronRight size={17} className="shrink-0 text-white/40" aria-hidden="true" /></button>; }

function SettingNumber({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="block rounded-lg bg-white/[0.06] p-3 text-sm">
      <span className="text-white/55">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-2 h-11 w-full rounded-lg border border-white/10 bg-night px-3 font-bold outline-none focus:border-aqua"
      />
    </label>
  );
}

function labelStatus(status: WorkoutSession["results"][number]["status"]): string {
  const labels: Record<WorkoutSession["results"][number]["status"], string> = {
    done: "Done",
    failed: "Failed",
    tooEasy: "Too Easy",
    tooHard: "Too Hard"
  };
  return labels[status];
}

function deloadSets(exercise: Exercise): number {
  if (exercise.type === "cardio") return exercise.targetSets;
  return Math.max(1, Math.ceil(exercise.targetSets * 0.6));
}

function waistProgress(latest: BodyMetric | undefined, start: BodyMetric | undefined, state: AppState) {
  if (!latest || !start) return { label: "0%" };
  const currentDrop = Math.max(0, start.waistCm - latest.waistCm);
  const dropToLowerGoal = start.waistCm - state.settings.goalWaistMinCm;
  const dropToUpperGoal = start.waistCm - state.settings.goalWaistMaxCm;
  if (currentDrop <= 0 || dropToLowerGoal <= 0 || dropToUpperGoal <= 0) return { label: "0%" };
  const lowerPercent = Math.min(100, Math.round((currentDrop / dropToLowerGoal) * 100));
  const upperPercent = Math.min(100, Math.round((currentDrop / dropToUpperGoal) * 100));
  return {
    label: lowerPercent === upperPercent ? `${lowerPercent}%` : `${lowerPercent}-${upperPercent}%`
  };
}

function latestSundayIso(date = new Date()): string {
  const sunday = new Date(date);
  sunday.setDate(date.getDate() - date.getDay());
  return localDateKey(sunday);
}

function formatProgrammeDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long"
  }).format(date);
}

function formatShortDate(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short"
  }).format(parseLocalDate(date));
}

function formatMonthYear(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" }).format(parseLocalDate(date));
}

function formatWeekRange(start: string | undefined, end: string | undefined): string {
  if (!start || !end) return "Select a week";
  const startDate = parseLocalDate(start);
  const endDate = parseLocalDate(end);
  const sameMonth = startDate.getFullYear() === endDate.getFullYear() && startDate.getMonth() === endDate.getMonth();
  const startLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: sameMonth ? undefined : "short" }).format(startDate);
  const endLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(endDate);
  return `${startLabel}–${endLabel}`;
}

function normalizeState(state: Partial<AppState>): AppState {
  const migrated = migratePackage2State(state);
  const programmes = migrated.programmes || [];
  const templates = allProgrammeTemplates(programmes);
  const history = reconcileAllProgrammeProgression(migrated.progression, migrated.sessions || [], programmes);
  const progression = mergeProgression(history.progression, templates, migrated.deloadDates || []);
  return {
    schemaVersion: 7,
    programmes,
    activeProgrammeId: migrated.activeProgrammeId,
    workoutReschedules: migrated.workoutReschedules || [],
    sessions: history.sessions,
    metrics: [],
    tombstones: migrated.tombstones || [],
    settings: { ...defaultSettings, ...(migrated.settings || {}) },
    userProfile: migrated.userProfile,
    equipmentProfiles: migrated.equipmentProfiles || [],
    initialAssessment: migrated.initialAssessment,
    bodyMeasurements: normalizeBodyCheckIns(migrated.bodyMeasurements, migrated.metrics),
    visualProgress: migrated.visualProgress || { baselineCheckInId: null },
    bodyGoal: migrated.bodyGoal,
    exerciseNotes: migrated.exerciseNotes || {},
    deloadDates: migrated.deloadDates || [],
    progression,
    aiCoach: normalizeAICoachState(migrated.aiCoach),
    lastBackupAt: migrated.lastBackupAt,
    backup: {
      lastExportAt: migrated.backup?.lastExportAt || migrated.lastBackupAt,
      lastMeaningfulChangeAt: migrated.backup?.lastMeaningfulChangeAt,
      reminderSnoozedUntil: migrated.backup?.reminderSnoozedUntil
    },
    doneHelpDismissed: migrated.doneHelpDismissed,
    doneSuccessCount: migrated.doneSuccessCount || 0
  };
}

function dedupeMetrics(metrics: BodyMetric[]): BodyMetric[] {
  const byDate = new Map<string, BodyMetric>();
  metrics.forEach((metric) => {
    const current = byDate.get(metric.date);
    if (!current || bodyMetricSortKey(metric) >= bodyMetricSortKey(current)) byDate.set(metric.date, metric);
  });
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function bodyMetricSortKey(metric: BodyMetric) {
  const completeness = [metric.weightKg, metric.waistCm, metric.neckCm, metric.chestCm, metric.thighCm, metric.notes, metric.photoMetadata].filter((value) => value !== undefined && value !== null && value !== "").length;
  return `${metric.updatedAt || metric.date}::${String(completeness).padStart(2, "0")}`;
}

function bodyMetricFingerprint(metric: BodyMetric) {
  const { updatedAt: _updatedAt, cloudUpdatedAt: _cloudUpdatedAt, ...durable } = metric;
  return JSON.stringify(durable);
}

function bodySubmitDiagnostic(stage: string, id: string, editMode: boolean) {
  let debug = false;
  try { debug = typeof window !== "undefined" && window.localStorage.getItem("tcc-sync-debug") === "1"; } catch { return; }
  if (!debug) return;
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = Math.imul(31, hash) + id.charCodeAt(index) | 0;
  console.info("[TCC body submit]", { stage, editMode, recordIdHash: (hash >>> 0).toString(16) });
}

function bodyEditDiagnostic(stage: string, id?: string, details?: Record<string, number>) {
  let debug = false;
  try { debug = typeof window !== "undefined" && window.localStorage.getItem("tcc-sync-debug") === "1"; } catch { return; }
  if (!debug) return;
  const recordIdHash = id ? hashDiagnosticId(id) : undefined;
  console.info("[TCC body edit]", { stage, recordIdHash, ...details });
}

function hashDiagnosticId(id: string) {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = Math.imul(31, hash) + id.charCodeAt(index) | 0;
  return (hash >>> 0).toString(16);
}

function formatLongDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(parseLocalDate(value));
}

function buildInitialProgression(templates: WorkoutTemplate[]): AppState["progression"] {
  return Object.fromEntries(
    templates.flatMap((template) =>
      template.exercises.map((exercise) => [exercise.id, initialProgressionState(exercise)])
    )
  );
}

function mergeProgression(
  savedProgression: AppState["progression"],
  templates: WorkoutTemplate[],
  deloadDates: string[]
): AppState["progression"] {
  const latestSavedDeload = [...deloadDates].sort().at(-1);
  return Object.fromEntries(
    templates.flatMap((template) =>
      template.exercises.map((exercise) => {
        const saved = normalizeProgressionState(exercise, savedProgression[exercise.id]);
        return [
          exercise.id,
          {
            ...saved,
            consecutiveDoneCount: saved?.consecutiveDoneCount ?? 0,
            consecutiveFailCount: saved?.consecutiveFailCount ?? 0,
            currentTargetWeightKg: saved?.currentTargetWeightKg ?? exercise.targetWeightKg,
            lastConfirmedLoadKg: saved?.lastConfirmedLoadKg ?? saved?.currentTargetWeightKg ?? exercise.targetWeightKg,
            lastDeloadDate: saved?.lastDeloadDate ?? latestSavedDeload,
            requiredSuccesses: saved?.requiredSuccesses ?? normalizeProgressionState(exercise).requiredSuccesses,
            loadIncrementKg: saved?.loadIncrementKg ?? normalizeProgressionState(exercise).loadIncrementKg,
            progressionMode: saved?.progressionMode ?? normalizeProgressionState(exercise).progressionMode,
            equipmentType: saved?.equipmentType ?? normalizeProgressionState(exercise).equipmentType,
            minimumLoadKg: saved?.minimumLoadKg ?? 0,
            outcomeHistory: saved?.outcomeHistory ?? [],
            newlyIncreased: saved?.newlyIncreased ?? false,
            nextSessionPlan: saved?.nextSessionPlan ?? "repeat",
            tempoProgressionCount: saved?.tempoProgressionCount ?? 0
          }
        ];
      })
    )
  );
}

function applyProgramDeload(
  templates: WorkoutTemplate[],
  progression: AppState["progression"],
  today: string
): AppState["progression"] {
  const next = { ...progression };
  templates.forEach((template) => {
    template.exercises.forEach((exercise) => {
      if (!isWeightProgressionEligible(exercise)) return;
      const current = next[exercise.id] || initialProgressionState(exercise);
      if (isAutomaticDeloadActive(current, today)) return;
      next[exercise.id] = startAutomaticDeload(current, today, exercise);
    });
  });
  return next;
}

function resizePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("Could not load image"));
      image.onload = () => {
        const maxSide = 900;
        const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
        const width = Math.round(image.width * scale);
        const height = Math.round(image.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("Could not resize image"));
          return;
        }
        context.drawImage(image, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
