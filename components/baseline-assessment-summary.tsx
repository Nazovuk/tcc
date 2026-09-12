"use client";

import { effectiveUnitPreferences } from "@/lib/unit-preferences";
import { AppState } from "@/lib/types";
import { hasEstablishedTrainingHistory } from "@/lib/initial-assessment";
import { initialAssessmentNeedsDateConfirmation } from "@/lib/body-weight";

const poundsPerKilogram = 2.2046226218;
const inchesPerCentimetre = 1 / 2.54;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function formattedValue(value: unknown, multiplier: number, unit: string) {
  return isFiniteNumber(value) ? `${Number((value * multiplier).toFixed(1))} ${unit}` : undefined;
}

function formattedDate(value: unknown) {
  if (typeof value !== "string" || !Number.isFinite(new Date(value).getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}

export function BaselineAssessmentSummary({ state, onOpenEditor }: { state: AppState; onOpenEditor: () => void }) {
  const assessment = state.initialAssessment;
  const preferences = effectiveUnitPreferences(state);
  const weightMultiplier = preferences.weightUnit === "lb" ? poundsPerKilogram : 1;
  const measurementMultiplier = preferences.measurementUnit === "in" ? inchesPerCentimetre : 1;
  const weightUnit = preferences.weightUnit === "lb" ? "lb" : "kg";
  const measurementUnit = preferences.measurementUnit === "in" ? "in" : "cm";

  if (!assessment || typeof assessment !== "object") {
    if (hasEstablishedTrainingHistory(state)) {
      return <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4"><h3 className="font-bold">Baseline Assessment</h3><p className="mt-2 text-sm text-white/60">Optional historical starting values can be added without changing your current check-ins.</p><button type="button" onClick={onOpenEditor} className="mt-3 h-10 rounded-md bg-white/[0.08] px-4 text-sm font-bold text-aqua">Add historical starting assessment</button></section>;
    }
    return (
      <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
        <h3 className="font-bold">Baseline Assessment</h3>
        <p className="mt-2 text-sm text-white/60">No baseline assessment recorded.</p>
        <button type="button" onClick={onOpenEditor} className="mt-4 h-10 rounded-md bg-aqua px-4 text-sm font-bold text-night">Add Baseline</button>
      </section>
    );
  }

  const measurements = [
    ["Body weight", formattedValue(assessment.bodyWeightKg, weightMultiplier, weightUnit)],
    ["Waist circumference", formattedValue(assessment.waistCm, measurementMultiplier, measurementUnit)],
    ["Body fat percentage", isFiniteNumber(assessment.bodyFatPct) ? `${assessment.bodyFatPct}%` : undefined],
    ["Chest circumference", formattedValue(assessment.chestCm, measurementMultiplier, measurementUnit)],
    ["Hip circumference", formattedValue(assessment.hipCm, measurementMultiplier, measurementUnit)],
    ["Left upper arm", formattedValue(assessment.leftUpperArmCm, measurementMultiplier, measurementUnit)],
    ["Right upper arm", formattedValue(assessment.rightUpperArmCm, measurementMultiplier, measurementUnit)],
    ["Left thigh", formattedValue(assessment.leftThighCm, measurementMultiplier, measurementUnit)],
    ["Right thigh", formattedValue(assessment.rightThighCm, measurementMultiplier, measurementUnit)],
  ].filter((entry): entry is [string, string] => entry[1] !== undefined);

  return (
    <section className="border-y border-white/10 py-4 md:border md:bg-white/[0.035] md:p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold">Baseline Assessment</h3>
          <p className="mt-1 text-sm text-white/60">Measurement date: {formattedDate(assessment.measurementDate || assessment.createdAt)}</p>
        </div>
        <button type="button" onClick={onOpenEditor} className="h-9 shrink-0 rounded-md bg-white/[0.08] px-3 text-xs font-bold text-aqua">Edit Baseline</button>
      </div>
      {initialAssessmentNeedsDateConfirmation(state) ? <p className="mt-3 rounded-md border border-ember/25 bg-ember/10 p-3 text-sm text-white/70">Confirm the date these starting measurements were taken.</p> : null}
      {measurements.length > 0 ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-5 text-sm">
          {measurements.map(([label, value]) => <div key={label} className="border-t border-white/10 py-2.5"><dt className="text-xs text-white/55">{label}</dt><dd className="mt-1 font-bold">{value}</dd></div>)}
        </dl>
      ) : (
        <p className="mt-3 text-sm text-white/60">No valid baseline measurements are available.</p>
      )}
    </section>
  );
}
