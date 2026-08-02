"use client";

import { useEffect, useMemo, useState } from "react";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { canonicalBodyCheckIns } from "@/lib/body-checkins";
import { visualComparisonState, visualPhotoCount, visualPhotoViews } from "@/lib/visual-progress";
import type { AppState, BodyMeasurement, ProgressPhotoView } from "@/lib/types";
import type { VisualProgressReport } from "@/lib/visual-progress-ai";

const labels: Record<ProgressPhotoView, string> = { front: "Front", side: "Side", back: "Back" };

export function VisualProgressPanel({ state, onSetBaseline, onAddPhotoCheckIn, onConfigureProvider }: { state: AppState; onSetBaseline: (checkInId: string | null) => void; onAddPhotoCheckIn: (checkInId?: string) => void; onConfigureProvider: () => void }) {
  const checkIns = canonicalBodyCheckIns(state);
  const comparison = visualComparisonState(checkIns);
  const baseline = comparison.kind === "ready" ? comparison.photographed.find((item) => item.id === state.visualProgress?.baselineCheckInId) : undefined;
  const latest = comparison.kind === "ready" ? comparison.latest : null;
  const [compareOpen, setCompareOpen] = useState(false);
  const [view, setView] = useState<ProgressPhotoView>("front");
  const [consentOpen, setConsentOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [photoSelectorOpen, setPhotoSelectorOpen] = useState(false);
  const [baselineSelectorOpen, setBaselineSelectorOpen] = useState(false);
  const [report, setReport] = useState<VisualProgressReport>();
  const [reportMetadata, setReportMetadata] = useState<{ model?: string; promptId?: string; promptVersion?: number }>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [providerConfigured, setProviderConfigured] = useState<boolean | undefined>();
  const [providerNeedsAttention, setProviderNeedsAttention] = useState(false);
  const selectedProvider = state.aiCoach.preferences.provider || "gemini";
  const selectedMode = state.aiCoach.preferences.providerMode || "managed";
  const matchedViews = baseline && latest ? visualPhotoViews(baseline).filter((item) => visualPhotoViews(latest).includes(item)) : [];
  const analysisBlocker = !state.aiCoach.preferences.visualProgressAIEnabled ? "Enable Visual Progress AI" : !state.aiCoach.preferences.includeProgressPhotos ? "Allow progress photos" : providerConfigured !== true ? "Configure AI provider" : providerNeedsAttention ? "Open AI Provider settings" : !baseline ? "Select visual baseline" : !latest || baseline.id === latest.id ? "Add a newer photo comparison" : !matchedViews.length ? "Add matching progress photos" : null;
  const canAnalyse = analysisBlocker === null;
  const missingPhotoCheckIns = checkIns.filter((checkIn) => visualPhotoCount(checkIn) < 3);
  const context = baseline && latest ? {
    baseline: { date: baseline.date, weightKg: baseline.bodyWeightKg, waistCm: baseline.waistCm, chestCm: baseline.chestCm, neckCm: baseline.neckCm, thighCm: baseline.leftThighCm, bodyFatPct: baseline.bodyFatPct },
    comparison: { date: latest.date, weightKg: latest.bodyWeightKg, waistCm: latest.waistCm, chestCm: latest.chestCm, neckCm: latest.neckCm, thighCm: latest.leftThighCm, bodyFatPct: latest.bodyFatPct },
    weightChangeKg: latest.bodyWeightKg - baseline.bodyWeightKg,
    waistChangeCm: latest.waistCm - baseline.waistCm,
    elapsedDays: Math.max(1, Math.round((Date.parse(`${latest.date}T12:00:00Z`) - Date.parse(`${baseline.date}T12:00:00Z`)) / 86_400_000)),
    workoutCompletion: undefined,
    strengthTrend: undefined,
    sleepSummary: undefined,
    stepsSummary: undefined
  } : undefined;

  useEffect(() => {
    let active = true;
    fetch("/api/ai-provider", { cache: "no-store" }).then((response) => response.json() as Promise<{ managed?: Record<string, { configured?: boolean; needsAttention?: boolean }>; personal?: Record<string, { configured?: boolean; needsAttention?: boolean }> }>).then((value) => { const selected = selectedMode === "byok" ? value.personal?.[selectedProvider] : value.managed?.[selectedProvider]; if (active) { setProviderConfigured(Boolean(selected?.configured) || Boolean(selected?.needsAttention)); setProviderNeedsAttention(Boolean(selected?.needsAttention)); } }).catch(() => { if (active) { setProviderConfigured(false); setProviderNeedsAttention(false); } });
    return () => { active = false; };
  }, [selectedMode, selectedProvider]);

  useEffect(() => {
    if (!baseline || !latest || baseline.id === latest.id || !state.aiCoach.preferences.retainAnalysisHistory) return;
    let active = true;
    fetch(`/api/visual-progress/analyse?baseline=${encodeURIComponent(baseline.id)}&comparison=${encodeURIComponent(latest.id)}`, { cache: "no-store" }).then((response) => response.ok ? response.json() as Promise<{ report?: VisualProgressReport; metadata?: { model?: string; promptId?: string; promptVersion?: number } }> : Promise.reject(new Error("report"))).then((value) => { if (active && value.report) { setReport(value.report); setReportMetadata(value.metadata); } }).catch(() => undefined);
    return () => { active = false; };
  }, [baseline, latest, state.aiCoach.preferences.retainAnalysisHistory]);

  async function analyse(force = false) {
    if (!baseline || !latest || !context || !matchedViews.length) return;
    setLoading(true); setError(""); setNotice(""); setConsentOpen(false);
    try {
      const response = await fetch("/api/visual-progress/analyse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ consent: true, visualProgressAiEnabled: Boolean(state.aiCoach.preferences.visualProgressAIEnabled), progressPhotosEnabled: Boolean(state.aiCoach.preferences.includeProgressPhotos), retainReportHistory: Boolean(state.aiCoach.preferences.retainAnalysisHistory), provider: selectedProvider, providerMode: selectedMode, model: state.aiCoach.preferences.visualProgressModel || state.aiCoach.preferences.providerModel, force, baselineCheckInId: baseline.id, comparisonCheckInId: latest.id, context }) });
      const result = await response.json() as { ok?: boolean; report?: VisualProgressReport; cached?: boolean; stored?: boolean; message?: string; metadata?: { model?: string; promptId?: string; promptVersion?: number } };
      if (!response.ok || !result.ok || !result.report) { setError(result.message || "Visual progress analysis failed."); return; }
      setReport(result.report); setReportMetadata(result.metadata); setNotice(result.cached ? "The existing report was reused." : result.stored ? "Analysis completed and saved securely." : "Analysis completed for this session."); setReportOpen(true);
    } catch { setError("Visual progress analysis failed. Your check-ins were not changed."); } finally { setLoading(false); }
  }

  return <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
    {providerNeedsAttention ? <div className="mb-3 rounded-md border border-ember/25 bg-ember/10 p-3 text-sm text-white/70"><p>Provider needs attention.</p><button type="button" onClick={onConfigureProvider} className="mt-2 h-10 rounded-md bg-white/10 px-3 font-bold">Configure AI provider</button></div> : null}
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-bold">Visual Progress</h3><p className="mt-1 text-sm text-white/60">Private, standardised photo check-ins for your own comparison.</p></div><span className="rounded-full border border-aqua/25 bg-aqua/10 px-2 py-1 text-xs text-aqua">Private photos</span></div>
    {comparison.kind === "empty" && checkIns.length === 0 ? <div className="mt-4 rounded-md border border-dashed border-white/15 p-4"><p className="font-semibold">No check-ins yet</p><p className="mt-1 text-sm text-white/55">Add your first check-in to record measurements and optional progress photos.</p></div> : null}
    {comparison.kind === "empty" && checkIns.length > 0 ? <div className="mt-4 rounded-md border border-dashed border-white/15 p-4"><p className="font-semibold">No progress photos yet</p><p className="mt-1 text-sm text-white/55">Add photos to an existing check-in or include them in your next check-in.</p><button type="button" onClick={() => setPhotoSelectorOpen(true)} className="mt-3 h-10 rounded-md bg-white/10 px-3 text-sm font-bold">Manage progress photos</button></div> : null}
    {comparison.kind === "single" ? <div className="mt-4 rounded-md border border-aqua/20 bg-aqua/10 p-4"><p className="font-semibold">No newer comparison yet</p><p className="mt-1 text-sm text-white/60">Add a newer photo check-in to compare progress.</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => setBaselineSelectorOpen(true)} className="h-10 rounded-md bg-white/10 px-3 text-sm font-bold">Select visual baseline</button><button type="button" onClick={() => onAddPhotoCheckIn()} className="h-10 rounded-md bg-white/10 px-3 text-sm font-bold">Add newer comparison</button></div></div> : null}
    {comparison.kind === "ready" && latest ? <div className="mt-4 space-y-3"><div className="grid grid-cols-2 gap-2 text-sm"><div className="rounded-md bg-night/60 p-3"><span className="block text-xs text-white/50">Visual baseline</span><strong>{baseline?.date || "Not selected"}</strong></div><div className="rounded-md bg-night/60 p-3"><span className="block text-xs text-white/50">Latest</span><strong>{latest.date}</strong></div></div><p className="text-sm text-white/60">{comparison.photographed.length} photographed check-ins · {visualPhotoViews(latest).map((item) => labels[item]).join(" · ") || "No view metadata"}</p><div className="flex flex-wrap gap-2">{baseline ? <button type="button" onClick={() => setCompareOpen(true)} className="h-11 rounded-md bg-white/10 px-4 font-bold">Compare photos</button> : <button type="button" onClick={() => setBaselineSelectorOpen(true)} className="h-11 rounded-md bg-white/10 px-4 font-bold">Select a visual baseline</button>}{baseline ? <button type="button" onClick={() => onSetBaseline(null)} className="h-11 rounded-md bg-white/10 px-4 font-bold">Clear baseline</button> : null}</div>{baseline && baseline.id === latest.id ? <div className="rounded-md border border-white/10 bg-night/50 p-3 text-sm text-white/65"><p>Add a newer photo check-in to compare progress.</p><button type="button" onClick={() => onAddPhotoCheckIn()} className="mt-2 h-10 rounded-md bg-white/10 px-3 font-bold">Add newer comparison</button></div> : null}{canAnalyse ? <div className="rounded-md border border-aqua/20 bg-aqua/[0.05] p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-semibold">AI Progress Analysis</p><p className="mt-1 text-xs text-white/55">{report ? "A saved analysis is available." : "Compare matched views with a cautious visual summary."}</p></div>{report ? <button type="button" onClick={() => setReportOpen(true)} className="h-10 rounded-md bg-white/10 px-3 text-sm font-bold">View report</button> : <button type="button" disabled={loading} onClick={() => setConsentOpen(true)} className="h-10 rounded-md bg-aqua px-3 text-sm font-bold text-night disabled:opacity-50">{loading ? "Analysing..." : "Analyse progress"}</button>}</div>{error ? <p role="alert" className="mt-2 text-sm text-ember">{error}</p> : null}{notice ? <p role="status" className="mt-2 text-xs text-white/60">{notice}</p> : null}</div> : providerConfigured === false && baseline && latest ? <div className="rounded-md border border-white/10 bg-night/50 p-3 text-sm text-white/60"><p>AI provider not configured</p><p className="mt-1">Add your Gemini API key or ask the TCC owner to configure TCC AI.</p><button type="button" onClick={onConfigureProvider} className="mt-2 h-10 rounded-md bg-white/10 px-3 font-bold">Configure AI provider</button></div> : providerNeedsAttention && baseline && latest ? <div className="rounded-md border border-ember/25 bg-ember/10 p-3 text-sm text-white/70"><p>AI provider needs attention.</p><button type="button" onClick={onConfigureProvider} className="mt-2 h-10 rounded-md bg-white/10 px-3 font-bold">Open AI Provider settings</button></div> : !canAnalyse && analysisBlocker ? <div className="rounded-md border border-white/10 bg-night/50 p-3 text-sm text-white/65"><p>{analysisBlocker}</p>{analysisBlocker === "Add matching progress photos" ? <button type="button" onClick={() => setPhotoSelectorOpen(true)} className="mt-2 h-10 rounded-md bg-white/10 px-3 font-bold">Manage progress photos</button> : null}</div> : null}</div> : null}
    {photoSelectorOpen ? <CheckInPhotoSelector checkIns={missingPhotoCheckIns} onClose={() => setPhotoSelectorOpen(false)} onSelect={(checkInId) => { setPhotoSelectorOpen(false); onAddPhotoCheckIn(checkInId); }} /> : null}
    {baselineSelectorOpen ? <BaselineSelector checkIns={comparison.photographed} onClose={() => setBaselineSelectorOpen(false)} onSelect={(checkInId) => { setBaselineSelectorOpen(false); onSetBaseline(checkInId); }} /> : null}
    {consentOpen && baseline && latest && context ? <ResponsiveDialog title="Analyse progress photos" description="Review this one-time sharing decision before anything leaves TCC." onClose={() => setConsentOpen(false)} footer={<div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setConsentOpen(false)} className="h-11 rounded-md bg-white/10 font-bold">Cancel</button><button type="button" onClick={() => void analyse(false)} className="h-11 rounded-md bg-aqua font-bold text-night">I agree and analyse</button></div>}><div className="space-y-3 text-sm text-white/70"><p><strong className="text-white">{baseline.date} → {latest.date}</strong></p><p>Matched views: {matchedViews.map((item) => labels[item]).join(", ")}. Only these paired photos will be sent.</p><p>Numeric context: weight, waist and available recorded measurements for these dates. Missing values remain absent. Workout, strength, sleep and steps context is included only when available.</p><p>Provider: {VISUAL_PROVIDER_LABEL}. Photos are downloaded from private storage by the server and sent only for this analysis. This is not a medical assessment.</p>{selectedProvider === "gemini" ? <p className="rounded-md border border-ember/25 bg-ember/10 p-3 text-sm text-white/75">Your selected Gemini API tier may allow Google to use submitted content to improve its products. Do not continue unless you accept your provider&apos;s data terms.</p> : null}</div></ResponsiveDialog> : null}
    {reportOpen && report ? <VisualProgressReportDialog report={report} metadata={reportMetadata} onClose={() => setReportOpen(false)} onAnalyseAgain={() => void analyse(true)} loading={loading} /> : null}
    {compareOpen && baseline && latest ? <PhotoComparisonDialog baseline={baseline} latest={latest} view={view} onViewChange={setView} onClose={() => setCompareOpen(false)} /> : null}
  </section>;
}

