"use client";

import {
  BrainCircuit,
  Check,
  ChevronDown,
  RefreshCcw,
  ShieldCheck,
  Trash2,
  X
} from "lucide-react";
import { Dispatch, SetStateAction, useEffect, useMemo, useState } from "react";
import {
  AICoachApiResponse,
  aiCoachPrimaryAction,
  buildAICoachSnapshot,
  decideAICoachRun,
  deleteAICoachHistory,
  fingerprintCoachInput,
  highestPriorityAICoachAction,
  isPersistableAICoachReport,
  latestAICoachReport,
  mergeCanonicalAICoachHistory,
  nextAICoachReviewDate,
  removePhotoAnalysisFromReport,
  saveAICoachReport
} from "@/lib/ai-coach";
import {
  photoFingerprintDescriptors,
  PhotoComparisonMode,
  prepareCoachPhotos,
  selectProgressPhotos
} from "@/lib/photo-analysis";
import { AICoachPreferences, AICoachReport, AppState, BodyMetric, ProgressPhotoView } from "@/lib/types";
import { bodyCheckIns, checkInsAsLegacyMetrics } from "@/lib/body-checkins";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { modelDefinition, modelsForFeature } from "@/lib/ai/model-registry";
import { AI_COACH_PROMPT_ID, AI_COACH_PROMPT_VERSION } from "@/lib/ai/prompts/ai-coach";
import { providerReadinessLabel, resolveAIProviderReadiness, type ProviderStatus } from "@/lib/ai-provider-readiness";
import { compactAICoachSummary, explainAICoachConfidence, presentAICoachListItem } from "@/lib/ai-coach-presentation";

type StateSetter = Dispatch<SetStateAction<AppState>>;
type GeminiDiagnosticResult = {
  testId: string;
  success: boolean;
  durationMs: number;
  providerStatus?: number;
  providerReason?: string;
  retryAfterSeconds?: number;
  retryable: boolean;
  category: "success" | "rate-limit" | "quota" | "invalid-request" | "authentication" | "permission" | "provider-unavailable" | "unknown";
  conclusion: string;
  schema?: { bytes: number; properties: number; required: number; maxDepth: number };
};

const GEMINI_DIAGNOSTIC_TESTS = [
  ["plain-generation", "Plain generation", "Confirms API key, model and endpoint connectivity."],
  ["json-mime-only", "JSON mode", "Confirms application/json response mode."],
  ["minimal-schema", "Minimal schema", "Confirms basic structured output."],
  ["minimal-schema-additional-properties", "Additional properties", "Confirms additionalProperties: false support."],
  ["production-schema", "Production V1 schema", "Confirms Gemini accepts the compact V1 report directly."],
  ["schema-isolation-identity", "Schema branch · identity", "Manual isolation: report identity and status fields."],
  ["schema-isolation-summary", "Schema branch · summary", "Manual isolation: executive summary."],
  ["schema-isolation-findings", "Schema branch · findings", "Manual isolation: concise findings and references."],
  ["schema-isolation-priority-actions", "Schema branch · actions", "Manual isolation: priority action fields."],
  ["schema-isolation-coverage", "Schema branch · coverage", "Manual isolation: coverage list."],
  ["schema-isolation-limitations", "Schema branch · limitations", "Manual isolation: limitations list."]
] as const;

let providerStatusCache: ProviderStatus | undefined;
let providerStatusRequest: Promise<ProviderStatus> | undefined;

function loadProviderStatus(forceRefresh = false): Promise<ProviderStatus> {
  if (forceRefresh) providerStatusCache = undefined;
  if (!forceRefresh && providerStatusCache) return Promise.resolve(providerStatusCache);
  if (!forceRefresh && providerStatusRequest) return providerStatusRequest;

  const request = fetch("/api/ai-provider", { cache: "no-store" })
    .then((response) => response.ok ? response.json() as Promise<ProviderStatus> : Promise.reject(new Error("provider-status")))
    .then((value) => {
      if (providerStatusRequest === request) providerStatusCache = value;
      return value;
    })
    .finally(() => {
      if (providerStatusRequest === request) providerStatusRequest = undefined;
    });
  providerStatusRequest = request;
  return request;
}

function selectedCategoryLabels(preferences: AICoachPreferences): string[] {
  return [
    "Goal and report period",
    preferences.includeBodyMeasurements ? "Body measurements" : "",
    preferences.includeWorkoutHistory ? "Workout and progression history" : "",
    preferences.includeWeeklyVolumeAudit ? "Weekly Volume Audit" : "",
    preferences.includeCheckInNotes ? "Check-in notes" : "",
    preferences.includeProgressPhotos ? "Progress photos" : "",
    "Previous AI Coach report, when available"
  ].filter(Boolean);
}

function statusTone(status: AICoachReport["overallStatus"]): string {
  if (status === "Good progress") return "border-aqua/30 bg-[#18181c] text-aqua";
  if (status === "Slow progress" || status === "Insufficient data") return "border-aqua/25 bg-aqua/10 text-aqua";
  return "border-ember/30 bg-ember/10 text-ember";
}

function reportSummary(report: AICoachReport): string {
  return report.executiveSummary || report.summary || "No report summary is available.";
}

function reportActions(report: AICoachReport) {
  return report.priorityActions || report.recommendations?.map((item) => ({
    priority: item.priority,
    action: item.action || item.recommendation,
    reason: item.reason
  })) || [];
}

function latestCanonicalProgressReport(state: AppState): AICoachReport | undefined {
  const persistedIds = new Set(state.aiCoach.persistedReportIds);
  return state.aiCoach.reports
    .filter((report) => persistedIds.has(report.id) && isPersistableAICoachReport(report))
    .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))[0];
}

