"use client";

import { effectiveUnitPreferences } from "@/lib/unit-preferences";
import { bodyCheckIns } from "@/lib/body-checkins";
import { AppState, BodyMeasurement } from "@/lib/types";

const poundsPerKilogram = 2.2046226218;
const inchesPerCentimetre = 1 / 2.54;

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

export function MeasurementHistory({ state, onAddMeasurement, showAddAction = true }: { state: AppState; onAddMeasurement: () => void; showAddAction?: boolean }) {
  const preferences = effectiveUnitPreferences(state);
  const weightMultiplier = preferences.weightUnit === "lb" ? poundsPerKilogram : 1;
  const measurementMultiplier = preferences.measurementUnit === "in" ? inchesPerCentimetre : 1;
  const weightUnit = preferences.weightUnit === "lb" ? "lb" : "kg";
  const measurementUnit = preferences.measurementUnit === "in" ? "in" : "cm";
  const measurements = bodyCheckIns(state)
    .filter(validMeasurement)
    .sort((left, right) => right.date.localeCompare(left.date));

  return (
    <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
      <h3 className="font-bold">Measurement History</h3>
      {measurements.length === 0 ? (
        <div className="mt-3">
          <p className="text-sm text-white/60">No body measurements recorded.</p>
          {showAddAction && <button type="button" onClick={onAddMeasurement} className="mt-4 h-10 rounded-md bg-aqua px-4 text-sm font-bold text-night">Add Measurement</button>}
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {measurements.map((measurement) => {
            const optional = [
              ["Body fat", validPositiveNumber(measurement.bodyFatPct) ? `${measurement.bodyFatPct}%` : undefined],
              ["Neck", validPositiveNumber(measurement.neckCm) ? display(measurement.neckCm, measurementMultiplier, measurementUnit) : undefined],
              ["Chest", validPositiveNumber(measurement.chestCm) ? display(measurement.chestCm, measurementMultiplier, measurementUnit) : undefined],
              ["Hip", validPositiveNumber(measurement.hipCm) ? display(measurement.hipCm, measurementMultiplier, measurementUnit) : undefined],
              ["Left arm", validPositiveNumber(measurement.leftUpperArmCm) ? display(measurement.leftUpperArmCm, measurementMultiplier, measurementUnit) : undefined],
              ["Right arm", validPositiveNumber(measurement.rightUpperArmCm) ? display(measurement.rightUpperArmCm, measurementMultiplier, measurementUnit) : undefined],
              ["Left thigh", validPositiveNumber(measurement.leftThighCm) ? display(measurement.leftThighCm, measurementMultiplier, measurementUnit) : undefined],
              ["Right thigh", validPositiveNumber(measurement.rightThighCm) ? display(measurement.rightThighCm, measurementMultiplier, measurementUnit) : undefined],
            ].filter((entry): entry is [string, string] => entry[1] !== undefined);

            return (
              <article key={measurement.id} className="rounded-md bg-night/55 p-3">
                <p className="font-bold">{displayDate(measurement.date)}</p>
                <div className="mt-2 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                  <Detail label="Body weight" value={display(measurement.bodyWeightKg, weightMultiplier, weightUnit)} />
                  <Detail label="Waist" value={display(measurement.waistCm, measurementMultiplier, measurementUnit)} />
                  {optional.map(([label, value]) => <Detail key={label} label={label} value={value} />)}
                </div>
                {typeof measurement.notes === "string" && measurement.notes.trim() ? <p className="mt-3 border-t border-white/10 pt-3 text-sm text-white/65">{measurement.notes}</p> : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs text-white/55">{label}</p><p className="font-semibold">{value}</p></div>;
}
