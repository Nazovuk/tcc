import type { Exercise } from "@/lib/types";
import { loadMetadataForExercise } from "@/lib/equipment-intelligence";

export function exerciseLoadLabel(exercise: Exercise, target = exercise.targetWeightKg): string {
  if (exercise.calibrationRequired) return "Calibration required";
  if (exercise.loadKind === "mobility") return "No external load";
  if (exercise.loadKind === "band") return "Band resistance · unquantified";
  if (exercise.loadKind === "bodyweight") return "Bodyweight";
  const metadata = loadMetadataForExercise(exercise);
  const suffix = metadata?.loadBasis === "including-sled" ? " including sled" : metadata?.displayedLoad === "per-dumbbell" ? " per dumbbell" : metadata?.loadBasis === "external-plates" ? " external plates" : "";
  return exercise.type === "cardio" || target <= 0 ? "Bodyweight" : `${target} kg${suffix}`;
}
