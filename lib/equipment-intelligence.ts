import type { EquipmentType, Exercise, ExerciseLoadMetadata } from "@/lib/types";
import { seededLoadMetadata } from "@/lib/exercise-load-catalogue";

export type ReachableLoadDirection = "increase" | "decrease" | "same";

const defaultIncrements: Partial<Record<EquipmentType, number>> = {
  barbell: 2.5,
  "barbell-lower": 2.5,
  "dumbbell-pair": 2.5,
  "cable-stack": 5,
  "plate-loaded-machine": 5,
  "selectorised-machine": 5,
  "smith-machine": 2.5,
  "fixed-weight": 2.5
};

type LoadAwareExercise = Pick<Exercise, "id" | "name" | "type" | "muscleGroup" | "targetWeightKg" | "progressionRule" | "loadProgression" | "maximumWeightKg"> & { loadMetadata?: ExerciseLoadMetadata; catalogueId?: string };

function normalizedLoads(loads?: number[]): number[] {
  return Array.from(new Set((loads || [])
    .filter((load) => Number.isFinite(load) && load >= 0)
    .map((load) => Number(load.toFixed(2))))).sort((a, b) => a - b);
}

export function loadMetadataForExercise(exercise: Pick<Exercise, "id" | "loadMetadata" | "catalogueId">): ExerciseLoadMetadata | undefined {
  return exercise.loadMetadata || seededLoadMetadata(exercise.catalogueId || exercise.id);
}

function metadataIncrementKg(metadata?: ExerciseLoadMetadata): number | undefined {
  if (!metadata || !Number.isFinite(metadata.smallestIncrementKg) || (metadata.smallestIncrementKg as number) <= 0) return undefined;
  const increment = metadata.smallestIncrementKg as number;
  if (metadata.incrementMode === "per-side" || metadata.incrementMode === "per-loading-point") {
    const points = Number.isInteger(metadata.symmetricLoadingPoints) && (metadata.symmetricLoadingPoints as number) > 0
      ? metadata.symmetricLoadingPoints as number
      : 2;
    return Number((increment * points).toFixed(2));
  }
  return Number(increment.toFixed(2));
}

export function equipmentTypeForExercise(exercise: Pick<Exercise, "id" | "name" | "type" | "muscleGroup" | "targetWeightKg" | "loadMetadata" | "catalogueId">): EquipmentType {
  const metadata = loadMetadataForExercise(exercise);
  if (metadata?.equipmentType) return metadata.equipmentType;
  const name = exercise.name.toLowerCase();
  const id = exercise.id.toLowerCase();
  if (exercise.type === "cardio") return "cardio";
  if (exercise.muscleGroup === "recovery") return "mobility";
  if (exercise.targetWeightKg <= 0) return name.includes("assisted") ? "assisted-bodyweight" : "bodyweight";
  if (id.includes("db") || name.includes("dumbbell")) return "dumbbell-pair";
  if (name.includes("smith")) return "smith-machine";
  if (id.includes("cable") || name.includes("cable")) return "cable-stack";
  if (name.includes("bench press")) return "barbell";
  if (name.includes("deadlift")) return "barbell-lower";
  if (name.includes("leg press") || name.includes("calf raise")) return "plate-loaded-machine";
  return "selectorised-machine";
}

export function equipmentIncrementKg(exercise: LoadAwareExercise): number {
  if (exercise.loadProgression === false || loadMetadataForExercise(exercise)?.incrementVerified === false) return 0;
  const metadataIncrement = metadataIncrementKg(loadMetadataForExercise(exercise));
  if (metadataIncrement !== undefined) return metadataIncrement;
  // Legacy machine/cable increments are not provenance for stack spacing.
  // Without an authored reachable-load list, use the conservative category step.
  const family = equipmentTypeForExercise(exercise);
  if (family === "selectorised-machine" || family === "cable-stack") return defaultIncrements[family] || 0;
  const explicit = Number(exercise.progressionRule.incrementKg);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  return defaultIncrements[equipmentTypeForExercise(exercise)] || 0;
}

