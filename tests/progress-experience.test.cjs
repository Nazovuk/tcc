require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { bodyMetricDelta, formatMetricDelta, programmeConsistencyOverview, strengthOverview } = require("../lib/progress-experience.ts");
const { bodyMetricTimeline } = require("../lib/body-timeline.ts");
const { defaultSettings, workoutTemplates } = require("../data/seed.ts");
const { workoutRescheduleId } = require("../lib/workout-reschedule.ts");

const base = {
  programmes: [{ id: "programme", name: "Programme", createdAt: "2026-06-01T00:00:00.000Z", updatedAt: "2026-06-01T00:00:00.000Z", version: 1, archived: false, templates: workoutTemplates }],
  activeProgrammeId: "programme",
  sessions: [],
  metrics: [{ id: "legacy-only", date: "2026-07-30", weightKg: 999, waistCm: 999 }],
  bodyMeasurements: [
    { id: "one", date: "2026-07-01", bodyWeightKg: 82, waistCm: 92, bodyFatPct: 20, createdAt: "2026-07-01T12:00:00.000Z" },
    { id: "two", date: "2026-07-08", bodyWeightKg: 81.1, waistCm: 91, createdAt: "2026-07-08T12:00:00.000Z" },
    { id: "three", date: "2026-07-15", bodyWeightKg: 81, waistCm: 90.5, bodyFatPct: 19, createdAt: "2026-07-15T12:00:00.000Z" }
  ],
  settings: defaultSettings,
  exerciseNotes: {}, deloadDates: [], progression: {}, aiCoach: { preferences: {}, provider: {}, reports: [] }
};

assert.deepEqual(bodyMetricDelta(base, "weight"), { current: 81, previous: 81.1, delta: -0.1, date: "2026-07-15" }, "weight comparison uses the immediately previous canonical value only");
assert.deepEqual(bodyMetricTimeline(base, "weight").map((point) => point.value), [82, 81.1, 81], "Body trends and Progress deltas share the canonical check-in timeline");
assert.deepEqual(bodyMetricDelta(base, "waist"), { current: 90.5, previous: 91, delta: -0.5, date: "2026-07-15" }, "waist comparison uses the immediately previous canonical value only");
assert.deepEqual(bodyMetricDelta(base, "bodyFat"), { current: 19, previous: 20, delta: -1, date: "2026-07-15" }, "body-fat comparison skips missing values safely");
assert.equal(formatMetricDelta(-0.9, "kg"), "Down 0.9 kg");
assert.equal(formatMetricDelta(0, "cm"), "No change");
assert.equal(formatMetricDelta(undefined, "%"), "No previous measurement");
assert.equal(bodyMetricDelta({ ...base, bodyMeasurements: [base.bodyMeasurements[0]], metrics: [{ id: "bad", date: "2026-07-31", weightKg: 10, waistCm: 10 }] }, "weight").delta, undefined, "legacy metrics never supply body Progress deltas");

const sessions = [
  { id: "monday", templateId: "upper-strength", date: "2026-07-27", completed: true, readiness: {}, results: [] },
  { id: "optional", templateId: "home-pump", date: "2026-08-01", completed: true, readiness: {}, results: [] },
  { id: "future", templateId: "upper-hypertrophy", date: "2026-07-31", completed: false, readiness: {}, results: [] }
];
const consistency = programmeConsistencyOverview({ ...base, sessions }, new Date(2026, 6, 30, 12));
assert.equal(consistency.current.completedRequired, 1, "completed required workouts are counted");
assert.equal(consistency.current.scheduledRequired, 3, "only required workouts due by today are scheduled");
assert.equal(consistency.current.optionalCompleted, 0, "future optional workouts do not affect the current week");
assert.equal(consistency.current.status, "In Progress", "future sessions are not marked missed");
assert.equal(consistency.weeks.length, 8, "consistency detail is bounded to eight weeks");
assert.equal(consistency.hasActiveProgramme, true);
assert.equal(programmeConsistencyOverview({ ...base, activeProgrammeId: undefined }, new Date(2026, 6, 30, 12)).hasActiveProgramme, false, "consistency requires an explicit active programme");
assert.equal(programmeConsistencyOverview({ ...base, programmes: [{ ...base.programmes[0], archived: true }] }, new Date(2026, 6, 30, 12)).hasActiveProgramme, false, "archived programmes do not drive active consistency");
const fourWeekSessions = ["2026-06-29", "2026-07-06", "2026-07-13", "2026-07-20"].map((date, index) => ({ id: `week-${index}`, templateId: "upper-strength", date, completed: true, readiness: {}, results: [] }));
assert.equal(programmeConsistencyOverview({ ...base, sessions: fourWeekSessions }, new Date(2026, 6, 30, 12)).fourWeekPercentage, 20, "four completed weeks aggregate required-workout completion without counting optional sessions");

