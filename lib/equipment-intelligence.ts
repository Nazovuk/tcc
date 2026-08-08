import type { EquipmentType, Exercise } from "@/lib/types";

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

export function equipmentTypeForExercise(exercise: Pick<Exercise, "id" | "name" | "type" | "muscleGroup" | "targetWeightKg">): EquipmentType {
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

export function equipmentIncrementKg(exercise: Pick<Exercise, "progressionRule" | "loadProgression" | "id" | "name" | "type" | "muscleGroup" | "targetWeightKg">): number {
  if (exercise.loadProgression === false) return 0;
  // Legacy selectorised-machine increments are not provenance for stack spacing.
  // Without an authored reachable-load list, use the conservative category step.
  if (equipmentTypeForExercise(exercise) === "selectorised-machine") return defaultIncrements["selectorised-machine"] || 0;
  const explicit = Number(exercise.progressionRule.incrementKg);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  return defaultIncrements[equipmentTypeForExercise(exercise)] || 0;
}

function finiteLoads(availableLoadsKg?: number[]): number[] {
  return Array.from(new Set((availableLoadsKg || [])
    .filter((load) => Number.isFinite(load) && load >= 0)
    .map((load) => Number(load.toFixed(2))))).sort((a, b) => a - b);
}

/** Return the next load represented by known equipment steps or the canonical exercise increment. */
export function getNextReachableLoad(
  currentLoad: number,
  exercise: Pick<Exercise, "progressionRule" | "loadProgression" | "maximumWeightKg" | "id" | "name" | "type" | "muscleGroup" | "targetWeightKg">,
  direction: ReachableLoadDirection,
  availableLoadsKg?: number[]
): number {
  const current = Number.isFinite(currentLoad) ? Math.max(0, currentLoad) : 0;
  if (direction === "same" || equipmentIncrementKg(exercise) <= 0) return Number(current.toFixed(2));
  const loads = finiteLoads(availableLoadsKg);
  if (loads.length) {
    const candidates = direction === "increase" ? loads.filter((load) => load > current) : loads.filter((load) => load < current);
    if (candidates.length) return direction === "increase" ? candidates[0] : candidates[candidates.length - 1];
    return Number(current.toFixed(2));
  }
  const increment = equipmentIncrementKg(exercise);
  let next = direction === "increase" ? current + increment : Math.max(0, current - increment);
  const maximum = exercise.maximumWeightKg;
  // An invalid authored maximum must never reduce a load already confirmed in history.
  if (direction === "increase" && Number.isFinite(maximum) && (maximum as number) >= current) next = Math.min(next, maximum as number);
  return Number(next.toFixed(2));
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
  exercise: Pick<Exercise, "progressionRule" | "loadProgression" | "maximumWeightKg" | "id" | "name" | "type" | "muscleGroup" | "targetWeightKg">,
  direction: Exclude<ReachableLoadDirection, "same">,
  availableLoadsKg?: number[]
): number {
  const current = Number.isFinite(currentLoad) ? Math.max(0, currentLoad) : 0;
  const loads = finiteLoads(availableLoadsKg);
  const hasCandidate = direction === "increase"
    ? loads.some((load) => load > current)
    : loads.some((load) => load < current);
  return getNextReachableLoad(current, exercise, direction, hasCandidate ? loads : undefined);
}