const VISUAL_PROVIDER_LABEL = "Selected AI provider";

function CheckInPhotoSelector({ checkIns, onClose, onSelect }: { checkIns: BodyMeasurement[]; onClose: () => void; onSelect: (checkInId: string) => void }) {
  return <ResponsiveDialog title="Add photos to a check-in" description="Choose an existing check-in to complete its progress photos." onClose={onClose} footer={<button type="button" onClick={onClose} className="h-11 w-full rounded-md bg-white/10 font-bold">Cancel</button>}>
    <div className="space-y-2">{checkIns.length ? checkIns.slice().reverse().map((checkIn) => <button type="button" key={checkIn.id} onClick={() => onSelect(checkIn.id)} className="tcc-focus flex min-h-12 w-full items-center justify-between gap-3 rounded-md bg-night/60 px-3 text-left"><span><span className="block font-semibold">{checkIn.date}</span><span className="block text-xs text-white/55">Missing: {(["front", "side", "back"] as ProgressPhotoView[]).filter((view) => !checkIn.visualPhotos?.[view]).map((view) => labels[view]).join(", ") || "Some photo metadata"}</span></span><span className="text-aqua">Choose</span></button>) : <p className="rounded-md bg-night/60 p-3 text-sm text-white/60">All existing check-ins have complete photo sets.</p>}</div>
  </ResponsiveDialog>;
}

