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
  buildAICoachSnapshot,
  deleteAICoachHistory,
  fingerprintCoachInput,
  latestAICoachReport,
  reportForFingerprint,
  saveAICoachReport
} from "@/lib/ai-coach";
import { AICoachPreferences, AICoachReport, AppState } from "@/lib/types";

type StateSetter = Dispatch<SetStateAction<AppState>>;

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
    preferences.includeBodyMeasurements ? "Body measurements" : "",
    preferences.includeWorkoutHistory ? "Workout and progression history" : "",
    preferences.includeWeeklyVolumeAudit ? "Weekly Volume Audit" : "",
    preferences.includeCheckInNotes ? "Check-in notes" : "",
    preferences.includeProgressPhotos ? "Progress photos" : ""
  ].filter(Boolean);
}

function statusTone(status: AICoachReport["overallStatus"]): string {
  if (status === "Good progress") return "border-moss/30 bg-moss/10 text-moss";
  if (status === "Slow progress" || status === "Insufficient data") return "border-aqua/25 bg-aqua/10 text-aqua";
  return "border-ember/30 bg-ember/10 text-ember";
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
  setState
}: {
  state: AppState;
  setState: StateSetter;
}) {
  const [showConsent, setShowConsent] = useState(false);
  const [showFullReport, setShowFullReport] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [transientReport, setTransientReport] = useState<AICoachReport>();
  const preferences = state.aiCoach.preferences;
  const snapshot = useMemo(() => buildAICoachSnapshot(state, preferences), [state, preferences]);
  const fingerprint = useMemo(() => fingerprintCoachInput(snapshot), [snapshot]);
  const storedLatest = latestAICoachReport(state.aiCoach);
  const latest = transientReport || storedLatest;
  const stale = Boolean(latest && latest.inputFingerprint !== fingerprint);
  const samePeriod = Boolean(
    latest &&
      latest.periodStart === snapshot.currentPeriod.periodStart &&
      latest.periodEnd === snapshot.currentPeriod.periodEnd
  );

  useEffect(() => {
    let active = true;
    fetch("/api/ai-coach")
      .then(async (response) => {
        if (!response.ok) throw new Error("Configuration check failed");
        return response.json() as Promise<{ configured: boolean; providerLabel: string; mockMode: boolean }>;
      })
      .then((provider) => {
        if (!active) return;
        setState((current) => ({
          ...current,
          aiCoach: {
            ...current.aiCoach,
            provider: {
              ...provider,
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
  }, [setState]);

  function beginAnalysis() {
    setError("");
    setNotice("");
    if (!preferences.enabled) {
      setError("AI Coach is disabled. Enable it in Settings to run an analysis.");
      return;
    }
    if (!state.aiCoach.provider.configured) {
      setError("In-app AI analysis requires a separately configured AI API connection.");
      return;
    }
    const cached = reportForFingerprint(state.aiCoach, fingerprint);
    if (cached) {
      setTransientReport(undefined);
      setShowFullReport(true);
      setNotice("The existing report matches the selected data. No API call was made.");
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
      const response = await fetch("/api/ai-coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          consent: true,
          fingerprint,
          snapshot,
          photos: []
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
          No AI API connection is configured. A ChatGPT subscription does not configure this app connection.
        </div>
      ) : null}
      {state.metrics.length < 2 ? (
        <div className="mt-3 flex gap-2 rounded-md bg-night/50 p-3 text-xs text-white/60">
          <Info size={16} className="shrink-0 text-aqua" />
          Fewer than two check-ins are available. The coach can still review training, but body-trend confidence will be limited.
        </div>
      ) : null}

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
            <p className="mt-3 text-sm text-white/80">{latest.summary}</p>
            {stale ? <p className="mt-2 text-xs font-semibold text-ember">Based on older selected data.</p> : null}
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-white/45">Top actions</p>
            <div className="mt-2 space-y-2">
              {latest.recommendations.slice(0, 3).map((item) => (
                <div key={`${item.priority}-${item.recommendation}`} className="rounded-md bg-night/60 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-white">{item.recommendation}</p>
                    <span className="text-xs text-aqua">{item.priority}</span>
                  </div>
                  <p className="mt-1 text-xs text-white/55">{item.reason}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-md bg-night/50 p-3 text-xs text-white/60">
            <p className="font-semibold text-white/75">Evidence used</p>
            <p className="mt-1">{latest.evidence.slice(0, 3).map((item) => item.source).join(", ") || "No evidence listed"}</p>
            {latest.missingData.length ? <p className="mt-2">Missing: {latest.missingData.join(", ")}</p> : null}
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
          onClick={beginAnalysis}
          disabled={loading}
          className="flex h-12 items-center justify-center gap-2 rounded-lg bg-aqua font-bold text-night disabled:opacity-45"
        >
          {loading ? <Clock3 size={17} className="animate-pulse" /> : <RefreshCcw size={17} />}
          {loading ? "Analysing" : "Run analysis"}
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
          onCancel={() => setShowConsent(false)}
          onConfirm={confirmAnalysis}
        />
      ) : null}
      {showFullReport && latest ? (
        <FullReportDialog report={latest} onClose={() => setShowFullReport(false)} />
      ) : null}
    </div>
  );
}

function ConsentDialog({
  preferences,
  samePeriod,
  onCancel,
  onConfirm
}: {
  preferences: AICoachPreferences;
  samePeriod: boolean;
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
        ) : null}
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

function FullReportDialog({ report, onClose }: { report: AICoachReport; onClose: () => void }) {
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
            <p className="mt-3 text-sm text-white/80">{report.summary}</p>
          </div>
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
          <ReportSection title="Recommendations">
            {report.recommendations.map((item, index) => (
              <div key={`${item.recommendation}-${index}`} className="rounded-md bg-white/[0.05] p-3">
                <div className="flex justify-between gap-2">
                  <p className="text-sm font-bold">{item.recommendation}</p>
                  <span className="text-xs text-aqua">{item.priority}</span>
                </div>
                <p className="mt-2 text-sm text-white/65">{item.reason}</p>
                <p className="mt-2 text-xs text-white/45">Evidence: {item.evidenceUsed.join(", ")}</p>
                <p className="mt-1 text-xs text-white/45">
                  Review {item.reviewOn}{item.requiresUserConfirmation ? " · confirmation required" : ""}
                </p>
              </div>
            ))}
          </ReportSection>
          <ReportListSection title="Keep unchanged" items={report.keepUnchanged} />
          <ReportListSection title="Recovery limitations" items={report.recoveryLimitations} />
          <ReportListSection title="Missing data" items={report.missingData} />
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
  setState
}: {
  state: AppState;
  setState: StateSetter;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const preferences = state.aiCoach.preferences;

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
        <PreferenceToggle
          label="AI Coach"
          description="Enable optional in-app analysis"
          checked={preferences.enabled}
          onChange={(value) => updatePreference("enabled", value)}
        />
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
        <PreferenceToggle
          label="Retain AI report history"
          checked={preferences.retainAnalysisHistory}
          onChange={(value) => updatePreference("retainAnalysisHistory", value)}
        />
      </div>
      <div className="mt-4 rounded-md bg-night/60 p-3 text-xs text-white/55">
        <p>Provider: {state.aiCoach.provider.providerLabel}</p>
        <p className="mt-1">
          {state.aiCoach.provider.configured
            ? "Server-side API connection detected."
            : "No server-side API connection detected."}
        </p>
        <p className="mt-2">API keys are never stored in TCC state, browser storage, or backups.</p>
      </div>
      <button
        type="button"
        onClick={() => {
          if (!confirmDelete) {
            setConfirmDelete(true);
            return;
          }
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

