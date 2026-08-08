import type { EquipmentType, ExerciseLoadMetadata } from "@/lib/types";

type CatalogueEntry = ExerciseLoadMetadata & { loadProgressionApplicable: boolean; ambiguous?: boolean };

const barbellTotal: CatalogueEntry = {
  equipmentType: "barbell",
  displayedLoad: "total",
  incrementMode: "per-side",
  smallestIncrementKg: 1.25,
  symmetricLoadingPoints: 2,
  loadProgressionApplicable: true
};

const selectorisedStack: CatalogueEntry = {
  equipmentType: "selectorised-machine",
  displayedLoad: "stack",
  loadProgressionApplicable: true
};

const cableStack: CatalogueEntry = {
  equipmentType: "cable-stack",
  displayedLoad: "stack",
  loadProgressionApplicable: true
};

const dumbbellPerImplement: CatalogueEntry = {
  equipmentType: "dumbbell-pair",
  displayedLoad: "per-dumbbell",
  incrementMode: "per-dumbbell",
  smallestIncrementKg: 2.5,
  loadProgressionApplicable: true
};

const nonLoad = (equipmentType: EquipmentType): CatalogueEntry => ({ equipmentType, loadProgressionApplicable: false });

/** Static physical metadata for the seeded catalogue. User-specific overrides stay on Exercise. */
export const seededExerciseLoadMetadata: Record<string, CatalogueEntry> = {
  "bench-press": barbellTotal,
  "lat-pulldown": selectorisedStack,
  "seated-row": selectorisedStack,
  "shoulder-press": selectorisedStack,
  "low-incline-cable-fly": cableStack,
  "lateral-raise": cableStack,
  "db-curl": dumbbellPerImplement,
  "hammer-curl": dumbbellPerImplement,
  "triceps-pushdown": cableStack,
  "overhead-triceps-extension": cableStack,
  "face-pull": cableStack,
  "leg-press": {
    equipmentType: "plate-loaded-machine",
    displayedLoad: "total",
    incrementMode: "per-loading-point",
    smallestIncrementKg: 2.5,
    symmetricLoadingPoints: 2,
    loadProgressionApplicable: true
  },
  rdl: barbellTotal,
  "leg-curl": selectorisedStack,
  "incline-db-press": dumbbellPerImplement,
  "wide-pulldown": selectorisedStack,
  "cable-crunch-fri": cableStack,
  "bulgarian-split-squat": { ...dumbbellPerImplement, ambiguous: true },
  "chest-supported-row": { ...selectorisedStack, ambiguous: true },
  "back-extension": { equipmentType: "fixed-weight", displayedLoad: "total", loadProgressionApplicable: true, ambiguous: true },
  "standing-calf": { ...selectorisedStack, ambiguous: true },
  "seated-calf": { ...selectorisedStack, ambiguous: true },
  // The seeded alternatives explicitly include a cable-only setup. The
  // combined superset target remains intentionally generic within that family.
  "superset-arms": { ...cableStack, ambiguous: true },
  "bulgarian-split-squat-pump": { ...dumbbellPerImplement, loadProgressionApplicable: false, ambiguous: true },
  "db-rdl-pump": { ...dumbbellPerImplement, loadProgressionApplicable: false },
  "single-leg-calf-pump": { ...dumbbellPerImplement, loadProgressionApplicable: false },
  "reverse-lunge-pump": nonLoad("bodyweight"),
  "glute-bridge-pump": nonLoad("bodyweight"),
  "incline-walk-mon": nonLoad("cardio"),
  "incline-walk-tue": nonLoad("cardio"),
  "incline-walk-thu": nonLoad("cardio"),
  "incline-walk-fri": nonLoad("cardio"),
  "walk-sat-optional": nonLoad("cardio"),
  "chin-tuck": nonLoad("mobility"),
  "thoracic-extension": nonLoad("mobility"),
  "hip-90-90": nonLoad("mobility"),
  "ankle-knee-to-wall": nonLoad("mobility"),
  "wall-slide": nonLoad("mobility"),
  "doorway-stretch": nonLoad("mobility"),
  "dead-bug-home": nonLoad("bodyweight"),
  "dead-hang": nonLoad("bodyweight"),
  "scapular-pull-up": nonLoad("bodyweight")
};

export function seededLoadMetadata(exerciseId: string): CatalogueEntry | undefined {
  return seededExerciseLoadMetadata[exerciseId];
}
