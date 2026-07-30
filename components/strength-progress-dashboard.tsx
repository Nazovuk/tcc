"use client";

import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { buildStrengthDashboardData, strengthStatusForExercise, type StrengthHistoryEntry } from "@/lib/strength-progress";
import { AppState } from "@/lib/types";

const selectedExerciseStorageKey = "tcc-progress-exercise-v1";

type ProgressTab = "strength" | "history";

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
  const exercises = useMemo(
    () => Array.from(new Map(state.templates.flatMap((template) => template.exercises).map((exercise) => [exercise.id, exercise])).values())
      .sort((a, b) => a.name.localeCompare(b.name)),
    [state.templates]
  );
  const [query, setQuery] = useState("");
  const [selectedExerciseId, setSelectedExerciseId] = useState("");
  const [tab, setTab] = useState<ProgressTab>("strength");

  useEffect(() => {
    const saved = window.localStorage.getItem(selectedExerciseStorageKey);
    setSelectedExerciseId(exercises.some((exercise) => exercise.id === saved) ? saved! : exercises[0]?.id || "");
  }, [exercises]);

  useEffect(() => {
    if (selectedExerciseId) window.localStorage.setItem(selectedExerciseStorageKey, selectedExerciseId);
  }, [selectedExerciseId]);

  const filteredExercises = exercises.filter((exercise) => exercise.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const selectedExercise = exercises.find((exercise) => exercise.id === selectedExerciseId);
  const selectorExercises = selectedExercise && !filteredExercises.some((exercise) => exercise.id === selectedExercise.id)
    ? [selectedExercise, ...filteredExercises]
    : filteredExercises;
  const data = useMemo(
    () => selectedExercise ? buildStrengthDashboardData(state.sessions, state.templates, selectedExercise.id) : undefined,
    [selectedExercise, state.sessions, state.templates]
  );
  const status = selectedExercise ? strengthStatusForExercise(selectedExercise, state.progression[selectedExercise.id], today) : undefined;

  if (!exercises.length || !selectedExercise || !data || !status) {
    return <section className="space-y-4 pt-4"><h2 className="text-2xl font-bold">Progress</h2><div className="rounded-lg border border-white/10 bg-white/[0.06] p-5 text-sm text-white/65">No active programme exercises are available yet.</div></section>;
  }

  return (
    <section className="space-y-5 pt-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-aqua">Long-term strength</p>
        <h2 className="mt-1 text-2xl font-bold">Progress</h2>
      </div>

      <div className="rounded-lg border border-white/10 bg-white/[0.06] p-3">
        <label className="flex items-center gap-2 rounded-md border border-white/10 bg-night/60 px-3 text-sm text-white/65">
          <Search size={16} className="text-aqua" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search active programme exercises" className="h-10 min-w-0 flex-1 bg-transparent text-white outline-none placeholder:text-white/40" aria-label="Search active programme exercises" />
        </label>
        <label className="mt-2 block text-xs font-semibold text-white/55">
          Exercise
          <select value={selectedExerciseId} onChange={(event) => setSelectedExerciseId(event.target.value)} className="mt-1 h-11 w-full rounded-md border border-white/10 bg-night px-3 text-sm font-bold text-white outline-none focus:border-aqua" aria-label="Selected exercise">
            {selectorExercises.map((exercise) => <option key={exercise.id} value={exercise.id}>{exercise.name}</option>)}
          </select>
        </label>
        {filteredExercises.length === 0 && <p className="mt-2 text-sm text-white/55">No active programme exercise matches that search.</p>}
      </div>

      <div className="grid grid-cols-2 rounded-lg border border-white/10 bg-white/[0.05] p-1" role="tablist" aria-label="Progress view">
        {(["strength", "history"] as ProgressTab[]).map((item) => <button key={item} type="button" role="tab" aria-selected={tab === item} onClick={() => setTab(item)} className={`h-10 rounded-md text-sm font-bold capitalize ${tab === item ? "bg-moss text-night" : "text-white/65"}`}>{item}</button>)}
      </div>

      {tab === "strength" ? (
        <div className="space-y-4">
          <section className="rounded-lg border border-aqua/25 bg-aqua/10 px-4 py-7 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-aqua">Current working load</p>
            <p className="mt-3 text-4xl font-bold tracking-tight">{load(data.currentWorkingLoadKg)}</p>
            {data.totalImprovementKg !== undefined ? <><p className="mt-3 text-base font-bold text-moss">{data.totalImprovementKg >= 0 ? "+" : ""}{data.totalImprovementKg} kg ({data.totalImprovementPercent === undefined ? "--" : `${data.totalImprovementPercent >= 0 ? "+" : ""}${data.totalImprovementPercent}%`})</p><p className="mt-1 text-xs text-white/55">Since first workout</p></> : <p className="mt-3 text-sm text-white/55">No successful working load recorded yet.</p>}
          </section>

          <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
            <div className="flex items-baseline justify-between gap-3"><h3 className="font-bold">Monthly Strength Progress</h3><span className="text-xs text-white/50">Completed loads only</span></div>
            <StrengthLineChart points={data.successfulHistory} />
          </section>

          <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
            <div className="flex items-center justify-between gap-3"><h3 className="font-bold">Current Status</h3><span className={`rounded-full border px-3 py-1 text-xs font-bold ${statusTone(status)}`}>{status}</span></div>
            <div className="mt-4 grid grid-cols-2 gap-2"><Metric label="Highest successful" value={load(data.highestSuccessfulLoadKg)} /><Metric label="Last successful" value={data.lastSuccessfulWorkout ? formatDate(data.lastSuccessfulWorkout.date) : "--"} /></div>
          </section>

          <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4"><h3 className="font-bold">Summary</h3><div className="mt-3 space-y-2"><Line label="Starting working load" value={load(data.startingWorkingLoadKg)} /><Line label="First workout" value={data.firstSuccessfulWorkout ? formatDate(data.firstSuccessfulWorkout.date) : "--"} /><Line label="Latest workout" value={data.latestWorkout ? formatDate(data.latestWorkout.date) : "--"} /></div></section>
          <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4"><h3 className="font-bold">Performance</h3><div className="mt-3 grid grid-cols-3 gap-2"><Metric label="Success rate" value={data.successRate === undefined ? "--" : `${data.successRate}%`} /><Metric label="Total Done" value={String(data.totalDone)} /><Metric label="Total Fail" value={String(data.totalFail)} /></div></section>
        </div>
      ) : (
        <section className="overflow-hidden rounded-lg border border-white/10 bg-white/[0.06]">
          <div className="border-b border-white/10 px-4 py-3"><h3 className="font-bold">Session History</h3><p className="mt-1 text-xs text-white/55">Attempted and completed loads remain separate.</p></div>
          {data.history.length ? <div className="divide-y divide-white/10">{[...data.history].reverse().map((entry) => <div key={`${entry.date}-${entry.completedAt}`} className="p-4"><div className="flex items-center justify-between gap-3"><p className="font-bold">{formatDate(entry.date)}</p><span className={`rounded-full px-2 py-1 text-xs font-bold ${entry.isSuccessful ? "bg-moss/15 text-moss" : "bg-ember/15 text-ember"}`}>{resultLabel(entry)}</span></div><div className="mt-3 grid grid-cols-3 gap-2 text-xs"><Metric label="Attempted" value={load(entry.attemptedWeightKg)} /><Metric label="Completed" value={load(entry.completedWeightKg)} /><Metric label="Next target" value={load(entry.result.nextWeightKg)} /></div></div>)}</div> : <p className="p-5 text-sm text-white/55">No workout history for {selectedExercise.name} yet.</p>}
        </section>
      )}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-md bg-night/55 p-3"><p className="text-[11px] text-white/50">{label}</p><p className="mt-1 break-words text-sm font-bold">{value}</p></div>;
}

function Line({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between gap-4 rounded-md bg-night/55 px-3 py-2 text-sm"><span className="text-white/55">{label}</span><span className="text-right font-bold">{value}</span></div>;
}