function AIOverviewSurface({
  preferences,
  readiness,
  canonicalLatest,
  canonicalStale,
  hasHistory,
  primaryAction,
  loading,
  error,
  regenerationError,
  notice,
  onOpenReport,
  onRun,
  onOpenSettings,
  onDismissRegenerationError
}: {
  preferences: AICoachPreferences;
  readiness: ReturnType<typeof resolveAIProviderReadiness>;
  canonicalLatest?: AICoachReport;
  canonicalStale: boolean;
  hasHistory: boolean;
  primaryAction: ReturnType<typeof aiCoachPrimaryAction>;
  loading: boolean;
  error: string;
  regenerationError: string;
  notice: string;
  onOpenReport: () => void;
  onRun: () => void;
  onOpenSettings: () => void;
  onDismissRegenerationError: () => void;
}) {
  if (!preferences.enabled && !canonicalLatest) return null;
  const dateLabel = canonicalLatest ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(canonicalLatest.generatedAt)) : "";
  const actionButton = primaryAction.kind === "run" ? <button type="button" onClick={onRun} disabled={loading} className="tcc-btn tcc-btn-primary min-h-11 flex-1"><RefreshCcw size={16} className={loading ? "animate-pulse" : ""} />{loading ? "Analysing" : "Run analysis"}</button> : <button type="button" onClick={onOpenSettings} className="tcc-btn tcc-btn-secondary min-h-11 flex-1">Review settings</button>;
  return <section className="rounded-lg border border-aqua/25 bg-aqua/10 p-3 sm:p-4">
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-2"><BrainCircuit size={18} className="text-aqua" /><h3 className="font-bold text-aqua">AI Coach</h3></div>
      <span className={`rounded-full px-2 py-1 text-xs font-bold ${readiness === "ready" ? "border border-aqua/30 bg-aqua/10 text-aqua" : "bg-white/10 text-white/65"}`}>{providerReadinessLabel(readiness)}</span>
    </div>
    {readiness === "checking" ? <p className="mt-3 rounded-md bg-night/60 p-3 text-sm text-white/65">Checking availability…</p> : null}
    {readiness !== "checking" && readiness !== "ready" ? <div className="mt-3 rounded-md border border-ember/25 bg-ember/10 p-3 text-sm text-ember"><p className="font-semibold">AI Coach needs attention</p><p className="mt-1">{readiness === "not-configured" ? "Connect a provider in Settings to run an analysis." : readiness === "managed-unavailable" ? "Add a personal API key in Settings to use AI Coach." : "Review the AI provider connection in Settings."}</p><button type="button" onClick={onOpenSettings} className="tcc-focus mt-2 font-bold underline underline-offset-4">Review settings</button></div> : null}
    {readiness === "ready" && canonicalLatest && !canonicalStale ? <div className="mt-3"><p className="font-semibold">{canonicalLatest.overallStatus}</p><p className="mt-1 text-xs text-white/55">Current analysis · {dateLabel}</p><p className="mt-3 text-sm text-white/80">{compactAICoachSummary(reportSummary(canonicalLatest))}</p><button type="button" onClick={onOpenReport} className="tcc-focus mt-3 font-bold text-aqua">Review analysis</button></div> : null}
    {readiness === "ready" && canonicalLatest && canonicalStale ? <div className="mt-3"><p className="font-semibold">Analysis needs refreshing</p><p className="mt-1 text-sm text-white/65">The latest saved analysis no longer matches your current data.</p><button type="button" onClick={onOpenReport} className="tcc-focus mt-3 font-bold text-aqua">Review analysis</button></div> : null}
    {readiness === "ready" && !canonicalLatest && preferences.enabled ? <div className="mt-3"><p className="font-semibold">{hasHistory ? "No current analysis" : "No analysis yet"}</p><p className="mt-1 text-sm text-white/65">{hasHistory ? "Saved local analysis remains available in the detail view, but is not current canonical advice." : "Run an analysis for a concise review of your recent training."}</p><div className="mt-3 flex">{hasHistory ? <button type="button" onClick={onOpenReport} className="tcc-btn tcc-btn-secondary min-h-11 flex-1">Review analysis</button> : actionButton}</div></div> : null}
    {error ? <p className="mt-3 rounded-md border border-ember/25 bg-ember/10 p-3 text-sm text-ember">{error}</p> : null}
    {regenerationError ? <div role="alert" className="mt-3 flex items-center justify-between gap-3 rounded-md border border-ember/25 bg-ember/10 p-3 text-sm text-ember"><p>{regenerationError}</p><button type="button" onClick={onDismissRegenerationError} className="tcc-focus shrink-0 rounded px-2 py-1 text-xs font-bold text-ember">Dismiss</button></div> : null}
    {notice ? <p className="mt-3 rounded-lg border border-aqua/30 bg-[#18181c] p-3 text-sm text-zinc-200">{notice}</p> : null}
  </section>;
}

export function AICoachTodayCard({
  report,
  showRefreshStatus = false,
  onOpen
}: {
  report?: AICoachReport;
  showRefreshStatus?: boolean;
  onOpen: () => void;
}) {
  if (!report && !showRefreshStatus) return null;
  if (!report) {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label="Review analysis in Progress"
        className="min-h-11 w-full rounded-lg border border-white/10 bg-white/[0.04] p-3 text-left transition-colors hover:bg-white/[0.07]"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold text-white/80">
            <BrainCircuit size={18} className="text-aqua" />
            AI Coach analysis needs refreshing
          </div>
          <ChevronDown size={18} className="shrink-0 -rotate-90 text-aqua" />
        </div>
        <p className="mt-1 text-sm text-white/55">Your latest analysis is available in Progress, but no longer matches your current data.</p>
        <span className="mt-2 inline-block text-sm font-bold text-aqua">Review analysis</span>
      </button>
    );
  }
  const action = highestPriorityAICoachAction(reportActions(report))?.action || "Review the latest weekly report.";
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full rounded-lg border p-4 text-left ${statusTone(report.overallStatus)}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 font-bold">
          <BrainCircuit size={18} />
          Weekly coach: {report.overallStatus}
        </div>
        <ChevronDown size={18} className="-rotate-90" />
      </div>
      <p className="mt-2 text-sm text-white/75">{action}</p>
      <p className="mt-2 text-xs text-white/50">Next review {nextAICoachReviewDate(report.periodEnd)}</p>
    </button>
  );
}

