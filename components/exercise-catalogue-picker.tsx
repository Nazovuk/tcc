"use client";

import { useState } from "react";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import { catalogueWorkoutLabel, exerciseCatalogue, filterExerciseCatalogue } from "@/lib/exercise-catalogue";
import { applyCatalogueEquipment } from "@/lib/exercise-equipment";
import { exerciseLoadLabel } from "@/lib/exercise-prescription";
import { getExerciseMedia } from "@/lib/exercise-media";
import type { EquipmentProfile, Exercise } from "@/lib/types";

const muscles = Array.from(new Set(exerciseCatalogue.map((exercise) => exercise.muscleGroup)));
const equipmentOptions = Array.from(new Set(exerciseCatalogue.flatMap((exercise) => getExerciseMedia(exercise).equipment))).sort();

export function ExerciseCataloguePicker({ dayName, exercises, profile, unresolvedEnvironment, onAdd, onClose }: { dayName: string; exercises: Exercise[]; profile?: EquipmentProfile; unresolvedEnvironment?: boolean; onAdd: (ids: string[]) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState("");
  const [equipment, setEquipment] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const existing = new Set(exercises.map((exercise) => exercise.catalogueId || exercise.id));
  const matches = unresolvedEnvironment ? [] : filterExerciseCatalogue(query, muscle, equipment, profile).map((exercise) => applyCatalogueEquipment(exercise, profile));
  return <ResponsiveDialog title="Choose exercises" description={`Add built-in exercises to ${dayName}. Prescriptions start with saved defaults; review sets, reps and load for your needs.`} onClose={onClose} footer={<div className="flex flex-wrap items-center justify-between gap-3"><p role="status" className="text-sm text-white/80">{selected.length} selected</p><div className="flex gap-2"><button type="button" onClick={onClose} className="tcc-btn tcc-btn-secondary tcc-focus min-h-11 px-3">Cancel</button><button type="button" disabled={!selected.length} onClick={() => onAdd(selected)} className="tcc-btn tcc-btn-primary tcc-focus min-h-11 px-3 transition-none disabled:opacity-45">Add {selected.length || "selected"} {selected.length === 1 ? "exercise" : "exercises"}</button></div></div>}>
    <div className="space-y-4">
      <p role="status" className="text-sm text-white/80">{unresolvedEnvironment ? "This equipment environment is missing. Go back and choose an available environment before adding exercises." : profile ? `${profile.name}: only exercises using its available equipment are shown.` : "No environment selected: all built-in equipment is shown."}</p>
      {profile?.availableEquipment.includes("resistance-bands") ? <p className="text-xs text-white/75">Resistance bands are configured. Band movements without supplied images are labelled with an unavailable reference.</p> : null}
      <label className="block text-sm font-bold">Search exercises<input data-dialog-autofocus value={query} onChange={(event) => setQuery(event.target.value)} className="tcc-focus mt-1 h-11 w-full rounded-md border border-white/25 bg-night px-3 font-normal" placeholder="Name, muscle or equipment" /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-bold">Muscle group<select value={muscle} onChange={(event) => setMuscle(event.target.value)} className="tcc-focus mt-1 h-11 w-full rounded-md border border-white/25 bg-night px-3 font-normal"><option value="">All muscle groups</option>{muscles.map((group) => <option key={group} value={group}>{group}</option>)}</select></label>
        <label className="text-sm font-bold">Equipment<select value={equipment} onChange={(event) => setEquipment(event.target.value)} className="tcc-focus mt-1 h-11 w-full rounded-md border border-white/25 bg-night px-3 font-normal"><option value="">All equipment</option>{equipmentOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
      </div>
      <p className="text-xs text-white/75">{matches.length} of {exerciseCatalogue.length} built-in entries · movement variants are listed separately.</p>
      {!matches.length ? <p role="status" className="rounded-md border border-white/20 p-4 text-sm">No matching exercises. Try another search or clear the filters.</p> : <div className="space-y-3">{matches.map((exercise) => {
        const media = getExerciseMedia(exercise);
        const added = existing.has(exercise.id);
        return <article key={exercise.id} className="rounded-lg border border-white/20 bg-night/35 p-3">
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input type="checkbox" aria-label={`${exercise.name}, ${catalogueWorkoutLabel(exercise.id)}`} disabled={added} checked={added || selected.includes(exercise.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, exercise.id] : current.filter((id) => id !== exercise.id))} className="tcc-focus h-5 w-5 shrink-0 accent-aqua" />
            {media.thumbnailSrc ? <img src={media.thumbnailSrc} alt={media.alt} loading="lazy" width={64} height={64} className="h-16 w-16 shrink-0 rounded-md object-cover" /> : null}
            <span className="min-w-0"><span className="block font-bold">{exercise.name}</span><span className="mt-1 block text-xs text-white/75">{exercise.muscleGroup} · {media.equipment.join(", ")}</span><span className="mt-1 block text-xs text-white/75">{catalogueWorkoutLabel(exercise.id)}</span><span className="mt-1 block text-xs text-white/75">{exercise.targetSets} × {exercise.targetReps} · {exerciseLoadLabel(exercise)}{added ? " · Already added" : ""}</span></span>
          </label>
          {media.mediaType === "none" ? <p className="mt-2 text-xs text-white/75">Image reference unavailable for this movement.</p> : null}
          <details className="mt-2 text-sm"><summary className="tcc-focus flex min-h-11 cursor-pointer items-center font-semibold text-aqua">Form guide</summary>{media.guideSrc ? <img src={media.guideSrc} alt={media.alt} loading="lazy" width={600} height={400} className="h-auto max-h-72 w-full rounded-md object-contain" /> : null}<ul className="mt-2 list-inside list-disc space-y-1 text-white/80">{media.formCues.map((cue) => <li key={cue}>{cue}</li>)}</ul></details>
        </article>;
      })}</div>}
    </div>
  </ResponsiveDialog>;
}