{
  const historicalDates = ["2026-07-20", "2026-07-21", "2026-07-23", "2026-07-24", "2026-07-25"];
  const historicalTemplates = ["upper-strength", "arms-delts-pump", "lower-strength", "upper-hypertrophy", "saturday-optional"];
  const completed = historicalDates.map((date, index) => ({ id: `historical-${index}`, templateId: historicalTemplates[index], date, completed: true, readiness: {}, results: [] }));
  const statusFor = (sessions) => programmeConsistencyOverview({ ...base, sessions }, new Date(2026, 6, 27, 12)).weeks.find((week) => week.start === "2026-07-20");
  assert.deepEqual(
    [statusFor(completed).completedRequired, statusFor(completed).scheduledRequired, statusFor(completed).percentage, statusFor(completed).status],
    [5, 5, 100, "Complete"],
    "a fully completed historical week remains Complete"
  );
  assert.deepEqual(
    [statusFor(completed.slice(0, 4)).completedRequired, statusFor(completed.slice(0, 4)).scheduledRequired, statusFor(completed.slice(0, 4)).percentage, statusFor(completed.slice(0, 4)).status],
    [4, 5, 80, "Partial"],
    "a four-of-five historical week is truthfully labelled Partial"
  );
  assert.deepEqual(
    [statusFor(completed.slice(0, 3)).completedRequired, statusFor(completed.slice(0, 3)).scheduledRequired, statusFor(completed.slice(0, 3)).percentage, statusFor(completed.slice(0, 3)).status],
    [3, 5, 60, "Partial"],
    "a three-of-five historical week is truthfully labelled Partial"
  );
  assert.deepEqual(
    [statusFor([]).completedRequired, statusFor([]).scheduledRequired, statusFor([]).percentage, statusFor([]).status],
    [0, 5, 0, "Missed"],
    "a zero-of-five historical week is truthfully labelled Missed"
  );
  const resultBearingIncomplete = { ...completed[3], completed: false, results: [{ exerciseId: "bench-press", status: "done" }] };
  const incomplete = statusFor([...completed.slice(0, 3), resultBearingIncomplete]);
  assert.deepEqual(
    [incomplete.completedRequired, incomplete.scheduledRequired, incomplete.status],
    [3, 5, "Partial"],
    "result-bearing incomplete sessions remain activity rather than completed Consistency occurrences"
  );
  const extraRestDaySession = { ...completed[3], id: "extra-rest-day", date: "2026-07-22", completed: true };
  assert.equal(statusFor([...completed.slice(0, 3), extraRestDaySession]).completedRequired, 3, "extra sessions on authored rest days do not repair a required occurrence");
}

{
  const futureProgramme = { ...base.programmes[0], id: "future", startDate: "2026-08-10" };
  const future = programmeConsistencyOverview({ ...base, programmes: [futureProgramme], activeProgrammeId: futureProgramme.id }, new Date(2026, 7, 5, 12));
  assert.equal(future.hasStarted, false, "future programme consistency remains semantically unavailable");
  assert.equal(future.current, undefined, "future programme does not create a current missed week");
  assert.equal(future.weeks.length, 0, "future programme does not render pre-start history");
}

{
  const youngProgramme = { ...base.programmes[0], id: "young", startDate: "2026-07-20" };
  const young = programmeConsistencyOverview({ ...base, programmes: [youngProgramme], activeProgrammeId: youngProgramme.id }, new Date(2026, 7, 5, 12));
  assert.equal(young.weeks.length, 3, "a young programme only lists applicable programme weeks");
  assert.equal(young.weeks.at(-1).start, "2026-07-20", "the first partial programme week is retained without pre-start sessions");
}

