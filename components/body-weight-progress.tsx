"use client";

import { ChevronDown } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { TccButton, TccCard, TccMetricTile, TccNotice } from "@/components/tcc-ui";
import { calculateBodyGoalProgress } from "@/lib/body-goal";
import { type BodyWeightObservation } from "@/lib/body-weight";
import { unifiedWeightTimeline } from "@/lib/body-timeline";
import { effectiveUnitPreferences } from "@/lib/unit-preferences";
import type { AppState, BodyGoal } from "@/lib/types";

const LB = 2.2046226218;
function isoDaysAgo(date: string, days: number) { const value = new Date(`${date}T12:00:00Z`); value.setUTCDate(value.getUTCDate() - days); return value.toISOString().slice(0, 10); }
function displayKg(value: number, unit: "kg" | "lb") { return Number((value * (unit === "lb" ? LB : 1)).toFixed(1)); }
function formatDateTime(value: string) { return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value)); }
function sourceLabel(source: BodyWeightObservation["source"]) { return source === "google-health" ? "Automatic" : source === "initial-assessment" ? "Baseline" : "Manual"; }

export function BodyWeightProgress({ state, today, onSaveGoal }: { state: AppState; today: string; onSaveGoal?: (goal: BodyGoal) => void }) {
  const [google, setGoogle] = useState<BodyWeightObservation[]>([]);
  const [goalOpen, setGoalOpen] = useState(false);
  const [target, setTarget] = useState("");
  const [message, setMessage] = useState("");
  const preferences = effectiveUnitPreferences(state);
  const unit = preferences.weightUnit;
  const loadGoogle = useCallback(async () => {
    try {
      const response = await fetch(`/api/google-health/weights?from=${isoDaysAgo(today, 90)}&to=${today}`, { cache: "no-store" });
      if (!response.ok) return;
      const payload = await response.json() as { observations?: BodyWeightObservation[] };
      setGoogle(payload.observations || []);
    } catch { /* retained observations stay visible during refresh failures */ }
  }, [today]);
  useEffect(() => { void loadGoogle(); const refresh = () => void loadGoogle(); window.addEventListener("tcc-google-health-sync", refresh); return () => window.removeEventListener("tcc-google-health-sync", refresh); }, [loadGoogle]);
  const timeline = useMemo(() => unifiedWeightTimeline(state, google), [google, state]);
  const observations = timeline.observations;
  const latestUnifiedWeight = timeline.latest;
  const progress = calculateBodyGoalProgress(observations, state.bodyGoal);
  const latest = latestUnifiedWeight;
  const latestTime = latest ? formatDateTime(latest.measuredAt) : null;
  const sameDayCount = latest ? observations.filter((item) => item.date === latest.date).length : 0;
  function saveGoal() {
    const value = Number(target);
    if (!Number.isFinite(value) || value <= 0 || value > 500) { setMessage("Enter a target weight between 0 and 500 kg."); return; }
    onSaveGoal?.({ targetWeightKg: unit === "lb" ? value / LB : value, targetWaistCm: state.bodyGoal?.targetWaistCm ?? null, targetBodyFatPercent: state.bodyGoal?.targetBodyFatPercent ?? null, targetDate: state.bodyGoal?.targetDate ?? null, updatedAt: new Date().toISOString() });
    setGoalOpen(false); setMessage("");
  }
  return <TccCard aria-labelledby="body-weight-progress-title">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id="body-weight-progress-title" className="tcc-section-title">Body Progress</h2><p className="mt-1 text-sm text-white/60">Manual check-ins and automatic weight observations in one view.</p></div><TccButton size="compact" onClick={() => { setTarget(state.bodyGoal?.targetWeightKg ? String(displayKg(state.bodyGoal.targetWeightKg, unit)) : ""); setGoalOpen(true); }}>Set target</TccButton></div>
    {latest ? <>
      <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-md bg-white/10 sm:grid-cols-4"><TccMetricTile className="min-h-0 rounded-none bg-night/70" label="Current" value={String(displayKg(latest.weightKg, unit))} unit={unit} detail={latestTime || "No measurement time"} /><TccMetricTile className="min-h-0 rounded-none bg-night/70" label="Change" value={progress.changeFromStartKg === null ? "—" : `${displayKg(progress.changeFromStartKg, unit) > 0 ? "+" : ""}${displayKg(progress.changeFromStartKg, unit)}`} unit={progress.changeFromStartKg === null ? undefined : unit} detail={progress.changeBasis === "baseline" ? "from baseline" : progress.changeBasis === "observed-start" ? "from observed start" : "No starting value"} /><TccMetricTile className="min-h-0 rounded-none bg-night/70" label="Target" value={progress.targetKg ? String(displayKg(progress.targetKg, unit)) : "—"} unit={progress.targetKg ? unit : undefined} detail={progress.percent === null ? "Set a target to track progress" : `${progress.percent}% complete`} /><TccMetricTile className="min-h-0 rounded-none bg-night/70" label="30-day trend" value={progress.change30dKg === null ? "—" : `${displayKg(progress.change30dKg, unit) > 0 ? "+" : ""}${displayKg(progress.change30dKg, unit)}`} unit={progress.change30dKg === null ? undefined : unit} detail={progress.change30dKg === null ? "Insufficient data" : "observed change"} /></div>
      {observations.length > 1 ? <details className="group mt-3 rounded-md border border-white/10 bg-night/35"><summary className="tcc-focus flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 px-3 text-xs font-semibold text-white/70 [&::-webkit-details-marker]:hidden"><span>{sameDayCount > 1 ? `${sameDayCount} readings today` : "Weight details"}</span><ChevronDown size={15} aria-hidden="true" className="text-aqua transition-transform motion-reduce:transition-none group-open:rotate-180" /></summary><div className="space-y-2 border-t border-white/10 px-3 py-3 text-xs">{observations.slice().reverse().slice(0, 8).map((item) => <div key={item.id} className="flex items-center justify-between gap-3"><span>{formatDateTime(item.measuredAt)}</span><span className="text-right text-white/65">{displayKg(item.weightKg, unit)} {unit} · {sourceLabel(item.source)}</span></div>)}</div></details> : null}
      {progress.targetKg && progress.percent !== null ? <div className="mt-3"><div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-aqua" style={{ width: `${progress.percent}%` }} /></div><p className="mt-2 text-xs text-white/55">{progress.status === "complete" ? "Target reached" : `${Math.abs(displayKg(progress.remainingKg || 0, unit))} ${unit} remaining to target`} · {progress.changeBasis === "baseline" ? "Formal baseline" : "Observed start"}</p></div> : null}
    </> : <TccNotice className="mt-3">No weight observations yet. Connect Google Health or add a body check-in.</TccNotice>}
    {goalOpen ? <ResponsiveDialog title="Body weight target" description={`Stored in kg and displayed in ${unit}.`} onClose={() => setGoalOpen(false)} footer={<div className="flex justify-end gap-2"><TccButton onClick={() => setGoalOpen(false)}>Cancel</TccButton><TccButton variant="primary" onClick={saveGoal}>Save target</TccButton></div>}><label className="block text-sm font-semibold">Target weight ({unit})<input autoFocus data-dialog-autofocus value={target} onChange={(event) => setTarget(event.target.value)} inputMode="decimal" className="tcc-input mt-2 w-full" /></label>{message ? <TccNotice tone="error" className="mt-3">{message}</TccNotice> : null}</ResponsiveDialog> : null}
  </TccCard>;
}