function BaselineSelector({ checkIns, onClose, onSelect }: { checkIns: BodyMeasurement[]; onClose: () => void; onSelect: (checkInId: string) => void }) {
  return <ResponsiveDialog title="Select visual baseline" description="Choose the photographed check-in to use as your comparison starting point." onClose={onClose} footer={<button type="button" onClick={onClose} className="h-11 w-full rounded-md bg-white/10 font-bold">Cancel</button>}>
    <div className="space-y-2">{checkIns.map((checkIn) => <button type="button" key={checkIn.id} onClick={() => onSelect(checkIn.id)} className="tcc-focus flex min-h-12 w-full items-center justify-between gap-3 rounded-md bg-night/60 px-3 text-left"><span><span className="block font-semibold">{checkIn.date}</span><span className="block text-xs text-white/55">{visualPhotoViews(checkIn).map((view) => labels[view]).join(" · ")}</span></span><span className="text-aqua">Select</span></button>)}</div>
  </ResponsiveDialog>;
}

function VisualProgressReportDialog({ report, metadata, onClose, onAnalyseAgain, loading }: { report: VisualProgressReport; metadata?: { model?: string; promptId?: string; promptVersion?: number }; onClose: () => void; onAnalyseAgain: () => void; loading: boolean }) {
  const group = (title: string, items: Array<{ area: string; observation: string; confidence: string }>) => items.length ? <section><h4 className="font-bold">{title}</h4><ul className="mt-2 space-y-2 text-sm text-white/70">{items.map((item, index) => <li key={`${item.area}-${index}`}>{item.observation} <span className="text-xs text-white/45">({item.confidence})</span></li>)}</ul></section> : null;
  return <ResponsiveDialog title="AI Progress Analysis" description="Cautious visual observations based on the selected matched views." onClose={onClose} footer={<div className="grid grid-cols-2 gap-2"><button type="button" onClick={onClose} className="h-11 rounded-md bg-white/10 font-bold">Close</button><button type="button" disabled={loading} onClick={onAnalyseAgain} className="h-11 rounded-md bg-aqua font-bold text-night">{loading ? "Analysing..." : "Analyse again"}</button></div>}><div className="space-y-4"><div className="rounded-md border border-aqua/25 bg-aqua/10 p-3"><p className="font-semibold">{report.summary}</p><p className="mt-1 text-xs text-white/60">Views: {report.viewsAnalysed.map((view) => labels[view]).join(", ")} · Confidence: {report.confidence}</p><p className="mt-1 text-xs text-white/45">{metadata?.promptVersion ? `Prompt ${metadata.promptId || "visual-progress-comparison"} v${metadata.promptVersion}` : "Legacy prompt version"}{metadata?.model ? ` · ${metadata.model}` : ""}</p></div>{group("Visible changes", report.visibleChanges)}{group("Improved areas", report.areasImproved)}{group("Stable areas", report.areasStable)}{group("Attention areas", report.areasNeedingAttention)}{group("Posture observations", report.postureObservations)}{group("Composition observations", report.compositionObservations)}{report.recommendations.length ? <section><h4 className="font-bold">Recommendations</h4><ul className="mt-2 space-y-2 text-sm text-white/70">{report.recommendations.map((item) => <li key={item}>{item}</li>)}</ul></section> : null}{report.limitations.length ? <section><h4 className="font-bold">Limitations</h4><ul className="mt-2 space-y-2 text-sm text-white/60">{report.limitations.map((item) => <li key={item}>{item}</li>)}</ul></section> : null}{report.safetyFlags.length ? <section><h4 className="font-bold">Safety</h4><ul className="mt-2 space-y-2 text-sm text-ember">{report.safetyFlags.map((item) => <li key={item}>{item}</li>)}</ul></section> : null}</div></ResponsiveDialog>;
}

