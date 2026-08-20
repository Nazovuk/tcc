require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const { defaultSettings } = require("../data/seed.ts");
const { migratePackage2State } = require("../lib/state-migration.ts");
const {
  cancelWorkoutReschedule,
  effectiveWeekSummary,
  effectiveWorkoutConsistency,
  normaliseWorkoutReschedules,
  resolveEffectiveWorkoutForDate,
  upsertWorkoutReschedule,
  validateWorkoutReschedule,
  workoutRescheduleId
} = require("../lib/workout-reschedule.ts");

const monday = { id: "monday-template", day: "monday", title: "Push", focus: "Press", exercises: [] };
const wednesday = { id: "wednesday-template", day: "wednesday", title: "Pull", focus: "Row", exercises: [] };
const optionalFriday = { id: "optional-friday", day: "friday", title: "Optional Walk", focus: "Easy", optional: true, exercises: [] };
const programme = {
  id: "programme-a", name: "A", createdAt: "2026-08-01T00:00:00.000Z", updatedAt: "2026-08-01T00:00:00.000Z",
  startDate: "2026-08-03", durationWeeks: 3, version: 1, archived: false, templates: [monday, wednesday, optionalFriday]
};
const base = {
  schemaVersion: 7, programmes: [programme], activeProgrammeId: programme.id, workoutReschedules: [], sessions: [],
  metrics: [], settings: { ...defaultSettings, targetDate: "2026-08-23" }, exerciseNotes: {}, deloadDates: [], progression: {}, aiCoach: {}
};

assert.deepEqual(normaliseWorkoutReschedules(undefined), [], "missing legacy reschedule state defaults to empty");
assert.deepEqual(normaliseWorkoutReschedules([
  { id: workoutRescheduleId("programme-a", "2026-08-05", "wednesday-template"), programmeId: "programme-a", sourceDate: "2026-08-05", sourceTemplateId: "wednesday-template", targetDate: "2026-08-06" },
  { id: "bad", programmeId: "programme-a", sourceDate: "2026-08-05", sourceTemplateId: "wednesday-template", targetDate: "2026-08-06" },
  { id: "bad-date", programmeId: "programme-a", sourceDate: "2026-02-30", sourceTemplateId: "wednesday-template", targetDate: "2026-08-06" }
]).length, 1, "malformed or non-deterministic entries are discarded");
assert.equal(migratePackage2State({ programmes: [programme], activeProgrammeId: programme.id }).workoutReschedules.length, 0, "old states migrate without mutating programme data");

assert.equal(resolveEffectiveWorkoutForDate(base, "2026-08-03").kind, "authored", "authored weekday resolves normally");
assert.equal(resolveEffectiveWorkoutForDate(base, "2026-08-04").kind, "rest", "empty weekday remains rest");
assert.equal(resolveEffectiveWorkoutForDate({ ...base, activeProgrammeId: "missing" }, "2026-08-03").kind, "rest", "no active programme has no effective workout");
assert.equal(validateWorkoutReschedule({ ...base, programmes: [{ ...programme, startDate: "2026-08-10" }] }, "2026-08-05", wednesday.id, "2026-08-06", "2026-08-03").reason, "source-outside-programme", "pre-start source is blocked");
const validation = validateWorkoutReschedule(base, "2026-08-05", wednesday.id, "2026-08-06", "2026-08-03");
assert.equal(validation.ok, true, "a future required workout can move onto an empty rest day");
const moved = validation.ok ? validation.value : undefined;
const movedState = moved ? upsertWorkoutReschedule(base, moved) : base;
assert.equal(resolveEffectiveWorkoutForDate(movedState, "2026-08-05").kind, "moved-away", "source becomes a neutral moved-away occurrence");
assert.equal(resolveEffectiveWorkoutForDate(movedState, "2026-08-06").kind, "moved-in", "target becomes the effective workout");
assert.equal(resolveEffectiveWorkoutForDate(movedState, "2026-08-06").template.id, wednesday.id, "moved-in preserves the source template ID");
assert.equal(validateWorkoutReschedule(base, "2026-08-05", wednesday.id, "2026-08-03", "2026-08-03").ok, false, "past target is blocked");
assert.equal(validateWorkoutReschedule(base, "2026-08-05", wednesday.id, "2026-08-07", "2026-08-03").reason, "target-occupied", "required or optional authored targets are blocked");
assert.equal(validateWorkoutReschedule({ ...base, sessions: [{ id: "s", templateId: wednesday.id, date: "2026-08-05", completed: false, results: [{}], readiness: {} }] }, "2026-08-05", wednesday.id, "2026-08-06", "2026-08-03").reason, "source-has-results", "source results block moving");
assert.equal(validateWorkoutReschedule({ ...base, sessions: [{ id: "s", templateId: wednesday.id, date: "2026-08-05", completed: true, results: [], readiness: {} }] }, "2026-08-05", wednesday.id, "2026-08-06", "2026-08-03").reason, "source-completed", "completed source is blocked");
assert.equal(validateWorkoutReschedule({ ...base, sessions: [{ id: "s", templateId: wednesday.id, date: "2026-08-06", completed: true, results: [], readiness: {} }] }, "2026-08-05", wednesday.id, "2026-08-06", "2026-08-03").reason, "target-completed", "completed target is blocked");
assert.equal(validateWorkoutReschedule({ ...base, sessions: [{ id: "s", templateId: wednesday.id, date: "2026-08-06", completed: false, results: [{}], readiness: {} }] }, "2026-08-05", wednesday.id, "2026-08-06", "2026-08-03").reason, "target-has-results", "target results are blocked");
assert.equal(validateWorkoutReschedule({ ...base, sessions: [{ id: "s", templateId: wednesday.id, date: "2026-08-06", completed: false, results: [], readiness: {} }] }, "2026-08-05", wednesday.id, "2026-08-06", "2026-08-03").reason, "target-session-exists", "an existing target session is blocked");
const optionalMove = validateWorkoutReschedule(base, "2026-08-07", optionalFriday.id, "2026-08-09", "2026-08-03");
assert.equal(optionalMove.ok, true, "optional workout can move to an empty date");
if (optionalMove.ok) {
  const optionalState = upsertWorkoutReschedule(base, optionalMove.value);
  assert.equal(resolveEffectiveWorkoutForDate(optionalState, "2026-08-09").optional, true, "optional move remains optional");
  assert.equal(effectiveWeekSummary(optionalState, "2026-08-09").planned, 2, "optional move does not enter the required denominator");
}

