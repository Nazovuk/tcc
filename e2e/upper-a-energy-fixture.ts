import { treadmillFixture } from "./treadmill-fixture";

export function upperAEnergyFixture() {
  const state = treadmillFixture(true);
  state.settings = { ...state.settings, bodyweightKg: 82, showCalories: true };
  const monday = state.programmes.at(-1)!.templates.find((t) => t.day === "monday")!;
  monday.title = "Upper A";
  const [lift, walk] = monday.exercises;
  monday.exercises = [
    ...Array.from({ length: 7 }, (_, i) => ({
      ...lift, id: `qa-upper-a-lift-${i}`, targetSets: 3, targetReps: "8–12", restSeconds: 75, durationMinutes: 1
    })),
    { ...walk, name: "Treadmill Walk" }
  ];
  return state;
}
