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
  const programme = programmeHubData(state, "2026-08-03");
  assert.equal(programme.next.date, "2026-08-04", "a completed today session does not remain the next workout");
}

{
  const pendingToday = programmeHubData({ ...state, sessions: state.sessions.slice(1) }, "2026-08-03");
  assert.equal(pendingToday.next.date, "2026-08-03", "an incomplete scheduled today session is the next workout without exposing a launch action");
}

{
  const component = fs.readFileSync("components/programme-hub.tsx", "utf8");
  assert.match(component, /<h2 className="text-2xl font-bold">Plan<\/h2>/, "Plan uses one concise page heading");
  assert.doesNotMatch(component, /Programme overview|Programme Hub|Current programme|Programme editing|manage exercises|duplicate, templates, and archive/, "redundant labels and unfinished actions are not advertised");
  assert.match(component, /<details open/, "Weekly Plan is expanded by default");
  assert.match(component, /onClick=\{onManageProgrammes\}/, "Plan exposes one direct Programme Management action");
  assert.doesNotMatch(component, /<details[\s\S]*?Manage Programme/, "Programme Management is no longer nested in a disclosure");
  assert.match(component, /<details className="rounded-lg border border-white\/10 bg-white\/\[0\.06\]">[\s\S]*?Programme Statistics/, "Programme Statistics is available as a collapsed section");
  assert.doesNotMatch(component, /Start Workout/, "Plan never exposes workout execution");
}

console.log("programme hub tests passed");