{
  const templates = [...workoutTemplates.slice(0, 4), { ...workoutTemplates[4], optional: true }];
  const optionalProgramme = { ...base.programmes[0], id: "optional-programme", startDate: "2026-08-03", templates };
  const optionalSessions = [
    ...templates.slice(0, 4).map((template, index) => ({ id: `required-${index}`, templateId: template.id, date: `2026-08-0${3 + index}`, completed: true, readiness: {}, results: [] })),
    { id: "optional", templateId: templates[4].id, date: "2026-08-08", completed: true, readiness: {}, results: [] }
  ];
  const overview = programmeConsistencyOverview({ ...base, programmes: [optionalProgramme], activeProgrammeId: optionalProgramme.id, sessions: optionalSessions }, new Date(2026, 7, 9, 12));
  assert.equal(overview.current.completedRequired, 2, "only sessions on the template's authored weekday count as completed occurrences");
  assert.equal(overview.current.scheduledRequired, 4);
  assert.equal(overview.current.optionalCompleted, 1, "optional work remains visible outside the required completion rate");

{
  const mondayTemplate = workoutTemplates.find((template) => template.day === "monday");
  const movedProgramme = { ...base.programmes[0], id: "moved-programme", startDate: "2026-07-27", templates: [mondayTemplate] };
  const movedState = {
    ...base,
    programmes: [movedProgramme],
    activeProgrammeId: movedProgramme.id,
    sessions: [{ id: "moved-session", templateId: "upper-strength", date: "2026-07-29", completed: true, readiness: {}, results: [] }],
    workoutReschedules: [{ id: workoutRescheduleId(movedProgramme.id, "2026-07-27", "upper-strength"), programmeId: movedProgramme.id, sourceDate: "2026-07-27", sourceTemplateId: "upper-strength", targetDate: "2026-07-29" }]
  };
  const moved = programmeConsistencyOverview(movedState, new Date(2026, 6, 29, 12));
  const authored = programmeConsistencyOverview({ ...movedState, workoutReschedules: [], sessions: [] }, new Date(2026, 6, 29, 12));
  assert.equal(moved.current.scheduledRequired, authored.current.scheduledRequired, "a same-week required move preserves the effective denominator");
  assert.equal(moved.current.completedRequired, 1, "a moved-in completion counts on its target date");
  assert.equal(moved.current.status, "In Progress", "a moved-away source is not treated as a missed workout");
}

{
  const mondayTemplate = workoutTemplates.find((template) => template.day === "monday");
  const crossWeekProgramme = { ...base.programmes[0], id: "cross-week-programme", startDate: "2026-08-03", templates: [mondayTemplate] };
  const crossWeekState = {
    ...base,
    programmes: [crossWeekProgramme],
    activeProgrammeId: crossWeekProgramme.id,
    sessions: [{ id: "cross-week-session", templateId: "upper-strength", date: "2026-08-10", completed: true, readiness: {}, results: [] }],
    workoutReschedules: [{ id: workoutRescheduleId(crossWeekProgramme.id, "2026-08-03", "upper-strength"), programmeId: crossWeekProgramme.id, sourceDate: "2026-08-03", sourceTemplateId: "upper-strength", targetDate: "2026-08-10" }]
  };
  const crossWeek = programmeConsistencyOverview(crossWeekState, new Date(2026, 7, 10, 12));
  const sourceWeek = crossWeek.weeks.find((week) => week.start === "2026-08-03");
  const targetWeek = crossWeek.weeks.find((week) => week.start === "2026-08-10");
  assert.equal(sourceWeek.scheduledRequired, 1, "the source week loses the moved required occurrence");
  assert.equal(targetWeek.scheduledRequired, 1, "the target physical week owns the moved required occurrence");
  assert.equal(targetWeek.completedRequired, 1, "a completed cross-week move counts once in the target week");
}
}

