"use client";

import { ChevronDown, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { canonicalBodyCheckIns } from "@/lib/body-checkins";
import { dailyBodyWeight, initialAssessmentObservation, latestBodyWeightObservation, mergeBodyWeightObservations, type BodyWeightObservation } from "@/lib/body-weight";
import { localDateKey, parseLocalDate } from "@/lib/date-context";
import { bodyMetricDelta, formatMetricDelta, programmeConsistencyOverview, strengthOverview, type BodyTrendMetric } from "@/lib/progress-experience";
import { activeProgrammeTemplates } from "@/lib/programme";
import { displayWeight, formatChartWeight, strengthChartDateLabelIndexes, strengthChartPlot, strengthChartScale, strengthTooltipPlacement, type WeightUnit } from "@/lib/strength-chart";
import { activeProgrammeExercises, buildStrengthDashboardData, strengthSelectorExercises, strengthStatusForExercise, type StrengthHistoryEntry } from "@/lib/strength-progress";
import { effectiveUnitPreferences } from "@/lib/unit-preferences";
import { AppState, WorkoutTemplate } from "@/lib/types";

const selectedExerciseStorageKey = "tcc-progress-exercise-v1";
const progressViewStorageKey = "tcc-progress-view-v1";
type StrengthTab = "strength" | "history";
type ProgressView = "overview" | "strength" | "body" | "consistency";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${value.slice(0, 10)}T12:00:00`));
}

function load(value: number | undefined): string { return value === undefined ? "--" : `${value} kg`; }
function resultLabel(entry: StrengthHistoryEntry): "Done" | "Fail" { return entry.isSuccessful ? "Done" : "Fail"; }
function statusTone(status: ReturnType<typeof strengthStatusForExercise>): string { return status === "Progressing" ? "border-moss/35 bg-moss/10 text-moss" : status === "Deload" || status === "Recovery" ? "border-ember/35 bg-ember/10 text-ember" : "border-aqua/35 bg-aqua/10 text-aqua"; }
function Metric({ label, value }: { label: string; value: string }) { return <div className="tcc-metric"><p className="tcc-metric-label">{label}</p><p className="tcc-metric-value break-words text-sm">{value}</p></div>; }

function StrengthLineChart({ points, weightUnit }: { points: StrengthHistoryEntry[]; weightUnit: WeightUnit }) {
  const [activePoint, setActivePoint] = useState<number | null>(null);
  if (!points.length) return <p className="py-10 text-center text-sm text-white/55">Complete a successful session to see your working-load trend.</p>;
  const values = points.map((point) => displayWeight(point.completedWeightKg, weightUnit));
  const scale = strengthChartScale(values);
  const plot = strengthChartPlot;
  const span = scale.maximum - scale.minimum;
  const coordinates = values.map((value, index) => ({ x: points.length === 1 ? (plot.left + plot.right) / 2 : plot.left + (index / (points.length - 1)) * (plot.right - plot.left), y: plot.bottom - ((value - scale.minimum) / span) * (plot.bottom - plot.top) }));
  const active = activePoint === null ? null : coordinates[activePoint];
  const activeValue = activePoint === null ? null : values[activePoint];
  const summary = `Successful completed loads: first ${formatChartWeight(values[0], weightUnit)}, latest ${formatChartWeight(values.at(-1)!, weightUnit)}, net ${formatChartWeight(values.at(-1)! - values[0], weightUnit)}.`;
  const dismiss = () => setActivePoint(null);
  const mobileDateIndexes = strengthChartDateLabelIndexes(points.length, 3);
  const wideDateIndexes = strengthChartDateLabelIndexes(points.length, 5);
  return <div className="mt-3" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) dismiss(); }}>
    <p className="sr-only" id="strength-chart-summary">{summary}</p>
    <svg viewBox="0 0 120 100" className="h-48 w-full overflow-visible" role="img" aria-label="Monthly strength progress chart using successful completed loads" aria-describedby="strength-chart-summary" onClick={dismiss} onKeyDown={(event) => { if (event.key === "Escape") dismiss(); }}>
      <defs><clipPath id="strength-plot"><rect x={plot.left} y={plot.top} width={plot.right - plot.left} height={plot.bottom - plot.top} /></clipPath></defs>
      <rect x={plot.left} y={plot.top} width={plot.right - plot.left} height={plot.bottom - plot.top} fill="transparent" />
      <g clipPath="url(#strength-plot)">{scale.ticks.map((tick) => { const y = plot.bottom - ((tick - scale.minimum) / span) * (plot.bottom - plot.top); return <line key={tick} x1={plot.left} x2={plot.right} y1={y} y2={y} stroke="currentColor" strokeOpacity=".16" strokeWidth=".4" strokeDasharray="1.25 1.75" />; })}</g>
      {scale.ticks.map((tick) => { const y = plot.bottom - ((tick - scale.minimum) / span) * (plot.bottom - plot.top); return <text key={tick} x={plot.right + 3} y={y + 1.6} fill="currentColor" fillOpacity=".52" fontSize="3.7" fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" aria-hidden="true">{formatChartWeight(tick, weightUnit)}</text>; })}
      <polyline points={coordinates.map((point) => `${point.x},${point.y}`).join(" ")} fill="none" className="stroke-aqua" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" clipPath="url(#strength-plot)" />
      {coordinates.map((point, index) => { const first = index === 0; const latest = index === coordinates.length - 1; const selected = activePoint === index; const radius = latest ? 3 : first ? 2.25 : 2.5; return <g key={`${points[index].completedAt}-${index}`}><circle cx={point.x} cy={point.y} r="6" fill="transparent" role="button" tabIndex={0} aria-label={`${first ? "First visible successful load, " : latest ? "Latest successful load, " : ""}${formatChartWeight(values[index], weightUnit)} on ${formatDate(points[index].date)}`} onClick={(event) => { event.stopPropagation(); setActivePoint(index); }} onFocus={() => setActivePoint(index)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setActivePoint(index); } }} /><circle cx={point.x} cy={point.y} r={selected ? radius + .75 : latest ? radius + 1.45 : first ? radius + .9 : radius} fill="none" stroke="currentColor" strokeOpacity={selected ? ".88" : latest ? ".5" : first ? ".38" : "0"} strokeWidth={selected ? "0.55" : "0.55"} pointerEvents="none" /><circle cx={point.x} cy={point.y} r={radius} className="fill-night stroke-aqua" strokeWidth={latest ? "1.6" : "1.3"} pointerEvents="none" /></g>; })}
      {active && activeValue !== null ? (() => { const tooltip = strengthTooltipPlacement(active, plot); return <g pointerEvents="none" aria-hidden="true"><rect x={tooltip.x} y={tooltip.y} width="35" height="17" rx="2" className="fill-night" stroke="currentColor" strokeOpacity=".25" strokeWidth=".5" /><text x={tooltip.x + 3} y={tooltip.y + 6} fill="currentColor" fontSize="4" fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" fontWeight="700">{formatChartWeight(activeValue, weightUnit)}</text><line x1={tooltip.x + 3} x2={tooltip.x + 32} y1={tooltip.y + 8.4} y2={tooltip.y + 8.4} stroke="currentColor" strokeOpacity=".16" strokeWidth=".35" /><text x={tooltip.x + 3} y={tooltip.y + 14} fill="currentColor" fillOpacity=".65" fontSize="3.5">{formatDate(points[activePoint!].date)}</text></g>; })() : null}
      <g className="sm:hidden" aria-hidden="true">{mobileDateIndexes.map((index) => <text key={index} x={coordinates[index].x} y="90" textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"} fill="currentColor" fillOpacity=".52" fontSize="3.8">{formatDate(points[index].date).replace(/ \d{4}$/, "")}</text>)}</g>
      <g className="hidden sm:block" aria-hidden="true">{wideDateIndexes.map((index) => <text key={index} x={coordinates[index].x} y="90" textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"} fill="currentColor" fillOpacity=".52" fontSize="3.8">{formatDate(points[index].date).replace(/ \d{4}$/, "")}</text>)}</g>
    </svg>
  </div>;
}

type BodyAnalyticsMetric = BodyTrendMetric | "neck" | "chest" | "leftUpperArm" | "rightUpperArm" | "leftThigh" | "rightThigh";
type BodyAnalyticsRange = "30d" | "90d" | "6m" | "1y" | "all";
type BodyAnalyticsPoint = { date: string; value: number; source: string };

const BODY_ANALYTICS_PRIMARY_METRICS: Array<{ id: BodyAnalyticsMetric; label: string }> = [
  { id: "weight", label: "Weight" }, { id: "waist", label: "Waist" }, { id: "bodyFat", label: "Body fat" }
];
const BODY_ANALYTICS_SECONDARY_METRICS: Array<{ id: BodyAnalyticsMetric; label: string }> = [
  { id: "neck", label: "Neck" }, { id: "chest", label: "Chest" }, { id: "leftUpperArm", label: "Left upper arm" }, { id: "rightUpperArm", label: "Right upper arm" }, { id: "leftThigh", label: "Left thigh" }, { id: "rightThigh", label: "Right thigh" }
];
const BODY_ANALYTICS_METRICS: Array<{ id: BodyAnalyticsMetric; label: string }> = [
  { id: "weight", label: "Weight" }, { id: "waist", label: "Waist" }, { id: "bodyFat", label: "Body fat" },
  ...BODY_ANALYTICS_SECONDARY_METRICS
];
const BODY_ANALYTICS_RANGES: Array<{ id: BodyAnalyticsRange; label: string; days?: number }> = [
  { id: "30d", label: "30 Days", days: 30 }, { id: "90d", label: "90 Days", days: 90 }, { id: "6m", label: "6 Months", days: 183 }, { id: "1y", label: "1 Year", days: 365 }, { id: "all", label: "All" }
];

function bodyMetricLabel(metric: BodyAnalyticsMetric): string { return BODY_ANALYTICS_METRICS.find((item) => item.id === metric)?.label || "Body"; }
function bodyMetricUnit(metric: BodyAnalyticsMetric, state: AppState): string { return metric === "weight" ? effectiveUnitPreferences(state).weightUnit : metric === "bodyFat" ? "%" : effectiveUnitPreferences(state).measurementUnit; }
function bodyMeasurementValue(record: ReturnType<typeof canonicalBodyCheckIns>[number], metric: BodyAnalyticsMetric): number | undefined {
  if (metric === "weight") return record.bodyWeightKg;
  if (metric === "waist") return record.waistCm;
  if (metric === "bodyFat") return record.bodyFatPct;
  if (metric === "neck") return record.neckCm;
  if (metric === "chest") return record.chestCm;
  if (metric === "leftUpperArm") return record.leftUpperArmCm;
  if (metric === "rightUpperArm") return record.rightUpperArmCm;
  if (metric === "leftThigh") return record.leftThighCm;
  return record.rightThighCm;
}
function initialAssessmentMetricValue(state: AppState, metric: BodyAnalyticsMetric): number | undefined {
  const assessment = state.initialAssessment;
  if (!assessment) return undefined;
  if (metric === "weight") return assessment.bodyWeightKg;
  if (metric === "waist") return assessment.waistCm;
  if (metric === "bodyFat") return assessment.bodyFatPct;
  if (metric === "chest") return assessment.chestCm;
  if (metric === "leftUpperArm") return assessment.leftUpperArmCm;
  if (metric === "rightUpperArm") return assessment.rightUpperArmCm;
  if (metric === "leftThigh") return assessment.leftThighCm;
  if (metric === "rightThigh") return assessment.rightThighCm;
  return undefined;
}
function displayBodyValue(value: number, metric: BodyAnalyticsMetric, state: AppState): number { const unit = bodyMetricUnit(metric, state); const multiplier = metric === "weight" ? unit === "lb" ? 2.2046226218 : 1 : unit === "in" ? 1 / 2.54 : 1; return Number((value * multiplier).toFixed(1)); }
function bodyRangePoints(points: BodyAnalyticsPoint[], range: BodyAnalyticsRange): BodyAnalyticsPoint[] {
  const days = BODY_ANALYTICS_RANGES.find((item) => item.id === range)?.days;
  if (!days || !points.length) return points;
  const end = new Date(`${points.at(-1)!.date}T12:00:00Z`); end.setUTCDate(end.getUTCDate() - days);
  const start = end.toISOString().slice(0, 10);
  return points.filter((point) => point.date >= start);
}
function smoothBodyPath(points: Array<{ x: number; y: number }>): string {
  if (!points.length) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length; index += 1) { const previous = points[index - 1]; const current = points[index]; const middle = (previous.x + current.x) / 2; path += ` Q ${previous.x} ${previous.y} ${middle} ${(previous.y + current.y) / 2} Q ${current.x} ${current.y} ${current.x} ${current.y}`; }
  return path;
}

function pointChangeLabel(point: BodyAnalyticsPoint, previous: BodyAnalyticsPoint | undefined, unit: string): string {
  if (!previous) return "First valid observation";
  const delta = Number((point.value - previous.value).toFixed(1));
  if (delta === 0) return `No change from previous`;
  return `${delta > 0 ? "Up" : "Down"} ${Math.abs(delta)} ${unit} from previous`;
}

function BodyAnalyticsChart({ points, label, unit, baselineDate, goalValue }: { points: BodyAnalyticsPoint[]; label: string; unit: string; baselineDate?: string; goalValue?: number }) {
  const [activePoint, setActivePoint] = useState<number | null>(null);
  if (!points.length) return <p className="py-12 text-center text-sm text-white/55">No valid {label.toLowerCase()} measurements in this range.</p>;
  const values = points.map((point) => point.value); const minimum = Math.min(...values, ...(goalValue === undefined ? [] : [goalValue])); const maximum = Math.max(...values, ...(goalValue === undefined ? [] : [goalValue])); const spread = Math.max(1, maximum - minimum); const plot = { left: 8, right: 94, top: 10, bottom: 78 };
  const coordinates = points.map((point, index) => ({ x: points.length === 1 ? 51 : plot.left + (index / (points.length - 1)) * (plot.right - plot.left), y: plot.bottom - ((point.value - minimum) / spread) * (plot.bottom - plot.top) }));
  const baselineIndex = baselineDate && baselineDate >= points[0].date && baselineDate <= points.at(-1)!.date ? points.findIndex((point) => point.date >= baselineDate) : -1; const goalY = goalValue === undefined ? undefined : plot.bottom - ((goalValue - minimum) / spread) * (plot.bottom - plot.top); const current = activePoint === null ? null : points[activePoint];
  const chartSummary = `${label} trend from ${values[0]} ${unit} to ${values.at(-1)} ${unit}.`;
  return <div className="mt-4" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setActivePoint(null); }}>
    <p className="sr-only" id="body-analytics-chart-summary">{chartSummary}</p>
    <svg viewBox="0 0 100 100" className="h-64 w-full overflow-visible sm:h-72" role="img" aria-label={`${label} trend chart`} aria-describedby="body-analytics-chart-summary" onClick={() => setActivePoint(null)}>
      <defs><linearGradient id="body-analytics-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".28" /><stop offset="100%" stopColor="currentColor" stopOpacity="0" /></linearGradient><clipPath id="body-analytics-clip"><rect x={plot.left} y={plot.top} width={plot.right - plot.left} height={plot.bottom - plot.top} /></clipPath></defs>
      {Array.from({ length: 4 }, (_, index) => { const y = plot.top + index * ((plot.bottom - plot.top) / 3); return <line key={index} x1={plot.left} x2={plot.right} y1={y} y2={y} stroke="currentColor" strokeOpacity=".12" strokeWidth=".35" strokeDasharray="1 2" />; })}
      {baselineIndex >= 0 ? <g aria-label="Initial Assessment baseline"><line x1={coordinates[baselineIndex].x} x2={coordinates[baselineIndex].x} y1={plot.top} y2={plot.bottom} stroke="currentColor" strokeOpacity=".35" strokeWidth=".5" strokeDasharray="1.5 1.5" /><circle cx={coordinates[baselineIndex].x} cy={plot.top - 2} r="1.4" className="fill-aqua" /><text x={Math.min(coordinates[baselineIndex].x + 2, 77)} y="6" fill="currentColor" fillOpacity=".7" fontSize="3.2">Initial Assessment</text></g> : null}
      {goalY !== undefined ? <g aria-label="Weight goal"><line x1={plot.left} x2={plot.right} y1={goalY} y2={goalY} stroke="currentColor" strokeOpacity=".5" strokeWidth=".55" strokeDasharray="2 1.5" /><text x={plot.right - 1} y={goalY - 1.5} textAnchor="end" fill="currentColor" fillOpacity=".7" fontSize="3.2">Goal {goalValue} {unit}</text></g> : null}
      <g clipPath="url(#body-analytics-clip)"><path d={`${smoothBodyPath(coordinates)} L ${coordinates.at(-1)!.x} ${plot.bottom} L ${coordinates[0].x} ${plot.bottom} Z`} fill="url(#body-analytics-fill)" className="text-aqua" /><path d={smoothBodyPath(coordinates)} fill="none" className="stroke-aqua" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />{coordinates.map((point, index) => { const detail = pointChangeLabel(points[index], points[index - 1], unit); return <g key={`${points[index].date}-${index}`}><circle cx={point.x} cy={point.y} r="5" fill="transparent" role="button" tabIndex={0} aria-label={`${formatDate(points[index].date)}, ${points[index].value} ${unit}, ${detail}, ${points[index].source}`} onPointerEnter={(event) => { if (event.pointerType !== "touch") setActivePoint(index); }} onClick={(event) => { event.stopPropagation(); setActivePoint(index); }} onFocus={() => setActivePoint(index)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setActivePoint(index); } }} /><circle cx={point.x} cy={point.y} r={activePoint === index ? 3.3 : index === coordinates.length - 1 ? 2.8 : 2} className="fill-night stroke-aqua" strokeWidth={activePoint === index ? "1.2" : "1"} /></g>; })}</g>
      {current && activePoint !== null ? (() => { const x = Math.min(Math.max(coordinates[activePoint].x - 22, plot.left), plot.right - 44); const y = Math.max(coordinates[activePoint].y - 27, 11); const detail = pointChangeLabel(current, points[activePoint - 1], unit); return <g pointerEvents="none" aria-hidden="true"><rect x={x} y={y} width="44" height="21" rx="2" className="fill-night" stroke="currentColor" strokeOpacity=".3" strokeWidth=".4" /><text x={x + 3} y={y + 5} fill="currentColor" fillOpacity=".72" fontSize="3">{formatDate(current.date)}</text><text x={x + 3} y={y + 10} fill="currentColor" fontSize="3.8" fontWeight="700">{current.value} {unit}</text><text x={x + 3} y={y + 15} fill="currentColor" fillOpacity=".68" fontSize="2.8">{detail}</text><text x={x + 3} y={y + 19} fill="currentColor" fillOpacity=".55" fontSize="2.8">{current.source}</text></g>; })() : null}
      <text x={plot.left} y="88" fill="currentColor" fillOpacity=".48" fontSize="3.4">{formatDate(points[0].date)}</text><text x={plot.right} y="88" textAnchor="end" fill="currentColor" fillOpacity=".48" fontSize="3.4">{formatDate(points.at(-1)!.date)}</text>
    </svg>
    {points.length === 1 ? <p className="px-1 pb-1 text-center text-xs text-white/55">At least two observations are needed to show a trend.</p> : null}
  </div>;
}

function BodyDelta({ label, metric, state }: { label: string; metric: BodyTrendMetric; state: AppState }) {
  const preferences = effectiveUnitPreferences(state);
  const preference = preferences.weightUnit;
  const measurementUnit = preferences.measurementUnit;
  const multiplier = metric === "weight" ? preference === "lb" ? 2.2046226218 : 1 : metric === "waist" ? measurementUnit === "in" ? 1 / 2.54 : 1 : 1;
  const unit = metric === "weight" ? preference : metric === "waist" ? measurementUnit : "%";
  const delta = bodyMetricDelta(state, metric);
  const current = delta.current === undefined ? "--" : `${Number((delta.current * multiplier).toFixed(1))} ${unit}`;
  const formattedDelta = delta.delta === undefined ? "No previous measurement" : formatMetricDelta(Number((delta.delta * multiplier).toFixed(1)), unit);
  return <Metric label={label} value={`${current} · ${formattedDelta}`} />;
}

function Overview({ state, templates, today, onOpen }: { state: AppState; templates: WorkoutTemplate[]; today: string; onOpen: (view: ProgressView) => void }) {
  const strength = strengthOverview(state, templates, today);
  const consistency = programmeConsistencyOverview(state, parseLocalDate(today));
  const checkIns = canonicalBodyCheckIns(state); const latest = checkIns.at(-1);
  return <div className="space-y-3">
    <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-bold">Strength</h3>{strength.comparableExercises ? <p className="mt-2 text-sm text-white/70">{strength.improving} improving · {strength.holding} holding · {strength.attention} need attention</p> : <p className="mt-2 text-sm text-white/60">Complete two successful sessions for an exercise to compare strength.</p>}{strength.strongestImprovement ? <p className="mt-2 text-xs text-moss">Strongest recent improvement: {strength.strongestImprovement.name} +{strength.strongestImprovement.changeKg} kg</p> : null}</div><button type="button" onClick={() => onOpen("strength")} className="h-9 shrink-0 rounded-md border border-aqua/35 px-3 text-xs font-bold text-aqua focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua">Details</button></div></section>
    <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-bold">Body</h3>{latest ? <><p className="mt-2 text-sm text-white/70">Latest check-in: {formatDate(latest.date)}</p><div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2"><BodyDelta label="Body weight" metric="weight" state={state} /><BodyDelta label="Waist" metric="waist" state={state} />{bodyMetricDelta(state, "bodyFat").current !== undefined ? <BodyDelta label="Body fat" metric="bodyFat" state={state} /> : null}</div></> : <p className="mt-2 text-sm text-white/60">Add a body measurement to see your changes.</p>}</div><button type="button" onClick={() => onOpen("body")} className="h-9 shrink-0 rounded-md border border-aqua/35 px-3 text-xs font-bold text-aqua focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua">Details</button></div></section>
    <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-bold">Consistency</h3>{consistency.hasActiveProgramme && consistency.current ? <><p className="mt-2 text-sm text-white/70">{consistency.current.completedRequired} of {consistency.current.scheduledRequired} scheduled workouts completed this week{consistency.current.percentage === undefined ? "" : ` · ${consistency.current.percentage}%`}.</p>{consistency.fourWeekPercentage !== undefined ? <p className="mt-2 text-xs text-white/55">Last four completed weeks: {consistency.fourWeekPercentage}%</p> : null}</> : <p className="mt-2 text-sm text-white/60">No active programme is selected.</p>}</div><button type="button" onClick={() => onOpen("consistency")} className="h-9 shrink-0 rounded-md border border-aqua/35 px-3 text-xs font-bold text-aqua focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua">Details</button></div></section>
  </div>;
}

function StrengthDetail({ state, templates, today }: { state: AppState; templates: WorkoutTemplate[]; today: string }) {
  const exercises = useMemo(() => activeProgrammeExercises(templates), [templates]);
  const selectorEntries = useMemo(() => strengthSelectorExercises(templates), [templates]);
  const [query, setQuery] = useState(""); const [selectedExerciseId, setSelectedExerciseId] = useState(""); const [tab, setTab] = useState<StrengthTab>("strength"); const [selectorOpen, setSelectorOpen] = useState(false);
  useEffect(() => { const saved = window.localStorage.getItem(selectedExerciseStorageKey); setSelectedExerciseId(exercises.some((exercise) => exercise.id === saved) ? saved! : exercises[0]?.id || ""); }, [exercises]);
  useEffect(() => { if (selectedExerciseId) window.localStorage.setItem(selectedExerciseStorageKey, selectedExerciseId); }, [selectedExerciseId]);
  const preferences = effectiveUnitPreferences(state); const selectedExercise = exercises.find((exercise) => exercise.id === selectedExerciseId); const filtered = selectorEntries.filter((entry) => entry.searchText.includes(query.trim().toLocaleLowerCase()));
  const data = selectedExercise ? buildStrengthDashboardData(state.sessions, templates, selectedExercise.id) : undefined; const status = selectedExercise ? strengthStatusForExercise(selectedExercise, state.progression[selectedExercise.id], today) : undefined;
  if (!exercises.length || !selectedExercise || !data || !status) return <section className="rounded-lg border border-white/10 bg-white/[0.06] p-5 text-sm text-white/65">No load-tracked exercises are available. Complete a loaded exercise in the active programme to see strength progress.</section>;
  return <div className="space-y-4"><div className="relative"><button type="button" onClick={() => setSelectorOpen((open) => !open)} className="flex h-11 w-full items-center justify-between rounded-lg border border-white/10 bg-white/[0.06] px-3 text-left font-bold"><span className="truncate">{selectorEntries.find((entry) => entry.exercise.id === selectedExercise.id)?.label || selectedExercise.name}</span><ChevronDown size={17} className="text-aqua" /></button>{selectorOpen ? <div className="absolute z-20 mt-2 w-full rounded-lg border border-white/10 bg-night p-2 shadow-xl"><label className="flex items-center gap-2 rounded-md bg-white/[0.06] px-3 text-white/65"><Search size={16} className="text-aqua" /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search exercises" className="h-10 min-w-0 flex-1 bg-transparent text-sm text-white outline-none" aria-label="Search active programme exercises" /></label><div className="mt-2 max-h-56 overflow-y-auto">{filtered.map((entry) => <button key={entry.exercise.id} type="button" onClick={() => { setSelectedExerciseId(entry.exercise.id); setSelectorOpen(false); setQuery(""); }} className={`block w-full rounded-md px-3 py-2 text-left text-sm ${entry.exercise.id === selectedExercise.id ? "bg-moss/15 text-moss" : "text-white/75"}`}>{entry.label}</button>)}{filtered.length === 0 ? <p className="p-3 text-sm text-white/55">No matching exercise.</p> : null}</div></div> : null}</div><div className="grid grid-cols-2 rounded-lg border border-white/10 bg-white/[0.05] p-1" role="tablist" aria-label="Strength detail view">{(["strength", "history"] as StrengthTab[]).map((item) => <button key={item} type="button" role="tab" aria-selected={tab === item} onClick={() => setTab(item)} className={`h-10 rounded-md text-sm font-bold capitalize ${tab === item ? "bg-moss text-night" : "text-white/65"}`}>{item}</button>)}</div>{tab === "strength" ? <div className="space-y-4"><section className="rounded-lg border border-aqua/25 bg-aqua/10 p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-aqua">Current working load</p><p className="mt-2 text-3xl font-bold">{load(data.currentWorkingLoadKg)}</p>{data.totalImprovementKg !== undefined ? <p className="mt-1 text-sm font-bold text-moss">{data.totalImprovementKg >= 0 ? "+" : ""}{data.totalImprovementKg} kg · {data.totalImprovementPercent === undefined ? "--" : `${data.totalImprovementPercent}%`}</p> : <p className="mt-1 text-sm text-white/55">No successful load yet.</p>}</div><span className={`rounded-full border px-3 py-1 text-xs font-bold ${statusTone(status)}`}>{status}</span></div><div className="mt-4 grid grid-cols-2 gap-2"><Metric label="Highest successful" value={load(data.highestSuccessfulLoadKg)} /><Metric label="Last successful" value={data.lastSuccessfulWorkout ? formatDate(data.lastSuccessfulWorkout.date) : "--"} /></div></section><section className="rounded-lg border border-white/10 bg-white/[0.06] p-4"><div className="flex items-baseline justify-between gap-3"><h3 className="font-bold">Monthly Strength Progress</h3><span className="text-xs text-white/50">Completed loads only</span></div><StrengthLineChart points={data.successfulHistory} weightUnit={preferences.weightUnit} /></section></div> : <section className="overflow-hidden rounded-lg border border-white/10 bg-white/[0.06]"><div className="border-b border-white/10 px-4 py-3"><h3 className="font-bold">Session History</h3><p className="mt-1 text-xs text-white/55">Attempted and completed loads remain separate.</p></div>{data.history.length ? <div className="divide-y divide-white/10">{[...data.history].reverse().map((entry) => <div key={`${entry.date}-${entry.completedAt}`} className="p-4"><div className="flex items-center justify-between gap-3"><p className="font-bold">{formatDate(entry.date)}</p><span className={`rounded-full px-2 py-1 text-xs font-bold ${entry.isSuccessful ? "bg-moss/15 text-moss" : "bg-ember/15 text-ember"}`}>{resultLabel(entry)}</span></div><div className="mt-3 grid grid-cols-3 gap-2 text-xs"><Metric label="Attempted" value={load(entry.attemptedWeightKg)} /><Metric label="Completed" value={load(entry.completedWeightKg)} /><Metric label="Next target" value={load(entry.result.nextWeightKg)} /></div></div>)}</div> : <p className="p-5 text-sm text-white/55">No workout history for {selectedExercise.name} yet.</p>}</section>}</div>;
}

function BodyDetail({ state }: { state: AppState }) {
  const [trend, setTrend] = useState<BodyAnalyticsMetric>("weight"); const [range, setRange] = useState<BodyAnalyticsRange>("90d"); const [moreMetricsOpen, setMoreMetricsOpen] = useState(false); const [googleWeights, setGoogleWeights] = useState<BodyWeightObservation[]>([]); const records = canonicalBodyCheckIns(state);
  useEffect(() => { const load = () => { const to = localDateKey(); const fromDate = new Date(`${to}T12:00:00Z`); fromDate.setUTCDate(fromDate.getUTCDate() - 90); fetch(`/api/google-health/weights?from=${fromDate.toISOString().slice(0, 10)}&to=${to}`, { cache: "no-store" }).then((response) => response.ok ? response.json() : null).then((payload: { observations?: BodyWeightObservation[] } | null) => setGoogleWeights(payload?.observations || [])).catch(() => undefined); }; load(); window.addEventListener("tcc-google-health-sync", load); return () => window.removeEventListener("tcc-google-health-sync", load); }, []);
  const preferences = effectiveUnitPreferences(state); const unifiedWeights = mergeBodyWeightObservations(state, googleWeights); const assessment = initialAssessmentObservation(state);
  const rawPoints: BodyAnalyticsPoint[] = trend === "weight"
    ? dailyBodyWeight(unifiedWeights).map((point) => ({ date: point.date, value: displayBodyValue(point.weightKg, trend, state), source: point.source === "google-health" ? "Google Health" : point.source === "initial-assessment" ? "Initial Assessment" : "Check-in" }))
    : records.flatMap((record) => { const value = bodyMeasurementValue(record, trend); return value === undefined ? [] : [{ date: record.date, value: displayBodyValue(value, trend, state), source: "Check-in" }]; }).sort((left, right) => left.date.localeCompare(right.date));
  const points = bodyRangePoints(rawPoints, range); const current = points.at(-1); const baselineValue = initialAssessmentMetricValue(state, trend); const baselinePoint = assessment && baselineValue !== undefined ? { date: assessment.date, value: displayBodyValue(baselineValue, trend, state), source: "Initial Assessment" } : undefined;
  const baseline = baselinePoint || rawPoints[0]; const fromBaseline = current && baseline ? Number((current.value - baseline.value).toFixed(1)) : undefined;
  const latestDate = current?.date; const thirtyDayStart = latestDate ? new Date(`${latestDate}T12:00:00Z`) : undefined; thirtyDayStart?.setUTCDate(thirtyDayStart.getUTCDate() - 30); const thirtyDayPoint = thirtyDayStart ? [...rawPoints].reverse().find((point) => point.date <= thirtyDayStart.toISOString().slice(0, 10)) : undefined; const thirtyDayChange = current && thirtyDayPoint ? Number((current.value - thirtyDayPoint.value).toFixed(1)) : undefined;
  const weeklyChange = current && rawPoints.length > 1 ? Number((((current.value - rawPoints[0].value) / Math.max(1, (Date.parse(`${current.date}T12:00:00Z`) - Date.parse(`${rawPoints[0].date}T12:00:00Z`)) / 86_400_000)) * 7).toFixed(2)) : undefined; const direction = fromBaseline === undefined ? "Awaiting more data" : Math.abs(fromBaseline) < 0.05 ? "Holding" : fromBaseline > 0 ? "Trending up" : "Trending down";
  const unit = bodyMetricUnit(trend, state); const goalValue = trend === "weight" && state.bodyGoal?.targetWeightKg ? displayBodyValue(state.bodyGoal.targetWeightKg, trend, state) : undefined; const goalRemaining = current && goalValue !== undefined ? Number((goalValue - current.value).toFixed(1)) : undefined;
  const interpretation = current && baseline ? `${bodyMetricLabel(trend)} is ${fromBaseline! < 0 ? "down" : fromBaseline! > 0 ? "up" : "unchanged"} ${Math.abs(fromBaseline!).toFixed(1)} ${unit} since your baseline.${weeklyChange === undefined ? "" : ` Average weekly change: ${weeklyChange > 0 ? "+" : ""}${weeklyChange} ${unit}/week.`}` : `Add another ${bodyMetricLabel(trend).toLowerCase()} check-in to see a reliable trend.`;
  const selectedSecondary = BODY_ANALYTICS_SECONDARY_METRICS.find((item) => item.id === trend);
  return <div className="space-y-4"><section className="rounded-xl border border-white/10 bg-white/[0.055] p-4 shadow-[0_16px_40px_rgba(0,0,0,.16)] sm:p-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-aqua">Body analytics</p><h3 className="mt-1 text-xl font-bold">{bodyMetricLabel(trend)}</h3><p className="mt-1 max-w-xl text-sm text-white/55">A clear view of your measured trend, baseline and target.</p></div>{goalRemaining !== undefined ? <p className="text-right text-xs text-white/55">{Math.abs(goalRemaining)} {unit} {goalRemaining > 0 ? "to goal" : "past goal"}</p> : null}</div><div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-white/10 sm:grid-cols-5"><Metric label="Latest" value={current ? `${current.value} ${unit}` : "--"} /><Metric label="From baseline" value={fromBaseline === undefined ? "--" : `${fromBaseline > 0 ? "+" : ""}${fromBaseline} ${unit}`} /><Metric label="30-day change" value={thirtyDayChange === undefined ? "--" : `${thirtyDayChange > 0 ? "+" : ""}${thirtyDayChange} ${unit}`} /><Metric label="Direction" value={direction} /><Metric label="Weekly average" value={weeklyChange === undefined ? "--" : `${weeklyChange > 0 ? "+" : ""}${weeklyChange} ${unit}`} /></div><div className="mt-4 grid grid-cols-4 gap-1" role="tablist" aria-label="Primary body metrics">{BODY_ANALYTICS_PRIMARY_METRICS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={trend === item.id} onClick={() => setTrend(item.id)} className={`min-h-10 rounded-md px-2 text-xs font-bold ${trend === item.id ? "bg-moss text-night" : "bg-white/[0.06] text-white/65"}`}>{item.label}</button>)}<details open={moreMetricsOpen} onToggle={(event) => setMoreMetricsOpen(event.currentTarget.open)} className="relative"><summary className={`flex min-h-10 cursor-pointer list-none items-center justify-center rounded-md px-2 text-center text-xs font-bold [&::-webkit-details-marker]:hidden ${selectedSecondary ? "bg-aqua/15 text-aqua" : "bg-white/[0.06] text-white/65"}`}>More metrics{selectedSecondary ? <span className="hidden sm:inline"> · {selectedSecondary.label}</span> : null}</summary><div className="absolute right-0 z-20 mt-2 grid w-56 gap-1 rounded-lg border border-white/10 bg-night p-2 shadow-xl sm:w-64">{BODY_ANALYTICS_SECONDARY_METRICS.map((item) => <button key={item.id} type="button" onClick={() => { setTrend(item.id); setMoreMetricsOpen(false); }} className={`min-h-10 rounded-md px-3 text-left text-sm font-semibold ${trend === item.id ? "bg-moss/15 text-moss" : "text-white/75 hover:bg-white/[0.06]"}`}>{item.label}</button>)}</div></details></div><div className="mt-3 flex gap-1 overflow-x-auto pb-1" role="group" aria-label="Body analytics range">{BODY_ANALYTICS_RANGES.map((item) => <button key={item.id} type="button" onClick={() => setRange(item.id)} className={`min-h-8 shrink-0 rounded-md px-2.5 text-xs font-semibold ${range === item.id ? "text-aqua" : "text-white/45"}`}>{item.label}</button>)}</div><div className="mt-3 rounded-lg bg-night/35 p-2 sm:p-3"><BodyAnalyticsChart points={points} label={bodyMetricLabel(trend)} unit={unit} baselineDate={baseline?.date} goalValue={goalValue} /></div><p className="mt-4 text-sm leading-6 text-white/70">{interpretation}</p><p className="mt-1 text-xs text-white/45">Source: {current?.source || "No valid measurement"} · {current ? formatDate(current.date) : "Awaiting data"}</p></section><section className="rounded-xl border border-white/10 bg-white/[0.045] p-4"><div className="flex items-center justify-between gap-3"><div><h3 className="font-bold">Recent check-ins</h3><p className="mt-1 text-xs text-white/50">Canonical measurements, newest first.</p></div><span className="text-xs text-white/45">{records.length} recorded</span></div>{records.length ? <div className="mt-3 grid gap-2 sm:grid-cols-2">{[...records].reverse().slice(0, 6).map((record) => <div key={record.id} className="flex items-center justify-between gap-3 rounded-lg bg-night/45 px-3 py-2.5 text-sm"><span className="font-semibold">{formatDate(record.date)}</span><span className="text-right text-xs text-white/60">{displayBodyValue(record.bodyWeightKg, "weight", state)} {preferences.weightUnit} · {displayBodyValue(record.waistCm, "waist", state)} {preferences.measurementUnit}</span></div>)}</div> : <p className="mt-3 text-sm text-white/60">No body check-ins yet.</p>}</section></div>;
}

function ConsistencyDetail({ state, today, onOpenProgrammes }: { state: AppState; today: string; onOpenProgrammes?: () => void }) {
  const overview = programmeConsistencyOverview(state, parseLocalDate(today));
  if (!overview.hasActiveProgramme) return <section className="rounded-lg border border-white/10 bg-white/[0.06] p-5"><h3 className="font-bold">No active programme</h3><p className="mt-2 text-sm text-white/60">Choose an active programme to see workout consistency.</p>{onOpenProgrammes ? <button type="button" onClick={onOpenProgrammes} className="mt-4 h-10 rounded-md border border-aqua/35 px-3 text-sm font-bold text-aqua">Open Programmes</button> : null}</section>;
  return <section className="rounded-lg border border-white/10 bg-white/[0.06]"><div className="border-b border-white/10 px-4 py-3"><h3 className="font-bold">Programme Consistency</h3><p className="mt-1 text-xs text-white/55">Optional workouts are recorded separately and future sessions are not treated as missed.</p></div><div className="divide-y divide-white/10">{overview.weeks.map((week) => <div key={week.start} className="grid grid-cols-[1fr_auto] gap-3 px-4 py-3 text-sm"><div><p className="font-semibold">{formatDate(week.start)} - {formatDate(week.end)}</p><p className="mt-1 text-xs text-white/60">{week.completedRequired} / {week.scheduledRequired} required{week.optionalCompleted ? ` · ${week.optionalCompleted} optional completed` : ""}</p></div><span className={`self-start rounded-full px-2 py-1 text-xs font-bold ${week.status === "Complete" ? "bg-moss/15 text-moss" : week.status === "Missed" ? "bg-ember/15 text-ember" : "bg-aqua/15 text-aqua"}`}>{week.status}{week.percentage === undefined ? "" : ` · ${week.percentage}%`}</span></div>)}</div></section>;
}

export function StrengthProgressDashboard({ state, today, onOpenProgrammes }: { state: AppState; today: string; onOpenProgrammes?: () => void }) {
  const [view, setView] = useState<ProgressView>("overview");
  const activeTemplates = activeProgrammeTemplates(state); const templates = activeTemplates.length ? activeTemplates : state.programmes.flatMap((programme) => programme.templates);
  useEffect(() => { const saved = window.localStorage.getItem(progressViewStorageKey); if (saved === "overview" || saved === "strength" || saved === "body" || saved === "consistency") setView(saved); }, []);
  useEffect(() => { window.localStorage.setItem(progressViewStorageKey, view); }, [view]);
  return <section className="space-y-4 pt-4 pb-24"><div><h2 className="text-2xl font-bold">Progress</h2><p className="mt-1 text-sm text-white/60">See whether your training, body measurements and consistency are moving in the right direction.</p></div><div className="grid grid-cols-2 rounded-lg border border-white/10 bg-white/[0.05] p-1 sm:grid-cols-4" role="tablist" aria-label="Progress sections">{(["overview", "strength", "body", "consistency"] as ProgressView[]).map((item) => <button key={item} type="button" role="tab" aria-selected={view === item} onClick={() => setView(item)} className={`h-10 rounded-md text-sm font-bold capitalize ${view === item ? "bg-moss text-night" : "text-white/65"}`}>{item}</button>)}</div>{view === "overview" ? <Overview state={state} templates={templates} today={today} onOpen={setView} /> : view === "strength" ? <StrengthDetail state={state} templates={templates} today={today} /> : view === "body" ? <BodyDetail state={state} /> : <ConsistencyDetail state={state} today={today} onOpenProgrammes={onOpenProgrammes} />}</section>;
}
