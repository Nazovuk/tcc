"use client";

import { useState } from "react";
import { effectiveUnitPreferences } from "@/lib/unit-preferences";
import { AppState, InitialAssessment } from "@/lib/types";
import { createClientId } from "@/lib/client-id";

const kilogramsPerPound = 0.45359237;
const centimetresPerInch = 2.54;

type AssessmentDraft = Record<"measurementDate" | "bodyWeight" | "waist" | "chest" | "hip" | "leftUpperArm" | "rightUpperArm" | "leftThigh" | "rightThigh" | "bodyFat", string>;

function displayValue(value: number | undefined, multiplier: number) {
  return value === undefined ? "" : String(value * multiplier);
}

function draftFromAssessment(assessment: InitialAssessment | undefined, weightMultiplier: number, measurementMultiplier: number): AssessmentDraft {
  return {
    measurementDate: assessment?.measurementDate || (assessment?.measurementDateNeedsConfirmation ? "" : assessment?.createdAt?.slice(0, 10) || ""),
    bodyWeight: displayValue(assessment?.bodyWeightKg, weightMultiplier),
    waist: displayValue(assessment?.waistCm, measurementMultiplier),
    chest: displayValue(assessment?.chestCm, measurementMultiplier),
    hip: displayValue(assessment?.hipCm, measurementMultiplier),
    leftUpperArm: displayValue(assessment?.leftUpperArmCm, measurementMultiplier),
    rightUpperArm: displayValue(assessment?.rightUpperArmCm, measurementMultiplier),
    leftThigh: displayValue(assessment?.leftThighCm, measurementMultiplier),
    rightThigh: displayValue(assessment?.rightThighCm, measurementMultiplier),
    bodyFat: displayValue(assessment?.bodyFatPct, 1),
  };
}