export function AICoachProgressPanel({
  state,
  setState,
  onOpenSettings
}: {
  state: AppState;
  setState: StateSetter;
  onOpenSettings: () => void;
}) {
  const [showConsent, setShowConsent] = useState(false);
  const [showFullReport, setShowFullReport] = useState(false);
  const [selectedHistoryReportId, setSelectedHistoryReportId] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [regenerationError, setRegenerationError] = useState("");
  const [isRegeneration, setIsRegeneration] = useState(false);
  const [notice, setNotice] = useState("");
  const [transientReport, setTransientReport] = useState<AICoachReport>();
  const [photoMode, setPhotoMode] = useState<PhotoComparisonMode>("previous");
  const [baselineCheckInId, setBaselineCheckInId] = useState("");
  const [providerStatus, setProviderStatus] = useState<ProviderStatus | undefined>(providerStatusCache);
  const [providerStatusFailed, setProviderStatusFailed] = useState(false);
  const preferences = state.aiCoach.preferences;
  const canonicalMetrics = useMemo(() => checkInsAsLegacyMetrics(bodyCheckIns(state)), [state]);
  const readiness = resolveAIProviderReadiness(preferences, providerStatus, providerStatusFailed);
  const primaryAction = aiCoachPrimaryAction(state.aiCoach, readiness);
  const snapshot = useMemo(() => buildAICoachSnapshot(state, preferences), [state, preferences]);
  const photoSelection = useMemo(
    () =>
      preferences.includeProgressPhotos
        ? selectProgressPhotos(canonicalMetrics, photoMode, baselineCheckInId)
        : selectProgressPhotos([], "latest"),
    [baselineCheckInId, canonicalMetrics, photoMode, preferences.includeProgressPhotos]
  );
  const fingerprint = useMemo(
    () => fingerprintCoachInput(snapshot, [...photoFingerprintDescriptors(photoSelection), { provider: preferences.provider || "gemini", model: preferences.aiCoachModel || preferences.providerModel || "gemini-3.6-flash", promptId: AI_COACH_PROMPT_ID, promptVersion: AI_COACH_PROMPT_VERSION, schemaVersion: 4 }]),
    [photoSelection, snapshot, preferences.aiCoachModel, preferences.provider, preferences.providerModel]
  );
  const storedLatest = latestAICoachReport(state.aiCoach);
  const latest = transientReport || storedLatest;
  const canonicalLatest = latestCanonicalProgressReport(state);
  const canonicalStale = Boolean(canonicalLatest && canonicalLatest.inputFingerprint !== fingerprint);
  const detailReport = selectedHistoryReportId
    ? state.aiCoach.reports.find((report) => report.id === selectedHistoryReportId) || latest
    : latest;
  const samePeriod = Boolean(
    latest &&
      latest.periodStart === snapshot.currentPeriod.periodStart &&
      latest.periodEnd === snapshot.currentPeriod.periodEnd
  );

  useEffect(() => {
    let active = true;
    loadProviderStatus()
      .then((providerStatus) => {
        if (!active) return;
        setProviderStatus(providerStatus);
        setProviderStatusFailed(false);
      })
      .catch(() => {
        if (active) setProviderStatusFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  function refreshProviderReadiness() {
    setProviderStatus(undefined);
    setProviderStatusFailed(false);
    void loadProviderStatus(true)
      .then((nextStatus) => {
        setProviderStatus(nextStatus);
        setProviderStatusFailed(false);
      })
      .catch(() => setProviderStatusFailed(true));
  }

  function beginAnalysis(forceRefresh = false) {
    setError("");
    setRegenerationError("");
    setNotice("");
    const decision = decideAICoachRun(
      state.aiCoach,
      fingerprint,
      snapshot.currentPeriod.periodStart,
      snapshot.currentPeriod.periodEnd,
      forceRefresh,
      readiness
    );
    if (decision.kind === "disabled") {
      setError("AI Coach is disabled. Enable it in Settings to run an analysis.");
      return;
    }
    if (decision.kind === "not-configured") {
      setError("Set up AI Coach in Settings before running an analysis.");
      return;
    }
    if (decision.kind === "cached") {
      setTransientReport(decision.report);
      setShowFullReport(true);
      setNotice("Cached report: the selected evidence, provider, model and report contract are unchanged. No API call was made.");
      return;
    }
    setIsRegeneration(Boolean(latest) && (forceRefresh || decision.kind === "confirm-regeneration"));
    setShowConsent(true);
  }

  async function confirmAnalysis() {
    setLoading(true);
    setError("");
    setRegenerationError("");
    setNotice("");
    setShowConsent(false);
    setState((current) => ({
      ...current,
      aiCoach: {
        ...current.aiCoach,
        preferences: {
          ...current.aiCoach.preferences,
          consentAcceptedAt: new Date().toISOString()
        }
      }
    }));
    try {
      const photos = preferences.includeProgressPhotos
        ? await prepareCoachPhotos(photoSelection)
        : [];
      const response = await fetch("/api/ai-coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consent: true,
          retainHistory: preferences.retainAnalysisHistory,
          fingerprint,
          provider: preferences.provider,
          providerMode: preferences.providerMode,
          model: preferences.aiCoachModel || preferences.providerModel,
          snapshot,
          photos
        })
      });
      const result = (await response.json()) as AICoachApiResponse;
      if (!result.ok) {
        if (result.code === "NOT_CONFIGURED") {
          refreshProviderReadiness();
          return;
        }
        if (isRegeneration && latest) {
          setRegenerationError("New analysis could not be generated. Your previous report is still shown.");
        } else {
          setError(result.message);
        }
        return;
      }
      if (result.report.reportOrigin === "fallback") {
        if (storedLatest && storedLatest.reportOrigin !== "fallback") {
          setTransientReport(storedLatest);
          setRegenerationError("New analysis could not be generated. Your previous report is still shown.");
          setNotice("");
          setShowFullReport(false);
        } else {
          setTransientReport(result.report);
          setRegenerationError("");
          setNotice("TCC created a temporary safe summary from verified data. It was not saved as report history.");
          setShowFullReport(true);
        }
        return;
      }
      setTransientReport(result.report);
      setRegenerationError("");
      if (!result.persisted) {
        setNotice(result.persistenceFailed
          ? "The report was generated but could not be saved to your account. Your previous saved report remains unchanged."
          : "This report is available for this session and was not added to report history.");
        setShowFullReport(true);
        return;
      }
      setState((current) => ({
        ...current,
        aiCoach: saveAICoachReport(current.aiCoach, result.report, true)
      }));
      setNotice(
        result.report.isMock
          ? "Development mock report completed. It is clearly marked and is not real provider analysis."
          : "Weekly AI Coach report completed."
      );
      setShowFullReport(true);
    } catch {
      if (isRegeneration && latest) {
        setRegenerationError("New analysis could not be generated. Your previous report is still shown.");
      } else {
        setError("AI analysis failed. The previous valid report remains available.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function deleteReport(reportId: string) {
    try {
      const response = await fetch(`/api/ai-coach/reports?reportId=${encodeURIComponent(reportId)}`, { method: "DELETE" });
      if (!response.ok) {
        setError("The saved AI Coach report could not be deleted.");
        return;
      }
    } catch {
      setError("The saved AI Coach report could not be deleted.");
      return;
    }
    setState((current) => ({
      ...current,
      aiCoach: {
        ...current.aiCoach,
        reports: current.aiCoach.reports.filter((report) => report.id !== reportId),
        persistedReportIds: current.aiCoach.persistedReportIds.filter((id) => id !== reportId)
      }
    }));
    if (transientReport?.id === reportId) setTransientReport(undefined);
    if (selectedHistoryReportId === reportId) setSelectedHistoryReportId(undefined);
  }

  function removePhotoAnalysis(reportId: string) {
    setState((current) => ({
      ...current,
      aiCoach: {
        ...current.aiCoach,
        reports: current.aiCoach.reports.map((report) =>
          report.id === reportId ? removePhotoAnalysisFromReport(report) : report
        )
      }
    }));
    setTransientReport((current) =>
      current?.id === reportId ? removePhotoAnalysisFromReport(current) : current
    );
  }

  return <>
    <AIOverviewSurface
      preferences={preferences}
      readiness={readiness}
      canonicalLatest={canonicalLatest}
      canonicalStale={canonicalStale}
      hasHistory={state.aiCoach.reports.length > 0}
      primaryAction={primaryAction}
      loading={loading}
      error={error}
      regenerationError={regenerationError}
      notice={notice}
      onOpenReport={() => { setSelectedHistoryReportId(undefined); setShowFullReport(true); }}
      onRun={() => beginAnalysis(false)}
      onOpenSettings={onOpenSettings}
      onDismissRegenerationError={() => setRegenerationError("")}
    />
    {showConsent ? (
      <ConsentDialog
        preferences={preferences}
        samePeriod={samePeriod}
        photoSummary={
          preferences.includeProgressPhotos
            ? `${photoSelection.photos.length} prepared image${photoSelection.photos.length === 1 ? "" : "s"}; ${photoSelection.comparability.toLowerCase()} comparability`
            : undefined
        }
        onCancel={() => setShowConsent(false)}
        onConfirm={confirmAnalysis}
      />
    ) : null}
    {showFullReport && detailReport ? (
      <FullReportDialog
        report={detailReport}
        metrics={canonicalMetrics}
        consentAcceptedAt={preferences.consentAcceptedAt}
        history={state.aiCoach.reports}
        canAnalyseAgain={readiness === "ready"}
        onAnalyseAgain={() => { setShowFullReport(false); setSelectedHistoryReportId(undefined); beginAnalysis(true); }}
        onSelectReport={(report) => setSelectedHistoryReportId(report.id)}
        onDeleteReport={(reportId) => void deleteReport(reportId)}
        onRemovePhotoAnalysis={() => removePhotoAnalysis(detailReport.id)}
        onClose={() => { setShowFullReport(false); setSelectedHistoryReportId(undefined); }}
      />
    ) : null}
  </>;
}

function PhotoSelectionControls({
  state,
  mode,
  setMode,
  baselineCheckInId,
  setBaselineCheckInId,
  comparability,
  matchedViews,
  limitations
}: {
  state: AppState;
  mode: PhotoComparisonMode;
  setMode: (mode: PhotoComparisonMode) => void;
  baselineCheckInId: string;
  setBaselineCheckInId: (id: string) => void;
  comparability: string;
  matchedViews: ProgressPhotoView[];
  limitations: string[];
}) {
  const photoMetrics = checkInsAsLegacyMetrics(bodyCheckIns(state))
    .filter((metric) => metric.photoFront || metric.photoSide || metric.photoBack)
    .sort((a, b) => a.date.localeCompare(b.date));
  const latestId = photoMetrics.at(-1)?.id;
  const baselines = photoMetrics.filter((metric) => metric.id !== latestId);

  function chooseMode(nextMode: PhotoComparisonMode) {
    setMode(nextMode);
    if (nextMode === "baseline" && !baselineCheckInId && baselines.length) {
      setBaselineCheckInId(baselines[0].id);
    }
  }

  return (
    <div className="mt-3 rounded-md bg-night/55 p-3">
      <p className="text-xs font-semibold text-white/70">Photo comparison</p>
      <div className="mt-2 grid grid-cols-3 gap-1 rounded-md bg-black/20 p-1">
        {([
          ["latest", "Latest"],
          ["previous", "Previous"],
          ["baseline", "Baseline"]
        ] as Array<[PhotoComparisonMode, string]>).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => chooseMode(value)}
            className={`min-h-10 rounded-md px-2 text-xs font-bold ${
              mode === value ? "bg-aqua text-night" : "text-white/60"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === "baseline" ? (
        <select
          value={baselineCheckInId}
          onChange={(event) => setBaselineCheckInId(event.target.value)}
          className="mt-2 h-11 w-full rounded-md border border-white/10 bg-night px-3 text-sm"
        >
          <option value="">Select baseline</option>
          {baselines.map((metric) => (
            <option key={metric.id} value={metric.id}>{metric.date}</option>
          ))}
        </select>
      ) : null}
      <p className="mt-2 text-xs text-white/55">
        {comparability} comparability
        {matchedViews.length ? ` · ${matchedViews.join(", ")}` : " · no matched views"}
      </p>
      {limitations.map((item) => <p key={item} className="mt-1 text-xs text-ember">{item}</p>)}
    </div>
  );
}

function ConsentDialog({
  preferences,
  samePeriod,
  photoSummary,
  onCancel,
  onConfirm
}: {
  preferences: AICoachPreferences;
  samePeriod: boolean;
  photoSummary?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const categories = selectedCategoryLabels(preferences);
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/80 p-3 sm:items-center sm:justify-center">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg border border-white/10 bg-night p-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-aqua">
              <ShieldCheck size={19} />
              <h3 className="text-lg font-bold">Review AI data sharing</h3>
            </div>
            <p className="mt-2 text-sm text-white/65">
              The selected information below will be sent to the configured AI provider for this report.
            </p>
          </div>
          <button type="button" onClick={onCancel} aria-label="Cancel analysis" className="p-2 text-white/60">
            <X size={20} />
          </button>
        </div>
        <div className="mt-4 space-y-2">
          {categories.length ? categories.map((category) => (
            <div key={category} className="flex items-center gap-2 rounded-md bg-white/[0.06] p-3 text-sm">
              <Check size={16} className="text-moss" />
              {category}
            </div>
          )) : <p className="rounded-md bg-ember/10 p-3 text-sm text-ember">No data categories are selected.</p>}
        </div>
        {!preferences.includeProgressPhotos ? (
          <p className="mt-3 text-xs text-white/50">Progress photos are excluded.</p>
        ) : (
          <p className="mt-3 text-xs text-white/50">Photo selection: {photoSummary || "No comparable photos available."}</p>
        )}
        {samePeriod ? (
          <p className="mt-3 rounded-md border border-ember/25 bg-ember/10 p-3 text-sm text-ember">
            A report already exists for this period. Confirm to generate an updated report because the selected data changed.
          </p>
        ) : null}
        <p className="mt-4 text-xs text-white/45">
          No API key, local backup, raw app state, or unselected category is included. You can cancel without sending anything.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={onCancel} className="h-12 rounded-lg bg-white/[0.08] font-bold">
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!categories.length}
            className="h-12 rounded-lg bg-aqua font-bold text-night disabled:opacity-40"
          >
            Consent and send
          </button>
        </div>
      </div>
    </div>
  );
}

function photoSource(metrics: BodyMetric[], checkInId: string, view: ProgressPhotoView): string | undefined {
  const metric = metrics.find((item) => item.id === checkInId);
  if (!metric) return undefined;
  if (view === "front") return metric.photoFront;
  if (view === "side") return metric.photoSide;
  return metric.photoBack;
}

function FullReportDialog({
  report,
  metrics: _metrics,
  consentAcceptedAt: _consentAcceptedAt,
  onRemovePhotoAnalysis: _onRemovePhotoAnalysis,
  history = [],
  canAnalyseAgain = false,
  onAnalyseAgain,
  onSelectReport,
  onDeleteReport,
  onClose
}: {
  report: AICoachReport;
  metrics: BodyMetric[];
  consentAcceptedAt?: string;
  onRemovePhotoAnalysis: () => void;
  history?: AICoachReport[];
  canAnalyseAgain?: boolean;
  onAnalyseAgain?: () => void;
  onSelectReport?: (report: AICoachReport) => void;
  onDeleteReport?: (reportId: string) => void;
  onClose: () => void;
}) {
  const providerLabel = report.provider === "openai" ? "OpenAI" : report.provider === "gemini" ? "Google Gemini" : "AI provider";
  const provenance = `${providerLabel}${report.model ? ` · ${report.model}` : ""} · generated ${new Date(report.generatedAt).toLocaleString()}`;
  const historyDisclosure = history.length > 1 ? (
    <details className="rounded-md border border-white/10 bg-white/[0.025] px-3 py-2">
      <summary className="flex min-h-11 cursor-pointer list-none items-center font-bold [&::-webkit-details-marker]:hidden">Report history · {history.length} reports</summary>
      <div className="divide-y divide-white/10 border-t border-white/10">
        {[...history].sort((a, b) => b.generatedAt.localeCompare(a.generatedAt)).map((item) => (
          <div key={item.id} className="flex min-h-14 items-center justify-between gap-3 py-2">
            <button type="button" onClick={() => onSelectReport?.(item)} className="tcc-focus min-w-0 flex-1 rounded-sm text-left">
              <p className="truncate text-sm font-semibold">{item.overallStatus}{item.id === report.id ? <span className="ml-2 text-xs font-normal text-aqua">Viewing</span> : null}</p>
              <p className="mt-0.5 text-xs text-white/55">{item.periodStart} to {item.periodEnd} · {item.provider === "openai" ? "OpenAI" : item.provider === "gemini" ? "Google Gemini" : "AI provider"}</p>
            </button>
            <button type="button" onClick={() => onDeleteReport?.(item.id)} aria-label={`Delete report from ${item.periodEnd}`} className="tcc-focus flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-white/55 hover:bg-white/[0.07]"><Trash2 size={16} /></button>
          </div>
        ))}
      </div>
    </details>
  ) : null;
  const reportFooter = <div className={`grid gap-2 ${canAnalyseAgain && onAnalyseAgain ? "sm:grid-cols-2" : "grid-cols-1"}`}>{canAnalyseAgain && onAnalyseAgain ? <button type="button" onClick={onAnalyseAgain} className="h-11 rounded-md bg-aqua font-bold text-night">Analyse again</button> : null}<button type="button" onClick={onClose} className="h-11 rounded-md bg-white/10 font-bold">Close</button></div>;
  if ((report.schemaVersion || 2) >= 4) {
    return (
      <ResponsiveDialog title="AI Coach report" description={`${report.periodStart} to ${report.periodEnd} · ${explainAICoachConfidence(report)}`} onClose={onClose} footer={reportFooter}>
        <div className="space-y-4">
          <section className={`border-l-2 py-1 pl-3 ${statusTone(report.overallStatus)}`}>
            <h3 className="text-lg font-bold text-white">{report.overallStatus}</h3>
            <p className="mt-1.5 text-sm leading-6 text-white/80">{reportSummary(report)}</p>
            <p className="mt-2 text-xs text-white/55">{provenance}</p>
          </section>
          {report.findings?.length ? <section className="border-t border-white/10 pt-4"><h3 className="font-bold">Top findings</h3><div className="mt-2 divide-y divide-white/10">{report.findings.map((item) => <div key={`${item.title}-${item.statement}`} className="py-3 first:pt-1"><p className="font-semibold">{item.title}</p><p className="mt-1 text-sm leading-6 text-white/70">{item.statement}</p></div>)}</div></section> : null}
          <section className="border-t border-white/10 pt-4"><h3 className="font-bold">Priority actions</h3><div className="mt-2 divide-y divide-white/10">{reportActions(report).map((item, index) => <div key={`${item.priority}-${item.action}-${index}`} className="py-3 first:pt-1"><p className="text-xs font-bold text-aqua">{item.priority}</p><p className="mt-1 font-semibold">{item.action}</p><p className="mt-1 text-sm leading-6 text-white/65">{item.reason}</p></div>)}</div></section>
          {report.dataCoverage?.length ? <ReportListSection title="Data coverage" items={report.dataCoverage} defaultOpen={false} /> : null}
          {report.limitations?.length ? <ReportListSection title="Limitations" items={report.limitations} defaultOpen={false} /> : null}
          {historyDisclosure}
        </div>
      </ResponsiveDialog>
    );
  }
  const legacyReport = report as AICoachReport & Required<Pick<AICoachReport,
    "summary" | "evidence" | "progressAssessment" | "trainingAssessment" | "volumeAssessment" | "bodyAssessment" |
    "photoAssessment" | "recoveryLimitations" | "recommendations" | "keepUnchanged" | "missingData" | "safetyNotes"
  >>;
  return (
    <div className="fixed inset-0 z-50 bg-night">
      <div className="mx-auto flex h-full w-full max-w-md flex-col sm:max-w-lg">
        <header className="flex items-center justify-between border-b border-white/10 p-4">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-aqua">Weekly AI Coach</p>
            <h2 className="mt-1 text-xl font-bold">{report.overallStatus}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close full report" className="p-2 text-white/70">
            <X size={22} />
          </button>
        </header>
        <div className="flex-1 space-y-3 overflow-y-auto p-4 pb-10">
          {report.isMock ? (
            <p className="rounded-md border border-ember/30 bg-ember/10 p-3 text-sm font-bold text-ember">
              Development mock report. This is not real AI provider analysis.
            </p>
          ) : null}
          {report.reportOrigin === "fallback" ? (
            <p className="rounded-md border border-aqua/25 bg-aqua/10 p-3 text-sm font-bold text-aqua">
              TCC created this safe summary from verified data because the AI response could not be fully validated.
            </p>
          ) : null}
          <div className={`rounded-lg border p-4 ${statusTone(report.overallStatus)}`}>
            <p className="text-sm font-semibold">{report.periodStart} to {report.periodEnd}</p>
            <p className="mt-1 text-xs text-white/55">{report.confidence} confidence · generated {new Date(report.generatedAt).toLocaleString()}</p>
            <p className="mt-3 text-sm font-semibold text-white">{legacyReport.headline || legacyReport.overallStatus}</p>
            <p className="mt-2 text-sm text-white/80">{reportSummary(legacyReport)}</p>
          </div>
          {legacyReport.keyFindings?.length ? (
            <ReportSection title="Key findings">
              {legacyReport.keyFindings.map((item) => (
                <div key={item.id} className="rounded-md bg-white/[0.05] p-3">
                  <div className="flex items-start justify-between gap-2"><p className="text-sm font-bold">{item.title}</p><span className="text-xs text-aqua">{item.confidence}</span></div>
                  <p className="mt-2 text-sm text-white/70">{item.statement}</p>
                </div>
              ))}
            </ReportSection>
          ) : null}
          <ReportSection title="Evidence">
            {legacyReport.evidence.map((item, index) => (
              <div key={`${item.kind}-${index}`} className="rounded-md bg-white/[0.05] p-3">
                <p className="text-xs font-bold text-aqua">{item.kind}</p>
                <p className="mt-1 text-sm">{item.statement}</p>
                <p className="mt-1 text-xs text-white/45">{item.source}</p>
              </div>
            ))}
          </ReportSection>
          <ReportTextSection title="Progress assessment" text={legacyReport.progressAssessment} />
          <ReportTextSection title="Training assessment" text={legacyReport.trainingAssessment} />
          <ReportTextSection title="Volume assessment" text={legacyReport.volumeAssessment} />
          <ReportTextSection title="Body assessment" text={legacyReport.bodyAssessment} />
          {legacyReport.adherenceAssessment ? <ReportTextSection title="Adherence assessment" text={legacyReport.adherenceAssessment} /> : null}
          {legacyReport.dataQuality ? <ReportTextSection title="Data quality" text={legacyReport.dataQuality} /> : null}
          <ReportSection title="Photo assessment">
            <div className="rounded-md bg-white/[0.05] p-3 text-sm">
              <p className="font-semibold">
                {legacyReport.photoAssessment.included
                  ? `${legacyReport.photoAssessment.comparability} comparability`
                  : "Photos not included"}
              </p>
              <p className="mt-1 text-xs text-white/45">
                Consent: {legacyReport.photoAssessment.included && _consentAcceptedAt ? `confirmed ${new Date(_consentAcceptedAt).toLocaleString()}` : "not used"}
              </p>
            </div>
            {legacyReport.photoAssessment.photosUsed.length ? (
              <div className="grid grid-cols-3 gap-2">
                {legacyReport.photoAssessment.photosUsed.map((photo, index) => {
                  const source = photoSource(_metrics, photo.checkInId, photo.view);
                  return (
                    <div key={`${photo.checkInId}-${photo.view}-${photo.role}-${index}`}>
                      <div className="aspect-[3/4] overflow-hidden rounded-md bg-night/70">
                        {source ? (
                          <img src={source} alt={`${photo.role} ${photo.view} progress`} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full items-center justify-center text-xs text-white/40">Unavailable</div>
                        )}
                      </div>
                      <p className="mt-1 text-center text-xs text-white/45">{photo.role} · {photo.view}</p>
                    </div>
                  );
                })}
              </div>
            ) : null}
            {legacyReport.photoAssessment.observations.map((item) => (
              <p key={item} className="rounded-md bg-white/[0.05] p-3 text-sm text-white/70">{item}</p>
            ))}
            <p className="rounded-md bg-white/[0.05] p-3 text-sm text-white/70">
              {legacyReport.photoAssessment.relationshipToMeasurements}
            </p>
            {legacyReport.photoAssessment.limitations.map((item) => (
              <p key={item} className="rounded-md bg-ember/10 p-3 text-sm text-ember">{item}</p>
            ))}
            {legacyReport.photoAssessment.included ? (
              <button
                type="button"
                onClick={_onRemovePhotoAnalysis}
                className="h-11 w-full rounded-md bg-white/[0.08] text-sm font-bold"
              >
                Remove photo analysis from report
              </button>
            ) : null}
          </ReportSection>
          <ReportSection title="Recommendations">
            {legacyReport.recommendations.map((item, index) => (
              <div key={`${item.recommendation}-${index}`} className="rounded-md bg-white/[0.05] p-3">
                <div className="flex justify-between gap-2">
                  <p className="text-sm font-bold">{item.title || item.recommendation}</p>
                  <span className="text-xs text-aqua">{item.priority}</span>
                </div>
                <p className="mt-2 text-sm text-white/65">{item.action || item.reason}</p>
                <p className="mt-2 text-xs text-white/45">Why: {item.reason}</p>
                {item.evidenceUsed.length ? <p className="mt-2 text-xs text-white/45">Based on: {item.evidenceUsed.join(", ")}</p> : null}
                <p className="mt-1 text-xs text-white/45">
                  Review {item.reviewOn}{item.requiresUserConfirmation ? " · confirmation required" : ""}
                </p>
              </div>
            ))}
          </ReportSection>
          <ReportListSection title="Keep unchanged" items={legacyReport.keepUnchanged} />
          <ReportListSection title="Recovery limitations" items={legacyReport.recoveryLimitations} />
          <ReportListSection title="Missing data" items={legacyReport.missingData} />
          {legacyReport.limitations ? <ReportListSection title="Limitations" items={legacyReport.limitations} /> : null}
          {legacyReport.safetyFlags?.length ? <ReportListSection title="Safety flags" items={legacyReport.safetyFlags} /> : null}
          <ReportListSection title="Safety notes" items={legacyReport.safetyNotes} />
        </div>
        <footer className="border-t border-white/10 p-4">{historyDisclosure}{reportFooter}</footer>
      </div>
    </div>
  );
}

function ReportSection({ title, children, defaultOpen = true }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
      <summary className="cursor-pointer font-bold">{title}</summary>
      <div className="mt-3 space-y-2">{children}</div>
    </details>
  );
}

function ReportTextSection({ title, text }: { title: string; text: string }) {
  return (
    <ReportSection title={title}>
      <p className="text-sm leading-6 text-white/70">{text}</p>
    </ReportSection>
  );
}

function ReportListSection({ title, items, defaultOpen = true }: { title: string; items: string[]; defaultOpen?: boolean }) {
  const presentedItems = items.map(presentAICoachListItem);
  const summary = title === "Data coverage"
    ? `${title} · ${items.length} source${items.length === 1 ? "" : "s"}`
    : title === "Limitations"
      ? `${title} · ${items.length}`
      : title;
  return (
    <ReportSection title={summary} defaultOpen={defaultOpen}>
      {presentedItems.length ? presentedItems.map((item, index) => (
        <p key={`${item}-${index}`} className="rounded-md bg-white/[0.05] p-3 text-sm text-white/70">{item}</p>
      )) : <p className="text-sm text-white/45">None listed.</p>}
    </ReportSection>
  );
}

export function AICoachSettingsPanel({
  state,
  setState,
  openProviderRequest
}: {
  state: AppState;
  setState: StateSetter;
  openProviderRequest?: number;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [historyMessage, setHistoryMessage] = useState("");
  const [historyBackupSha, setHistoryBackupSha] = useState("");
  const [historyBusy, setHistoryBusy] = useState(false);
  const [providerOpen, setProviderOpen] = useState(false);
  const [providerStatus, setProviderStatus] = useState<ProviderStatus | undefined>(providerStatusCache);
  const preferences = state.aiCoach.preferences;
  const providerName = preferences.provider || "gemini";
  const visualModelName = preferences.visualProgressModel || preferences.providerModel || "gemini-3.6-flash";
  const coachModelName = preferences.aiCoachModel || preferences.providerModel || "gemini-3.6-flash";
  const visualModelLabel = modelDefinition(providerName, visualModelName)?.displayName || visualModelName;
  const coachModelLabel = modelDefinition(providerName, coachModelName)?.displayName || coachModelName;
  const readiness = resolveAIProviderReadiness(preferences, providerStatus);

  useEffect(() => {
    if (openProviderRequest) setProviderOpen(true);
  }, [openProviderRequest]);

  useEffect(() => {
    let active = true;
    loadProviderStatus().then((value) => { if (active) setProviderStatus(value); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  function updatePreference<K extends keyof AICoachPreferences>(key: K, value: AICoachPreferences[K]) {
    setState((current) => ({
      ...current,
      aiCoach: {
        ...current.aiCoach,
        preferences: {
          ...current.aiCoach.preferences,
          [key]: value,
          ...(key === "enabled" && value === false ? { consentAcceptedAt: undefined } : {})
        }
      }
    }));
  }

  const persistedIds = new Set(state.aiCoach.persistedReportIds);
  const localOnlyReports = state.aiCoach.reports.filter((report) => !persistedIds.has(report.id));

  async function createHistoryBackup() {
    setHistoryMessage("");
    const json = JSON.stringify(state.aiCoach.reports, null, 2);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(json))))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `tcc-ai-coach-reports-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setHistoryBackupSha(hash);
    setHistoryMessage(`Report-only backup created for ${state.aiCoach.reports.length} report${state.aiCoach.reports.length === 1 ? "" : "s"}.`);
  }

  async function importLocalHistory() {
    if (!historyBackupSha || !localOnlyReports.length || !localOnlyReports.every(isPersistableAICoachReport)) {
      setHistoryMessage("Create and verify a report-only backup before moving local history.");
      return;
    }
    setHistoryBusy(true);
    setHistoryMessage("");
    try {
      const response = await fetch("/api/ai-coach/reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reports: localOnlyReports })
      });
      const result: unknown = await response.json();
      if (!response.ok || !result || typeof result !== "object" || !Array.isArray((result as { reports?: unknown }).reports)) {
        setHistoryMessage("Local AI Coach history could not be moved. The local reports remain unchanged.");
        return;
      }
      setState((current) => ({
        ...current,
        aiCoach: mergeCanonicalAICoachHistory(current.aiCoach, (result as { reports: unknown[] }).reports).state
      }));
      setHistoryMessage("Local AI Coach history is now saved to your account.");
    } catch {
      setHistoryMessage("Local AI Coach history could not be moved. The local reports remain unchanged.");
    } finally {
      setHistoryBusy(false);
    }
  }

  async function deleteAllHistory() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setHistoryBusy(true);
    setHistoryMessage("");
    try {
      const response = await fetch("/api/ai-coach/reports", { method: "DELETE" });
      if (!response.ok) {
        setHistoryMessage("AI Coach history could not be deleted.");
        return;
      }
      void fetch("/api/visual-progress/analyse", { method: "DELETE" }).catch(() => undefined);
      setState((current) => ({ ...current, aiCoach: deleteAICoachHistory(current.aiCoach) }));
      setConfirmDelete(false);
      setHistoryBackupSha("");
      setHistoryMessage("AI analysis history deleted.");
    } catch {
      setHistoryMessage("AI Coach history could not be deleted.");
    } finally {
      setHistoryBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="border-b border-white/10 pb-4">
        <div className="flex items-center gap-2">
          <ShieldCheck size={18} className="text-aqua" />
          <h3 className="font-bold text-white">Privacy boundary</h3>
        </div>
        <p className="mt-1.5 text-sm leading-6 text-white/60">
          Selected information is sent to the configured AI provider only when you run an analysis and confirm consent.
        </p>
      </section>
      <section>
        <p className="px-1 text-xs font-bold uppercase tracking-[0.12em] text-white/45">Features</p>
        <div className="mt-2 divide-y divide-white/10 rounded-md border border-white/10 bg-white/[0.025] px-2">
        <PreferenceToggle
          label="AI Coach"
          description="Enable optional in-app analysis"
          checked={preferences.enabled}
          onChange={(value) => updatePreference("enabled", value)}
        />
        <PreferenceToggle
          label="Visual Progress AI"
          description="Off by default; requires separate confirmation before each photo analysis"
          checked={Boolean(preferences.visualProgressAIEnabled)}
          onChange={(value) => updatePreference("visualProgressAIEnabled", value)}
        />
        </div>
      </section>
      <section>
        <p className="px-1 text-xs font-bold uppercase tracking-[0.12em] text-white/45">Shared data &amp; permissions</p>
        <div className="mt-2 divide-y divide-white/10 rounded-md border border-white/10 bg-white/[0.025] px-2">
        <PreferenceToggle
          label="Body measurements"
          checked={preferences.includeBodyMeasurements}
          onChange={(value) => updatePreference("includeBodyMeasurements", value)}
        />
        <PreferenceToggle
          label="Workout history"
          checked={preferences.includeWorkoutHistory}
          onChange={(value) => updatePreference("includeWorkoutHistory", value)}
        />
        <PreferenceToggle
          label="Weekly Volume Audit"
          checked={preferences.includeWeeklyVolumeAudit}
          onChange={(value) => updatePreference("includeWeeklyVolumeAudit", value)}
        />
        <PreferenceToggle
          label="Check-in notes"
          checked={preferences.includeCheckInNotes}
          onChange={(value) => updatePreference("includeCheckInNotes", value)}
        />
        <PreferenceToggle
          label="Progress photos"
          description="Off by default; separately reviewed before sending"
          checked={preferences.includeProgressPhotos}
          onChange={(value) => updatePreference("includeProgressPhotos", value)}
        />
        </div>
      </section>
      <section>
        <p className="px-1 text-xs font-bold uppercase tracking-[0.12em] text-white/45">History</p>
        <div className="mt-2 rounded-md border border-white/10 bg-white/[0.025] px-2">
        <PreferenceToggle
          label="Retain AI report history"
          checked={preferences.retainAnalysisHistory}
          onChange={(value) => updatePreference("retainAnalysisHistory", value)}
        />
        </div>
        {localOnlyReports.length ? (
          <div className="mt-2 rounded-md border border-aqua/20 bg-night/55 p-3 text-sm text-white/65">
            <p className="font-semibold text-white">Local report history</p>
            <p className="mt-1">{localOnlyReports.length} report{localOnlyReports.length === 1 ? " is" : "s are"} stored only on this device.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => void createHistoryBackup()} className="tcc-focus min-h-11 rounded-md bg-white/[0.08] px-3 font-bold text-white">Create report backup</button>
              {historyBackupSha ? <button type="button" onClick={() => void importLocalHistory()} disabled={historyBusy} className="tcc-focus min-h-11 rounded-md bg-aqua px-3 font-bold text-night disabled:opacity-45">Move reports to account</button> : null}
            </div>
            {historyBackupSha ? <p className="mt-2 break-all text-xs text-white/45">SHA-256 {historyBackupSha}</p> : null}
          </div>
        ) : null}
      </section>
      <section>
        <p className="px-1 text-xs font-bold uppercase tracking-[0.12em] text-white/45">Provider</p>
        <div className="mt-2 rounded-md border border-white/10 bg-white/[0.025] px-3 py-2 text-xs text-white/55">
        <button type="button" onClick={() => setProviderOpen(true)} className="tcc-focus flex min-h-14 w-full items-center justify-between gap-3 rounded-sm text-left"><span><span className="block text-sm font-semibold text-white">AI Provider</span><span className="mt-0.5 block">{providerName === "gemini" ? "Google Gemini" : "OpenAI"} · {providerReadinessLabel(readiness)}</span><span className="mt-0.5 block text-xs text-white/50">{preferences.providerMode === "byok" ? "Personal API key" : "TCC AI"} · Visual Progress: {visualModelLabel} · AI Coach: {coachModelLabel}</span>{readiness === "not-configured" ? <span className="mt-1 block text-xs text-white/50">Add your personal API key</span> : null}</span><span className="shrink-0 font-semibold text-aqua">Configure</span></button>
        {providerStatus?.managed?.[state.aiCoach.preferences.provider || "gemini"]?.available === false ? <p className="mt-2 rounded-md bg-white/5 p-3 text-xs text-white/60">TCC AI is not available. Use your own API key. TCC AI may be enabled later for selected demo users.</p> : null}
        <p className="border-t border-white/10 py-2">API keys are never stored in TCC state, browser storage, or backups.</p>
        </div>
      </section>
      {providerOpen ? <AIProviderDialog state={state} providerStatus={providerStatus} setState={setState} onClose={() => setProviderOpen(false)} /> : null}
      <button
        type="button"
        onClick={() => void deleteAllHistory()}
        disabled={historyBusy}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-md border border-ember/25 bg-ember/[0.06] text-sm font-bold text-ember"
      >
        <Trash2 size={16} />
        {confirmDelete ? "Confirm delete all AI reports" : "Delete AI analysis history"}
      </button>
      {confirmDelete ? (
        <button type="button" onClick={() => setConfirmDelete(false)} className="mt-2 h-10 w-full text-sm text-white/55">
          Cancel
        </button>
      ) : null}
      {historyMessage ? <p role="status" className="mt-2 rounded-md bg-night/55 p-3 text-sm text-white/65">{historyMessage}</p> : null}
    </div>
  );
}

function AIProviderDialog({ state, providerStatus, setState, onClose }: { state: AppState; providerStatus?: ProviderStatus; setState: StateSetter; onClose: () => void }) {
  const [provider, setProvider] = useState<"gemini" | "openai">(state.aiCoach.preferences.provider || "gemini");
  const [mode, setModeState] = useState<"managed" | "byok">(state.aiCoach.preferences.providerMode || "byok");
  const [model, setModel] = useState(state.aiCoach.preferences.providerModel || (provider === "gemini" ? "gemini-3.6-flash" : "gpt-4.1-mini"));
  const [visualModel, setVisualModel] = useState(state.aiCoach.preferences.visualProgressModel || model);
  const [coachModel, setCoachModel] = useState(state.aiCoach.preferences.aiCoachModel || model);
  const [apiKey, setApiKey] = useState("");
  const [status, setStatus] = useState<{ masked?: string; configured?: boolean; needsAttention?: boolean }>();
  const [replaceMode, setReplaceMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [diagnosticBusy, setDiagnosticBusy] = useState(false);
  const [diagnosticRunningTest, setDiagnosticRunningTest] = useState<string>();
  const [diagnosticResults, setDiagnosticResults] = useState<Record<string, GeminiDiagnosticResult>>({});
  const [diagnosticRetryUntil, setDiagnosticRetryUntil] = useState<Record<string, number>>({});
  function setMode(value: "managed" | "byok") { if (value === "managed" && providerStatus?.managed?.[provider]?.available !== true) return; setModeState(value); }

  useEffect(() => {
    let active = true;
    setStatus(undefined);
    setReplaceMode(false);
    setApiKey("");
    loadProviderStatus().then((value) => { if (active) setStatus(value.personal?.[provider] || { configured: false }); }).catch(() => { if (active) setStatus({ needsAttention: true }); });
    return () => { active = false; };
  }, [provider]);

  useEffect(() => {
    if (provider === "gemini" && (visualModel === "gemini-2.5-flash" || coachModel === "gemini-2.5-flash")) setMessage("This saved model is deprecated. Choose Gemini 3.6 Flash and save to migrate it.");
  }, [coachModel, model, provider, visualModel]);

  async function save() {
    const configured = status?.configured === true;
    const needsCredential = mode === "byok" && (!configured || replaceMode);
    if (mode === "byok" && needsCredential && !apiKey.trim()) {
      setMessage("Enter a personal API key before saving.");
      return;
    }
    if (mode === "byok" && configured && !replaceMode) {
      setState((current) => ({ ...current, aiCoach: { ...current.aiCoach, preferences: { ...current.aiCoach.preferences, provider, providerMode: mode, providerModel: visualModel, visualProgressModel: visualModel, aiCoachModel: coachModel }, provider: { ...current.aiCoach.provider, configured: true, providerLabel: provider === "gemini" ? "Google Gemini" : "OpenAI" } } }));
      setMessage("AI provider saved securely.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/ai-provider", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider, mode, model: visualModel, visualModel, coachModel, apiKey: needsCredential ? apiKey : undefined }) });
      const result = await response.json() as { ok?: boolean; message?: string; masked?: string };
      if (!response.ok || !result.ok) { setMessage(result.message || "Your selected AI provider needs attention."); return; }
      providerStatusCache = { ...(providerStatusCache || {}), [mode === "byok" ? "personal" : "managed"]: { ...((providerStatusCache || {})[mode === "byok" ? "personal" : "managed"] || {}), [provider]: { configured: true, masked: result.masked } } };
      setState((current) => ({ ...current, aiCoach: { ...current.aiCoach, preferences: { ...current.aiCoach.preferences, provider, providerMode: mode, providerModel: visualModel, visualProgressModel: visualModel, aiCoachModel: coachModel }, provider: { ...current.aiCoach.provider, configured: true, providerLabel: provider === "gemini" ? "Google Gemini" : "OpenAI" } } }));
      setApiKey(""); setReplaceMode(false); setStatus({ configured: true, masked: result.masked }); setMessage("AI provider saved securely.");
    } catch { setMessage("Your selected AI provider needs attention."); } finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true); setMessage("");
    try { await fetch("/api/ai-provider", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider }) }); if (providerStatusCache?.personal) providerStatusCache = { ...providerStatusCache, personal: { ...providerStatusCache.personal, [provider]: { configured: false } } }; setState((current) => ({ ...current, aiCoach: { ...current.aiCoach, provider: { ...current.aiCoach.provider, configured: false } } })); setApiKey(""); setReplaceMode(false); setStatus({ configured: false }); setMessage("Personal provider key removed."); }
    catch { setMessage("The provider key could not be removed."); } finally { setBusy(false); }
  }

  async function diagnoseGemini(testId: string) {
    setDiagnosticBusy(true);
    setDiagnosticRunningTest(testId);
    try {
      const response = await fetch("/api/ai-provider/diagnose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ testId }) });
      const result = await response.json() as GeminiDiagnosticResult & { message?: string };
      if (!response.ok) { setMessage(result.message || "The Gemini compatibility diagnostic could not be completed."); return; }
      setDiagnosticResults((current) => ({ ...current, [testId]: result }));
      if (result.retryAfterSeconds) {
        const retryUntil = Date.now() + result.retryAfterSeconds * 1000;
        setDiagnosticRetryUntil((current) => ({ ...current, [testId]: retryUntil }));
        window.setTimeout(() => setDiagnosticRetryUntil((current) => ({ ...current, [testId]: 0 })), result.retryAfterSeconds * 1000);
      }
    } catch {
      setMessage("The Gemini compatibility diagnostic could not be completed.");
    } finally {
      setDiagnosticBusy(false);
      setDiagnosticRunningTest(undefined);
    }
  }

  const visualModelOptions = modelsForFeature(provider, "visual-progress");
  const coachModelOptions = modelsForFeature(provider, "ai-coach");
  const deprecated = provider === "gemini" && (visualModel === "gemini-2.5-flash" || coachModel === "gemini-2.5-flash");
  const dialogReadiness = resolveAIProviderReadiness({ ...state.aiCoach.preferences, provider, providerMode: mode, providerModel: model, visualProgressModel: visualModel, aiCoachModel: coachModel }, providerStatus);
  const credentialEditor = mode !== "byok" ? null : status?.configured && !replaceMode ? <div className="space-y-2"><span className="block text-white/60">Personal API key</span><div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-night/60 p-3"><span className="text-white/75">{status.masked}</span><div className="flex gap-2"><button type="button" onClick={() => { setReplaceMode(true); setApiKey(""); setMessage(""); }} className="h-10 rounded-md bg-white/10 px-3 text-sm font-bold">Replace key</button><button type="button" disabled={busy} onClick={() => void remove()} className="h-10 rounded-md bg-ember/10 px-3 text-sm font-bold text-ember">Remove key</button></div></div></div> : <label className="block"><span className="text-white/60">{replaceMode ? "New API key" : "Personal API key"}</span><input type="password" autoComplete="new-password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="Enter a new key" className="mt-1 h-11 w-full rounded-md bg-night px-3" />{replaceMode ? <button type="button" onClick={() => { setReplaceMode(false); setApiKey(""); setMessage(""); }} className="mt-2 h-10 text-sm text-white/60 underline">Cancel replacement</button> : <span className="mt-1 block text-xs text-white/50">Your key is validated and encrypted on the server before it is stored.</span>}</label>;
  const diagnosticAction = provider === "gemini" && mode === "byok" && status?.configured && !replaceMode ? <div className="space-y-2 rounded-md bg-night/40 p-3"><div><p className="font-semibold text-white/85">Gemini compatibility</p><p className="mt-1 text-xs text-white/55">Run one small synthetic request at a time. No TCC data is sent. Schema branches are manual and never run automatically.</p></div>{GEMINI_DIAGNOSTIC_TESTS.map(([testId, label, description]) => { const result = diagnosticResults[testId]; const retryUntil = diagnosticRetryUntil[testId] || 0; const rateLimited = result?.category === "rate-limit" || result?.category === "quota"; const running = diagnosticRunningTest === testId; return <div key={testId} className="rounded-md bg-night/60 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-semibold">{label}</p><p className="mt-1 text-xs text-white/50">{description}</p></div><button type="button" disabled={diagnosticBusy || busy || retryUntil > Date.now()} onClick={() => void diagnoseGemini(testId)} className="h-10 shrink-0 rounded-md bg-white/10 px-3 text-sm font-semibold text-aqua">{running ? "Running..." : rateLimited ? "Rate limited" : result?.success ? "Passed · Run again" : result ? `Failed${result.providerStatus ? ` · ${result.providerStatus}` : ""}` : "Run test"}</button></div>{result ? <><p className={`mt-2 text-xs ${result.success ? "text-moss" : rateLimited ? "text-amber-200" : "text-ember"}`}>{result.success ? `Passed in ${result.durationMs} ms.` : `${result.conclusion}${result.providerReason ? ` ${result.providerReason}` : ""}`}</p>{result.schema ? <p className="mt-1 text-[11px] text-white/45">Schema: {result.schema.bytes} bytes · {result.schema.properties} properties · {result.schema.required} required · depth {result.schema.maxDepth}</p> : null}</> : <p className="mt-2 text-xs text-white/40">Not tested</p>}{rateLimited ? <p className="mt-1 text-xs text-amber-200/80">Another immediate request may also be rate-limited.</p> : null}</div>; })}</div> : null;
  return <ResponsiveDialog title="AI Provider" description="Choose a supported server-side provider for AI Coach and Visual Progress AI." onClose={onClose} footer={<div className="flex gap-2"><button type="button" onClick={onClose} className="h-11 flex-1 rounded-md bg-white/10 font-bold">Cancel</button><button type="button" disabled={busy || (mode === "managed" && dialogReadiness !== "ready")} onClick={() => void save()} className="h-11 flex-1 rounded-md bg-aqua font-bold text-night">{busy ? "Saving..." : "Save"}</button></div>}><div className="space-y-3 text-sm"><label className="block"><span className="text-white/60">Provider</span><select value={provider} onChange={(event) => { const next = event.target.value === "openai" ? "openai" : "gemini"; const nextModel = next === "gemini" ? "gemini-3.6-flash" : "gpt-4.1-mini"; setProvider(next); setModel(nextModel); setVisualModel(nextModel); setCoachModel(nextModel); setStatus(undefined); setReplaceMode(false); setApiKey(""); }} className="mt-1 h-11 w-full rounded-md bg-night px-3"><option value="gemini">Google Gemini</option><option value="openai">OpenAI</option></select></label><label className="block"><span className="text-white/60">AI service</span><select value={mode} onChange={(event) => setMode(event.target.value === "byok" ? "byok" : "managed")} className="mt-1 h-11 w-full rounded-md bg-night px-3"><option value="managed">Use TCC AI</option><option value="byok">Use my own API key</option></select><span className="mt-1 block text-xs text-white/50">{mode === "managed" ? "Use the AI service configured by TCC. No personal API key is required." : "Connect your own Gemini or OpenAI API key."}</span></label><label className="block"><span className="text-white/60">Visual Progress model</span><select value={visualModel} onChange={(event) => { setVisualModel(event.target.value); setModel(event.target.value); }} className="mt-1 h-11 w-full rounded-md bg-night px-3">{visualModelOptions.map((item) => <option key={item.modelId} value={item.modelId}>{item.displayName}{item.recommended ? " · Recommended" : ""}</option>)}{visualModel === "gemini-2.5-flash" ? <option value="gemini-2.5-flash">Gemini 2.5 Flash · Deprecated</option> : null}</select></label><label className="block"><span className="text-white/60">AI Coach model</span><select value={coachModel} onChange={(event) => setCoachModel(event.target.value)} className="mt-1 h-11 w-full rounded-md bg-night px-3">{coachModelOptions.map((item) => <option key={item.modelId} value={item.modelId}>{item.displayName}{item.recommended ? " · Recommended" : ""}</option>)}{coachModel === "gemini-2.5-flash" ? <option value="gemini-2.5-flash">Gemini 2.5 Flash · Deprecated</option> : null}</select></label>{deprecated ? <button type="button" onClick={() => { setModel("gemini-3.6-flash"); setVisualModel("gemini-3.6-flash"); setCoachModel("gemini-3.6-flash"); }} className="h-10 w-full rounded-md bg-ember/10 text-left text-sm font-semibold text-ember">Use recommended Gemini 3.6 Flash</button> : null}{credentialEditor}{diagnosticAction}<p className="rounded-md bg-night/60 p-3 text-xs text-white/60">Keys are encrypted on the server and never returned, backed up or synced. Gemini Free Tier may allow Google to use submitted content to improve its products; review your provider terms before sending photos.</p>{message ? <p role="status" className={`${deprecated ? "text-ember" : "text-moss"}`}>{message}</p> : null}{mode === "managed" && dialogReadiness !== "ready" ? <p className="rounded-md bg-ember/10 p-3 text-sm text-ember">TCC AI is unavailable for this account. Choose a personal API key instead.</p> : null}</div></ResponsiveDialog>;
}

function PreferenceToggle({
  label,
  description,
  checked,
  onChange
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-1.5 py-2">
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {description ? <span className="mt-1 block text-xs text-white/55">{description}</span> : null}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-5 w-5 shrink-0 accent-[#60a5fa]"
      />
    </label>
  );
}
