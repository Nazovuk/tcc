"use client";

import { useEffect, useMemo, useState } from "react";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { canonicalBodyCheckIns } from "@/lib/body-checkins";
import { visualComparisonState, visualPhotoViews } from "@/lib/visual-progress";
import type { AppState, BodyMeasurement, ProgressPhotoView } from "@/lib/types";

const labels: Record<ProgressPhotoView, string> = { front: "Front", side: "Side", back: "Back" };

export function VisualProgressPanel({ state, onSetBaseline }: { state: AppState; onSetBaseline: (checkInId: string | null) => void }) {
  const checkIns = canonicalBodyCheckIns(state);
  const comparison = visualComparisonState(checkIns);
  const baseline = comparison.kind === "ready" ? comparison.photographed.find((item) => item.id === state.visualProgress?.baselineCheckInId) : undefined;
  const latest = comparison.kind === "ready" ? comparison.latest : null;
  const [compareOpen, setCompareOpen] = useState(false);
  const [view, setView] = useState<ProgressPhotoView>("front");

  return <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-bold">Visual Progress</h3><p className="mt-1 text-sm text-white/60">Private, standardised photo check-ins for your own comparison.</p></div><span className="rounded-full border border-aqua/25 bg-aqua/10 px-2 py-1 text-xs text-aqua">No AI analysis</span></div>
    {comparison.kind === "empty" ? <div className="mt-4 rounded-md border border-dashed border-white/15 p-4"><p className="font-semibold">Add standardised photos to compare physical changes over time.</p><p className="mt-1 text-sm text-white/55">Use Add Measurement to attach optional front, side or back photos.</p></div> : null}
    {comparison.kind === "single" ? <div className="mt-4 rounded-md border border-aqua/20 bg-aqua/10 p-4"><p className="font-semibold">Baseline photo check-in ready</p><p className="mt-1 text-sm text-white/60">Add another photographed check-in to begin comparison.</p><p className="mt-2 text-xs text-white/50">{comparison.photographed[0].date} · {visualPhotoViews(comparison.photographed[0]).map((item) => labels[item]).join(" · ")}</p></div> : null}
    {comparison.kind === "ready" && latest ? <div className="mt-4 space-y-3"><div className="grid grid-cols-2 gap-2 text-sm"><div className="rounded-md bg-night/60 p-3"><span className="block text-xs text-white/50">Baseline</span><strong>{baseline?.date || "Not selected"}</strong></div><div className="rounded-md bg-night/60 p-3"><span className="block text-xs text-white/50">Latest</span><strong>{latest.date}</strong></div></div><p className="text-sm text-white/60">{comparison.photographed.length} photographed check-ins · {visualPhotoViews(latest).map((item) => labels[item]).join(" · ") || "No view metadata"}</p><div className="flex flex-wrap gap-2">{baseline ? <button type="button" onClick={() => setCompareOpen(true)} className="h-11 rounded-md bg-aqua px-4 font-bold text-night">Compare photos</button> : <button type="button" onClick={() => onSetBaseline(comparison.photographed[0].id)} className="h-11 rounded-md bg-aqua px-4 font-bold text-night">Use earliest as baseline</button>}{baseline ? <button type="button" onClick={() => onSetBaseline(null)} className="h-11 rounded-md bg-white/10 px-4 font-bold">Clear baseline</button> : null}</div></div> : null}
    {compareOpen && baseline && latest ? <PhotoComparisonDialog baseline={baseline} latest={latest} view={view} onViewChange={setView} onClose={() => setCompareOpen(false)} /> : null}
  </section>;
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
