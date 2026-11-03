import { establishedState } from "./fixtures";
import { migratePackage2State } from "../lib/state-migration";
import { exerciseFromCatalogue } from "../lib/exercise-catalogue";
import { equipmentPreset } from "../lib/exercise-equipment";
import { createResult, initialProgressionState } from "../lib/training";
import type { AppState, DayKey } from "../lib/types";

export const treadmillGymDays = ["monday", "tuesday", "thursday", "friday"] as const;
export function treadmillFixture(includeWalks = false): AppState {
  const state = migratePackage2State(structuredClone(establishedState) as unknown as AppState) as AppState;
  const gym = equipmentPreset("gym", [], "2028-01-31");
  const home = equipmentPreset("home", [gym], "2028-01-31");
  state.equipmentProfiles = [gym, home];
  const templates = treadmillGymDays.map(day => {
    const strength = exerciseFromCatalogue("bench-press", `qa-strength-${day}`, gym.id, gym);
    const walk = { ...exerciseFromCatalogue(`incline-walk-${day.slice(0, 3)}`, `qa-walk-${day}`, gym.id, gym), targetDurationMinutes: 20, effectiveFromDate: "2028-02-02" };
    return { id: `qa-treadmill-${day}`, day: day as DayKey, title: `Gym ${day}`, focus: "", equipmentProfileId: gym.id, exercises: includeWalks ? [strength, walk] : [strength] };
  });
  const saturday = { id: "qa-treadmill-home", day: "saturday" as DayKey, title: "Optional Home QA", focus: "", equipmentProfileId: home.id, optional: true, exercises: [exerciseFromCatalogue("wall-slide", "qa-home-wall", home.id, home), exerciseFromCatalogue("db-curl", "qa-home-curl", home.id, home)] };
  state.programmes.push({ id: "qa-treadmill-programme", name: "Timed cardio QA", startDate: "2028-02-01", endDate: "2028-03-31", periodPolicy: "authored", trainingMode: "progressive", archived: false, version: 1, createdAt: "2028-01-31", updatedAt: "2028-01-31", equipmentProfileId: gym.id, templates: [...templates, saturday] });
  state.activeProgrammeId = "qa-treadmill-programme";
  const previous = templates[1].exercises[0];
  state.sessions.push({ id: "qa-completed-before-addition", templateId: templates[1].id, date: "2028-02-01", readiness: { sleep: "good", energy: "normal", jointPain: false }, completed: true, results: [{ ...createResult(previous, "done", 70, undefined, previous.targetWeightKg, previous.targetWeightKg, previous.targetWeightKg), completedAt: "2028-02-01T12:00:00.000Z" }] });
  for (const exercise of [...templates, saturday].flatMap(template => template.exercises)) state.progression[exercise.id] = initialProgressionState(exercise);
  return state;
}
