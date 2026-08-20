const assert = require("node:assert/strict");
require("./register-typescript.cjs");
const { lastHistoricalPerformance, lastWorkoutContext, whyTargetText } = require("../lib/workout-context.ts");
const { startScreenWakeLock } = require("../lib/screen-wake-lock.ts");

const exercise = { id: "bench-press", name: "Bench Press", muscleGroup: "chest", type: "compound", targetWeightKg: 100, targetSets: 3, targetReps: "6-8", targetRir: 2, restSeconds: 120, durationMinutes: 10, met: 5, note: "Controlled reps", alternatives: [], loadProgression: true, progressionRule: { kind: "double-progression", incrementKg: 2.5 } };
assert.equal(lastWorkoutContext(exercise, { status: "done", attemptedWeightKg: 100, completedWeightKg: 100, targetWeightKg: 100 }, "kg"), "Last time · 100 kg · Done");
assert.equal(lastWorkoutContext(exercise, { status: "failed", attemptedWeightKg: 100, completedWeightKg: 95, targetWeightKg: 100 }, "lb"), "Last time · 220.46 lb attempted · 209.44 lb completed · Failed");
assert.equal(lastWorkoutContext({ ...exercise, targetWeightKg: 0, loadProgression: false }, { status: "done", targetWeightKg: 0 }, "kg"), "Last time · Done");
const progress = { currentTargetWeightKg: 105, lastConfirmedLoadKg: 100, consecutiveDoneCount: 0, consecutiveFailCount: 0, requiredSuccesses: 2, loadIncrementKg: 2.5, progressionMode: "load", equipmentType: "barbell", minimumLoadKg: 0, outcomeHistory: [{ date: "2026-08-01", status: "done", attemptedLoadKg: 100, nextLoadKg: 105, note: "New load", reason: "progress_success_threshold" }], newlyIncreased: true, nextSessionPlan: "increase" };
assert.match(whyTargetText(exercise, progress, "progressive", "2026-08-02"), /Increase earned/);
assert.equal(whyTargetText(exercise, { ...progress, outcomeHistory: [{ ...progress.outcomeHistory[0], reason: "repeat_failed_target" }], nextSessionPlan: "retry" }, "progressive", "2026-08-02"), "Holding after a missed target");
assert.equal(whyTargetText(exercise, progress, "manual", "2026-08-02"), "Manual target");
assert.equal(whyTargetText(exercise, undefined, "progressive", "2026-08-02"), undefined);
const historicalSessions = [
  { id: "prior", templateId: "upper", date: "2026-08-01", completed: true, results: [{ ...exercise, exerciseId: exercise.id, exerciseName: exercise.name, status: "done", completedAt: "2026-08-01T12:00:00.000Z", targetWeightKg: 100, completedWeightKg: 100 }] },
  { id: "current", templateId: "upper", date: "2026-08-02", completed: false, results: [{ ...exercise, exerciseId: exercise.id, exerciseName: exercise.name, status: "failed", completedAt: "2026-08-02T12:00:00.000Z", targetWeightKg: 105 }] }
];
assert.equal(lastHistoricalPerformance(historicalSessions, exercise.id, "2026-08-02", [exercise]).date, "2026-08-01", "last time excludes the current in-progress session");

let requested = 0;
let released = 0;
let resolveRequest;
let visibilityListener;
const fakeDocument = { hidden: false, addEventListener: (_type, listener) => { visibilityListener = listener; }, removeEventListener: () => undefined };
const fakeNavigator = { wakeLock: { request: async () => { requested += 1; return { release: async () => { released += 1; } }; } } };
async function runWakeLockTests() {
  const stop = startScreenWakeLock(fakeNavigator, fakeDocument, true);
  await Promise.resolve();
  assert.equal(requested, 1);
  fakeDocument.hidden = true;
  visibilityListener();
  await Promise.resolve();
  assert.equal(released, 1);
  fakeDocument.hidden = false;
  visibilityListener();
  await Promise.resolve();
  assert.equal(requested, 2);
  stop();
  await Promise.resolve();
  assert.equal(released, 2);
  const pendingNavigator = { wakeLock: { request: () => new Promise((resolve) => { resolveRequest = resolve; }) } };
  const pendingStop = startScreenWakeLock(pendingNavigator, fakeDocument, true);
  await Promise.resolve();
  fakeDocument.hidden = true;
  visibilityListener();
  fakeDocument.hidden = false;
  visibilityListener();
  assert.equal(requested, 2, "a pending wake-lock request is not duplicated by visibility changes");
  resolveRequest({ release: async () => { released += 1; } });
  pendingStop();
  await Promise.resolve();
  startScreenWakeLock(fakeNavigator, fakeDocument, false)();
  const rejectingNavigator = { wakeLock: { request: async () => { throw new Error("unsupported"); } } };
  assert.doesNotThrow(() => startScreenWakeLock(rejectingNavigator, fakeDocument, true)());
  startScreenWakeLock({}, fakeDocument, true)();
  console.log("workout context and wake lock tests passed");
}
runWakeLockTests().catch((error) => { console.error(error); process.exitCode = 1; });
