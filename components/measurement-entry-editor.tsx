"use client";

import { useEffect, useState } from "react";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { VisualPhotoSlots, type PreparedVisualPhoto } from "@/components/visual-photo-slots";
import { effectiveUnitPreferences } from "@/lib/unit-preferences";
import { createClientId } from "@/lib/client-id";
import { AppState, BodyMeasurement, ProgressPhotoView, VisualCheckInPhoto } from "@/lib/types";

const kilogramsPerPound = 0.45359237;
const centimetresPerInch = 2.54;

type MeasurementDraft = Record<"date" | "bodyWeight" | "waist" | "neck" | "chest" | "hip" | "leftUpperArm" | "rightUpperArm" | "leftThigh" | "rightThigh" | "bodyFat", string>;
type AutomaticWeight = { measuredAt: string; weightKg: number };
type MeasurementEditorProps = { state: AppState; measurement?: BodyMeasurement; onSave: (measurement: BodyMeasurement) => void | Promise<void>; onMeasurementsSaved?: (measurement: BodyMeasurement) => void | Promise<void>; onCancel: () => void; onRequestDelete?: (measurement: BodyMeasurement) => void; onGuidanceDismissedChange?: (dismissed: boolean) => void };

function todayDate() {
  return new Date().toISOString().slice(0, 10);
}

