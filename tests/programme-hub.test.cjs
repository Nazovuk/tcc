require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { defaultSettings, workoutTemplates } = require("../data/seed.ts");
const { programmeHubData } = require("../lib/programme-hub.ts");

const state = {
  templates: workoutTemplates,
  settings: defaultSettings,
  sessions: [
    { id: "mon", date: "2026-08-03", templateId: "upper-strength", completed: true, readiness: {}, results: [] },
    { id: "tue", date: "2026-08-04", templateId: "arms-delts-pump", completed: true, readiness: {}, results: [] }
  ]
};

function programmeState(programme, sessions = []) {
  return { programmes: [programme], activeProgrammeId: programme.id, sessions, settings: defaultSettings };
}

function programme(id, startDate, templates = workoutTemplates) {
  return { id, name: id, createdAt: "2026-08-01T00:00:00.000Z", updatedAt: "2026-08-01T00:00:00.000Z", startDate, version: 1, archived: false, templates };
}

{
  const programme = programmeHubData(state, "2026-08-05");
  assert.equal(programme.programmeName, "Transformation Command Center");
  assert.deepEqual(programme.weeklyCompletion, { completed: 2, planned: 5 });
  assert.equal(programme.next.date, "2026-08-06", "rest-day hub points to the next actual programmed session");
  assert.equal(programme.next.template.title, "Lower Strength + Posterior");
  assert.equal(programme.week.find((day) => day.date === "2026-08-03").completed, true);
  assert.equal(programme.week.find((day) => day.date === "2026-08-05").template, undefined, "rest days remain real rest states");
}

{
  const viewedWeek = programmeHubData(state, "2026-08-03", "2026-08-08");
  assert.equal(viewedWeek.week[0].date, "2026-08-03", "Today week strip can anchor on the selected date's week");
  assert.equal(viewedWeek.week[0].isToday, true, "actual Today remains distinct from the selected week anchor");
  assert.equal(viewedWeek.week[5].date, "2026-08-08", "selected-date week contains all seven calendar days");
}

{
  const programme = programmeHubData(state, "2026-08-03");
  assert.equal(programme.next.date, "2026-08-06", "completed sessions do not remain the next workout");
}

{
  const pendingToday = programmeHubData({ ...state, sessions: state.sessions.slice(1) }, "2026-08-03");
  assert.equal(pendingToday.next.date, "2026-08-03", "an incomplete scheduled today session is the next workout without exposing a launch action");
}

{
  const started = programmeHubData(programmeState(programme("young", "2026-08-03")), "2026-08-10");
  assert.equal(started.currentWeek, 2, "programme week one begins on the programme start date");
  const future = programmeHubData(programmeState(programme("future", "2026-08-10")), "2026-08-05");
  assert.equal(future.currentWeek, undefined, "a future programme has no fabricated current week");
  assert.deepEqual(future.weeklyCompletion, { completed: 0, planned: 0 }, "a future programme has no pre-start Plan denominator");
  assert.equal(future.week.every((day) => !day.template), true, "Plan does not render pre-start workouts");
  assert.equal(future.next.date, "2026-08-10", "the next workout is constrained by the programme start date");
}

{
  const templates = [...workoutTemplates.slice(0, 4), { ...workoutTemplates[4], optional: true }];
  const sessions = [
    ...templates.slice(0, 4).map((template, index) => ({ id: `required-${index}`, date: `2026-08-0${3 + index}`, templateId: template.id, completed: true, readiness: {}, results: [] })),
    { id: "optional", date: "2026-08-08", templateId: templates[4].id, completed: true, readiness: {}, results: [] }
  ];
  const data = programmeHubData(programmeState(programme("optional-parity", "2026-08-03", templates), sessions), "2026-08-09");
  assert.deepEqual(data.weeklyCompletion, { completed: 2, planned: 4 }, "Plan counts completed effective required occurrences and excludes an optional session");
}

{
  const programmeA = programme("programme-a", "2026-08-03", [{ ...workoutTemplates[0], id: "programme-a-day" }]);
  const programmeB = { ...programme("programme-b", "2026-08-03", [{ ...workoutTemplates[1], id: "programme-b-day" }]), archived: true };
  const sessions = [
    { id: "a-completed", date: "2026-08-03", templateId: "programme-a-day", completed: true, readiness: {}, results: [] },
    { id: "a-incomplete", date: "2026-08-04", templateId: "programme-a-day", completed: false, readiness: {}, results: [] },
    { id: "b-completed-one", date: "2026-08-03", templateId: "programme-b-day", completed: true, readiness: {}, results: [] },
    { id: "b-completed-two", date: "2026-08-04", templateId: "programme-b-day", completed: true, readiness: {}, results: [] }
  ];
  const activeA = programmeHubData({ programmes: [programmeA, programmeB], activeProgrammeId: programmeA.id, sessions, settings: defaultSettings }, "2026-08-10");
  const restoredProgrammeB = { ...programmeB, archived: false };
  const activeB = programmeHubData({ programmes: [programmeA, restoredProgrammeB], activeProgrammeId: restoredProgrammeB.id, sessions, settings: defaultSettings }, "2026-08-10");
  assert.equal(activeA.completedWorkouts, 1, "Programme Statistics exclude incomplete, inactive, and archived-programme session history");
  assert.equal(activeB.completedWorkouts, 2, "After restore and an explicit switch, Programme Statistics scope to the newly active programme");
  assert.notEqual(activeA.consistency, activeB.consistency, "Programme Statistics consistency remains scoped to the current active programme");
}

{
  const component = fs.readFileSync("components/programme-hub.tsx", "utf8");
  assert.match(component, /TccPageHeader title="Plan"/, "Plan uses one concise shared page heading");
  assert.doesNotMatch(component, /Programme overview|Programme Hub|Current programme|Programme editing|manage exercises|duplicate, templates, and archive/, "redundant labels and unfinished actions are not advertised");
  assert.match(component, /<details open/, "Weekly Plan is expanded by default");
  assert.match(component, /onClick=\{onManageProgrammes\}/, "Plan exposes one direct Programme Management action");
  assert.doesNotMatch(component, /<details[\s\S]*?Manage Programme/, "Programme Management is no longer nested in a disclosure");
  assert.match(component, /<details className="rounded-lg border border-white\/10 bg-white\/\[0\.06\]">[\s\S]*?Active programme statistics/, "Programme Statistics explicitly communicates active-programme scope");
  assert.match(component, /label="Completed workouts"/, "completed-workout count remains clearly labelled within active-programme scope");
  assert.match(component, /label="All-time consistency"/, "consistency scope is explicit without implying account-wide adherence");
  assert.doesNotMatch(component, />Programme Statistics</, "generic Programme Statistics wording is not left as the only scope cue");
  assert.doesNotMatch(component, /Start Workout/, "Plan never exposes workout execution");
}

console.log("programme hub tests passed");