function PhotoComparisonDialog({ baseline, latest, view, onViewChange, onClose }: { baseline: BodyMeasurement; latest: BodyMeasurement; view: ProgressPhotoView; onViewChange: (view: ProgressPhotoView) => void; onClose: () => void }) {
  const [urls, setUrls] = useState<{ baseline?: string; latest?: string }>({});
  const [error, setError] = useState("");
  const available = useMemo(() => ["front", "side", "back"] as ProgressPhotoView[], []);
  useEffect(() => {
    let active = true;
    setError("");
    setUrls({});
    Promise.all([baseline.visualPhotos?.[view] ? fetch(`/api/body-checkins/${encodeURIComponent(baseline.id)}/photos/${view}`, { cache: "no-store" }).then((response) => response.ok ? response.json() as Promise<{ signedUrl: string }> : Promise.reject(new Error("baseline"))) : Promise.resolve(undefined), latest.visualPhotos?.[view] ? fetch(`/api/body-checkins/${encodeURIComponent(latest.id)}/photos/${view}`, { cache: "no-store" }).then((response) => response.ok ? response.json() as Promise<{ signedUrl: string }> : Promise.reject(new Error("latest"))) : Promise.resolve(undefined)])
      .then(([left, right]) => { if (active) setUrls({ baseline: left?.signedUrl, latest: right?.signedUrl }); })
      .catch(() => { if (active) setError("This view is not available on both check-ins."); });
    return () => { active = false; };
  }, [baseline, latest, view]);
  return <ResponsiveDialog title="Compare photos" description={`${baseline.date} ↔ ${latest.date}. Photos stay in your private TCC storage.`} onClose={onClose} footer={<button type="button" onClick={onClose} className="h-11 w-full rounded-md bg-white/10 font-bold">Close</button>}><div className="flex flex-wrap gap-2">{available.map((item) => <button key={item} type="button" onClick={() => onViewChange(item)} className={`h-10 rounded-md px-3 text-sm font-semibold ${view === item ? "bg-aqua text-night" : "bg-white/10"}`}>{labels[item]}</button>)}</div>{error ? <p role="alert" className="mt-4 text-sm text-ember">{error}</p> : null}<div className="mt-4 grid grid-cols-2 gap-2">{[["Baseline", urls.baseline, baseline.date], ["Latest", urls.latest, latest.date]].map(([label, url, date]) => <div key={label} className="space-y-2"><p className="text-sm font-semibold">{label} · {date}</p><div className="aspect-[3/4] overflow-hidden rounded-md bg-night/70">{url ? <img src={String(url)} alt={`${label} ${labels[view]} progress photo`} className="h-full w-full object-contain" /> : <p className="p-3 text-xs text-white/50">No {labels[view].toLowerCase()} photo</p>}</div></div>)}</div><div className="mt-4 grid grid-cols-2 gap-2 text-sm text-white/65"><p>Weight: {baseline.bodyWeightKg} kg → {latest.bodyWeightKg} kg</p><p>Waist: {baseline.waistCm} cm → {latest.waistCm} cm</p></div></ResponsiveDialog>;
}
