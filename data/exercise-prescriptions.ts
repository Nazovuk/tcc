import type { EquipmentId, Exercise, ExerciseLoadMetadata, MuscleGroup } from "@/lib/types";

// Generic prescriptions only. No personal plan, reported weights or invented media.
function movement(id: string, name: string, muscleGroup: MuscleGroup, tools: EquipmentId[], metadata?: ExerciseLoadMetadata, loadKind?: Exercise["loadKind"]): Exercise {
  return { id, name, muscleGroup, type: ["machine-chest-press", "incline-machine-press", "db-shoulder-press", "controlled-pull-up", "narrow-wall-push-up"].includes(id) ? "compound" : muscleGroup === "core" || muscleGroup === "recovery" ? "core" : "isolation", requiredEquipment: tools, loadKind,
    targetWeightKg: 0, calibrationRequired: !loadKind, targetSets: 2, targetReps: "8-12", targetRir: 2, restSeconds: 60, durationMinutes: 0, met: 0,
    note: loadKind ? "Use controlled, comfortable movement. No measured load is implied." : "Set an appropriate working load before recording results. Equipment steps require confirmation.", alternatives: [], loadMetadata: metadata,
    loadProgression: false, progressionRule: { kind: "reps-first", incrementKg: 0 } };
}
const stack: ExerciseLoadMetadata = { equipmentType: "selectorised-machine", displayedLoad: "stack", incrementVerified: false };
const dumbbell: ExerciseLoadMetadata = { equipmentType: "dumbbell-pair", displayedLoad: "per-dumbbell", incrementMode: "per-dumbbell", smallestIncrementKg: 2.5, loadProgressionApplicable: true };
export const additionalCatalogueExercises: Exercise[] = [
  movement("machine-chest-press", "Machine Chest Press", "chest", ["selectorised-machine"], stack),
  movement("incline-machine-press", "Incline Machine Press", "chest", ["selectorised-machine"], stack),
  movement("pec-deck", "Pec Deck", "chest", ["selectorised-machine"], stack),
  movement("db-lateral-raise", "Dumbbell Lateral Raise", "shoulders", ["dumbbells"], dumbbell),
  { ...movement("gym-db-rdl", "Dumbbell Romanian Deadlift (Gym)", "hamstrings", ["dumbbells"], dumbbell), type: "compound", loadProgression: true, progressionRule: { kind: "double-progression", incrementKg: 2.5 } },
  movement("leg-extension", "Leg Extension", "quads", ["selectorised-machine"], stack),
  movement("lying-leg-curl", "Lying Leg Curl", "hamstrings", ["selectorised-machine"], stack),
  movement("diaphragmatic-breathing", "Diaphragmatic Breathing", "recovery", [], undefined, "mobility"),
  movement("cat-camel", "Cat-Camel", "recovery", [], undefined, "mobility"),
  movement("open-book", "Open Book", "recovery", [], undefined, "mobility"),
  movement("band-pull-apart", "Band Pull-Apart", "shoulders", ["resistance-bands"], undefined, "band"),
  movement("band-external-rotation", "Band External Rotation (Elbows at Side)", "shoulders", ["resistance-bands"], undefined, "band"),
  movement("controlled-pull-up", "Controlled Pull-Up", "back", ["pull-up-bar"], undefined, "bodyweight"),
  movement("db-shoulder-press", "Dumbbell Shoulder Press", "shoulders", ["dumbbells"], dumbbell),
  movement("narrow-wall-push-up", "Narrow-Grip Wall Push-Up", "triceps", [], undefined, "bodyweight"),
  movement("unweighted-hip-hinge", "Unweighted Hip Hinge", "recovery", [], undefined, "mobility"),
  movement("unweighted-heel-raise", "Unweighted Heel Raise", "calves", [], undefined, "bodyweight")
];
