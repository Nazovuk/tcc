"use client";

import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { Dispatch, Fragment, KeyboardEvent, SetStateAction, useEffect, useMemo, useState } from "react";
import { AICoachProgressPanel } from "@/components/ai-coach";
import { TccPageHeader } from "@/components/tcc-ui";
import { VisualProgressPanel } from "@/components/visual-progress-panel";
import { canonicalBodyCheckIns } from "@/lib/body-checkins";
import { averageWeeklyBodyChange, BODY_ANALYTICS_RANGES, filterBodyAnalyticsRange, googleHealthBodyAnalyticsCoverage, targetDistanceLabel, type BodyAnalyticsRange } from "@/lib/body-analytics";
import { type BodyWeightObservation } from "@/lib/body-weight";
import { bodyMetricTimeline, unifiedWeightTimeline, type CanonicalBodyMetric } from "@/lib/body-timeline";
import { addLocalDays, localDateKey, parseLocalDate, startOfLocalWeek } from "@/lib/date-context";
import { bodyMetricDelta, formatMetricDelta, programmeConsistencyOverview, strengthOverview, type BodyTrendMetric } from "@/lib/progress-experience";
import { displayWeight, formatChartWeight, strengthChartDateLabelIndexes, strengthChartPlot, strengthChartScale, strengthPointDeltaLabel, strengthTooltipPlacement, type WeightUnit } from "@/lib/strength-chart";
import { buildStrengthDashboardData, strengthActionabilityForExercise, strengthAnalyticsExercises, strengthAnalyticsSelectorExercises, strengthStatusForExercise, type StrengthActionability, type StrengthHistoryEntry } from "@/lib/strength-progress";
import { effectiveUnitPreferences } from "@/lib/unit-preferences";
import { trainingActivityCalendar, trainingActivityDayCount, type TrainingActivityDay } from "@/lib/training-activity";
import { AppState, WorkoutTemplate } from "@/lib/types";