{
  const programmeA = { ...base.programmes[0], id: "programme-a", startDate: "2026-05-24" };
  const programmeB = { ...base.programmes[0], id: "programme-b", startDate: "2026-08-03", templates: workoutTemplates.map((template) => ({ ...template, id: `programme-b-${template.id}` })) };
  const stateForSwitching = {
    ...base,
    programmes: [programmeA, programmeB],
    activeProgrammeId: programmeA.id,
    sessions: [{ id: "a-session", templateId: "upper-strength", date: "2026-08-03", completed: true, readiness: {}, results: [] }]
  };
  const before = JSON.stringify({ sessions: stateForSwitching.sessions, progression: stateForSwitching.progression });
  const forA = programmeConsistencyOverview(stateForSwitching, new Date(2026, 7, 5, 12));
  const forB = programmeConsistencyOverview({ ...stateForSwitching, activeProgrammeId: programmeB.id }, new Date(2026, 7, 5, 12));
  assert.equal(forA.current.completedRequired, 1);
  assert.equal(forB.current.completedRequired, 0, "switching programmes isolates required completion by programme template identity");
  assert.equal(forB.weeks.at(-1).start, "2026-08-03", "programme B history never reaches before its own start date");
  assert.equal(JSON.stringify({ sessions: stateForSwitching.sessions, progression: stateForSwitching.progression }), before, "programme switching calculations do not mutate history or progression");
}

const bench = workoutTemplates.flatMap((template) => template.exercises).find((exercise) => exercise.id === "bench-press");
const strength = strengthOverview({ ...base, sessions: [
  { id: "strength-one", templateId: "upper-strength", date: "2026-07-06", completed: true, readiness: {}, results: [{ exerciseId: bench.id, exerciseName: bench.name, status: "done", completedAt: "2026-07-06T12:00:00.000Z", targetWeightKg: 70, completedWeightKg: 70, nextWeightKg: 70, calories: 1 }] },
  { id: "strength-two", templateId: "upper-strength", date: "2026-07-13", completed: true, readiness: {}, results: [{ exerciseId: bench.id, exerciseName: bench.name, status: "done", completedAt: "2026-07-13T12:00:00.000Z", targetWeightKg: 72.5, completedWeightKg: 72.5, nextWeightKg: 72.5, calories: 1 }] }
] }, workoutTemplates, "2026-07-30");
assert.equal(strength.improving, 1, "strength summary uses successful completed loads only");
assert.equal(strength.strongestImprovement.name, "Bench Press");
const attentionStrength = strengthOverview({ ...base, sessions: [
  { id: "attention-one", templateId: "upper-strength", date: "2026-07-06", completed: true, readiness: {}, results: [{ exerciseId: bench.id, exerciseName: bench.name, status: "done", completedAt: "2026-07-06T12:00:00.000Z", targetWeightKg: 70, completedWeightKg: 70, nextWeightKg: 70, calories: 1 }] },
  { id: "attention-two", templateId: "upper-strength", date: "2026-07-13", completed: true, readiness: {}, results: [{ exerciseId: bench.id, exerciseName: bench.name, status: "done", completedAt: "2026-07-13T12:00:00.000Z", targetWeightKg: 70, completedWeightKg: 70, nextWeightKg: 70, calories: 1 }] }
], progression: { [bench.id]: { nextSessionPlan: "retry", outcomeHistory: [{ date: "2026-07-13", status: "failed", attemptedLoadKg: 72.5, nextLoadKg: 70, note: "Not completed", reason: "reduce_repeated_failures" }] } } }, workoutTemplates, "2026-07-30");
assert.equal(attentionStrength.attention, 1, "Needs Attention classification remains unchanged for a canonical retry state");
assert.equal(attentionStrength.attentionExample.name, "Bench Press", "Strength overview exposes one factual attention example without changing counts");
assert.equal(attentionStrength.attentionExample.actionability.kind, "target-reduced", "attention context uses the persisted repeated-failure reason");
const plannedDeloadStrength = strengthOverview({ ...base, sessions: [
  { id: "deload-one", templateId: "upper-strength", date: "2026-07-06", completed: true, readiness: {}, results: [{ exerciseId: bench.id, exerciseName: bench.name, status: "done", completedAt: "2026-07-06T12:00:00.000Z", targetWeightKg: 72.5, completedWeightKg: 72.5, nextWeightKg: 72.5, calories: 1 }] },
  { id: "deload-two", templateId: "upper-strength", date: "2026-07-13", completed: true, readiness: {}, results: [{ exerciseId: bench.id, exerciseName: bench.name, status: "done", completedAt: "2026-07-13T12:00:00.000Z", targetWeightKg: 70, completedWeightKg: 70, nextWeightKg: 70, calories: 1 }] }
], progression: { [bench.id]: { deloadUntilDate: "2026-08-01", outcomeHistory: [] } } }, workoutTemplates, "2026-07-30");
assert.equal(plannedDeloadStrength.attention, 0, "an intentional active deload is not presented as adverse attention");
assert.equal(plannedDeloadStrength.holding, 1, "an intentional active deload remains visible as planned holding context");
assert.equal(plannedDeloadStrength.plannedDeloadExample.name, "Bench Press", "Strength overview exposes planned deload context without changing history");
const inactiveProgramme = { id: "inactive-programme", name: "Inactive Programme", createdAt: "2026-06-01T00:00:00.000Z", updatedAt: "2026-06-01T00:00:00.000Z", version: 1, archived: false, templates: [] };
const crossProgrammeState = { ...base, programmes: [...base.programmes, inactiveProgramme], sessions: [
  { id: "strength-one", templateId: "upper-strength", date: "2026-07-06", completed: true, readiness: {}, results: [{ exerciseId: bench.id, exerciseName: bench.name, status: "done", completedAt: "2026-07-06T12:00:00.000Z", targetWeightKg: 70, completedWeightKg: 70, nextWeightKg: 70, calories: 1 }] },
  { id: "strength-two", templateId: "upper-strength", date: "2026-07-13", completed: true, readiness: {}, results: [{ exerciseId: bench.id, exerciseName: bench.name, status: "done", completedAt: "2026-07-13T12:00:00.000Z", targetWeightKg: 72.5, completedWeightKg: 72.5, nextWeightKg: 72.5, calories: 1 }] }
] };
assert.deepEqual(
  strengthOverview({ ...crossProgrammeState, activeProgrammeId: "programme" }, workoutTemplates, "2026-07-30"),
  strengthOverview({ ...crossProgrammeState, activeProgrammeId: inactiveProgramme.id }, workoutTemplates, "2026-07-30"),
  "historical Strength summary is invariant when only activeProgrammeId changes"
);
assert.notEqual(
  programmeConsistencyOverview({ ...crossProgrammeState, activeProgrammeId: "programme" }, new Date(2026, 6, 30, 12)).current.scheduledRequired,
  programmeConsistencyOverview({ ...crossProgrammeState, activeProgrammeId: inactiveProgramme.id }, new Date(2026, 6, 30, 12)).current.scheduledRequired,
  "Consistency remains deliberately scoped to the current active programme"
);

