import { equipmentCatalogue, type EquipmentId, type EquipmentProfile, type Exercise } from "@/lib/types";
import { createClientId } from "@/lib/client-id";
import { loadMetadataForExercise } from "@/lib/equipment-intelligence";

// Each inner list is an AND requirement; outer lists are supported alternatives.
// Stable catalogue identities, never display-name or media-text guesses.
export const catalogueEquipmentRequirements: Record<string, EquipmentId[][]> = {
  "bench-press": [["barbell", "weight-plates", "bench"]],
  "lat-pulldown": [["selectorised-machine"], ["cable-machine"]],
  "seated-row": [["selectorised-machine"], ["cable-machine"]],
  "shoulder-press": [["selectorised-machine"]],
  "low-incline-cable-fly": [["cable-machine", "bench"]],
  "lateral-raise": [["cable-machine"]],
  "db-curl": [["dumbbells"]], "hammer-curl": [["dumbbells"]],
  "triceps-pushdown": [["cable-machine"]], "overhead-triceps-extension": [["cable-machine"]], "face-pull": [["cable-machine"]],
  "leg-press": [["plate-loaded-machine", "weight-plates"]],
  rdl: [["barbell", "weight-plates"]], "leg-curl": [["selectorised-machine"]],
  "bulgarian-split-squat": [["dumbbells", "bench"]],
  "back-extension": [["bench"]], "standing-calf": [["selectorised-machine"]], "seated-calf": [["selectorised-machine"]],
  "incline-db-press": [["dumbbells", "bench"]], "chest-supported-row": [["dumbbells", "bench"]],
  "wide-pulldown": [["selectorised-machine"], ["cable-machine"]],
  "superset-arms": [["dumbbells", "cable-machine"]], "cable-crunch-fri": [["cable-machine"]],
  "incline-walk-mon": [["treadmill"]], "incline-walk-tue": [["treadmill"]], "incline-walk-thu": [["treadmill"]], "incline-walk-fri": [["treadmill"]],
  "chin-tuck": [[]], "thoracic-extension": [["bench"]], "hip-90-90": [[]], "ankle-knee-to-wall": [[]], "wall-slide": [[]], "doorway-stretch": [[]],
  "dead-bug-home": [[]], "dead-hang": [["pull-up-bar"]], "scapular-pull-up": [["pull-up-bar"]],
  "bulgarian-split-squat-pump": [["dumbbells", "bench"]], "db-rdl-pump": [["dumbbells"]],
  "reverse-lunge-pump": [[]], "single-leg-calf-pump": [["dumbbells"]], "glute-bridge-pump": [[]],
  "walk-sat-optional": [[]] // The saved prescription explicitly permits outdoors.
};

export function exerciseEquipmentIssue(exercise: Exercise, profile?: EquipmentProfile): string | undefined {
  if (!profile) return undefined; // Unset means unrestricted; an unresolved reference is handled separately.
  const requirements = exercise.requiredEquipment ? [exercise.requiredEquipment] : catalogueEquipmentRequirements[exercise.catalogueId || exercise.id];
  if (!requirements) return "Equipment requirements are not known for this custom exercise; check them manually.";
  if (requirements.some((tools) => tools.every((tool) => profile.availableEquipment.includes(tool)))) return undefined;
  const label = (id: EquipmentId) => equipmentCatalogue.find((tool) => tool.id === id)!.label;
  return `Unavailable in ${profile.name}: needs ${requirements.map((tools) => tools.map(label).join(" + ")).join(" or ")}.`;
}

export function catalogueCompatible(exercise: Exercise, profile?: EquipmentProfile): boolean {
  return !profile || !exerciseEquipmentIssue(exercise, profile);
}

/** Explicit setup only; never seeds/migrates or replaces canonical user profiles. */
export function equipmentPreset(kind: "home" | "gym", profiles: EquipmentProfile[], now: string): EquipmentProfile {
  const existing = profiles.find((profile) => profile.name.trim().toLowerCase() === kind);
  if (existing) return existing;
  return { id: createClientId(), name: kind === "home" ? "Home" : "Gym", active: true,
    description: kind === "home" ? "Pull-up bar, two fixed 10 kg dumbbells and resistance bands." : "Full gym equipment; adjust in Settings if needed.",
    availableEquipment: kind === "home" ? ["bodyweight", "pull-up-bar", "dumbbells", "resistance-bands"] : equipmentCatalogue.map((item) => item.id),
    constraints: kind === "home" ? { dumbbellQuantity: 2, dumbbellPairAvailable: true, maxDumbbellWeightKg: 10, maxCombinedDumbbellLoadKg: 20, availableLoadsKg: [0, 10], resistanceBandsAvailable: true } : {},
    createdAt: now, updatedAt: now };
}

/** Only new catalogue instances receive profile-specific defaults; never rewrite old loads/history. */
export function applyCatalogueEquipment(exercise: Exercise, profile?: EquipmentProfile): Exercise {
  if (!profile) return exercise;
  const metadata = loadMetadataForExercise(exercise);
  if (metadata?.displayedLoad !== "per-dumbbell") return exercise;
  const ceiling = profile.constraints.maxDumbbellWeightKg;
  const loads = profile.constraints.availableLoadsKg?.filter((load) => Number.isFinite(load) && load >= 0 && (ceiling === undefined || load <= ceiling));
  let target = ceiling === undefined ? exercise.targetWeightKg : Math.min(exercise.targetWeightKg, ceiling);
  if (loads?.length) {
    const candidates = target > 0 && loads.some((load) => load > 0) ? loads.filter((load) => load > 0) : loads;
    target = candidates.reduce((best, load) => Math.abs(load - target) < Math.abs(best - target) ? load : best, candidates[0]);
  }
  return { ...exercise, targetWeightKg: target, maximumWeightKg: ceiling === undefined ? exercise.maximumWeightKg : Math.min(exercise.maximumWeightKg ?? ceiling, ceiling), loadMetadata: { ...metadata, ...(loads?.length ? { availableLoadsKg: loads } : {}) } };
}