export function InitialAssessmentEditor({
  state,
  onSave,
}: {
  state: AppState;
  onSave: (assessment: InitialAssessment) => void;
}) {
  const preferences = effectiveUnitPreferences(state);
  const weightMultiplier = preferences.weightUnit === "lb" ? 1 / kilogramsPerPound : 1;
  const measurementMultiplier = preferences.measurementUnit === "in" ? 1 / centimetresPerInch : 1;
  const weightLabel = preferences.weightUnit === "lb" ? "lb" : "kg";
  const measurementLabel = preferences.measurementUnit === "in" ? "in" : "cm";
  const [draft, setDraft] = useState(() => draftFromAssessment(state.initialAssessment, weightMultiplier, measurementMultiplier));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function update(field: keyof AssessmentDraft, value: string) {
    setDraft({ ...draft, [field]: value });
    setError("");
  }

  function parseRequired(field: "bodyWeight" | "waist", label: string) {
    const value = Number(draft[field]);
    if (!draft[field] || !Number.isFinite(value) || value <= 0) {
      throw new Error(`${label} must be greater than zero.`);
    }
    return value;
  }

  function parseOptional(field: Exclude<keyof AssessmentDraft, "bodyWeight" | "waist" | "bodyFat">, label: string) {
    if (!draft[field]) return undefined;
    const value = Number(draft[field]);
    if (!Number.isFinite(value) || value <= 0) throw new Error(`${label} must be greater than zero.`);
    return value;
  }

  function save() {
    try {
      const weight = parseRequired("bodyWeight", "Body weight");
      const waist = parseRequired("waist", "Waist circumference");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.measurementDate) || !Number.isFinite(Date.parse(`${draft.measurementDate}T12:00:00Z`))) {
        throw new Error("Choose the date these starting measurements were taken.");
      }
      const chest = parseOptional("chest", "Chest circumference");
      const hip = parseOptional("hip", "Hip circumference");
      const leftUpperArm = parseOptional("leftUpperArm", "Left upper arm");
      const rightUpperArm = parseOptional("rightUpperArm", "Right upper arm");
      const leftThigh = parseOptional("leftThigh", "Left thigh");
      const rightThigh = parseOptional("rightThigh", "Right thigh");
      const bodyFat = draft.bodyFat ? Number(draft.bodyFat) : undefined;
      if (bodyFat !== undefined && (!Number.isFinite(bodyFat) || bodyFat < 1 || bodyFat > 75)) {
        throw new Error("Body fat percentage must be between 1 and 75%.");
      }

      const now = new Date().toISOString();
      onSave({
        id: state.initialAssessment?.id || createClientId(),
        bodyWeightKg: weight / weightMultiplier,
        waistCm: waist / measurementMultiplier,
        chestCm: chest === undefined ? undefined : chest / measurementMultiplier,
        hipCm: hip === undefined ? undefined : hip / measurementMultiplier,
        leftUpperArmCm: leftUpperArm === undefined ? undefined : leftUpperArm / measurementMultiplier,
        rightUpperArmCm: rightUpperArm === undefined ? undefined : rightUpperArm / measurementMultiplier,
        leftThighCm: leftThigh === undefined ? undefined : leftThigh / measurementMultiplier,
        rightThighCm: rightThigh === undefined ? undefined : rightThigh / measurementMultiplier,
        bodyFatPct: bodyFat,
        measurementDate: draft.measurementDate,
        measurementDateNeedsConfirmation: false,
        assessmentCompletedAt: now,
        createdAt: state.initialAssessment?.createdAt || now,
        updatedAt: now,
      });
      setNotice("Initial assessment saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Enter valid assessment values.");
    }
  }

  function cancel() {
    setDraft(draftFromAssessment(state.initialAssessment, weightMultiplier, measurementMultiplier));
    setError("");
    setNotice("");
  }

  return (
    <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
      <h3 className="font-bold">Initial Assessment</h3>
      <p className="mt-1 text-sm text-white/60">Save your baseline measurements for future reference.</p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div className="col-span-2"><Field label="Measurement date" value={draft.measurementDate} onChange={(value) => update("measurementDate", value)} required type="date" /><p className="mt-1 text-xs text-white/50">Use the date these starting measurements were taken, not the date you are entering them.</p></div>
        <Field label={`Body Weight (${weightLabel})`} value={draft.bodyWeight} onChange={(value) => update("bodyWeight", value)} required />
        <Field label={`Waist Circumference (${measurementLabel})`} value={draft.waist} onChange={(value) => update("waist", value)} required />
        <Field label={`Chest Circumference (${measurementLabel})`} value={draft.chest} onChange={(value) => update("chest", value)} />
        <Field label={`Hip Circumference (${measurementLabel})`} value={draft.hip} onChange={(value) => update("hip", value)} />
        <Field label={`Left Upper Arm (${measurementLabel})`} value={draft.leftUpperArm} onChange={(value) => update("leftUpperArm", value)} />
        <Field label={`Right Upper Arm (${measurementLabel})`} value={draft.rightUpperArm} onChange={(value) => update("rightUpperArm", value)} />
        <Field label={`Left Thigh (${measurementLabel})`} value={draft.leftThigh} onChange={(value) => update("leftThigh", value)} />
        <Field label={`Right Thigh (${measurementLabel})`} value={draft.rightThigh} onChange={(value) => update("rightThigh", value)} />
        <Field label="Body Fat Percentage (%)" value={draft.bodyFat} onChange={(value) => update("bodyFat", value)} />
      </div>
      {error && <p className="mt-3 text-sm text-ember">{error}</p>}
      {notice && <p className="mt-3 text-sm text-moss">{notice}</p>}
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={save} className="h-11 rounded-md bg-chalk px-4 font-semibold text-night">Save</button>
        <button type="button" onClick={cancel} className="h-11 rounded-md bg-white/10 px-4 font-bold">Cancel</button>
      </div>
    </section>
  );
}

function Field({ label, value, onChange, required = false, type = "number" }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; type?: "number" | "date" }) {
  return <label>{label}{required && <span className="text-ember"> *</span>}<input type={type} min={type === "number" ? "0" : undefined} value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 h-11 w-full rounded-md bg-night px-3" /></label>;
}