const crossWeekBase = { ...base, programmes: [{ ...programme, templates: [wednesday] }] };
const crossWeekValidation = validateWorkoutReschedule(crossWeekBase, "2026-08-05", wednesday.id, "2026-08-16", "2026-08-03");
assert.equal(crossWeekValidation.ok, true, "forward cross-week moves are allowed");
const crossWeekState = crossWeekValidation.ok ? upsertWorkoutReschedule(crossWeekBase, crossWeekValidation.value) : crossWeekBase;
assert.deepEqual(effectiveWeekSummary(crossWeekState, "2026-08-05"), { completed: 0, planned: 0 }, "source week loses the moved required occurrence");
assert.deepEqual(effectiveWeekSummary(crossWeekState, "2026-08-16"), { completed: 0, planned: 2 }, "target week owns the moved required occurrence alongside its authored occurrences");
assert.equal(effectiveWorkoutConsistency(crossWeekState, new Date("2026-08-12T12:00:00")), 0, "future moved targets are not completed prematurely");
const completedCrossWeek = { ...crossWeekState, sessions: [{ id: "target-session", templateId: wednesday.id, date: "2026-08-16", completed: true, results: [], readiness: {} }] };
assert.equal(effectiveWorkoutConsistency(completedCrossWeek, new Date("2026-08-17T12:00:00")), 50, "completed moved target counts once alongside later authored occurrences");

const restored = cancelWorkoutReschedule(crossWeekState, crossWeekValidation.ok ? crossWeekValidation.value.id : "missing");
assert.equal(restored.workoutReschedules.length, 0, "cancellation removes an unstarted override");
assert.equal(resolveEffectiveWorkoutForDate(restored, "2026-08-05").kind, "authored", "cancellation restores the authored source");
assert.equal(resolveEffectiveWorkoutForDate(restored, "2026-08-16").kind, "rest", "cancellation restores the target state");
assert.deepEqual(base.programmes, movedState.programmes, "moving does not mutate authored programme data");
assert.equal(movedState.sessions.length, 0, "moving creates no history session");

const programmeB = { ...programme, id: "programme-b", templates: [{ ...monday, id: "b-monday" }] };
const switched = { ...crossWeekState, programmes: [crossWeekState.programmes[0], programmeB], activeProgrammeId: programmeB.id };
assert.equal(resolveEffectiveWorkoutForDate(switched, "2026-08-05").kind, "rest", "inactive programme moves do not contaminate active programme scheduling");
assert.equal(resolveEffectiveWorkoutForDate({ ...switched, activeProgrammeId: programme.id }, "2026-08-16").kind, "moved-in", "switching back resumes a valid programme-specific move");
assert.equal(validateWorkoutReschedule(movedState, "2026-08-10", monday.id, "2026-08-06", "2026-08-03").reason, "target-rescheduled", "a target already involved in another move is blocked");
const movedAgain = validateWorkoutReschedule(movedState, "2026-08-05", wednesday.id, "2026-08-09", "2026-08-03", moved?.id);
assert.equal(movedAgain.ok, true, "the same source can be moved again while excluding its own old target");
if (movedAgain.ok) assert.equal(upsertWorkoutReschedule(movedState, movedAgain.value).workoutReschedules.length, 1, "re-moving updates one deterministic override");
const archived = { ...movedState, programmes: [{ ...programme, archived: true }] };
assert.equal(resolveEffectiveWorkoutForDate(archived, "2026-08-06").kind, "rest", "archived programmes cannot drive effective scheduling");
const editedTemplate = { ...movedState, programmes: [{ ...programme, templates: [{ ...wednesday, day: "thursday" }] }] };
assert.equal(resolveEffectiveWorkoutForDate(editedTemplate, "2026-08-05").kind, "rest", "weekday edits orphan the override rather than mapping by name");
assert.equal(editedTemplate.workoutReschedules.length, 1, "orphaned overrides remain retained for safe inspection and restore");
assert.equal(validateWorkoutReschedule(base, "2026-08-05", wednesday.id, "2026-08-06", "2026-08-03").ok, true, "same source can be validated for a first move");
assert.equal(cancelWorkoutReschedule({ ...movedState, sessions: [{ id: "target", templateId: wednesday.id, date: "2026-08-06", completed: true, results: [], readiness: {} }] }, moved?.id || "missing").workoutReschedules.length, 1, "completed moved occurrences cannot be cancelled");
assert.deepEqual(movedState.progression, base.progression, "moving does not mutate progression history");

console.log("workout reschedule tests passed");
