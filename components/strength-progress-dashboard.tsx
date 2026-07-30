"use client";

import { ChevronDown, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { activeProgrammeExercises, buildStrengthDashboardData, strengthSelectorExercises, strengthStatusForExercise, type StrengthHistoryEntry } from "@/lib/strength-progress";
import { activeProgrammeTemplates } from "@/lib/programme";
import { AppState } from "@/lib/types";

const selectedExerciseStorageKey = "tcc-progress-exercise-v1";
const progressViewStorageKey = "tcc-progress-view-v1";

type ProgressTab = "strength" | "history";
type ProgressView = "body" | "strength";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${value.slice(0, 10)}T12:00:00`));
}

function load(value: number | undefined): string {
  return value === undefined ? "--" : `${value} kg`;
}

function resultLabel(entry: StrengthHistoryEntry): "Done" | "Fail" {
  return entry.isSuccessful ? "Done" : "Fail";
}

function statusTone(status: ReturnType<typeof strengthStatusForExercise>): string {
  if (status === "Progressing") return "border-moss/35 bg-moss/10 text-moss";
  if (status === "Deload" || status === "Recovery") return "border-ember/35 bg-ember/10 text-ember";
  return "border-aqua/35 bg-aqua/10 text-aqua";
}

function StrengthLineChart({ points }: { points: StrengthHistoryEntry[] }) {
  if (points.length < 2) {
    return <p className="py-10 text-center text-sm text-white/55">Complete two successful sessions to see your working-load trend.</p>;
  }

  const values = points.map((point) => point.completedWeightKg);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = Math.max(1, max - min);
  const coordinates = points.map((point, index) => {
    const x = 8 + (index / (points.length - 1)) * 84;
    const y = 88 - ((point.completedWeightKg - min) / spread) * 66;
    return `${x},${y}`;
  });

  return (
    <div className="mt-4" aria-label="Successful working load over time">
      <div className="flex justify-between text-xs text-white/50"><span>{min} kg</span><span>{max} kg</span></div>
      <svg viewBox="0 0 100 100" className="mt-2 h-48 w-full overflow-visible" role="img" aria-label="Monthly strength progress chart">
        <path d="M 8 88 H 92" stroke="currentColor" strokeOpacity="0.16" strokeWidth="0.6" />
        <path d="M 8 55 H 92" stroke="currentColor" strokeOpacity="0.1" strokeWidth="0.6" />
        <polyline points={coordinates.join(" ")} fill="none" stroke="currentColor" className="text-aqua" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {coordinates.map((coordinate, index) => {
          const [cx, cy] = coordinate.split(",");
          return <circle key={`${points[index].completedAt}-${index}`} cx={cx} cy={cy} r="2.4" className="fill-night stroke-aqua" strokeWidth="1.4"><title>{`${formatDate(points[index].date)}: ${points[index].completedWeightKg} kg`}</title></circle>;
        })}
      </svg>
      <div className="flex justify-between gap-3 text-xs text-white/50"><span>{formatDate(points[0].date)}</span><span>{formatDate(points.at(-1)!.date)}</span></div>
    </div>
  );
}

export function StrengthProgressDashboard({ state, today }: { state: AppState; today: string }) {
  const templates = activeProgrammeTemplates(state);
  const exercises = useMemo(
    () => activeProgrammeExercises(templates),
    [templates]
  );
  const [query, setQuery] = useState("");
  const [selectedExerciseId, setSelectedExerciseId] = useState("");
  const [tab, setTab] = useState<ProgressTab>("strength");
  const [view, setView] = useState<ProgressView>("body");
  const [selectorOpen, setSelectorOpen] = useState(false);
  const selectorEntries = useMemo(() => strengthSelectorExercises(templates), [templates]);

  useEffect(() => {
    const saved = window.localStorage.getItem(selectedExerciseStorageKey);
    setSelectedExerciseId(exercises.some((exercise) => exercise.id === saved) ? saved! : exercises[0]?.id || "");
  }, [exercises]);

  useEffect(() => {
    if (selectedExerciseId) window.localStorage.setItem(selectedExerciseStorageKey, selectedExerciseId);
  }, [selectedExerciseId]);

  useEffect(() => {
    const saved = window.localStorage.getItem(progressViewStorageKey);
    if (saved === "body" || saved === "strength") setView(saved);
  }, []);

  useEffect(() => {
    window.localStorage.setItem(progressViewStorageKey, view);
  }, [view]);

  const filteredExercises = selectorEntries.filter((entry) => entry.searchText.includes(query.trim().toLocaleLowerCase()));
  const selectedExercise = exercises.find((exercise) => exercise.id === selectedExerciseId);
  const selectorExercises = selectedExercise && !filteredExercises.some((entry) => entry.exercise.id === selectedExercise.id)
    ? [{ exercise: selectedExercise, label: selectedExercise.name, searchText: selectedExercise.name.toLocaleLowerCase() }, ...filteredExercises]
    : filteredExercises;
  const data = useMemo(
    () => selectedExercise ? buildStrengthDashboardData(state.sessions, templates, selectedExercise.id) : undefined,
    [selectedExercise, state.sessions, templates]
  );
  const status = selectedExercise ? strengthStatusForExercise(selectedExercise, state.progression[selectedExercise.id], today) : undefined;

  return (
    <section className="space-y-5 pt-4">
      <h2 className="text-2xl font-bold">Progress</h2>
      <div className="grid grid-cols-2 rounded-lg border border-white/10 bg-white/[0.05] p-1" role="tablist" aria-label="Progress analytics view">
        {(["body", "strength"] as ProgressView[]).map((item) => <button key={item} type="button" role="tab" aria-selected={view === item} onClick={() => setView(item)} className={`h-10 rounded-md text-sm font-bold capitalize ${view === item ? "bg-moss text-night" : "text-white/65"}`}>{item}</button>)}
      </div>

      {view === "body" ? <BodyProgress metrics={state.metrics} settings={state.settings} /> : (!exercises.length || !selectedExercise || !data || !status) ? <div className="rounded-lg border border-white/10 bg-white/[0.06] p-5 text-sm text-white/65">No load-tracked exercises are available in the active programme.</div> : <>

      <div className="relative">
        <button type="button" onClick={() => setSelectorOpen((open) => !open)} className="flex h-11 w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.06] px-3 text-left font-bold"><span className="truncate">{selectorEntries.find((entry) => entry.exercise.id === selectedExercise.id)?.label || selectedExercise.name}</span><ChevronDown size={17} className="text-aqua" /></button>
        {selectorOpen && <div className="absolute z-20 mt-2 w-full rounded-lg border border-white/10 bg-night p-2 shadow-xl"><label className="flex items-center gap-2 rounded-md bg-white/[0.06] px-3 text-white/65"><Search size={16} className="text-aqua" /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search exercises" className="h-10 min-w-0 flex-1 bg-transparent text-sm text-white outline-none" aria-label="Search active programme exercises" /></label><div className="mt-2 max-h-56 overflow-y-auto">{selectorExercises.map((entry) => <button key={entry.exercise.id} type="button" onClick={() => { setSelectedExerciseId(entry.exercise.id); setSelectorOpen(false); setQuery(""); }} className={`block w-full rounded-md px-3 py-2 text-left text-sm ${entry.exercise.id === selectedExercise.id ? "bg-moss/15 text-moss" : "text-white/75"}`}>{entry.label}</button>)}{filteredExercises.length === 0 && <p className="p-3 text-sm text-white/55">No matching exercise.</p>}</div></div>}
      </div>

      <div className="grid grid-cols-2 rounded-lg border border-white/10 bg-white/[0.05] p-1" role="tablist" aria-label="Progress view">
        {(["strength", "history"] as ProgressTab[]).map((item) => <button key={item} type="button" role="tab" aria-selected={tab === item} onClick={() => setTab(item)} className={`h-10 rounded-md text-sm font-bold capitalize ${tab === item ? "bg-moss text-night" : "text-white/65"}`}>{item}</button>)}
      </div>

      {tab === "strength" ? (
        <div className="space-y-4">
          <section className="rounded-lg border border-aqua/25 bg-aqua/10 p-4">
            <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-aqua">Current working load</p><p className="mt-2 text-3xl font-bold">{load(data.currentWorkingLoadKg)}</p>{data.totalImprovementKg !== undefined ? <p className="mt-1 text-sm font-bold text-moss">{data.totalImprovementKg >= 0 ? "+" : ""}{data.totalImprovementKg} kg · {data.totalImprovementPercent === undefined ? "--" : `${data.totalImprovementPercent}%`}</p> : <p className="mt-1 text-sm text-white/55">No successful load yet.</p>}</div><span className={`rounded-full border px-3 py-1 text-xs font-bold ${statusTone(status)}`}>{status}</span></div>
            <div className="mt-4 grid grid-cols-2 gap-2"><Metric label="Highest successful" value={load(data.highestSuccessfulLoadKg)} /><Metric label="Last successful" value={data.lastSuccessfulWorkout ? formatDate(data.lastSuccessfulWorkout.date) : "--"} /></div>
          </section>

          <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
            <div className="flex items-baseline justify-between gap-3"><h3 className="font-bold">Monthly Strength Progress</h3><span className="text-xs text-white/50">Completed loads only</span></div>
            <StrengthLineChart points={data.successfulHistory} />
          </section>

          <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4"><h3 className="font-bold">Statistics</h3><div className="mt-3 grid grid-cols-2 gap-2"><Metric label="Starting load" value={load(data.startingWorkingLoadKg)} /><Metric label="First workout" value={data.firstSuccessfulWorkout ? formatDate(data.firstSuccessfulWorkout.date) : "--"} /><Metric label="Latest workout" value={data.latestWorkout ? formatDate(data.latestWorkout.date) : "--"} /><Metric label="Success rate" value={data.successRate === undefined ? "--" : `${data.successRate}%`} /><Metric label="Total Done" value={String(data.totalDone)} /><Metric label="Total Fail" value={String(data.totalFail)} /></div></section>
        </div>
      ) : (
        <section className="overflow-hidden rounded-lg border border-white/10 bg-white/[0.06]">
          <div className="border-b border-white/10 px-4 py-3"><h3 className="font-bold">Session History</h3><p className="mt-1 text-xs text-white/55">Attempted and completed loads remain separate.</p></div>
          {data.history.length ? <div className="divide-y divide-white/10">{[...data.history].reverse().map((entry) => <div key={`${entry.date}-${entry.completedAt}`} className="p-4"><div className="flex items-center justify-between gap-3"><p className="font-bold">{formatDate(entry.date)}</p><span className={`rounded-full px-2 py-1 text-xs font-bold ${entry.isSuccessful ? "bg-moss/15 text-moss" : "bg-ember/15 text-ember"}`}>{resultLabel(entry)}</span></div><div className="mt-3 grid grid-cols-3 gap-2 text-xs"><Metric label="Attempted" value={load(entry.attemptedWeightKg)} /><Metric label="Completed" value={load(entry.completedWeightKg)} /><Metric label="Next target" value={load(entry.result.nextWeightKg)} /></div></div>)}</div> : <p className="p-5 text-sm text-white/55">No workout history for {selectedExercise.name} yet.</p>}
        </section>
      )}</>}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-md bg-night/55 p-3"><p className="text-[11px] text-white/50">{label}</p><p className="mt-1 break-words text-sm font-bold">{value}</p></div>;
}

function Line({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between gap-4 rounded-md bg-night/55 px-3 py-2 text-sm"><span className="text-white/55">{label}</span><span className="text-right font-bold">{value}</span></div>;
}

function BodyProgress({ metrics, settings }: Pick<AppState, "metrics" | "settings">) {
  const [trend, setTrend] = useState<"weight" | "waist">("weight");
  const records = useMemo(() => Array.from(new Map(metrics.map((metric) => [metric.date, metric])).values()).sort((a, b) => a.date.localeCompare(b.date)), [metrics]);
  const first = records[0];
  const latest = records.at(-1);
  const photos = records.flatMap((metric) => [metric.photoFront, metric.photoSide, metric.photoBack].filter(Boolean).map((photo) => ({ photo: photo!, date: metric.date })));
  const value = trend === "weight" ? latest?.weightKg : latest?.waistCm;
  const start = trend === "weight" ? first?.weightKg : first?.waistCm;
  const unit = trend === "weight" ? "kg" : "cm";
  const values = records.map((metric) => trend === "weight" ? metric.weightKg : metric.waistCm);
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 0;
  const spread = Math.max(1, max - min);
  const points = values.map((point, index) => `${8 + (index / Math.max(1, values.length - 1)) * 84},${88 - ((point - min) / spread) * 66}`).join(" ");
  const change = (current?: number, baseline?: number) => current !== undefined && baseline !== undefined ? Number((current - baseline).toFixed(1)) : undefined;
  const weightChange = change(latest?.weightKg, first?.weightKg);
  const waistChange = change(latest?.waistCm, first?.waistCm);
  return <div className="space-y-4">
    <section className="rounded-lg border border-moss/30 bg-moss/10 p-4">
      <div className="grid grid-cols-2 gap-4">
        <BodyKpi label="Weight" current={latest?.weightKg} start={first?.weightKg} change={weightChange} unit="kg" />
        <BodyKpi label="Waist" current={latest?.waistCm} start={first?.waistCm} change={waistChange} unit="cm" target={`${settings.goalWaistMinCm}-${settings.goalWaistMaxCm} cm`} />
      </div>
    </section>
    <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4"><div className="flex items-center justify-between gap-3"><h3 className="font-bold">Body Trend</h3><div className="flex rounded-md bg-night/55 p-1">{(["weight", "waist"] as const).map((item) => <button key={item} onClick={() => setTrend(item)} className={`h-8 rounded px-3 text-xs font-bold capitalize ${trend === item ? "bg-moss text-night" : "text-white/60"}`}>{item}</button>)}</div></div>{values.length < 2 ? <p className="py-8 text-center text-sm text-white/55">Add two measurements on the Body page to see a trend.</p> : <div className="mt-4"><div className="flex justify-between text-xs text-white/50"><span>{min} {unit}</span><span>{max} {unit}</span></div><svg viewBox="0 0 100 100" className="mt-2 h-44 w-full" role="img" aria-label={`${trend} trend`}><path d="M 8 88 H 92" stroke="currentColor" strokeOpacity=".15" strokeWidth=".6" /><polyline points={points} fill="none" className="stroke-aqua" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg><div className="flex justify-between text-xs text-white/50"><span>{formatDate(first!.date)}</span><span>{formatDate(latest!.date)}</span></div></div>}</section>
    {photos.length ? <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4"><h3 className="font-bold">Progress Photos</h3><div className="mt-3 grid grid-cols-2 gap-2"><Photo label="Before" item={photos[0]} /><Photo label="Latest" item={photos.at(-1)!} /></div></section> : <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4 text-sm text-white/60">No progress photos yet. Add them from the Body page when you are ready.</section>}
    <section className="grid grid-cols-2 gap-2"><Metric label="First measurement" value={first ? formatDate(first.date) : "--"} /><Metric label="Latest measurement" value={latest ? formatDate(latest.date) : "--"} /><Metric label="Weight change" value={weightChange === undefined ? "--" : `${weightChange >= 0 ? "+" : ""}${weightChange} kg`} /><Metric label="Waist change" value={waistChange === undefined ? "--" : `${waistChange >= 0 ? "+" : ""}${waistChange} cm`} /></section>
  </div>;
}

function BodyKpi({ label, current, start, change, unit, target }: { label: string; current?: number; start?: number; change?: number; unit: string; target?: string }) {
  return <div className="min-w-0"><p className="text-xs font-bold uppercase tracking-[0.12em] text-moss">{label}</p><p className="mt-2 text-2xl font-bold">{current === undefined ? "--" : `${current} ${unit}`}</p><p className="mt-1 text-xs text-white/65">{change === undefined ? "No comparison yet" : `${change >= 0 ? "+" : ""}${change} ${unit} since start`}</p><p className="mt-1 text-xs text-white/50">Start {start === undefined ? "--" : `${start} ${unit}`}{target ? ` · Target ${target}` : ""}</p></div>;
}

function Photo({ label, item }: { label: string; item: { photo: string; date: string } }) {
  return <div><div className="aspect-[3/4] overflow-hidden rounded-md bg-night"><img src={item.photo} alt={`${label} progress photo`} className="h-full w-full object-cover" /></div><p className="mt-2 text-xs font-bold">{label}</p><p className="text-xs text-white/55">{formatDate(item.date)}</p></div>;
}