const dashboard = fs.readFileSync("components/strength-progress-dashboard.tsx", "utf8");
assert.match(dashboard, /\["overview", "strength", "body", "consistency"\]/, "detail navigation includes the four Progress views");
assert.match(dashboard, /See whether your training, body measurements and consistency/, "overview has the intended supporting explanation");
assert.match(dashboard, /canonicalBodyCheckIns\(state\)/, "Body detail reads canonical check-ins");
assert.doesNotMatch(dashboard, /state\.metrics/, "Progress screen does not read legacy metrics");
assert.match(dashboard, /Body analytics/, "Body detail uses the professional analytics summary card");
assert.match(dashboard, /BODY_ANALYTICS_RANGES/, "Body analytics renders the canonical timeline range controls");
const bodyAnalytics = fs.readFileSync("lib/body-analytics.ts", "utf8");
assert.match(bodyAnalytics, /30 Days/, "Body analytics provides the 30-day range");
assert.match(bodyAnalytics, /6 Months/, "Body analytics provides the six-month range");
assert.match(dashboard, /Initial Assessment/, "Body analytics provides a baseline marker");
assert.match(dashboard, /body-analytics-fill/, "Body analytics chart includes a restrained area fill");
assert.match(dashboard, /role=\"button\" tabIndex=\{0\}/, "Body analytics points support keyboard and touch selection");
assert.match(dashboard, /Average weekly change/, "Body analytics interpretation is deterministic and explanatory");
assert.match(dashboard, /BODY_ANALYTICS_PRIMARY_METRICS/, "Weight, Waist and Body Fat use a dedicated primary metric control");
assert.match(dashboard, /BODY_ANALYTICS_SECONDARY_METRICS/, "secondary body measurements are separated from primary controls");
assert.match(dashboard, /More metrics/, "secondary measurements are accessed through one compact control");
assert.match(dashboard, /mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-md bg-white\/10/, "Body analytics keeps all three summary signals in one compact row");
assert.match(dashboard, /grid-cols-4.*aria-label="Progress sections"/, "Progress domain navigation stays on one compact row");
assert.match(dashboard, /role="group" aria-label="Strength progress chart/, "interactive Strength points are not nested inside an atomic image role");
assert.match(dashboard, /role="group" aria-label=\{`\$\{label\} trend chart`\}/, "interactive Body points are not nested inside an atomic image role");
assert.match(dashboard, /className="contents" role="tablist" aria-label="Primary body metrics"/, "Body's More metrics disclosure stays outside the primary tablist semantics");
assert.doesNotMatch(dashboard, /text-right text-xs text-white\/55">\{goalDistance\}/, "target distance is not duplicated above the canonical KPI");
assert.match(dashboard, /Average weekly change · \$\{selectedRangeLabel\}/, "the compact rate signal names the selected range");
assert.match(dashboard, /measurementContextOpen/, "measurement context is an ephemeral disclosure");
assert.match(dashboard, /Measurement context/, "measurement provenance has one named disclosure");
assert.match(dashboard, /aria-controls="progress-measurement-context"/, "measurement context has an accessible relationship");
assert.match(dashboard, /min-h-11 w-full justify-between/, "Manage in Body remains a touch-safe visible action");
assert.match(dashboard, /\{ id: "hip", label: "Hips" \}/, "More metrics includes hip measurements");
assert.match(dashboard, /Left upper arm/, "More metrics exposes left upper arm independently");
assert.match(dashboard, /Right upper arm/, "More metrics exposes right upper arm independently");
assert.match(dashboard, /Left thigh/, "More metrics exposes left thigh independently");
assert.match(dashboard, /Right thigh/, "More metrics exposes right thigh independently");
assert.match(dashboard, /pointChangeLabel/, "chart point details include the change from the previous point");
assert.match(dashboard, /onPointerEnter/, "desktop pointer hover reveals chart-point details");
assert.match(dashboard, /onClick=\{\(event\) => \{ event\.stopPropagation\(\); setActivePoint\(index\); \}\}/, "mobile taps select and retain a chart point");
assert.match(dashboard, /aria-label=\{`\$\{formatDate/, "chart points expose date, value, change and source to assistive technology");
assert.match(dashboard, /At least two observations are needed to show a trend/, "single-point charts remain honest");
assert.match(dashboard, /VisualProgressPanel/, "Progress > Body includes the existing private Visual Progress comparison surface");
assert.match(dashboard, /mode="analysis"/, "Progress uses Visual Progress in analysis mode without duplicating data entry");
assert.match(dashboard, /Manage in Body/, "recent check-ins route users to the Body management surface");
assert.match(dashboard, /<details key=\{record\.id\}/, "recent check-ins expose concise expandable details");
assert.match(dashboard, /onSetVisualBaseline/, "Progress and Body share the canonical visual baseline selector");
assert.match(dashboard, /Training activity/, "Consistency includes the compact training activity disclosure");
assert.match(dashboard, /week\.status === "Partial"/, "historical partial weeks use a neutral truthful status branch");
assert.match(dashboard, /week\.status === "Missed"/, "zero-completion historical weeks retain a distinct missed status branch");
assert.match(dashboard, /12 weeks/, "training activity is bounded to twelve weeks");
assert.match(dashboard, /month !== previousMonth/, "training activity suppresses repeated adjacent month labels without changing dates");
assert.match(dashboard, /formatDate\(day\.date\)/, "training activity cells expose date and activity context");
assert.match(dashboard, /day\.future\) return <span[^>]+title=[^>]+className=\{className\}/, "future activity cells remain passive titled spans without prohibited ARIA");
assert.match(dashboard, /return <button[^>]+aria-label=\{`\$\{formatDate\(day\.date\)\}, \$\{context\}`\}/, "interactive activity cells retain their accessible names");
assert.match(dashboard, /handleCellKeyDown/, "training activity cells support keyboard navigation");
assert.doesNotMatch(dashboard, /streak/i, "training activity does not introduce streak semantics");

console.log("progress experience tests passed");
