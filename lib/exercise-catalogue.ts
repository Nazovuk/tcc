import { workoutTemplates } from "@/data/seed";
import { loadMetadataForExercise } from "@/lib/equipment-intelligence";
import { getExerciseMedia } from "@/lib/exercise-media";
import type { Exercise } from "@/lib/types";

/** Existing built-in prescriptions, including their movement variants. Not an exhaustive exercise database. */
export const exerciseCatalogue = workoutTemplates.flatMap((template) => template.exercises);

export function catalogueWorkoutLabel(catalogueId: string): string {
  return workoutTemplates.find((template) => template.exercises.some((exercise) => exercise.id === catalogueId))?.title || "Built-in exercise";
}

export function filterExerciseCatalogue(query: string, muscleGroup = "", equipment = ""): Exercise[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return exerciseCatalogue.filter((exercise) => {
    const media = getExerciseMedia(exercise);
    const text = [exercise.name, exercise.muscleGroup, ...media.equipment].join(" ").toLowerCase();
    return (!muscleGroup || exercise.muscleGroup === muscleGroup) && (!equipment || media.equipment.includes(equipment)) && words.every((word) => text.includes(word));
  });
}

export function exerciseFromCatalogue(catalogueId: string, instanceId: string, equipmentProfileId?: string): Exercise {
  const source = exerciseCatalogue.find((exercise) => exercise.id === catalogueId);
  if (!source) throw new Error("Unknown built-in exercise.");
  return {
    ...structuredClone(source),
    id: instanceId,
    catalogueId: source.id,
    equipmentProfileId,
    loadMetadata: structuredClone(loadMetadataForExercise(source)),
    loadProgression: source.loadProgression ?? (source.type !== "cardio" && source.muscleGroup !== "recovery" && source.targetWeightKg > 0 && (source.progressionRule.incrementKg > 0 || source.id.endsWith("-pump")))
  };
}
