const assert = require("node:assert/strict");
require("./register-typescript.cjs");

const { evaluateWorkoutIntegrity, latestVisibleWorkoutIntegrityIssue, POST_P0_WORKOUT_OBSERVATION_DATE } = require("../lib/workout-integrity.ts");

const exercises = Array.from({ length: 15 }, (_, index) => ({
  id: `exercise-${index + 1}`,
  name: `Exercise ${index + 1}`,
  muscleGroup: "chest",
  type: "compound",
  targetWeightKg: 50,
  targetSets: 3,
  targetReps: "8",
  targetRir: 2,
  restSeconds: 90,
  durationMinutes: 6,
  met: 5,
  note: "",
  alternatives: [],
  progressionRule: { kind: "double-progression", incrementKg: 2.5 }
}));
const template = { id: "template", day: "monday", title: "Integrity Session", focus: "Test", exercises };
const state = {
  programmes: [{ id: "programme", name: "Programme", createdAt: "2026-09-01T00:00:00.000Z", updatedAt: "2026-09-01T00:00:00.000Z", archived: false, version: 1, templates: [template] }],
  activeProgrammeId: "programme",
  workoutReschedules: [], sessions: [], metrics: [], settings: {}, exerciseNotes: {}, deloadDates: [], progression: {}, aiCoach: {}
};
const result = (index, date = "2026-09-14", status = "done") => ({ exerciseId: exercises[index].id, exerciseName: exercises[index].name, status, completedAt: `${date}T12:00:00.000Z`, targetWeightKg: 50, nextWeightKg: 50, calories: 10 });
const session = (overrides = {}) => ({ id: "session", templateId: template.id, date: "2026-09-14", readiness: {}, results: exercises.map((_, index) => result(index)), completed: true, ...overrides });
const evaluate = (candidate, today = "2026-09-15") => evaluateWorkoutIntegrity({ ...state, sessions: [candidate] }, today)[0];

assert.equal(POST_P0_WORKOUT_OBSERVATION_DATE, "2026-09-13");
assert.equal(evaluate(session()).status, "HEALTHY_COMPLETE", "a complete coherent session is healthy");
assert.equal(evaluate(session({ date: "2026-09-15", completed: false, results: [result(0, "2026-09-15")] }), "2026-09-15").status, "HEALTHY_IN_PROGRESS", "today's partial session is healthy");
assert.equal(evaluate(session({ completed: false, results: [result(0), result(1)] })).status, "HEALTHY_IN_PROGRESS", "a genuinely abandoned low-coverage session is not accused of data loss");

const completedGap = evaluate(session({ results: exercises.slice(0, 14).map((_, index) => result(index)) }));
assert.equal(completedGap.status, "CORRUPT_OR_CONTRADICTORY");
assert.ok(completedGap.reasonCodes.includes("COMPLETED_RESULT_GAP"));
assert.ok(evaluate(session({ results: [...exercises.map((_, index) => result(index)), result(0)] })).reasonCodes.includes("DUPLICATE_EXERCISE_RESULT"));
assert.ok(evaluate(session({ results: [{ ...result(0), exerciseId: "unknown" }] })).reasonCodes.includes("UNKNOWN_EXERCISE_RESULT"));
assert.ok(evaluate(session({ results: [{ ...result(0), exerciseId: "other-known" }] }), "2026-09-15").reasonCodes.includes("UNKNOWN_EXERCISE_RESULT"));
assert.ok(evaluate(session({ results: exercises.map((_, index) => result(index, "2026-09-15")) })).reasonCodes.includes("SESSION_DATE_MISMATCH"));

const wrongTemplate = { ...template, id: "other-template", exercises: [{ ...exercises[0], id: "other-known" }] };
const wrongTemplateState = { ...state, programmes: [{ ...state.programmes[0], templates: [template, wrongTemplate] }], sessions: [session({ results: [{ ...result(0), exerciseId: "other-known" }] })] };
assert.ok(evaluateWorkoutIntegrity(wrongTemplateState, "2026-09-15")[0].reasonCodes.includes("SESSION_TEMPLATE_MISMATCH"));

const progressionMismatchState = { ...state, progression: { [exercises[14].id]: { outcomeHistory: [{ date: "2026-09-14", status: "done" }] } }, sessions: [session({ completed: false, results: exercises.slice(0, 14).map((_, index) => result(index)) })] };
assert.ok(evaluateWorkoutIntegrity(progressionMismatchState, "2026-09-15")[0].reasonCodes.includes("PROGRESSION_RESULT_MISMATCH"), "a progression outcome without its result is a proven contradiction");

assert.equal(evaluate(session({ completed: false, results: exercises.slice(0, 5).map((_, index) => result(index)) })).status, "HEALTHY_IN_PROGRESS", "5/15 is an ordinary abandoned partial session");
assert.equal(evaluate(session({ completed: false, results: exercises.slice(0, 12).map((_, index) => result(index)) })).status, "REVIEW_REQUIRED", "high-coverage post-P0 12/15 is review-required without claiming loss");

const sixExerciseTemplate = { ...template, exercises: exercises.slice(0, 6) };
const sixExerciseState = { ...state, programmes: [{ ...state.programmes[0], templates: [sixExerciseTemplate] }], sessions: [session({ completed: false, results: exercises.slice(0, 5).map((_, index) => result(index)) })] };
assert.equal(evaluateWorkoutIntegrity(sixExerciseState, "2026-09-15")[0].status, "REVIEW_REQUIRED", "post-P0 5/6 is review-required");
const thirteenOfFifteen = session({ completed: false, results: exercises.slice(0, 13).map((_, index) => result(index)) });
assert.equal(evaluate(thirteenOfFifteen).status, "REVIEW_REQUIRED", "post-P0 13/15 is review-required");
assert.equal(evaluate(session({ date: "2026-09-10", results: exercises.slice(0, 13).map((_, index) => result(index, "2026-09-10")), completed: false })).status, "IGNORED_PRE_P0", "pre-P0 historical incompletes are ignored");
assert.equal(evaluateWorkoutIntegrity({ ...state, sessions: [] }, "2026-09-15").length, 0, "a skipped workout with no session creates no finding");
assert.equal(evaluate(session({ results: exercises.map((_, index) => result(index, "2026-09-14", index === 0 ? "failed" : "done")) })).status, "HEALTHY_COMPLETE", "Fail is a valid recorded result");
assert.equal(latestVisibleWorkoutIntegrityIssue([evaluate(thirteenOfFifteen)], true), undefined, "offline durable queued sessions do not false-positive before reconciliation");
assert.equal(latestVisibleWorkoutIntegrityIssue([completedGap], true), undefined, "Cloud-pending sessions do not warn before canonical readback settles");
assert.equal(latestVisibleWorkoutIntegrityIssue([evaluate(thirteenOfFifteen)], false)?.status, "REVIEW_REQUIRED", "a settled review finding becomes visible");
assert.equal(evaluate(session()).status, "HEALTHY_COMPLETE", "stale-hydration protected and final-reload canonical sessions remain healthy");

console.log("workout integrity tests passed");