/** Return the next load represented by known equipment steps or the canonical exercise increment. */
export function getNextReachableLoad(
  currentLoad: number,
  exercise: LoadAwareExercise,
  direction: ReachableLoadDirection,
  availableLoadsKg?: number[]
): number {
  const current = Number.isFinite(currentLoad) ? Math.max(0, currentLoad) : 0;
  if (direction === "same" || exercise.loadProgression === false || loadMetadataForExercise(exercise)?.incrementVerified === false) return Number(current.toFixed(2));
  const loads = normalizedLoads(availableLoadsKg ?? loadMetadataForExercise(exercise)?.availableLoadsKg);
  if (loads.length) {
    const candidates = direction === "increase" ? loads.filter((load) => load > current) : loads.filter((load) => load < current);
    if (candidates.length) return direction === "increase" ? candidates[0] : candidates[candidates.length - 1];
    return Number(current.toFixed(2));
  }
  const increment = equipmentIncrementKg(exercise);
  if (increment <= 0) return Number(current.toFixed(2));
  let next = direction === "increase" ? current + increment : Math.max(0, current - increment);
  const maximum = exercise.maximumWeightKg;
  // An invalid authored maximum must never reduce a load already confirmed in history.
  if (direction === "increase" && Number.isFinite(maximum) && (maximum as number) >= current) next = Math.min(next, maximum as number);
  return Number(next.toFixed(2));
}

/** Resolve a reduction to the closest lower load represented by the equipment. */
export function getReachableReducedLoad(current: number, requested: number, exercise: LoadAwareExercise, availableLoadsKg?: number[], minimumLoadKg = 0): number {
  if (loadMetadataForExercise(exercise)?.incrementVerified === false) return current;
  if (current <= minimumLoadKg) return current;
  const target = Math.min(current, Math.max(minimumLoadKg, requested));
  const loads = normalizedLoads(loadMetadataForExercise(exercise)?.availableLoadsKg ?? availableLoadsKg).filter((load) => load >= minimumLoadKg && load < current);
  if (loads.length) return loads.reduce((best, load) => Math.abs(load - target) < Math.abs(best - target) ? load : best, loads[0]);
  // An explicit ladder with no lower candidate cannot be replaced by invented loads.
  if (loadMetadataForExercise(exercise)?.availableLoadsKg?.length || availableLoadsKg?.length) return current;
  const step = equipmentIncrementKg(exercise);
  if (step <= 0 || target === current) return current;
  const steps = Math.max(1, Math.round((current - target) / step));
  const reduced = current - steps * step;
  return Number((reduced >= minimumLoadKg ? reduced : current - Math.floor((current - minimumLoadKg) / step) * step).toFixed(2));
}

/**
 * Manual controls must remain usable when older persisted progression state
 * contains an incomplete derived load list. A supplied list is used when it
 * contains a candidate; otherwise the current exercise/category step is the
 * safest recoverable fallback. Authored maximums remain enforced by the base
 * reachable-load helper.
 */
export function getManualOverrideLoad(
  currentLoad: number,
  exercise: LoadAwareExercise,
  direction: Exclude<ReachableLoadDirection, "same">,
  availableLoadsKg?: number[]
): number {
  const current = Number.isFinite(currentLoad) ? Math.max(0, currentLoad) : 0;
  const authoredLoads = normalizedLoads(loadMetadataForExercise(exercise)?.availableLoadsKg);
  if (authoredLoads.length) return getNextReachableLoad(current, exercise, direction, authoredLoads);
  const loads = normalizedLoads(availableLoadsKg);
  const hasCandidate = direction === "increase"
    ? loads.some((load) => load > current)
    : loads.some((load) => load < current);
  return getNextReachableLoad(current, exercise, direction, hasCandidate ? loads : undefined);
}
