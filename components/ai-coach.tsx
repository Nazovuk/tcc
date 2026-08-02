"use client";

import {
  BrainCircuit,
  Check,
  ChevronDown,
  Clock3,
  Info,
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
  latestAICoachReport,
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
import { modelDefinition, modelSupportsFeature, modelsForFeature } from "@/lib/ai/model-registry";
import { AI_COACH_PROMPT_ID, AI_COACH_PROMPT_VERSION } from "@/lib/ai/prompts/ai-coach";

type StateSetter = Dispatch<SetStateAction<AppState>>;

type ProviderCapability = { configured?: boolean; needsAttention?: boolean; masked?: string; available?: boolean; status?: string };
type ProviderStatus = { managed?: Record<string, ProviderCapability>; personal?: Record<string, ProviderCapability> };
let providerStatusCache: ProviderStatus | undefined;
let providerStatusRequest: Promise<ProviderStatus> | undefined;

function loadProviderStatus(): Promise<ProviderStatus> {
  if (providerStatusCache) return Promise.resolve(providerStatusCache);
  if (!providerStatusRequest) {
    providerStatusRequest = fetch("/api/ai-provider", { cache: "no-store" })
      .then((response) => response.ok ? response.json() as Promise<ProviderStatus> : Promise.reject(new Error("provider-status")))
      .then((value) => { providerStatusCache = value; return value; })
      .finally(() => { providerStatusRequest = undefined; });
  }
  return providerStatusRequest;
}

function providerReadinessFor(provider: "gemini" | "openai", mode: "managed" | "byok", visualModel: string, coachModel: string, configured: boolean, status?: ProviderStatus): string {
  const selected = (mode === "byok" ? status?.personal : status?.managed)?.[provider];
  if (!modelSupportsFeature(provider, visualModel, "visual-progress") || !modelSupportsFeature(provider, coachModel, "ai-coach")) return "Needs attention";
  if (selected?.needsAttention) return "Needs attention";
  if (mode === "byok") return selected?.configured || configured ? "Ready" : "Not configured";
  return selected?.configured || configured ? "Ready" : "Not configured";
}

function providerReadiness(state: AppState, status?: ProviderStatus): string {
  const provider = state.aiCoach.preferences.provider || "gemini";
  const mode = state.aiCoach.preferences.providerMode || "managed";
  const visualModel = state.aiCoach.preferences.visualProgressModel || state.aiCoach.preferences.providerModel || "gemini-3.6-flash";
  const coachModel = state.aiCoach.preferences.aiCoachModel || state.aiCoach.preferences.providerModel || "gemini-3.6-flash";
  return providerReadinessFor(provider, mode, visualModel, coachModel, state.aiCoach.provider.configured, status);
}

function addDays(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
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
  if (status === "Good progress") return "border-moss/30 bg-moss/10 text-moss";
  if (status === "Slow progress" || status === "Insufficient data") return "border-aqua/25 bg-aqua/10 text-aqua";
  return "border-ember/30 bg-ember/10 text-ember";
}

function changeSincePreviousReport(report: AICoachReport | undefined, reports: AICoachReport[]): string | undefined {
  if (!report) return undefined;
  const previous = reports
    .filter((item) => item.id !== report.id && item.generatedAt < report.generatedAt)
    .sort((left, right) => right.generatedAt.localeCompare(left.generatedAt))
    .at(0);
  if (!previous) return undefined;
  return previous.overallStatus === report.overallStatus
    ? `Status is unchanged since the previous report: ${report.overallStatus}.`
    : `Status changed from ${previous.overallStatus} to ${report.overallStatus} since the previous report.`;
}

export function AICoachTodayCard({
  report,
  onOpen
}: {
  report?: AICoachReport;
  onOpen: () => void;
}) {
  if (!report) return null;
  const action = report.recommendations[0]?.recommendation || "Review the latest weekly report.";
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
      <p className="mt-2 text-xs text-white/50">Next review {addDays(report.periodEnd, 7)}</p>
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
  const [showHistory, setShowHistory] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [transientReport, setTransientReport] = useState<AICoachReport>();
  const [photoMode, setPhotoMode] = useState<PhotoComparisonMode>("previous");
  const [baselineCheckInId, setBaselineCheckInId] = useState("");
  const preferences = state.aiCoach.preferences;
  const canonicalMetrics = useMemo(() => checkInsAsLegacyMetrics(bodyCheckIns(state)), [state]);
  const primaryAction = aiCoachPrimaryAction(state.aiCoach);
  const snapshot = useMemo(() => buildAICoachSnapshot(state, preferences), [state, preferences]);
  const photoSelection = useMemo(
    () =>
      preferences.includeProgressPhotos
        ? selectProgressPhotos(canonicalMetrics, photoMode, baselineCheckInId)
        : selectProgressPhotos([], "latest"),
    [baselineCheckInId, canonicalMetrics, photoMode, preferences.includeProgressPhotos]
  );
  const fingerprint = useMemo(
    () => fingerprintCoachInput(snapshot, [...photoFingerprintDescriptors(photoSelection), { provider: preferences.provider || "gemini", model: preferences.aiCoachModel || preferences.providerModel || "gemini-3.6-flash", promptId: AI_COACH_PROMPT_ID, promptVersion: AI_COACH_PROMPT_VERSION, schemaVersion: 3 }]),
    [photoSelection, snapshot, preferences.aiCoachModel, preferences.provider, preferences.providerModel]
  );
  const storedLatest = latestAICoachReport(state.aiCoach);
  const latest = transientReport || storedLatest;
  const stale = Boolean(latest && latest.inputFingerprint !== fingerprint);
  const samePeriod = Boolean(
    latest &&
      latest.periodStart === snapshot.currentPeriod.periodStart &&
      latest.periodEnd === snapshot.currentPeriod.periodEnd
  );
  const reportChange = changeSincePreviousReport(latest, state.aiCoach.reports);

  useEffect(() => {
    let active = true;
    loadProviderStatus()
      .then((providerStatus) => {
        if (!active) return;
        const source = preferences.providerMode === "managed"
          ? providerStatus.managed
          : providerStatus.personal;
        const provider = source?.[preferences.provider || "gemini"];

        // Provider readiness is owned by the shared provider-status endpoint.
        // The AI Coach route only generates reports and must not overwrite BYOK state.
        setState((current) => ({
          ...current,
          aiCoach: {
            ...current.aiCoach,
            provider: {
              configured: Boolean(provider?.configured && !provider?.needsAttention),
              providerLabel: preferences.provider === "openai" ? "OpenAI" : "Google Gemini",
              mockMode: false,
              lastCheckedAt: new Date().toISOString()
            }
          }
        }));
      })
      .catch(() => {
        if (active) setError("AI configuration could not be checked. Existing reports remain available.");
      });
    return () => {
      active = false;
    };
  }, [preferences.provider, preferences.providerMode, setState]);

  function beginAnalysis(forceRefresh = false) {
    setError("");
    setNotice("");
    const decision = decideAICoachRun(
      state.aiCoach,
      fingerprint,
      snapshot.currentPeriod.periodStart,
      snapshot.currentPeriod.periodEnd,
      forceRefresh
    );
    if (decision.kind === "disabled") {
      setError("AI Coach is disabled. Enable it in Settings to run an analysis.");
      return;
    }
    if (decision.kind === "not-configured") {
      setError("In-app AI analysis requires a separately configured AI API connection.");
      return;
    }
    if (decision.kind === "cached") {
      setTransientReport(decision.report);
      setShowFullReport(true);
      setNotice("Cached report: the selected evidence, provider, model and report contract are unchanged. No API call was made.");
      return;
    }
    setShowConsent(true);
  }

  async function confirmAnalysis() {
    setLoading(true);
    setError("");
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
        setError(result.message);
        return;
      }
      setTransientReport(result.report);
      setState((current) => ({
        ...current,
        aiCoach: saveAICoachReport(current.aiCoach, result.report)
      }));
      setNotice(
        result.report.isMock
          ? "Development mock report completed. It is clearly marked and is not real provider analysis."
          : "Weekly AI Coach report completed."
      );
      setShowFullReport(true);
    } catch {
      setError("AI analysis failed. The previous valid report remains available.");
    } finally {
      setLoading(false);
    }
  }

  function deleteReport(reportId: string) {
    setState((current) => ({
      ...current,
      aiCoach: {
        ...current.aiCoach,
        reports: current.aiCoach.reports.filter((report) => report.id !== reportId)
      }
    }));
    if (transientReport?.id === reportId) setTransientReport(undefined);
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

  return (
    <div className="rounded-lg border border-aqua/25 bg-aqua/10 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BrainCircuit size={19} className="text-aqua" />
            <h3 className="font-bold text-aqua">AI Coach</h3>
          </div>
          <p className="mt-1 text-xs text-white/55">
            User-triggered weekly analysis. Core TCC features work without AI.
          </p>
        </div>
        {state.aiCoach.provider.mockMode ? (
          <span className="rounded-md border border-ember/30 bg-ember/10 px-2 py-1 text-xs font-bold text-ember">
            MOCK
          </span>
        ) : null}
      </div>

      {!preferences.enabled ? (
        <div className="mt-4 rounded-md bg-night/60 p-3 text-sm text-white/65">
          AI Coach is disabled. You can enable it and choose data categories in Settings.
        </div>
      ) : null}
      {preferences.enabled && !state.aiCoach.provider.configured ? (
        <div className="mt-4 rounded-md border border-ember/25 bg-ember/10 p-3 text-sm text-ember">
          AI connection not configured. A ChatGPT subscription does not configure this app connection.
        </div>
      ) : null}
      {canonicalMetrics.length < 2 ? (
        <div className="mt-3 flex gap-2 rounded-md bg-night/50 p-3 text-xs text-white/60">
          <Info size={16} className="shrink-0 text-aqua" />
          Fewer than two check-ins are available. The coach can still review training, but body-trend confidence will be limited.
        </div>
      ) : null}

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        {[
          ["Measurements", preferences.includeBodyMeasurements],
          ["Workouts", preferences.includeWorkoutHistory],
          ["Volume Audit", preferences.includeWeeklyVolumeAudit],
          ["Check-in notes", preferences.includeCheckInNotes],
          ["Photos", preferences.includeProgressPhotos]
        ].map(([label, included]) => (
          <div key={String(label)} className="flex items-center justify-between gap-2 rounded-md bg-night/50 px-3 py-2">
            <span>{label}</span>
            <span className={included ? "text-moss" : "text-white/40"}>{included ? "Included" : "Excluded"}</span>
          </div>
        ))}
      </div>

      {preferences.includeProgressPhotos ? (
        <PhotoSelectionControls
          state={state}
          mode={photoMode}
          setMode={setPhotoMode}
          baselineCheckInId={baselineCheckInId}
          setBaselineCheckInId={setBaselineCheckInId}
          comparability={photoSelection.comparability}
          matchedViews={photoSelection.matchedViews}
          limitations={photoSelection.limitations}
        />
      ) : (
        <p className="mt-3 rounded-md bg-night/45 p-3 text-xs text-white/50">Photos excluded.</p>
      )}

      {latest ? (
        <div className="mt-4 space-y-3">
          <div className={`rounded-md border p-3 ${statusTone(latest.overallStatus)}`}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-bold">{latest.overallStatus}</p>
                <p className="mt-1 text-xs text-white/55">
                  {latest.periodStart} to {latest.periodEnd} · {latest.confidence} confidence
                </p>
              </div>
              {latest.isMock ? <span className="text-xs font-bold">MOCK</span> : null}
            </div>
            <p className="mt-3 text-sm text-white/80">{latest.executiveSummary || latest.summary}</p>
            {latest.inputFingerprint === fingerprint ? <p className="mt-2 text-xs font-semibold text-aqua">Cached report · selected evidence unchanged</p> : null}
            {stale ? <p className="mt-2 text-xs font-semibold text-ember">Based on older selected data.</p> : null}
          </div>
          {reportChange ? <p className="rounded-md bg-night/50 p-3 text-xs text-white/60">{reportChange}</p> : null}
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-white/45">Top actions</p>
            <div className="mt-2 space-y-2">
              {latest.recommendations.slice(0, 3).map((item) => (
                <div key={`${item.priority}-${item.recommendation}`} className="rounded-md bg-night/60 p-3">
                  <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-white">{item.title || item.recommendation}</p>
                    <span className="text-xs text-aqua">{item.priority}</span>
                  </div>
                  <p className="mt-1 text-xs text-white/55">{item.action || item.reason}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-md bg-night/50 p-3 text-xs text-white/60">
            <p className="font-semibold text-white/75">Evidence coverage</p>
            <p className="mt-1">{latest.evidenceCoverage ? `${latest.evidenceCoverage.observationCount} bounded observations` : latest.evidence.slice(0, 3).map((item) => item.source).join(", ") || "No evidence listed"}</p>
            {latest.limitations?.length || latest.missingData.length ? <p className="mt-2">Limitations: {(latest.limitations || latest.missingData).join(", ")}</p> : null}
          </div>
          <button
            type="button"
            onClick={() => setShowFullReport(true)}
            className="h-11 w-full rounded-lg bg-white/[0.08] text-sm font-bold text-white"
          >
            Open full report
          </button>
        </div>
      ) : (
        <div className="mt-4 rounded-md bg-night/50 p-3 text-sm text-white/60">
          No weekly AI report has been generated.
        </div>
      )}

      {error ? <p className="mt-3 rounded-md border border-ember/25 bg-ember/10 p-3 text-sm text-ember">{error}</p> : null}
      {notice ? <p className="mt-3 rounded-md border border-moss/25 bg-moss/10 p-3 text-sm text-moss">{notice}</p> : null}

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={primaryAction.kind === "run" ? () => beginAnalysis(Boolean(latest)) : onOpenSettings}
          disabled={loading}
          className="flex h-12 items-center justify-center gap-2 rounded-lg bg-aqua font-bold text-night disabled:opacity-45"
        >
          {loading ? <Clock3 size={17} className="animate-pulse" /> : <RefreshCcw size={17} />}
          {loading ? "Analysing" : primaryAction.kind === "run" && latest ? "Analyse again" : primaryAction.label}
        </button>
        <button
          type="button"
          onClick={() => setShowHistory((value) => !value)}
          className="h-12 rounded-lg bg-white/[0.08] font-bold text-white"
        >
          Report history
        </button>
      </div>

      {showHistory ? (
        <div className="mt-3 space-y-2">
          {state.aiCoach.reports.length ? (
            [...state.aiCoach.reports]
              .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))
              .map((report) => (
                <div key={report.id} className="flex items-center justify-between gap-3 rounded-md bg-night/60 p-3">
                  <button
                    type="button"
                    onClick={() => {
                      setTransientReport(report);
                      setShowFullReport(true);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-semibold">{report.overallStatus}</p>
                    <p className="mt-1 text-xs text-white/45">{report.periodStart} to {report.periodEnd}</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteReport(report.id)}
                    aria-label={`Delete report from ${report.periodEnd}`}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-white/[0.07] text-white/65"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))
          ) : (
            <p className="rounded-md bg-night/50 p-3 text-sm text-white/55">No stored report history.</p>
          )}
        </div>
      ) : null}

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
      {showFullReport && latest ? (
        <FullReportDialog
          report={latest}
          metrics={canonicalMetrics}
          consentAcceptedAt={preferences.consentAcceptedAt}
          onRemovePhotoAnalysis={() => removePhotoAnalysis(latest.id)}
          onClose={() => setShowFullReport(false)}
        />
      ) : null}
    </div>
  );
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
  metrics,
  consentAcceptedAt,
  onRemovePhotoAnalysis,
  onClose
}: {
  report: AICoachReport;
  metrics: BodyMetric[];
  consentAcceptedAt?: string;
  onRemovePhotoAnalysis: () => void;
  onClose: () => void;
}) {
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
          <div className={`rounded-lg border p-4 ${statusTone(report.overallStatus)}`}>
            <p className="text-sm font-semibold">{report.periodStart} to {report.periodEnd}</p>
            <p className="mt-1 text-xs text-white/55">{report.confidence} confidence · generated {new Date(report.generatedAt).toLocaleString()}</p>
            <p className="mt-3 text-sm font-semibold text-white">{report.headline || report.overallStatus}</p>
            <p className="mt-2 text-sm text-white/80">{report.executiveSummary || report.summary}</p>
          </div>
          {report.keyFindings?.length ? (
            <ReportSection title="Key findings">
              {report.keyFindings.map((item) => (
                <div key={item.id} className="rounded-md bg-white/[0.05] p-3">
                  <div className="flex items-start justify-between gap-2"><p className="text-sm font-bold">{item.title}</p><span className="text-xs text-aqua">{item.confidence}</span></div>
                  <p className="mt-2 text-sm text-white/70">{item.statement}</p>
                  <p className="mt-2 text-xs text-white/45">Evidence: {[...item.evidenceIds, ...item.signalIds].join(", ")}</p>
                </div>
              ))}
            </ReportSection>
          ) : null}
          <ReportSection title="Evidence">
            {report.evidence.map((item, index) => (
              <div key={`${item.kind}-${index}`} className="rounded-md bg-white/[0.05] p-3">
                <p className="text-xs font-bold text-aqua">{item.kind}</p>
                <p className="mt-1 text-sm">{item.statement}</p>
                <p className="mt-1 text-xs text-white/45">{item.source}</p>
              </div>
            ))}
          </ReportSection>
          <ReportTextSection title="Progress assessment" text={report.progressAssessment} />
          <ReportTextSection title="Training assessment" text={report.trainingAssessment} />
          <ReportTextSection title="Volume assessment" text={report.volumeAssessment} />
          <ReportTextSection title="Body assessment" text={report.bodyAssessment} />
          {report.adherenceAssessment ? <ReportTextSection title="Adherence assessment" text={report.adherenceAssessment} /> : null}
          {report.dataQuality ? <ReportTextSection title="Data quality" text={report.dataQuality} /> : null}
          <ReportSection title="Photo assessment">
            <div className="rounded-md bg-white/[0.05] p-3 text-sm">
              <p className="font-semibold">
                {report.photoAssessment.included
                  ? `${report.photoAssessment.comparability} comparability`
                  : "Photos not included"}
              </p>
              <p className="mt-1 text-xs text-white/45">
                Consent: {report.photoAssessment.included && consentAcceptedAt ? `confirmed ${new Date(consentAcceptedAt).toLocaleString()}` : "not used"}
              </p>
            </div>
            {report.photoAssessment.photosUsed.length ? (
              <div className="grid grid-cols-3 gap-2">
                {report.photoAssessment.photosUsed.map((photo, index) => {
                  const source = photoSource(metrics, photo.checkInId, photo.view);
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
            {report.photoAssessment.observations.map((item) => (
              <p key={item} className="rounded-md bg-white/[0.05] p-3 text-sm text-white/70">{item}</p>
            ))}
            <p className="rounded-md bg-white/[0.05] p-3 text-sm text-white/70">
              {report.photoAssessment.relationshipToMeasurements}
            </p>
            {report.photoAssessment.limitations.map((item) => (
              <p key={item} className="rounded-md bg-ember/10 p-3 text-sm text-ember">{item}</p>
            ))}
            {report.photoAssessment.included ? (
              <button
                type="button"
                onClick={onRemovePhotoAnalysis}
                className="h-11 w-full rounded-md bg-white/[0.08] text-sm font-bold"
              >
                Remove photo analysis from report
              </button>
            ) : null}
          </ReportSection>
          <ReportSection title="Recommendations">
            {report.recommendations.map((item, index) => (
              <div key={`${item.recommendation}-${index}`} className="rounded-md bg-white/[0.05] p-3">
                <div className="flex justify-between gap-2">
                  <p className="text-sm font-bold">{item.title || item.recommendation}</p>
                  <span className="text-xs text-aqua">{item.priority}</span>
                </div>
                <p className="mt-2 text-sm text-white/65">{item.action || item.reason}</p>
                <p className="mt-2 text-xs text-white/45">Why: {item.reason}</p>
                <p className="mt-2 text-xs text-white/45">Evidence: {item.evidenceIds?.length || item.signalIds?.length ? [...(item.evidenceIds || []), ...(item.signalIds || [])].join(", ") : item.evidenceUsed.join(", ")}</p>
                <p className="mt-1 text-xs text-white/45">
                  Review {item.reviewOn}{item.requiresUserConfirmation ? " · confirmation required" : ""}
                </p>
              </div>
            ))}
          </ReportSection>
          <ReportListSection title="Keep unchanged" items={report.keepUnchanged} />
          <ReportListSection title="Recovery limitations" items={report.recoveryLimitations} />
          <ReportListSection title="Missing data" items={report.missingData} />
          {report.limitations ? <ReportListSection title="Limitations" items={report.limitations} /> : null}
          {report.safetyFlags?.length ? <ReportListSection title="Safety flags" items={report.safetyFlags} /> : null}
          <ReportListSection title="Safety notes" items={report.safetyNotes} />
        </div>
      </div>
    </div>
  );
}

function ReportSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details open className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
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

function ReportListSection({ title, items }: { title: string; items: string[] }) {
  return (
    <ReportSection title={title}>
      {items.length ? items.map((item) => (
        <p key={item} className="rounded-md bg-white/[0.05] p-3 text-sm text-white/70">{item}</p>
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
  const [providerOpen, setProviderOpen] = useState(false);
  const [providerStatus, setProviderStatus] = useState<ProviderStatus | undefined>(providerStatusCache);
  const preferences = state.aiCoach.preferences;
  const providerName = preferences.provider || "gemini";
  const visualModelName = preferences.visualProgressModel || preferences.providerModel || "gemini-3.6-flash";
  const coachModelName = preferences.aiCoachModel || preferences.providerModel || "gemini-3.6-flash";
  const visualModelLabel = modelDefinition(providerName, visualModelName)?.displayName || visualModelName;
  const coachModelLabel = modelDefinition(providerName, coachModelName)?.displayName || coachModelName;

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

  return (
    <div className="rounded-lg border border-aqua/20 bg-aqua/10 p-4">
      <div className="flex items-center gap-2">
        <ShieldCheck size={19} className="text-aqua" />
        <h3 className="font-bold text-aqua">AI Coach privacy</h3>
      </div>
      <p className="mt-2 text-sm text-white/60">
        Selected information is sent to the configured AI provider only when you run an analysis and confirm consent.
      </p>
      <div className="mt-4 space-y-2">
        <p className="px-1 pt-1 text-xs font-bold uppercase tracking-[0.12em] text-white/45">Features</p>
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
        <p className="px-1 pt-3 text-xs font-bold uppercase tracking-[0.12em] text-white/45">Shared Data &amp; Permissions</p>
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
        <p className="px-1 pt-3 text-xs font-bold uppercase tracking-[0.12em] text-white/45">Privacy &amp; History</p>
        <PreferenceToggle
          label="Retain AI report history"
          checked={preferences.retainAnalysisHistory}
          onChange={(value) => updatePreference("retainAnalysisHistory", value)}
        />
      </div>
      <p className="mt-4 px-1 text-xs font-bold uppercase tracking-[0.12em] text-white/45">Provider</p>
      <div className="mt-2 rounded-md bg-night/60 p-3 text-xs text-white/55">
        <button type="button" onClick={() => setProviderOpen(true)} className="tcc-focus flex min-h-12 w-full items-center justify-between gap-3 text-left"><span><span className="block text-sm font-semibold text-white">AI Provider</span><span className="mt-1 block">{providerName === "gemini" ? "Google Gemini" : "OpenAI"} · {providerReadiness(state, providerStatus)}</span><span className="mt-1 block text-xs text-white/50">{preferences.providerMode === "byok" ? "Personal API key" : "TCC AI"}</span><span className="mt-1 block text-xs text-white/50">Visual Progress: {visualModelLabel} · AI Coach: {coachModelLabel}</span>{providerReadiness(state, providerStatus) === "Not configured" ? <span className="mt-1 block text-xs text-white/50">Add your personal API key</span> : null}</span><span className="shrink-0 rounded-full bg-white/10 px-2 py-1 text-xs text-aqua">Configure</span></button>
        <p className="mt-2 text-xs text-white/50">{state.aiCoach.preferences.providerMode === "byok" ? "Personal API key" : "TCC AI"} · {state.aiCoach.preferences.visualProgressModel || state.aiCoach.preferences.providerModel || "Gemini 3.6 Flash"}</p>
        {providerStatus?.managed?.[state.aiCoach.preferences.provider || "gemini"]?.available === false ? <p className="mt-2 rounded-md bg-white/5 p-3 text-xs text-white/60">TCC AI is not available. Use your own API key. TCC AI may be enabled later for selected demo users.</p> : null}
        <p className="mt-2">API keys are never stored in TCC state, browser storage, or backups.</p>
      </div>
      {providerOpen ? <AIProviderDialog state={state} providerStatus={providerStatus} setState={setState} onClose={() => setProviderOpen(false)} /> : null}
      <button
        type="button"
        onClick={() => {
          if (!confirmDelete) {
            setConfirmDelete(true);
            return;
          }
          void fetch("/api/visual-progress/analyse", { method: "DELETE" }).catch(() => undefined);
          setState((current) => ({ ...current, aiCoach: deleteAICoachHistory(current.aiCoach) }));
          setConfirmDelete(false);
        }}
        className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-white/[0.08] text-sm font-bold text-white"
      >
        <Trash2 size={16} />
        {confirmDelete ? "Confirm delete all AI reports" : "Delete AI analysis history"}
      </button>
      {confirmDelete ? (
        <button type="button" onClick={() => setConfirmDelete(false)} className="mt-2 h-10 w-full text-sm text-white/55">
          Cancel
        </button>
      ) : null}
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

  const visualModelOptions = modelsForFeature(provider, "visual-progress");
  const coachModelOptions = modelsForFeature(provider, "ai-coach");
  const deprecated = provider === "gemini" && (visualModel === "gemini-2.5-flash" || coachModel === "gemini-2.5-flash");
  const credentialEditor = mode !== "byok" ? null : status?.configured && !replaceMode ? <div className="space-y-2"><span className="block text-white/60">Personal API key</span><div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-night/60 p-3"><span className="text-white/75">{status.masked}</span><div className="flex gap-2"><button type="button" onClick={() => { setReplaceMode(true); setApiKey(""); setMessage(""); }} className="h-10 rounded-md bg-white/10 px-3 text-sm font-bold">Replace key</button><button type="button" disabled={busy} onClick={() => void remove()} className="h-10 rounded-md bg-ember/10 px-3 text-sm font-bold text-ember">Remove key</button></div></div></div> : <label className="block"><span className="text-white/60">{replaceMode ? "New API key" : "Personal API key"}</span><input type="password" autoComplete="new-password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="Enter a new key" className="mt-1 h-11 w-full rounded-md bg-night px-3" />{replaceMode ? <button type="button" onClick={() => { setReplaceMode(false); setApiKey(""); setMessage(""); }} className="mt-2 h-10 text-sm text-white/60 underline">Cancel replacement</button> : <span className="mt-1 block text-xs text-white/50">Your key is validated and encrypted on the server before it is stored.</span>}</label>;
  return <ResponsiveDialog title="AI Provider" description="Choose a supported server-side provider for AI Coach and Visual Progress AI." onClose={onClose} footer={<div className="flex gap-2"><button type="button" onClick={onClose} className="h-11 flex-1 rounded-md bg-white/10 font-bold">Cancel</button><button type="button" disabled={busy || (mode === "managed" && providerReadiness(state) === "Not configured")} onClick={() => void save()} className="h-11 flex-1 rounded-md bg-aqua font-bold text-night">{busy ? "Saving..." : "Save"}</button></div>}><div className="space-y-3 text-sm"><label className="block"><span className="text-white/60">Provider</span><select value={provider} onChange={(event) => { const next = event.target.value === "openai" ? "openai" : "gemini"; const nextModel = next === "gemini" ? "gemini-3.6-flash" : "gpt-4.1-mini"; setProvider(next); setModel(nextModel); setVisualModel(nextModel); setCoachModel(nextModel); setStatus(undefined); setReplaceMode(false); setApiKey(""); }} className="mt-1 h-11 w-full rounded-md bg-night px-3"><option value="gemini">Google Gemini</option><option value="openai">OpenAI</option></select></label><label className="block"><span className="text-white/60">AI service</span><select value={mode} onChange={(event) => setMode(event.target.value === "byok" ? "byok" : "managed")} className="mt-1 h-11 w-full rounded-md bg-night px-3"><option value="managed">Use TCC AI</option><option value="byok">Use my own API key</option></select><span className="mt-1 block text-xs text-white/50">{mode === "managed" ? "Use the AI service configured by TCC. No personal API key is required." : "Connect your own Gemini or OpenAI API key."}</span></label><label className="block"><span className="text-white/60">Visual Progress model</span><select value={visualModel} onChange={(event) => { setVisualModel(event.target.value); setModel(event.target.value); }} className="mt-1 h-11 w-full rounded-md bg-night px-3">{visualModelOptions.map((item) => <option key={item.modelId} value={item.modelId}>{item.displayName}{item.recommended ? " · Recommended" : ""}</option>)}{visualModel === "gemini-2.5-flash" ? <option value="gemini-2.5-flash">Gemini 2.5 Flash · Deprecated</option> : null}</select></label><label className="block"><span className="text-white/60">AI Coach model</span><select value={coachModel} onChange={(event) => setCoachModel(event.target.value)} className="mt-1 h-11 w-full rounded-md bg-night px-3">{coachModelOptions.map((item) => <option key={item.modelId} value={item.modelId}>{item.displayName}{item.recommended ? " · Recommended" : ""}</option>)}{coachModel === "gemini-2.5-flash" ? <option value="gemini-2.5-flash">Gemini 2.5 Flash · Deprecated</option> : null}</select></label>{deprecated ? <button type="button" onClick={() => { setModel("gemini-3.6-flash"); setVisualModel("gemini-3.6-flash"); setCoachModel("gemini-3.6-flash"); }} className="h-10 w-full rounded-md bg-ember/10 text-left text-sm font-semibold text-ember">Use recommended Gemini 3.6 Flash</button> : null}{credentialEditor}<p className="rounded-md bg-night/60 p-3 text-xs text-white/60">Keys are encrypted on the server and never returned, backed up or synced. Gemini Free Tier may allow Google to use submitted content to improve its products; review your provider terms before sending photos.</p>{message ? <p role="status" className={`${deprecated ? "text-ember" : "text-moss"}`}>{message}</p> : null}{mode === "managed" && providerReadiness(state) === "Not configured" ? <p className="rounded-md bg-ember/10 p-3 text-sm text-ember">TCC AI is not configured. Choose a personal API key or ask the owner to configure the managed service.</p> : null}</div></ResponsiveDialog>;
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
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-md bg-night/55 p-3">
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {description ? <span className="mt-1 block text-xs text-white/45">{description}</span> : null}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-5 w-5 shrink-0 accent-[#8bd450]"
      />
    </label>
  );
}
