"use client";

import { ArrowUp, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { effectiveUnitPreferences } from "@/lib/unit-preferences";
import { bodyCheckIns } from "@/lib/body-checkins";
import { visualPhotoViews } from "@/lib/visual-progress";
import { AppState, BodyMeasurement, ProgressPhotoView } from "@/lib/types";

const poundsPerKilogram = 2.2046226218;
const inchesPerCentimetre = 1 / 2.54;
const initialPreviousCount = 5;

function validPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validMeasurement(value: unknown): value is BodyMeasurement {
  if (!value || typeof value !== "object") return false;
  const measurement = value as Partial<BodyMeasurement>;
  return validDate(measurement.date) && validPositiveNumber(measurement.bodyWeightKg) && validPositiveNumber(measurement.waistCm);
}

function display(value: number, multiplier: number, unit: string) {
  return `${Number((value * multiplier).toFixed(1))} ${unit}`;
}

function displayDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${value}T12:00:00`));
}

type DisplayUnits = { weightMultiplier: number; measurementMultiplier: number; weightUnit: string; measurementUnit: string };

function measurementDetails(measurement: BodyMeasurement, units: DisplayUnits): [string, string][] {
  return [
    ["Body fat", validPositiveNumber(measurement.bodyFatPct) ? `${measurement.bodyFatPct}%` : ""],
    ["Neck", validPositiveNumber(measurement.neckCm) ? display(measurement.neckCm, units.measurementMultiplier, units.measurementUnit) : ""],
    ["Chest", validPositiveNumber(measurement.chestCm) ? display(measurement.chestCm, units.measurementMultiplier, units.measurementUnit) : ""],
    ["Hip", validPositiveNumber(measurement.hipCm) ? display(measurement.hipCm, units.measurementMultiplier, units.measurementUnit) : ""],
    ["Left arm", validPositiveNumber(measurement.leftUpperArmCm) ? display(measurement.leftUpperArmCm, units.measurementMultiplier, units.measurementUnit) : ""],
    ["Right arm", validPositiveNumber(measurement.rightUpperArmCm) ? display(measurement.rightUpperArmCm, units.measurementMultiplier, units.measurementUnit) : ""],
    ["Left thigh", validPositiveNumber(measurement.leftThighCm) ? display(measurement.leftThighCm, units.measurementMultiplier, units.measurementUnit) : ""],
    ["Right thigh", validPositiveNumber(measurement.rightThighCm) ? display(measurement.rightThighCm, units.measurementMultiplier, units.measurementUnit) : ""]
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
}

function photoMetadataDetails(measurement: BodyMeasurement): [ProgressPhotoView, string][] {
  const legacy: [ProgressPhotoView, string][] = (["front", "side", "back"] as ProgressPhotoView[]).flatMap((view) => {
    const metadata = measurement.photoMetadata?.[view];
    if (!metadata) return [];
    const consistency = [metadata.userMarkedComparability, metadata.lightingConsistency, metadata.postureConsistency].filter(Boolean).join(" · ");
    return [[view, consistency || "Recorded"] as [ProgressPhotoView, string]];
  });
  const visual = visualPhotoViews(measurement).map((view) => [view, "Private photo"] as [ProgressPhotoView, string]);
  return [...legacy, ...visual.filter(([view]) => !legacy.some(([legacyView]) => legacyView === view))];
}

function MeasurementDetails({ measurement, units }: { measurement: BodyMeasurement; units: DisplayUnits }) {
  const optional = measurementDetails(measurement, units);
  const photoMetadata = photoMetadataDetails(measurement);
  return <>
    <div className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
      <Detail label="Body weight" value={display(measurement.bodyWeightKg, units.weightMultiplier, units.weightUnit)} />
      <Detail label="Waist" value={display(measurement.waistCm, units.measurementMultiplier, units.measurementUnit)} />
      {optional.map(([label, value]) => <Detail key={label} label={label} value={value} />)}
    </div>
    {typeof measurement.notes === "string" && measurement.notes.trim() ? <p className="mt-3 border-t border-white/10 pt-3 text-sm text-white/65">{measurement.notes}</p> : null}
    {photoMetadata.length ? <div className="mt-3 border-t border-white/10 pt-3"><p className="text-xs font-bold uppercase tracking-[0.12em] text-white/50">Photo metadata</p><div className="mt-2 grid gap-2 text-sm sm:grid-cols-3">{photoMetadata.map(([view, value]) => <Detail key={view} label={view} value={value} />)}</div></div> : null}
  </>;
}

function CompactMeasurementSummary({ measurement, units }: { measurement: BodyMeasurement; units: DisplayUnits }) {
  const photoViews = visualPhotoViews(measurement);
  return <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 pr-2 text-left"><span className="font-bold text-white">{displayDate(measurement.date)}</span><span className="text-xs text-white/60">{display(measurement.bodyWeightKg, units.weightMultiplier, units.weightUnit)}</span><span className="text-xs text-white/60">Waist {display(measurement.waistCm, units.measurementMultiplier, units.measurementUnit)}</span>{validPositiveNumber(measurement.bodyFatPct) ? <span className="text-xs text-white/60">{measurement.bodyFatPct}% body fat</span> : null}{photoViews.length ? <span className="text-xs text-aqua">{photoViews.length} photo{photoViews.length === 1 ? "" : "s"}</span> : null}</span>;
}

export function MeasurementHistory({ state, onAddMeasurement, onOpenMeasurement, showAddAction = true }: { state: AppState; onAddMeasurement: () => void; onOpenMeasurement?: (measurement: BodyMeasurement) => void; showAddAction?: boolean }) {
  const preferences = effectiveUnitPreferences(state);
  const units: DisplayUnits = {
    weightMultiplier: preferences.weightUnit === "lb" ? poundsPerKilogram : 1,
    measurementMultiplier: preferences.measurementUnit === "in" ? inchesPerCentimetre : 1,
    weightUnit: preferences.weightUnit === "lb" ? "lb" : "kg",
    measurementUnit: preferences.measurementUnit === "in" ? "in" : "cm"
  };
  const measurements = bodyCheckIns(state).filter(validMeasurement).sort((left, right) => right.date.localeCompare(left.date));
  const latest = measurements[0];
  const previousMeasurements = measurements.slice(1);
  const [visiblePreviousCount, setVisiblePreviousCount] = useState(initialPreviousCount);
  const [openPreviousId, setOpenPreviousId] = useState<string>();
  const [latestVisible, setLatestVisible] = useState(true);
  const latestRef = useRef<HTMLDivElement>(null);
  const hasLongHistory = previousMeasurements.length > initialPreviousCount;
  const visiblePrevious = previousMeasurements.slice(0, visiblePreviousCount);

  useEffect(() => {
    setVisiblePreviousCount(initialPreviousCount);
    setOpenPreviousId((current) => previousMeasurements.some((measurement) => measurement.id === current) ? current : undefined);
  }, [measurements.length]);

  useEffect(() => {
    const element = latestRef.current;
    if (!element || !hasLongHistory || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setLatestVisible(entry.isIntersecting), { threshold: 0.35 });
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasLongHistory]);

  function backToLatest() {
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    latestRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  }

  return (
    <section className="tcc-card" aria-labelledby="measurement-history-heading">
      <h3 id="measurement-history-heading" className="font-bold">Measurement History</h3>
      {!latest ? (
        <div className="mt-3">
          <p className="text-sm text-white/60">No body measurements recorded.</p>
          {showAddAction && <button type="button" onClick={onAddMeasurement} className="tcc-btn tcc-btn-primary tcc-focus mt-4">Add Check-in</button>}
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          <section ref={latestRef} aria-labelledby="latest-measurement-heading" className="scroll-mt-24">
            <div className="mb-2 flex items-center justify-between gap-3"><h4 id="latest-measurement-heading" className="text-sm font-bold text-aqua">Latest Measurement</h4><span className="tcc-badge tcc-badge-latest">Latest</span></div>
            <article className="tcc-inset border border-aqua/25">
              <p className="font-bold">{displayDate(latest.date)}</p>
              <MeasurementDetails measurement={latest} units={units} />
              {onOpenMeasurement ? <button type="button" onClick={() => onOpenMeasurement(latest)} className="tcc-btn tcc-btn-outline tcc-focus mt-4">Edit Check-in</button> : null}
            </article>
          </section>

          {previousMeasurements.length ? <section aria-labelledby="previous-measurements-heading"><h4 id="previous-measurements-heading" className="mb-2 text-sm font-bold text-white/75">Previous Measurements</h4><div className="space-y-2">{visiblePrevious.map((measurement) => <details key={measurement.id} open={openPreviousId === measurement.id} onToggle={(event) => setOpenPreviousId(event.currentTarget.open ? measurement.id : undefined)} className="tcc-row group border border-white/10"><summary aria-expanded={openPreviousId === measurement.id} className="tcc-focus flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden"><CompactMeasurementSummary measurement={measurement} units={units} /><ChevronDown size={17} aria-hidden="true" className="shrink-0 text-aqua transition-transform motion-reduce:transition-none group-open:rotate-180" /></summary><div className="border-t border-white/10 px-3 pb-3"><MeasurementDetails measurement={measurement} units={units} />{onOpenMeasurement ? <button type="button" onClick={() => onOpenMeasurement(measurement)} className="tcc-btn tcc-btn-outline tcc-focus mt-4">Edit Check-in</button> : null}</div></details>)}</div>{hasLongHistory ? <button type="button" onClick={() => setVisiblePreviousCount((count) => count >= previousMeasurements.length ? initialPreviousCount : Math.min(previousMeasurements.length, count + initialPreviousCount))} className="tcc-btn tcc-btn-outline tcc-focus mt-3">{visiblePreviousCount >= previousMeasurements.length ? "Show fewer" : "Show older measurements"}</button> : null}</section> : null}
        </div>
      )}
      {hasLongHistory && !latestVisible ? <button type="button" onClick={backToLatest} className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 inline-flex h-10 items-center gap-2 rounded-full border border-aqua/35 bg-night/95 px-3 text-sm font-bold text-aqua shadow-lg backdrop-blur focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua" aria-label="Back to latest measurement"><ArrowUp size={16} aria-hidden="true" />Back to latest</button> : null}
    </section>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs capitalize text-white/55">{label}</p><p className="font-semibold">{value}</p></div>;
}
