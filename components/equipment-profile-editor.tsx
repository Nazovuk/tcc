"use client";

import { useState } from "react";
import { equipmentCatalogue, EquipmentProfile } from "@/lib/types";

type ConfiguredLoad = "maxDumbbellWeightKg" | "maxBarbellLoadKg" | "totalPlateWeightKg";

export function EquipmentProfileEditor({
  profile,
  onSave,
  onCancel,
}: {
  profile?: EquipmentProfile;
  onSave: (profile: EquipmentProfile) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(profile?.name || "");
  const [description, setDescription] = useState(profile?.description || "");
  const [active, setActive] = useState(profile?.active ?? true);
  const [availableEquipment, setAvailableEquipment] = useState(profile?.availableEquipment || []);
  const [constraints, setConstraints] = useState<EquipmentProfile["constraints"]>(profile?.constraints || {});
  const [error, setError] = useState("");

  function loadInput(key: ConfiguredLoad, label: string) {
    return (
      <label className="col-span-2 text-sm">
        {label}
        <input
          type="number"
          min="0"
          value={constraints[key] ?? ""}
          onChange={(event) => setConstraints({
            ...constraints,
            [key]: event.target.value === "" ? undefined : Number(event.target.value),
          })}
          className="mt-1 h-10 w-full rounded-md bg-night px-3"
        />
      </label>
    );
  }

  function save() {
    if (!name.trim()) return setError("Profile name is required.");
    if (Object.values(constraints).some((value) => typeof value === "number" && (!Number.isFinite(value) || value < 0))) {
      return setError("Equipment loads must be zero or greater.");
    }

    const now = new Date().toISOString();
    onSave({
      id: profile?.id || crypto.randomUUID(),
      name: name.trim(),
      description: description || undefined,
      active,
      availableEquipment,
      constraints,
      createdAt: profile?.createdAt || now,
      updatedAt: now,
    });
  }

  return (
    <section className="rounded-lg border border-white/10 bg-white/[0.06] p-4">
      <h3 className="font-bold">{profile ? "Edit Equipment Profile" : "Create Equipment Profile"}</h3>
      <label className="mt-3 block text-sm">
        Profile Name
        <input value={name} onChange={(event) => setName(event.target.value)} className="mt-1 h-11 w-full rounded-md bg-night px-3" />
      </label>
      <label className="mt-3 block text-sm">
        Description <span className="text-white/50">(optional)</span>
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} className="mt-1 min-h-20 w-full rounded-md bg-night p-3" />
      </label>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> Active
      </label>
      <fieldset className="mt-4">
        <legend className="font-bold">Equipment</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
          {equipmentCatalogue.map((item) => (
            <label key={item.id} className="flex items-center gap-2 rounded-md bg-night/55 p-2">
              <input
                type="checkbox"
                checked={availableEquipment.includes(item.id)}
                onChange={() => setAvailableEquipment((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])}
              />
              {item.label}
            </label>
          ))}
          {availableEquipment.includes("dumbbells") && loadInput("maxDumbbellWeightKg", "Maximum per dumbbell (kg)")}
          {availableEquipment.includes("barbell") && loadInput("maxBarbellLoadKg", "Maximum total barbell load (kg)")}
          {availableEquipment.includes("weight-plates") && loadInput("totalPlateWeightKg", "Total available plate weight (kg)")}
        </div>
        {availableEquipment.includes("bench") && (
          <label className="mt-3 flex gap-2 text-sm">
            <input
              type="checkbox"
              checked={constraints.adjustableBench ?? true}
              onChange={(event) => setConstraints({ ...constraints, adjustableBench: event.target.checked })}
            />
            Adjustable
          </label>
        )}
        {availableEquipment.includes("resistance-bands") && (
          <label className="mt-3 flex gap-2 text-sm">
            <input
              type="checkbox"
              checked={constraints.resistanceBandsAvailable ?? true}
              onChange={(event) => setConstraints({ ...constraints, resistanceBandsAvailable: event.target.checked })}
            />
            Available
          </label>
        )}
      </fieldset>
      {error && <p className="mt-3 text-sm text-ember">{error}</p>}
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={save} className="h-11 rounded-md bg-moss px-4 font-bold text-night">Save</button>
        <button type="button" onClick={onCancel} className="h-11 rounded-md bg-white/10 px-4 font-bold">Cancel</button>
      </div>
    </section>
  );
}
