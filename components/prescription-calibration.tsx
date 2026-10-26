"use client";
import { useState } from "react";
import { exerciseLoadLabel } from "@/lib/exercise-prescription";
import type { Exercise } from "@/lib/types";
export function PrescriptionCalibration({ exercise, onSave }: { exercise: Exercise; onSave: (value: number) => boolean }) {
  const [error, setError] = useState("");
  const [value, setValue] = useState("");
  return <div className="mt-3 space-y-2 rounded-md border border-aqua/30 p-3">
    {exercise.referenceWeightKg !== undefined ? <p className="text-sm text-white/80">Reported reference: {exerciseLoadLabel({ ...exercise, calibrationRequired: false }, exercise.referenceWeightKg)}. This is not a calibrated target.</p> : null}
    <label className="block text-sm font-bold">Calibrated target kg{exercise.loadMetadata?.displayedLoad === "per-dumbbell" ? " per dumbbell" : ""}<input value={value} inputMode="decimal" onChange={(event) => setValue(event.target.value)} className="tcc-focus mt-1 h-11 w-full rounded-md border border-white/25 bg-night px-3 font-normal" /></label>
    <button type="button" disabled={!value.trim() || !Number.isFinite(Number(value)) || Number(value) <= 0} onClick={() => setError(onSave(Number(value)) ? "" : "This target could not be set. Review equipment limits or existing results.")} className="tcc-focus min-h-11 rounded-md bg-aqua px-4 font-bold text-night transition-none disabled:opacity-45">Set initial target</button>
    {error ? <p role="alert" className="text-sm text-ember">{error}</p> : null}
    <p className="text-xs text-white/75">Enter an appropriate available working load. This saves the initial prescription without recording a workout. Equipment limits still apply.</p>
  </div>;
}