export function MeasurementEntryEditor({ state, measurement, onSave, onMeasurementsSaved, onCancel, onRequestDelete, onGuidanceDismissedChange }: MeasurementEditorProps) {
  const preferences = effectiveUnitPreferences(state);
  const weightMultiplier = preferences.weightUnit === "lb" ? 1 / kilogramsPerPound : 1;
  const measurementMultiplier = preferences.measurementUnit === "in" ? 1 / centimetresPerInch : 1;
  const weightLabel = preferences.weightUnit === "lb" ? "lb" : "kg";
  const measurementLabel = preferences.measurementUnit === "in" ? "in" : "cm";
  const [draft, setDraft] = useState<MeasurementDraft>(() => ({ date: measurement?.date || todayDate(), bodyWeight: measurement ? String(measurement.bodyWeightKg * weightMultiplier) : "", waist: measurement ? String(measurement.waistCm * measurementMultiplier) : "", neck: measurement?.neckCm === undefined ? "" : String(measurement.neckCm * measurementMultiplier), chest: measurement?.chestCm === undefined ? "" : String(measurement.chestCm * measurementMultiplier), hip: measurement?.hipCm === undefined ? "" : String(measurement.hipCm * measurementMultiplier), leftUpperArm: measurement?.leftUpperArmCm === undefined ? "" : String(measurement.leftUpperArmCm * measurementMultiplier), rightUpperArm: measurement?.rightUpperArmCm === undefined ? "" : String(measurement.rightUpperArmCm * measurementMultiplier), leftThigh: measurement?.leftThighCm === undefined ? "" : String(measurement.leftThighCm * measurementMultiplier), rightThigh: measurement?.rightThighCm === undefined ? "" : String(measurement.rightThighCm * measurementMultiplier), bodyFat: measurement?.bodyFatPct === undefined ? "" : String(measurement.bodyFatPct) }));
  const [error, setError] = useState("");
  const [automaticWeight, setAutomaticWeight] = useState<AutomaticWeight | null>(null);
  const [automaticWeightOpen, setAutomaticWeightOpen] = useState(false);
  const [automaticWeightLoading, setAutomaticWeightLoading] = useState(false);
  const [photoDraft, setPhotoDraft] = useState<Partial<Record<ProgressPhotoView, PreparedVisualPhoto>>>({});
  const [savedPhotos, setSavedPhotos] = useState<Partial<Record<ProgressPhotoView, VisualCheckInPhoto>>>(measurement?.visualPhotos || {});
  const [activeCheckInId, setActiveCheckInId] = useState(measurement?.id || "");
  const [removedPhotos, setRemovedPhotos] = useState<ProgressPhotoView[]>([]);
  const [notes, setNotes] = useState(measurement?.notes || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!measurement) return;
    setDraft({ date: measurement.date, bodyWeight: String(measurement.bodyWeightKg * weightMultiplier), waist: String(measurement.waistCm * measurementMultiplier), neck: measurement.neckCm === undefined ? "" : String(measurement.neckCm * measurementMultiplier), chest: measurement.chestCm === undefined ? "" : String(measurement.chestCm * measurementMultiplier), hip: measurement.hipCm === undefined ? "" : String(measurement.hipCm * measurementMultiplier), leftUpperArm: measurement.leftUpperArmCm === undefined ? "" : String(measurement.leftUpperArmCm * measurementMultiplier), rightUpperArm: measurement.rightUpperArmCm === undefined ? "" : String(measurement.rightUpperArmCm * measurementMultiplier), leftThigh: measurement.leftThighCm === undefined ? "" : String(measurement.leftThighCm * measurementMultiplier), rightThigh: measurement.rightThighCm === undefined ? "" : String(measurement.rightThighCm * measurementMultiplier), bodyFat: measurement.bodyFatPct === undefined ? "" : String(measurement.bodyFatPct) });
    setSavedPhotos(measurement.visualPhotos || {});
    setActiveCheckInId(measurement.id);
    setRemovedPhotos([]);
    setNotes(measurement.notes || "");
  }, [measurement?.id]);

  useEffect(() => {
    let active = true;
    setAutomaticWeight(null);
    setAutomaticWeightOpen(false);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return () => { active = false; };
    setAutomaticWeightLoading(true);
    fetch(`/api/google-health/weights?from=${encodeURIComponent(draft.date)}&to=${encodeURIComponent(draft.date)}`, { cache: "no-store" })
      .then(async (response) => response.ok ? await response.json() as { observations?: AutomaticWeight[] } : null)
      .then((payload) => {
        if (!active) return;
        const latest = payload?.observations?.at(-1);
        if (latest && Number.isFinite(latest.weightKg) && latest.weightKg > 0) {
          setAutomaticWeight({ measuredAt: latest.measuredAt, weightKg: latest.weightKg });
          setAutomaticWeightOpen(true);
        }
      })
      .catch(() => undefined)
      .finally(() => { if (active) setAutomaticWeightLoading(false); });
    return () => { active = false; };
  }, [draft.date]);

  function update(field: keyof MeasurementDraft, value: string) {
    setDraft({ ...draft, [field]: value });
    setError("");
  }

  function parseRequired(field: "bodyWeight" | "waist", label: string) {
    const value = Number(draft[field]);
    if (!draft[field] || !Number.isFinite(value) || value <= 0) throw new Error(`${label} must be greater than zero.`);
    return value;
  }

  function parseOptional(field: Exclude<keyof MeasurementDraft, "date" | "bodyWeight" | "waist" | "bodyFat">, label: string) {
    if (!draft[field]) return undefined;
    const value = Number(draft[field]);
    if (!Number.isFinite(value) || value <= 0) throw new Error(`${label} must be greater than zero.`);
    return value;
  }

  async function uploadPhotos(checkInId: string, photos: Partial<Record<ProgressPhotoView, PreparedVisualPhoto>>, measurement: { date: string; bodyWeightKg: number; waistCm: number }) {
    const uploaded: Partial<Record<ProgressPhotoView, VisualCheckInPhoto>> = {};
    const failed: ProgressPhotoView[] = [];
    const failedMessages: string[] = [];
    for (const view of ["front", "side", "back"] as const) {
      const draftPhoto = photos[view];
      if (!draftPhoto) continue;
      try {
        const form = new FormData();
        form.set("file", draftPhoto.file);
        form.set("date", measurement.date);
        form.set("bodyWeightKg", String(measurement.bodyWeightKg));
        form.set("waistCm", String(measurement.waistCm));
        const response = await fetch(`/api/body-checkins/${encodeURIComponent(checkInId)}/photos/${view}`, { method: "POST", body: form });
        const payload = await response.json().catch(() => ({})) as { photo?: VisualCheckInPhoto; createdCheckIn?: boolean; error?: { message?: string } };
        if (!response.ok || !payload.photo) throw new Error(payload.error?.message || "A private photo could not be saved.");
        uploaded[view] = payload.photo;
      } catch (reason) {
        failed.push(view);
        failedMessages.push(`${view}: ${reason instanceof Error ? reason.message : "The photo could not be saved."}`);
      }
    }
    return { uploaded, failed, failedMessages };
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date) || !Number.isFinite(new Date(`${draft.date}T12:00:00`).getTime())) {
        throw new Error("Enter a valid measurement date.");
      }
      const weight = parseRequired("bodyWeight", "Body weight");
      const waist = parseRequired("waist", "Waist circumference");
      const neck = parseOptional("neck", "Neck circumference");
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

      const id = measurement?.id || createClientId();
      setActiveCheckInId(id);
      const canonicalWeightKg = weight / weightMultiplier;
      const canonicalWaistCm = waist / measurementMultiplier;
      const hasDraftPhotos = Object.keys(photoDraft).length > 0;
      for (const view of removedPhotos) {
        await fetch(`/api/body-checkins/${encodeURIComponent(id)}/photos/${view}`, { method: "DELETE" });
      }
      const baseVisualPhotos = { ...savedPhotos };
      removedPhotos.forEach((view) => { delete baseVisualPhotos[view]; });
      const baseMeasurement: BodyMeasurement = {
        id,
        date: draft.date,
        bodyWeightKg: canonicalWeightKg,
        waistCm: canonicalWaistCm,
        neckCm: neck === undefined ? undefined : neck / measurementMultiplier,
        chestCm: chest === undefined ? undefined : chest / measurementMultiplier,
        hipCm: hip === undefined ? undefined : hip / measurementMultiplier,
        leftUpperArmCm: leftUpperArm === undefined ? undefined : leftUpperArm / measurementMultiplier,
        rightUpperArmCm: rightUpperArm === undefined ? undefined : rightUpperArm / measurementMultiplier,
        leftThighCm: leftThigh === undefined ? undefined : leftThigh / measurementMultiplier,
        rightThighCm: rightThigh === undefined ? undefined : rightThigh / measurementMultiplier,
        bodyFatPct: bodyFat,
        notes: notes.trim() || undefined,
        visualPhotos: Object.keys(baseVisualPhotos).length ? baseVisualPhotos : undefined,
        createdAt: measurement?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        visualComparison: measurement?.visualComparison
      };
      if (hasDraftPhotos) await onMeasurementsSaved?.(baseMeasurement);
      const photoResult = hasDraftPhotos ? await uploadPhotos(id, photoDraft, { date: draft.date, bodyWeightKg: canonicalWeightKg, waistCm: canonicalWaistCm }) : { uploaded: {}, failed: [], failedMessages: [] };
      const nextVisualPhotos = { ...baseVisualPhotos, ...photoResult.uploaded };
      removedPhotos.forEach((view) => { delete nextVisualPhotos[view]; });
      const finalMeasurement = { ...baseMeasurement, visualPhotos: Object.keys(nextVisualPhotos).length ? nextVisualPhotos : undefined };
      if (!hasDraftPhotos || photoResult.failed.length === 0) await onSave(finalMeasurement);
      else await onMeasurementsSaved?.(finalMeasurement);
      if (Object.keys(photoResult.uploaded).length) {
        setSavedPhotos((current) => ({ ...current, ...photoResult.uploaded }));
        setPhotoDraft((current) => { const next = { ...current }; Object.keys(photoResult.uploaded).forEach((view) => { delete next[view as ProgressPhotoView]; }); return next; });
      }
      if (photoResult.failed.length) setError(`Measurements saved, but ${photoResult.failedMessages.join("; ")} Retake or remove the failed photo and try again.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Enter valid measurement values.");
    } finally {
      setSaving(false);
    }
  }

  const automaticWeightDisplay = automaticWeight ? (automaticWeight.weightKg * (preferences.weightUnit === "lb" ? 1 / kilogramsPerPound : 1)).toFixed(1) : "";
  return (
    <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
      <h3 className="font-bold">{measurement ? "Edit Check-in" : "Add Check-in"}</h3>
      {automaticWeightLoading ? <p className="mt-3 text-xs text-white/55" role="status">Checking for an automatic weight...</p> : null}
      {automaticWeight && automaticWeightOpen ? <ResponsiveDialog title="Automatic weight found" description={`${automaticWeightDisplay} ${weightLabel} · ${new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(automaticWeight.measuredAt))}`} onClose={() => setAutomaticWeightOpen(false)} footer={<div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setAutomaticWeightOpen(false)} className="h-11 rounded-md bg-white/10 font-bold">Enter manually</button><button type="button" onClick={() => { setDraft((current) => ({ ...current, bodyWeight: automaticWeightDisplay })); setAutomaticWeightOpen(false); setError(""); }} className="h-11 rounded-md bg-aqua font-bold text-night">Use automatic weight</button></div>}><p className="text-sm text-white/70">This copies the weight into the check-in draft only. Your automatic reading stays separate, and no saved manual check-in is changed.</p></ResponsiveDialog> : null}
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <Field label="Date" value={draft.date} type="date" onChange={(value) => update("date", value)} required />
        <Field label={`Body Weight (${weightLabel})`} value={draft.bodyWeight} onChange={(value) => update("bodyWeight", value)} required />
        <Field label={`Waist Circumference (${measurementLabel})`} value={draft.waist} onChange={(value) => update("waist", value)} required />
        <Field label={`Neck Circumference (${measurementLabel})`} value={draft.neck} onChange={(value) => update("neck", value)} />
        <Field label={`Chest Circumference (${measurementLabel})`} value={draft.chest} onChange={(value) => update("chest", value)} />
        <Field label={`Hip Circumference (${measurementLabel})`} value={draft.hip} onChange={(value) => update("hip", value)} />
        <Field label={`Left Upper Arm (${measurementLabel})`} value={draft.leftUpperArm} onChange={(value) => update("leftUpperArm", value)} />
        <Field label={`Right Upper Arm (${measurementLabel})`} value={draft.rightUpperArm} onChange={(value) => update("rightUpperArm", value)} />
        <Field label={`Left Thigh (${measurementLabel})`} value={draft.leftThigh} onChange={(value) => update("leftThigh", value)} />
        <Field label={`Right Thigh (${measurementLabel})`} value={draft.rightThigh} onChange={(value) => update("rightThigh", value)} />
        <Field label="Body Fat Percentage (%)" value={draft.bodyFat} onChange={(value) => update("bodyFat", value)} />
      </div>
      <label className="mt-4 block text-sm"><span>Notes</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Recovery, sleep, cravings, stress or injuries" className="mt-1 min-h-20 w-full rounded-md bg-night p-3" /></label>
      <div className="mt-4 rounded-lg border border-white/10 bg-white/[0.04] p-3"><VisualPhotoSlots value={photoDraft} savedPhotos={savedPhotos} checkInId={activeCheckInId} guidanceDismissed={Boolean(state.settings.photoGuidanceDismissed)} onGuidanceDismissedChange={onGuidanceDismissedChange} onChange={setPhotoDraft} onRemoveSaved={(view) => { setSavedPhotos((current) => { const next = { ...current }; delete next[view]; return next; }); setRemovedPhotos((current) => current.includes(view) ? current : [...current, view]); }} /></div>
      {error && <p className="mt-3 text-sm text-ember">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => { void save(); }} disabled={saving} className="h-11 rounded-md bg-chalk px-4 font-semibold text-night disabled:opacity-55">{saving ? "Saving..." : "Save"}</button>
        <button type="button" onClick={onCancel} className="h-11 rounded-md bg-white/10 px-4 font-bold">Cancel</button>
        {measurement && onRequestDelete ? <button type="button" onClick={() => onRequestDelete(measurement)} disabled={saving} className="ml-auto h-11 rounded-md bg-ember/10 px-4 font-bold text-ember disabled:opacity-55">Delete check-in</button> : null}
      </div>
    </section>
  );
}

function Field({ label, value, type = "number", onChange, required = false }: { label: string; value: string; type?: "date" | "number"; onChange: (value: string) => void; required?: boolean }) {
  return <label>{label}{required && <span className="text-ember"> *</span>}<input type={type} min={type === "number" ? "0" : undefined} value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 h-11 w-full rounded-md bg-night px-3" /></label>;
}
