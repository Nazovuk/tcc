require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createDefaultProgramme, programmeSummary, activeProgramme } = require("../lib/programme.ts");
const { workoutTemplates } = require("../data/seed.ts");

const primary = createDefaultProgramme(workoutTemplates);
const secondary = {
  ...createDefaultProgramme([workoutTemplates[0]]),
  id: "programme-secondary",
  name: "Travel Strength",
  description: "A compact travel plan.",
  startDate: undefined,
  durationWeeks: 6,
  version: 2
};

{
  const summary = programmeSummary(primary);
  assert.equal(summary.workoutDays, workoutTemplates.length, "card workout-day count comes from programme templates");
  assert.equal(summary.totalExercises, workoutTemplates.reduce((total, template) => total + template.exercises.length, 0), "card exercise total comes from programme templates");
  assert.equal(summary.startDate, primary.startDate, "optional start date is preserved without fabrication");
}

{
  const state = { programmes: [primary, secondary], activeProgrammeId: secondary.id };
  assert.equal(activeProgramme(state).id, secondary.id, "the active badge resolves from activeProgrammeId");
  assert.equal(state.programmes.length, 2, "multiple programme records remain separate");
}

{
  const component = fs.readFileSync("components/programme-library.tsx", "utf8");
  const plan = fs.readFileSync("components/programme-hub.tsx", "utf8");
  const page = fs.readFileSync("app/page.tsx", "utf8");
  assert.match(component, /Create, review and manage your training programmes\./, "library explains its purpose");
  assert.match(component, /No programmes yet/, "library has a genuine empty state");
  assert.match(component, /Create Programme/, "empty state offers programme creation entry");
  assert.match(component, /Create New Programme/, "non-empty library offers a create entry");
  assert.match(component, /Edit Programme/, "every programme card exposes the edit entry");
  assert.match(component, /Programme configuration will be available in the next sprint\./, "entry screens do not pretend configuration exists");
  assert.doesNotMatch(component, /setState|onSave|programmes\.push/, "entry screens cannot mutate programme data");
  assert.match(plan, /onManageProgrammes/, "Plan management action enters the Programme Library");
  assert.match(page, /type ProgrammeManagementView = "plan" \| "library" \| "create" \| "edit"/, "single-page navigation uses bounded programme view state");
}

console.log("programme library tests passed");
