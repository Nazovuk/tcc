import { additionalCatalogueExercises } from "@/data/exercise-prescriptions";
import { workoutTemplates } from "@/data/seed";
import { loadMetadataForExercise } from "@/lib/equipment-intelligence";
import { getExerciseMedia } from "@/lib/exercise-media";
import { applyCatalogueEquipment, catalogueCompatible } from "@/lib/exercise-equipment";
import type { EquipmentProfile, Exercise } from "@/lib/types";

/** Existing built-in prescriptions, including their movement variants. Not an exhaustive exercise database. */
export const exerciseCatalogue = [...workoutTemplates.flatMap((template) => template.exercises), ...additionalCatalogueExercises].map((exercise): Exercise => {
  // These two legacy prescriptions store the combined load of two fixed 10 kg dumbbells.
  // New authored instances follow the canonical per-dumbbell display contract. Never migrate old loads.
  if (exercise.id === "chest-supported-row") return { ...exercise, loadMetadata: { equipmentType: "dumbbell-pair", displayedLoad: "per-dumbbell", smallestIncrementKg: 2.5, incrementMode: "per-dumbbell", loadProgressionApplicable: true } };
  if (exercise.id === "bulgarian-split-squat-pump" || exercise.id === "db-rdl-pump") {
    return { ...exercise, targetWeightKg: 10, maximumWeightKg: 10, loadMetadata: { ...loadMetadataForExercise(exercise), availableLoadsKg: [0, 10] } };
  }
  return exercise;
});

export function catalogueWorkoutLabel(catalogueId: string): string {
  return workoutTemplates.find((template) => template.exercises.some((exercise) => exercise.id === catalogueId))?.title || "Built-in exercise";
}

export function filterExerciseCatalogue(query: string, muscleGroup = "", equipment = "", profile?: EquipmentProfile): Exercise[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return exerciseCatalogue.filter((exercise) => {
    const media = getExerciseMedia(exercise);
    const text = [exercise.name, exercise.muscleGroup, ...media.equipment].join(" ").toLowerCase();
    return catalogueCompatible(exercise, profile) && (!muscleGroup || exercise.muscleGroup === muscleGroup) && (!equipment || media.equipment.includes(equipment)) && words.every((word) => text.includes(word));
  });
}

export function exerciseFromCatalogue(catalogueId: string, instanceId: string, equipmentProfileId?: string, profile?: EquipmentProfile): Exercise {
  const source = exerciseCatalogue.find((exercise) => exercise.id === catalogueId);
  if (!source) throw new Error("Unknown built-in exercise.");
  if (!catalogueCompatible(source, profile)) throw new Error("Exercise is unavailable in this equipment environment.");
  return applyCatalogueEquipment({
    ...structuredClone(source),
    id: instanceId,
    historyIdentity: "instance",
    ...(source.type === "cardio" ? { prescriptionKind: "duration" as const, targetDurationMinutes: source.durationMinutes, targetSets: 1, targetReps: "", targetRir: 0, restSeconds: 0, targetWeightKg: 0, durationMinutes: 0, met: 0, progressionRule: { kind: "cardio" as const, incrementKg: 0 } } : {}),
    catalogueId: source.id,
    equipmentProfileId,
    loadMetadata: structuredClone(loadMetadataForExercise(source)),
    loadProgression: source.loadProgression ?? (!source.loadKind && source.type !== "cardio" && source.muscleGroup !== "recovery" && source.targetWeightKg > 0 && (source.progressionRule.incrementKg > 0 || source.id.endsWith("-pump")))
  }, profile);
}