const selectedExerciseStorageKey = "tcc-progress-exercise-v1";
const progressViewStorageKey = "tcc-progress-view-v1";
type StrengthTab = "strength" | "history";
type ProgressView = "overview" | "strength" | "body" | "consistency";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${value.slice(0, 10)}T12:00:00`));
}

function load(value: number | undefined, weightUnit: WeightUnit): string { return value === undefined ? "--" : formatChartWeight(displayWeight(value, weightUnit), weightUnit); }
function loadChange(value: number, weightUnit: WeightUnit): string { return `${value >= 0 ? "+" : "-"}${formatChartWeight(displayWeight(Math.abs(value), weightUnit), weightUnit)}`; }
function strengthActionabilityLabel(actionability: StrengthActionability, weightUnit: WeightUnit): string | null {
  switch (actionability.kind) {
    case "increased": return `Latest successful completed load increased by ${loadChange(actionability.changeKg, weightUnit)} vs prior successful session.`;
    case "held": return "Latest successful completed load held steady across the latest two successful sessions.";
    case "lower-successful-load": return `Latest successful completed load was lower by ${formatChartWeight(displayWeight(Math.abs(actionability.changeKg), weightUnit), weightUnit)} vs prior successful session.`;
    case "deload": return "Deload active. This is an intentional temporary reduction.";
    case "target-reduced": return "Target reduced after repeated missed targets.";
    case "retry": return "Retrying the current target after a missed target.";
    case "manual-retry": return "A target was missed; Manual mode keeps the next target under your control.";
    case "recovered": return "Successful session after a missed target.";
    case "insufficient-data": return null;
  }
}
function resultLabel(entry: StrengthHistoryEntry): "Done" | "Fail" { return entry.isSuccessful ? "Done" : "Fail"; }
function statusTone(status: ReturnType<typeof strengthStatusForExercise>): string { return status === "Progressing" ? "border-aqua/30 bg-[#18181c] text-aqua" : status === "Recovery" ? "border-ember/35 bg-ember/10 text-ember" : "border-white/10 bg-[#18181c] text-zinc-300"; }
function Metric({ label, value, compact = false }: { label: string; value: string; compact?: boolean }) { return <div className={compact ? "min-w-0 bg-night/45 p-2 sm:p-3" : "tcc-metric"}><p className={compact ? "text-[10px] leading-4 text-white/45 sm:text-xs" : "tcc-metric-label"}>{label}</p><p className={compact ? "mt-0.5 break-words text-xs font-bold leading-5 tabular-nums sm:text-sm" : "tcc-metric-value break-words text-sm"}>{value}</p></div>; }

function StrengthLineChart({ points, weightUnit }: { points: StrengthHistoryEntry[]; weightUnit: WeightUnit }) {
  const [selectedPoint, setSelectedPoint] = useState<number | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<number | null>(null);
  const [focusedPoint, setFocusedPoint] = useState<number | null>(null);
  if (!points.length) return <p className="py-10 text-center text-sm text-white/55">Complete a successful session to see your working-load trend.</p>;
  const values = points.map((point) => displayWeight(point.completedWeightKg, weightUnit));
  const scale = strengthChartScale(values);
  const plot = { ...strengthChartPlot, right: 320 };
  const span = scale.maximum - scale.minimum;
  const coordinates = values.map((value, index) => ({ x: points.length === 1 ? (plot.left + plot.right) / 2 : plot.left + (index / (points.length - 1)) * (plot.right - plot.left), y: plot.bottom - ((value - scale.minimum) / span) * (plot.bottom - plot.top) }));
  const activePoint = focusedPoint ?? hoveredPoint ?? selectedPoint;
  const active = activePoint === null ? null : coordinates[activePoint];
  const activeValue = activePoint === null ? null : values[activePoint];
  const activeDelta = activePoint === null ? null : strengthPointDeltaLabel(values, activePoint, weightUnit);
  const summary = `Successful completed loads: first ${formatChartWeight(values[0], weightUnit)}, latest ${formatChartWeight(values.at(-1)!, weightUnit)}, net ${formatChartWeight(values.at(-1)! - values[0], weightUnit)}.`;
  const dismiss = () => { setSelectedPoint(null); setHoveredPoint(null); setFocusedPoint(null); };
  const selectPoint = (index: number) => { setSelectedPoint(index); setFocusedPoint(index); };
  const mobileDateIndexes = strengthChartDateLabelIndexes(points.length, 3);
  const wideDateIndexes = strengthChartDateLabelIndexes(points.length, 5);
  return <div className="mt-3" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) dismiss(); }}>
    <p className="sr-only" id="strength-chart-summary">{summary}</p>
    <svg viewBox="0 0 340 100" className="h-36 w-full overflow-visible sm:h-72" role="group" aria-label="Strength progress chart using full successful completed-load history" aria-describedby="strength-chart-summary" onClick={dismiss} onPointerLeave={() => setHoveredPoint(null)} onKeyDown={(event) => { if (event.key === "Escape") dismiss(); }}>
      <defs><clipPath id="strength-plot"><rect x={plot.left} y={plot.top} width={plot.right - plot.left} height={plot.bottom - plot.top} /></clipPath></defs>
      <rect x={plot.left} y={plot.top} width={plot.right - plot.left} height={plot.bottom - plot.top} fill="transparent" />
      <g clipPath="url(#strength-plot)">{scale.ticks.map((tick) => { const y = plot.bottom - ((tick - scale.minimum) / span) * (plot.bottom - plot.top); return <line key={tick} x1={plot.left} x2={plot.right} y1={y} y2={y} stroke="currentColor" strokeOpacity=".16" strokeWidth=".4" strokeDasharray="1.25 1.75" />; })}</g>
      {scale.ticks.map((tick) => { const y = plot.bottom - ((tick - scale.minimum) / span) * (plot.bottom - plot.top); return <text key={tick} x={plot.right + 3} y={y + 1.6} fill="currentColor" fillOpacity=".52" className="text-[8px] sm:text-[3.7px]" fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" aria-hidden="true">{formatChartWeight(tick, weightUnit)}</text>; })}
      <polyline points={coordinates.map((point) => `${point.x},${point.y}`).join(" ")} fill="none" className="stroke-aqua" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" clipPath="url(#strength-plot)" />
      {coordinates.map((point, index) => { const first = index === 0; const latest = index === coordinates.length - 1; const selected = activePoint === index; const deltaLabel = strengthPointDeltaLabel(values, index, weightUnit); const radius = latest ? 3 : first ? 2.25 : 2.5; return <g key={`${points[index].completedAt}-${index}`}><circle cx={point.x} cy={point.y} r="6" fill="transparent" role="button" tabIndex={0} aria-label={`${first ? "First recorded successful load, " : latest ? "Latest successful load, " : ""}${formatChartWeight(values[index], weightUnit)} on ${formatDate(points[index].date)}, ${deltaLabel}`} onPointerEnter={(event) => { if (event.pointerType !== "touch") { setFocusedPoint(null); setHoveredPoint(index); } }} onPointerLeave={() => setHoveredPoint(null)} onClick={(event) => { event.stopPropagation(); selectPoint(index); }} onFocus={() => { setHoveredPoint(null); setFocusedPoint(index); }} onBlur={() => setFocusedPoint(null)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectPoint(index); } }} /><circle cx={point.x} cy={point.y} r={selected ? radius + .75 : latest ? radius + 1.45 : first ? radius + .9 : radius} fill="none" stroke="currentColor" strokeOpacity={selected ? ".88" : latest ? ".5" : first ? ".38" : "0"} strokeWidth={selected ? "0.55" : "0.55"} pointerEvents="none" /><circle cx={point.x} cy={point.y} r={radius} className="fill-night stroke-aqua" strokeWidth={latest ? "1.6" : "1.3"} pointerEvents="none" /></g>; })}
      {active && activeValue !== null && activeDelta !== null ? (() => { const tooltipWidth = 39; const tooltipHeight = activePoint === 0 ? 17 : 22; const tooltip = strengthTooltipPlacement(active, plot, { height: tooltipHeight, width: tooltipWidth }); return <g pointerEvents="none" aria-hidden="true"><rect x={tooltip.x} y={tooltip.y} width={tooltipWidth} height={tooltipHeight} rx="2" className="fill-night" stroke="currentColor" strokeOpacity=".25" strokeWidth=".5" /><text x={tooltip.x + 3} y={tooltip.y + 5} fill="currentColor" fillOpacity=".65" fontSize="3.3">{formatDate(points[activePoint!].date)}</text><text x={tooltip.x + 3} y={tooltip.y + 10} fill="currentColor" fontSize="4" fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" fontWeight="700">{formatChartWeight(activeValue, weightUnit)}</text>{activePoint !== 0 ? <text x={tooltip.x + 3} y={tooltip.y + 16} fill="currentColor" fillOpacity=".7" fontSize="3">{activeDelta}</text> : null}</g>; })() : null}
      <g className="text-[7.5px] sm:hidden" aria-hidden="true">{mobileDateIndexes.map((index) => <text key={index} x={coordinates[index].x} y="90" textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"} fill="currentColor" fillOpacity=".52">{formatDate(points[index].date).replace(/ \d{4}$/, "")}</text>)}</g>
      <g className="hidden sm:block" aria-hidden="true">{wideDateIndexes.map((index) => <text key={index} x={coordinates[index].x} y="90" textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"} fill="currentColor" fillOpacity=".52" fontSize="3.8">{formatDate(points[index].date).replace(/ \d{4}$/, "")}</text>)}</g>
    </svg>
  </div>;
}

type BodyAnalyticsMetric = CanonicalBodyMetric;
type BodyAnalyticsPoint = { date: string; value: number; source: string };

const BODY_ANALYTICS_PRIMARY_METRICS: Array<{ id: BodyAnalyticsMetric; label: string }> = [
  { id: "weight", label: "Weight" }, { id: "waist", label: "Waist" }, { id: "bodyFat", label: "Body fat" }
];
const BODY_ANALYTICS_SECONDARY_METRICS: Array<{ id: BodyAnalyticsMetric; label: string }> = [
  { id: "neck", label: "Neck" }, { id: "chest", label: "Chest" }, { id: "hip", label: "Hips" }, { id: "leftUpperArm", label: "Left upper arm" }, { id: "rightUpperArm", label: "Right upper arm" }, { id: "leftThigh", label: "Left thigh" }, { id: "rightThigh", label: "Right thigh" }
];
const BODY_ANALYTICS_METRICS: Array<{ id: BodyAnalyticsMetric; label: string }> = [
  { id: "weight", label: "Weight" }, { id: "waist", label: "Waist" }, { id: "bodyFat", label: "Body fat" },
  ...BODY_ANALYTICS_SECONDARY_METRICS
];

function bodyMetricLabel(metric: BodyAnalyticsMetric): string { return BODY_ANALYTICS_METRICS.find((item) => item.id === metric)?.label || "Body"; }
function bodyMetricUnit(metric: BodyAnalyticsMetric, state: AppState): string { return metric === "weight" ? effectiveUnitPreferences(state).weightUnit : metric === "bodyFat" ? "%" : effectiveUnitPreferences(state).measurementUnit; }
function initialAssessmentMetricValue(state: AppState, metric: BodyAnalyticsMetric): number | undefined {
  const assessment = state.initialAssessment;
  if (!assessment) return undefined;
  if (metric === "weight") return assessment.bodyWeightKg;
  if (metric === "waist") return assessment.waistCm;
  if (metric === "bodyFat") return assessment.bodyFatPct;
  if (metric === "hip") return assessment.hipCm;
  if (metric === "chest") return assessment.chestCm;
  if (metric === "leftUpperArm") return assessment.leftUpperArmCm;
  if (metric === "rightUpperArm") return assessment.rightUpperArmCm;
  if (metric === "leftThigh") return assessment.leftThighCm;
  if (metric === "rightThigh") return assessment.rightThighCm;
  return undefined;
}
function displayBodyValue(value: number, metric: BodyAnalyticsMetric, state: AppState): number { const unit = bodyMetricUnit(metric, state); const multiplier = metric === "weight" ? unit === "lb" ? 2.2046226218 : 1 : unit === "in" ? 1 / 2.54 : 1; return Number((value * multiplier).toFixed(1)); }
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
  const values = points.map((point) => point.value); const minimum = Math.min(...values, ...(goalValue === undefined ? [] : [goalValue])); const maximum = Math.max(...values, ...(goalValue === undefined ? [] : [goalValue])); const spread = Math.max(1, maximum - minimum); const plot = { left: 3, right: 309, top: 10, bottom: 78 };
  const coordinates = points.map((point, index) => ({ x: points.length === 1 ? 51 : plot.left + (index / (points.length - 1)) * (plot.right - plot.left), y: plot.bottom - ((point.value - minimum) / spread) * (plot.bottom - plot.top) }));
  const baselineIndex = baselineDate && baselineDate >= points[0].date && baselineDate <= points.at(-1)!.date ? points.findIndex((point) => point.date >= baselineDate) : -1; const goalY = goalValue === undefined ? undefined : plot.bottom - ((goalValue - minimum) / spread) * (plot.bottom - plot.top); const current = activePoint === null ? null : points[activePoint];
  const chartSummary = `${label} trend from ${values[0]} ${unit} to ${values.at(-1)} ${unit}.`;
  return <div className="mt-1" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setActivePoint(null); }}>
    <p className="sr-only" id="body-analytics-chart-summary">{chartSummary}</p>
    <svg viewBox="0 0 312 100" className="h-32 w-full overflow-visible sm:h-72" role="group" aria-label={`${label} trend chart`} aria-describedby="body-analytics-chart-summary" onClick={() => setActivePoint(null)}>
      <defs><linearGradient id="body-analytics-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".28" /><stop offset="100%" stopColor="currentColor" stopOpacity="0" /></linearGradient><clipPath id="body-analytics-clip"><rect x={plot.left} y={plot.top} width={plot.right - plot.left} height={plot.bottom - plot.top} /></clipPath></defs>
      {Array.from({ length: 4 }, (_, index) => { const y = plot.top + index * ((plot.bottom - plot.top) / 3); return <line key={index} x1={plot.left} x2={plot.right} y1={y} y2={y} stroke="currentColor" strokeOpacity=".12" strokeWidth=".35" strokeDasharray="1 2" />; })}
      {baselineIndex >= 0 ? <g aria-label="Initial Assessment baseline"><line x1={coordinates[baselineIndex].x} x2={coordinates[baselineIndex].x} y1={plot.top} y2={plot.bottom} stroke="currentColor" strokeOpacity=".35" strokeWidth=".5" strokeDasharray="1.5 1.5" /><circle cx={coordinates[baselineIndex].x} cy={plot.top - 2} r="1.4" className="fill-aqua" /><text x={Math.min(coordinates[baselineIndex].x + 2, 77)} y="6" fill="currentColor" fillOpacity=".7" className="text-[7px] sm:text-[3.2px]">Initial Assessment</text></g> : null}
      {goalY !== undefined ? <g aria-label="Weight goal"><line x1={plot.left} x2={plot.right} y1={goalY} y2={goalY} stroke="currentColor" strokeOpacity=".5" strokeWidth=".55" strokeDasharray="2 1.5" /><text x={plot.right - 1} y={goalY - 1.5} textAnchor="end" fill="currentColor" fillOpacity=".7" className="text-[7px] sm:text-[3.2px]">Goal {goalValue} {unit}</text></g> : null}
      <g clipPath="url(#body-analytics-clip)"><path d={`${smoothBodyPath(coordinates)} L ${coordinates.at(-1)!.x} ${plot.bottom} L ${coordinates[0].x} ${plot.bottom} Z`} fill="url(#body-analytics-fill)" className="text-aqua" /><path d={smoothBodyPath(coordinates)} fill="none" className="stroke-aqua" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />{coordinates.map((point, index) => { const detail = pointChangeLabel(points[index], points[index - 1], unit); return <g key={`${points[index].date}-${index}`}><circle cx={point.x} cy={point.y} r="5" fill="transparent" role="button" tabIndex={0} aria-label={`${formatDate(points[index].date)}, ${points[index].value} ${unit}, ${detail}, ${points[index].source}`} onPointerEnter={(event) => { if (event.pointerType !== "touch") setActivePoint(index); }} onClick={(event) => { event.stopPropagation(); setActivePoint(index); }} onFocus={() => setActivePoint(index)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setActivePoint(index); } }} /><circle cx={point.x} cy={point.y} r={activePoint === index ? 3.3 : index === coordinates.length - 1 ? 2.8 : 2} className="fill-night stroke-aqua" strokeWidth={activePoint === index ? "1.2" : "1"} pointerEvents="none" /></g>; })}</g>
      {current && activePoint !== null ? (() => { const x = Math.min(Math.max(coordinates[activePoint].x - 22, plot.left), plot.right - 44); const y = Math.max(coordinates[activePoint].y - 27, 11); const detail = pointChangeLabel(current, points[activePoint - 1], unit); return <g pointerEvents="none" aria-hidden="true"><rect x={x} y={y} width="44" height="21" rx="2" className="fill-night" stroke="currentColor" strokeOpacity=".3" strokeWidth=".4" /><text x={x + 3} y={y + 5} fill="currentColor" fillOpacity=".72" fontSize="3">{formatDate(current.date)}</text><text x={x + 3} y={y + 10} fill="currentColor" fontSize="3.8" fontWeight="700">{current.value} {unit}</text><text x={x + 3} y={y + 15} fill="currentColor" fillOpacity=".68" fontSize="2.8">{detail}</text><text x={x + 3} y={y + 19} fill="currentColor" fillOpacity=".55" fontSize="2.8">{current.source}</text></g>; })() : null}
      <text x={plot.left} y="88" fill="currentColor" fillOpacity=".48" className="text-[7.5px] sm:text-[3.4px]">{formatDate(points[0].date)}</text><text x={plot.right} y="88" textAnchor="end" fill="currentColor" fillOpacity=".48" className="text-[7.5px] sm:text-[3.4px]">{formatDate(points.at(-1)!.date)}</text>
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
  return <span className="min-w-0"><span className="block text-[11px] leading-4 text-white/45">{label}</span><span className="mt-0.5 block break-words text-xs font-bold leading-5 text-white">{current}</span><span className="block text-[11px] leading-4 text-white/55">{formattedDelta}</span></span>;
}

function strengthOverviewStatus(strength: ReturnType<typeof strengthOverview>): string {
  if (strength.attention > 0) return "Needs attention";
  if (strength.plannedDeloadExample) return "Planned deload";
  if (strength.improving > 0) return "Improving";
  if (strength.holding > 0) return "Holding steady";
  return "Awaiting comparable history";
}

function ProgressOverviewCards({ state, templates, today, onOpen }: { state: AppState; templates: WorkoutTemplate[]; today: string; onOpen: (view: ProgressView) => void }) {
  const strength = strengthOverview(state, templates, today);
  const consistency = programmeConsistencyOverview(state, parseLocalDate(today));
  const checkIns = canonicalBodyCheckIns(state);
  const latest = checkIns.at(-1);
  const weightUnit = effectiveUnitPreferences(state).weightUnit;
  const attentionMessage = strength.attentionExample ? strengthActionabilityLabel(strength.attentionExample.actionability, weightUnit) : null;
  const deloadMessage = strength.plannedDeloadExample ? strengthActionabilityLabel(strength.plannedDeloadExample.actionability, weightUnit) : null;
  const strengthSecondary = attentionMessage && strength.attentionExample
    ? `${strength.attentionExample.name} · ${attentionMessage}`
    : deloadMessage && strength.plannedDeloadExample
      ? `${strength.plannedDeloadExample.name} · ${deloadMessage}`
    : strength.strongestImprovement
      ? `Strongest recent improvement: ${strength.strongestImprovement.name} ${loadChange(strength.strongestImprovement.changeKg, weightUnit)}`
      : strength.comparableExercises
        ? "No material change across the latest successful sessions."
        : "Complete two successful sessions for an exercise to compare strength.";
  const itemClass = "group block w-full px-1 py-3 text-left transition hover:bg-white/[0.025] focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua sm:px-2";
  return <div className="divide-y divide-white/10 border-y border-white/10" data-m4a-overview="true">
    <button type="button" onClick={() => onOpen("strength")} className={itemClass}><span className="flex items-start justify-between gap-3"><span><span className="block font-bold">Strength</span><span className="mt-1 block text-sm font-semibold text-aqua">{strengthOverviewStatus(strength)}</span></span><ChevronRight size={18} className="mt-0.5 shrink-0 text-white/45 transition group-hover:text-aqua" aria-hidden="true" /></span><span className="mt-2 block text-xs leading-5 text-white/65">{strengthSecondary}</span><span className="mt-1.5 block text-[11px] text-white/40">Recent successful training · latest two comparable sessions</span></button>
    <button type="button" onClick={() => onOpen("body")} className={itemClass}><span className="flex items-start justify-between gap-3"><span className="font-bold">Body</span><ChevronRight size={18} className="mt-0.5 shrink-0 text-white/45 transition group-hover:text-aqua" aria-hidden="true" /></span>{latest ? <div className="mt-2 grid grid-cols-3 gap-2"><BodyDelta label="Body weight" metric="weight" state={state} /><BodyDelta label="Waist" metric="waist" state={state} />{bodyMetricDelta(state, "bodyFat").current !== undefined ? <BodyDelta label="Body fat" metric="bodyFat" state={state} /> : null}</div> : <span className="mt-2 block text-sm text-white/60">Add a body measurement to see your changes.</span>}<span className="mt-1.5 block text-[11px] text-white/40">Latest recorded measurements</span></button>
    <button type="button" onClick={() => onOpen("consistency")} className={itemClass}><span className="flex items-start justify-between gap-3"><span><span className="block font-bold">Consistency</span><span className="mt-1 block text-sm font-semibold text-aqua">Active programme</span></span><ChevronRight size={18} className="mt-0.5 shrink-0 text-white/45 transition group-hover:text-aqua" aria-hidden="true" /></span>{consistency.hasActiveProgramme && consistency.current ? <><span className="mt-1.5 block text-sm text-white/70">{consistency.current.completedRequired} of {consistency.current.scheduledRequired} required this week{consistency.current.percentage === undefined ? "" : ` · ${consistency.current.percentage}%`}</span>{consistency.fourWeekPercentage !== undefined ? <span className="mt-0.5 block text-xs text-white/55">Last four completed weeks: {consistency.fourWeekPercentage}%</span> : null}</> : consistency.hasActiveProgramme ? <span className="mt-1.5 block text-sm text-white/60">Consistency begins {consistency.programmeStartDate ? formatDate(consistency.programmeStartDate) : "when the programme starts"}.</span> : <span className="mt-1.5 block text-sm text-white/60">No active programme is selected.</span>}<span className="mt-1.5 block text-[11px] text-white/40">Current week · rolling four-week context</span></button>
  </div>;
}

function StrengthDetail({ state, templates, today }: { state: AppState; templates: WorkoutTemplate[]; today: string }) {
  const exercises = useMemo(() => strengthAnalyticsExercises(state.programmes, state.sessions, templates), [state.programmes, state.sessions, templates]);
  const selectorEntries = useMemo(() => strengthAnalyticsSelectorExercises(exercises), [exercises]);
  const [query, setQuery] = useState(""); const [selectedExerciseId, setSelectedExerciseId] = useState(""); const [tab, setTab] = useState<StrengthTab>("strength"); const [selectorOpen, setSelectorOpen] = useState(false);
  useEffect(() => { const saved = window.localStorage.getItem(selectedExerciseStorageKey); setSelectedExerciseId(exercises.some((exercise) => exercise.id === saved) ? saved! : exercises[0]?.id || ""); }, [exercises]);
  useEffect(() => { if (selectedExerciseId) window.localStorage.setItem(selectedExerciseStorageKey, selectedExerciseId); }, [selectedExerciseId]);
  const preferences = effectiveUnitPreferences(state); const selectedExercise = exercises.find((exercise) => exercise.id === selectedExerciseId); const filtered = selectorEntries.filter((entry) => entry.searchText.includes(query.trim().toLocaleLowerCase()));
  const data = selectedExercise ? buildStrengthDashboardData(state.sessions, templates, selectedExercise.id) : undefined; const status = selectedExercise ? strengthStatusForExercise(selectedExercise.canonicalExercise, state.progression[selectedExercise.id], today) : undefined; const actionability = data && selectedExercise ? strengthActionabilityForExercise(data, state.progression[selectedExercise.id], today, selectedExercise.trainingMode) : undefined;
  if (!exercises.length || !selectedExercise || !data || !status) return <section className="rounded-lg border border-white/10 bg-white/[0.06] p-5 text-sm text-white/65">No load-tracked exercise history is available yet.</section>;
  const actionabilityMessage = actionability ? strengthActionabilityLabel(actionability, preferences.weightUnit) : null;
  return <div className="space-y-3">
    <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="relative min-w-0"><button type="button" onClick={() => setSelectorOpen((open) => !open)} className="flex h-11 w-full min-w-0 items-center justify-between rounded-md border border-white/10 bg-white/[0.045] px-3 text-left font-bold"><span className="min-w-0 truncate">{selectorEntries.find((entry) => entry.exercise.id === selectedExercise.id)?.label || selectedExercise.name}</span><ChevronDown size={17} className="shrink-0 text-aqua" /></button>{selectorOpen ? <div className="absolute z-20 mt-2 w-full rounded-md border border-white/10 bg-night p-2 shadow-xl"><label className="flex items-center gap-2 rounded-md bg-white/[0.06] px-3 text-white/65"><Search size={16} className="text-aqua" /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search exercises" className="h-10 min-w-0 flex-1 bg-transparent text-sm text-white outline-none" aria-label="Search strength history exercises" /></label><div className="mt-2 max-h-56 overflow-y-auto">{filtered.map((entry) => <button key={entry.exercise.id} type="button" onClick={() => { setSelectedExerciseId(entry.exercise.id); setSelectorOpen(false); setQuery(""); }} className={`block min-h-11 w-full rounded-md px-3 py-2 text-left text-sm ${entry.exercise.id === selectedExercise.id ? "bg-[#18181c] text-aqua" : "text-white/75"}`}>{entry.label}</button>)}{filtered.length === 0 ? <p className="p-3 text-sm text-white/55">No matching exercise.</p> : null}</div></div> : null}</div>
      <div className="grid grid-cols-2 rounded-md border border-white/10 bg-white/[0.045] p-1" role="tablist" aria-label="Strength detail view">{(["strength", "history"] as StrengthTab[]).map((item) => <button key={item} type="button" role="tab" aria-selected={tab === item} onClick={() => setTab(item)} className={`h-9 rounded-md text-sm font-bold capitalize ${tab === item ? "border border-aqua/50 bg-[#18181c] text-zinc-100 shadow-[inset_0_-2px_0_#60a5fa]" : "text-zinc-400"}`}>{item}</button>)}</div>
    </div>
    {tab === "strength" ? <div className="space-y-3">
      <section className="rounded-md border border-aqua/25 bg-aqua/[0.08] p-3 sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-6">
        <div className="flex items-start justify-between gap-3 sm:contents"><div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-aqua">Current working load</p><p className="mt-1 text-3xl font-bold">{load(data.currentWorkingLoadKg, preferences.weightUnit)}</p>{data.totalImprovementKg !== undefined ? <p className="mt-0.5 text-sm font-bold text-moss">{loadChange(data.totalImprovementKg, preferences.weightUnit)} · {data.totalImprovementPercent === undefined ? "--" : `${data.totalImprovementPercent}%`}</p> : <p className="mt-0.5 text-sm text-white/55">No successful load yet.</p>}</div><span className={`rounded-md border px-2 py-1 text-xs font-bold ${statusTone(status)}`}>{status}</span></div>
        {actionabilityMessage ? <p className="mt-2 text-xs leading-5 text-white/65 sm:col-span-2">{actionabilityMessage}</p> : null}
        <div className="mt-2 grid grid-cols-2 gap-4 border-t border-white/10 pt-2 text-sm sm:col-span-2"><span><span className="block text-[11px] text-white/45">Highest successful</span><strong>{load(data.highestSuccessfulLoadKg, preferences.weightUnit)}</strong></span><span><span className="block text-[11px] text-white/45">Last successful</span><strong>{data.lastSuccessfulWorkout ? formatDate(data.lastSuccessfulWorkout.date) : "--"}</strong></span></div>
      </section>
      <section className="rounded-md border border-white/10 bg-white/[0.045] p-3 sm:p-4"><div className="flex items-baseline justify-between gap-3"><h3 className="font-bold">Strength Progress</h3><span className="text-xs text-white/50">Completed loads only</span></div><StrengthLineChart points={data.successfulHistory} weightUnit={preferences.weightUnit} /></section>
    </div> : <section className="overflow-hidden rounded-md border border-white/10 bg-white/[0.045]"><div className="border-b border-white/10 px-4 py-3"><h3 className="font-bold">Session History</h3><p className="mt-1 text-xs text-white/55">Attempted and completed loads remain separate.</p></div>{data.history.length ? <div className="divide-y divide-white/10">{[...data.history].reverse().map((entry) => <div key={`${entry.date}-${entry.completedAt}`} className="p-4"><div className="flex items-center justify-between gap-3"><p className="font-bold">{formatDate(entry.date)}</p><span className={`rounded-full px-2 py-1 text-xs font-bold ${entry.isSuccessful ? "bg-aqua/15 text-aqua" : "bg-ember/15 text-ember"}`}>{resultLabel(entry)}</span></div><div className="mt-3 grid grid-cols-3 gap-2 text-xs"><Metric label="Attempted" value={load(entry.attemptedWeightKg, preferences.weightUnit)} /><Metric label="Completed" value={entry.result.performedLoadKnown === false ? "Unknown" : load(entry.completedWeightKg, preferences.weightUnit)} /><Metric label="Next target" value={load(entry.result.nextWeightKg, preferences.weightUnit)} /></div></div>)}</div> : <p className="p-5 text-sm text-white/55">No workout history for {selectedExercise.name} yet.</p>}</section>}
  </div>;
}

function BodyDetail({ state, onOpenBody, onSetVisualBaseline, onConfigureProvider }: { state: AppState; onOpenBody?: () => void; onSetVisualBaseline: (checkInId: string | null) => void; onConfigureProvider: () => void }) {
  const [trend, setTrend] = useState<BodyAnalyticsMetric>("weight"); const [range, setRange] = useState<BodyAnalyticsRange>("90d"); const [moreMetricsOpen, setMoreMetricsOpen] = useState(false); const [measurementContextOpen, setMeasurementContextOpen] = useState(false); const [googleWeights, setGoogleWeights] = useState<BodyWeightObservation[]>([]); const [loadedCoverage, setLoadedCoverage] = useState<{ firstDate?: string; lastDate?: string; allStored: boolean; count: number } | null>(null); const records = canonicalBodyCheckIns(state);
  const analyticsToday = localDateKey(); const healthCoverage = googleHealthBodyAnalyticsCoverage(range, analyticsToday);
  useEffect(() => {
    let current = true;
    const load = async () => {
      try {
        const query = new URLSearchParams({ from: healthCoverage.from, to: healthCoverage.to });
        if (range === "all") query.set("allStored", "1");
        const response = await fetch(`/api/google-health/weights?${query}`, { cache: "no-store" });
        if (!response.ok) return;
        const payload = await response.json() as { observations?: BodyWeightObservation[]; from?: string; to?: string; allStored?: boolean };
        if (!current) return;
        const observations = payload.observations || [];
        setGoogleWeights(observations);
        setLoadedCoverage({ firstDate: observations[0]?.date, lastDate: observations.at(-1)?.date, allStored: Boolean(payload.allStored), count: observations.length });
      } catch { /* Retain the last valid observations during an unavailable Health refresh. */ }
    };
    const extendCoverage = async () => {
      if (range === "30d" || range === "90d") return;
      try {
        const response = await fetch("/api/google-health/sync", { method: "POST", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify({ weightHistoryFrom: healthCoverage.from }) });
        if (!response.ok || !current) return;
        window.dispatchEvent(new Event("tcc-google-health-sync"));
        await load();
      } catch { /* Existing stored samples remain visible if wider provider coverage is unavailable. */ }
    };
    void load();
    void extendCoverage();
    const refresh = () => void load();
    window.addEventListener("tcc-google-health-sync", refresh);
    return () => { current = false; window.removeEventListener("tcc-google-health-sync", refresh); };
  }, [healthCoverage.from, healthCoverage.to, range]);
  const preferences = effectiveUnitPreferences(state); const weightTimeline = unifiedWeightTimeline(state, googleWeights); const assessment = weightTimeline.initialAssessment;
  const rawPoints: BodyAnalyticsPoint[] = trend === "weight"
    ? weightTimeline.daily.map((point) => ({ date: point.date, value: displayBodyValue(point.weightKg, trend, state), source: point.source === "google-health" ? "Google Health" : point.source === "initial-assessment" ? "Initial Assessment" : "Check-in" }))
    : bodyMetricTimeline(state, trend).map((point) => ({ date: point.date, value: displayBodyValue(point.value, trend, state), source: "Check-in" }));
  const points = filterBodyAnalyticsRange(rawPoints, range, analyticsToday); const current = rawPoints.at(-1); const selectedCurrent = points.at(-1); const baselineValue = initialAssessmentMetricValue(state, trend); const baselinePoint = assessment && baselineValue !== undefined ? { date: assessment.date, value: displayBodyValue(baselineValue, trend, state), source: "Initial Assessment" } : undefined;
  const baseline = baselinePoint || rawPoints[0]; const fromBaseline = current && baseline ? Number((current.value - baseline.value).toFixed(1)) : undefined;
  const weeklyChange = averageWeeklyBodyChange(points); const direction = fromBaseline === undefined ? "Awaiting more data" : Math.abs(fromBaseline) < 0.05 ? "Holding" : fromBaseline > 0 ? "Trending up" : "Trending down";
  const unit = bodyMetricUnit(trend, state); const goalValue = trend === "weight" && state.bodyGoal?.targetWeightKg ? displayBodyValue(state.bodyGoal.targetWeightKg, trend, state) : undefined; const goalDistance = targetDistanceLabel(current?.value, goalValue, unit);
  const interpretation = current && baseline ? `${bodyMetricLabel(trend)} is ${fromBaseline! < 0 ? "down" : fromBaseline! > 0 ? "up" : "unchanged"} ${Math.abs(fromBaseline!).toFixed(1)} ${unit} since your baseline.${weeklyChange === undefined ? "" : ` Average weekly change across the selected range: ${weeklyChange > 0 ? "+" : ""}${weeklyChange} ${unit}/week.`}` : `Add another ${bodyMetricLabel(trend).toLowerCase()} check-in to see a reliable trend.`;
  const selectedSecondary = BODY_ANALYTICS_SECONDARY_METRICS.find((item) => item.id === trend); const selectedRangeLabel = BODY_ANALYTICS_RANGES.find((item) => item.id === range)?.label || "selected range";
  return <div className="space-y-3"><section className="rounded-md border border-white/10 bg-white/[0.045] p-3 shadow-[0_16px_40px_rgba(0,0,0,.12)] sm:p-5"><div><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-aqua">Body analytics</p><h3 className="mt-0.5 text-xl font-bold">{bodyMetricLabel(trend)}</h3><p className="mt-0.5 max-w-xl text-xs text-white/55 sm:text-sm">Measured trend, baseline and target.</p></div><div className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-md bg-white/10"><Metric compact label="Latest" value={current ? `${current.value} ${unit}` : "--"} /><Metric compact label={`Average weekly change · ${selectedRangeLabel}`} value={weeklyChange === undefined ? "--" : `${weeklyChange > 0 ? "+" : ""}${weeklyChange} ${unit}/week`} /><Metric compact label={goalDistance ? "Target distance" : "Direction"} value={goalDistance || direction} /></div><div className="mt-3 grid grid-cols-4 gap-1"><div className="contents" role="tablist" aria-label="Primary body metrics">{BODY_ANALYTICS_PRIMARY_METRICS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={trend === item.id} onClick={() => setTrend(item.id)} className={`min-h-10 rounded-md px-2 text-xs font-bold ${trend === item.id ? "border border-aqua/50 bg-[#18181c] text-zinc-100 shadow-[inset_0_-2px_0_#60a5fa]" : "border border-transparent bg-[#18181c]/70 text-zinc-400"}`}>{item.label}</button>)}</div><details open={moreMetricsOpen} onToggle={(event) => setMoreMetricsOpen(event.currentTarget.open)} className="relative"><summary aria-expanded={moreMetricsOpen} className={`flex min-h-10 cursor-pointer list-none items-center justify-center rounded-md px-2 text-center text-xs font-bold [&::-webkit-details-marker]:hidden ${selectedSecondary ? "bg-aqua/15 text-aqua" : "bg-white/[0.06] text-white/65"}`}>More metrics{selectedSecondary ? <span className="hidden sm:inline"> · {selectedSecondary.label}</span> : null}</summary><div className="absolute right-0 z-20 mt-2 grid w-56 gap-1 rounded-lg border border-white/10 bg-night p-2 shadow-xl sm:w-64">{BODY_ANALYTICS_SECONDARY_METRICS.map((item) => <button key={item.id} type="button" onClick={() => { setTrend(item.id); setMoreMetricsOpen(false); }} className={`min-h-10 rounded-md px-3 text-left text-sm font-semibold ${trend === item.id ? "bg-[#18181c] text-aqua" : "text-white/75 hover:bg-white/[0.06]"}`}>{item.label}</button>)}</div></details></div><div className="mt-2 flex gap-1 overflow-x-auto" role="group" aria-label="Body analytics range">{BODY_ANALYTICS_RANGES.map((item) => <button key={item.id} type="button" onClick={() => setRange(item.id)} className={`min-h-8 shrink-0 rounded-md px-2.5 text-xs font-semibold ${range === item.id ? "text-aqua" : "text-white/45"}`}>{item.label}</button>)}</div><div className="mt-2 rounded-md bg-night/35 p-1 sm:p-2"><BodyAnalyticsChart points={points} label={bodyMetricLabel(trend)} unit={unit} baselineDate={baseline?.date} goalValue={goalValue} /></div><p className="mt-3 text-sm leading-6 text-white/70">{interpretation}</p></section><div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)]"><button type="button" onClick={onOpenBody} className="tcc-btn tcc-btn-secondary tcc-focus min-h-11 w-full justify-between px-4 text-left sm:w-auto"><span>Manage in Body</span><span aria-hidden="true">→</span></button><button type="button" aria-expanded={measurementContextOpen} aria-controls="progress-measurement-context" onClick={() => setMeasurementContextOpen((open) => !open)} className="tcc-focus flex min-h-11 w-full items-center justify-between rounded-md border border-white/10 bg-white/[0.035] px-4 text-left"><span><span className="block font-bold">Measurement context</span><span className="mt-0.5 block text-xs text-white/50">Baseline, sources and recent check-ins</span></span><span aria-hidden="true" className="text-aqua">{measurementContextOpen ? "−" : "+"}</span></button></div>{measurementContextOpen ? <section id="progress-measurement-context" className="rounded-md border border-white/10 bg-white/[0.035] p-4"><div className="flex items-center justify-between gap-3"><div><h3 className="font-bold">Recent check-ins</h3><p className="mt-1 text-xs text-white/50">Canonical measurements, newest first.</p></div></div><div className="mt-3 grid gap-2 text-sm text-white/60 sm:grid-cols-2"><p>{baseline ? `Baseline: ${formatDate(baseline.date)} · ${baseline.value} ${unit}` : "Baseline: Not available"}</p><p>Latest source: {current?.source || "No valid measurement"} · {current ? formatDate(current.date) : "Awaiting data"}</p>{selectedCurrent && selectedCurrent.date !== current?.date ? <p>Selected range ends: {formatDate(selectedCurrent.date)}</p> : null}{trend === "weight" && loadedCoverage ? <p>{loadedCoverage.count && loadedCoverage.firstDate && loadedCoverage.lastDate ? `Google Health observations shown: ${formatDate(loadedCoverage.firstDate)} to ${formatDate(loadedCoverage.lastDate)}${loadedCoverage.allStored ? "; all previously stored observations are included." : "."}` : "No Google Health weight observations are stored for this range."}</p> : null}</div>{records.length ? <div className="mt-3 grid gap-2 sm:grid-cols-2">{[...records].reverse().slice(0, 6).map((record) => <details key={record.id} className="rounded-lg bg-night/45 px-3 py-2.5 text-sm"><summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-semibold [&::-webkit-details-marker]:hidden"><span>{formatDate(record.date)}</span><span className="text-right text-xs font-normal text-white/60">{displayBodyValue(record.bodyWeightKg, "weight", state)} {preferences.weightUnit} · {displayBodyValue(record.waistCm, "waist", state)} {preferences.measurementUnit}</span></summary><div className="mt-3 grid grid-cols-2 gap-2 text-xs text-white/60"><span>Body fat: {record.bodyFatPct === undefined ? "--" : `${record.bodyFatPct}%`}</span><span>Photos: {Object.keys(record.visualPhotos || {}).length}</span>{record.notes ? <span className="col-span-2">Notes recorded</span> : null}</div></details>)}</div> : <p className="mt-3 text-sm text-white/60">No body check-ins yet.</p>}</section> : null}<VisualProgressPanel state={state} mode="analysis" onSetBaseline={onSetVisualBaseline} onAddPhotoCheckIn={() => onOpenBody?.()} onOpenBody={onOpenBody} onConfigureProvider={onConfigureProvider} /></div>;
}

function TrainingActivityDisclosure({ state, today }: { state: AppState; today: string }) {
  const currentMonday = startOfLocalWeek(today);
  const startDate = addLocalDays(currentMonday, -77);
  const endDate = addLocalDays(currentMonday, 6);
  const days = useMemo(() => trainingActivityCalendar({ sessions: state.sessions, programmes: state.programmes, startDate, endDate, today }), [state.sessions, state.programmes, startDate, endDate, today]);
  const dayByDate = useMemo(() => new Map(days.map((day) => [day.date, day])), [days]);
  const weekStarts = useMemo(() => Array.from({ length: 12 }, (_, index) => addLocalDays(startDate, index * 7)), [startDate]);
  const [selectedDate, setSelectedDate] = useState(today);
  const selected = dayByDate.get(selectedDate) || dayByDate.get(today) || days.at(-1);
  const moveSelection = (date: string, amount: number) => {
    const next = addLocalDays(date, amount);
    if (next >= startDate && next <= endDate && next <= today) setSelectedDate(next);
  };
  const handleCellKeyDown = (event: KeyboardEvent<HTMLButtonElement>, date: string) => {
    const amount = event.key === "ArrowLeft" ? -7 : event.key === "ArrowRight" ? 7 : event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    if (!amount) return;
    event.preventDefault();
    moveSelection(date, amount);
  };
  const cell = (day: TrainingActivityDay) => {
    const selectedCell = selected?.date === day.date;
    const todayCell = day.date === today;
    const context = day.future ? "future date; no recorded activity yet" : day.active ? `${day.records.length} recorded workout${day.records.length === 1 ? "" : "s"}` : "no recorded activity";
    const className = `flex aspect-square min-w-0 items-center justify-center rounded-[3px] text-[10px] font-bold transition-colors ${day.future ? "bg-white/[0.025] text-white/20" : day.active ? "bg-aqua/80 text-night" : "bg-white/[0.08] text-white/35"} ${todayCell ? "border border-aqua" : ""} ${selectedCell ? "ring-2 ring-aqua ring-offset-1 ring-offset-[#111114]" : ""}`;
    if (day.future) return <span key={day.date} title={`${formatDate(day.date)} · ${context}`} className={className}> </span>;
    return <button key={day.date} type="button" className={className} title={`${formatDate(day.date)} · ${context}`} aria-label={`${formatDate(day.date)}, ${context}`} aria-current={todayCell ? "date" : undefined} aria-pressed={selectedCell} tabIndex={selectedCell ? 0 : -1} onClick={() => setSelectedDate(day.date)} onPointerEnter={() => setSelectedDate(day.date)} onFocus={() => setSelectedDate(day.date)} onKeyDown={(event) => handleCellKeyDown(event, day.date)}>{day.active ? "•" : ""}</button>;
  };
  return <details className="rounded-md bg-night/30 px-3 py-2.5" data-testid="training-activity-disclosure"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold text-aqua [&::-webkit-details-marker]:hidden"><span>Training activity</span><span className="text-xs font-normal text-white/45">Last 12 weeks · {trainingActivityDayCount(days)} active days</span></summary><div className="mt-3" role="group" aria-label="Training activity calendar"><div className="grid grid-cols-[auto_repeat(12,minmax(0,1fr))] items-center gap-1 text-[10px] text-white/35"><span aria-hidden="true" />{weekStarts.map((weekStart, index) => { const month = new Intl.DateTimeFormat("en-GB", { month: "short" }).format(new Date(`${weekStart}T12:00:00`)); const previousMonth = index ? new Intl.DateTimeFormat("en-GB", { month: "short" }).format(new Date(`${weekStarts[index - 1]}T12:00:00`)) : null; return <span key={weekStart} className="text-center">{index === 0 || month !== previousMonth ? month : ""}</span>; })}{(["M", "T", "W", "T", "F", "S", "S"] as const).map((label, row) => <Fragment key={`${label}-${row}`}><span className="pr-1 text-right font-bold">{label}</span>{weekStarts.map((weekStart) => <Fragment key={`${weekStart}-${row}`}>{cell(dayByDate.get(addLocalDays(weekStart, row))!)}</Fragment>)}</Fragment>)}</div>{selected ? <div className="mt-3 rounded-md bg-white/[0.04] px-3 py-2 text-sm" aria-live="polite"><p className="font-semibold">{formatDate(selected.date)}</p>{selected.future ? <p className="mt-1 text-xs text-white/55">Future date; no recorded activity yet.</p> : selected.active ? <ul className="mt-1 space-y-1 text-xs text-white/65">{selected.records.map((record) => <li key={record.sessionId}>{record.title || "Recorded workout"} · {record.status === "completed" ? "Completed" : "Attempt recorded"}</li>)}</ul> : <p className="mt-1 text-xs text-white/55">No TCC workout activity recorded.</p>}</div> : null}</div></details>;
}

function ConsistencyDetail({ state, today, onOpenProgrammes }: { state: AppState; today: string; onOpenProgrammes?: () => void }) {
  const overview = programmeConsistencyOverview(state, parseLocalDate(today));
  if (!overview.hasActiveProgramme) return <section className="rounded-lg border border-white/10 bg-white/[0.06] p-5"><h3 className="font-bold">No active programme</h3><p className="mt-2 text-sm text-white/60">Choose an active programme to see workout consistency.</p>{onOpenProgrammes ? <button type="button" onClick={onOpenProgrammes} className="mt-4 h-10 rounded-md border border-aqua/35 px-3 text-sm font-bold text-aqua">Open Programmes</button> : null}<div className="mt-4"><TrainingActivityDisclosure state={state} today={today} /></div></section>;
  return <section className="rounded-md border border-white/10 bg-white/[0.045]"><div className="border-b border-white/10 px-3 py-2.5 sm:px-4"><h3 className="font-bold">Programme Consistency</h3><p className="mt-0.5 text-xs text-white/55">Required workout completion. Optional work stays separate and future sessions are not missed.</p></div>{!overview.hasStarted ? <p className="px-4 py-5 text-sm text-white/60">This programme starts {overview.programmeStartDate ? formatDate(overview.programmeStartDate) : "soon"}. Consistency begins then.</p> : <div className="divide-y divide-white/10">{overview.weeks.map((week) => <div key={week.start} className="grid grid-cols-[1fr_auto] gap-3 px-3 py-2.5 text-sm sm:px-4"><div><p className="font-semibold">{formatDate(week.start)} - {formatDate(week.end)}</p><p className="mt-0.5 text-xs text-white/60">{week.completedRequired} / {week.scheduledRequired} required{week.optionalCompleted ? ` · ${week.optionalCompleted} optional completed` : ""}</p></div><span className={`self-start rounded-md px-2 py-1 text-xs font-bold ${week.status === "Complete" ? "bg-aqua/15 text-aqua" : week.status === "Missed" ? "bg-ember/15 text-ember" : week.status === "Partial" ? "bg-ember/10 text-ember" : "bg-white/[0.08] text-zinc-300"}`}>{week.status}{week.percentage === undefined ? "" : ` · ${week.percentage}%`}</span></div>)}</div>}<div className="border-t border-white/10 p-3"><TrainingActivityDisclosure state={state} today={today} /></div></section>;
}

export function StrengthProgressDashboard({ state, setState, today, onOpenProgrammes, onOpenSettings, onOpenBody, onSetVisualBaseline }: { state: AppState; setState: Dispatch<SetStateAction<AppState>>; today: string; onOpenProgrammes?: () => void; onOpenSettings: () => void; onOpenBody?: () => void; onSetVisualBaseline: (checkInId: string | null) => void }) {
  const [view, setView] = useState<ProgressView>("overview");
  const templates = state.programmes.flatMap((programme) => programme.templates);
  useEffect(() => { const saved = window.localStorage.getItem(progressViewStorageKey); if (saved === "overview" || saved === "strength" || saved === "body" || saved === "consistency") setView(saved); }, []);
  useEffect(() => { window.localStorage.setItem(progressViewStorageKey, view); }, [view]);
  return <section className="tcc-dashboard-width space-y-3 pt-4 pb-40"><TccPageHeader title="Progress" description="See whether your training, body measurements and consistency are moving in the right direction." /><div className="tcc-tabs grid-cols-4" role="tablist" aria-label="Progress sections">{(["overview", "strength", "body", "consistency"] as ProgressView[]).map((item) => <button key={item} type="button" role="tab" aria-selected={view === item} onClick={() => setView(item)} className="tcc-tab tcc-focus min-w-0 px-1 text-xs capitalize sm:text-sm">{item}</button>)}</div>{view === "overview" ? <div className="mx-auto grid w-full max-w-5xl gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(18rem,0.85fr)] lg:items-start"><ProgressOverviewCards state={state} templates={templates} today={today} onOpen={setView} /><AICoachProgressPanel state={state} setState={setState} onOpenSettings={onOpenSettings} /></div> : view === "strength" ? <StrengthDetail state={state} templates={templates} today={today} /> : view === "body" ? <BodyDetail state={state} onOpenBody={onOpenBody} onSetVisualBaseline={onSetVisualBaseline} onConfigureProvider={onOpenSettings} /> : <ConsistencyDetail state={state} today={today} onOpenProgrammes={onOpenProgrammes} />}</section>;
}
