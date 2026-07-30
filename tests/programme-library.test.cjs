require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createDefaultProgramme, programmeSummary, activeProgramme, createProgramme, updateProgramme, validateProgrammeDraft } = require("../lib/programme.ts");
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
const equipmentProfiles = [{ id: "home", name: "Home", active: true, availableEquipment: ["dumbbells"], constraints: {}, createdAt: "2026-07-01T00:00:00.000Z", updatedAt: "2026-07-01T00:00:00.000Z" }];

{
  const summary = programmeSummary(primary);
  assert.equal(summary.workoutDays, workoutTemplates.length, "card workout-day count comes from programme templates");
  assert.equal(summary.totalExercises, workoutTemplates.reduce((total, template) => total + template.exercises.length, 0), "card exercise total comes from programme templates");
  assert.equal(summary.startDate, primary.startDate, "optional start date is preserved without fabrication");
}

{
  const state = { programmes: [], activeProgrammeId: undefined, equipmentProfiles, sessions: [], metrics: [], settings: {}, exerciseNotes: {}, deloadDates: [], progression: {}, aiCoach: {} };
  const draft = { name: "Home Programme", description: "A focused plan.", startDate: "2026-08-01", durationWeeks: "8", equipmentProfileId: "home" };
  assert.deepEqual(validateProgrammeDraft(draft, state.programmes, equipmentProfiles), {}, "a complete valid draft has no errors");
  const created = createProgramme(state, draft, "programme-home", "2026-08-01T12:00:00.000Z");
  assert.equal(created.programmes.length, 1, "valid creation adds exactly one canonical programme");
  assert.equal(created.activeProgrammeId, "programme-home", "the first programme becomes active");
  assert.deepEqual(created.programmes[0].templates, [], "new programmes start without fabricated workout days");
  assert.equal(created.programmes[0].version, 1, "new programmes start at version one");
  const withExistingActive = createProgramme({ ...created, programmes: [primary], activeProgrammeId: primary.id }, draft, "programme-second", "2026-08-01T12:00:00.000Z");
  assert.equal(withExistingActive.activeProgrammeId, primary.id, "creation never replaces an existing active programme");
}

{
  const draft = { name: "  Transformation Command Center  ", description: "Updated details", startDate: "2026-09-01", durationWeeks: "12", equipmentProfileId: "home" };
  const state = { programmes: [primary], activeProgrammeId: primary.id, equipmentProfiles, sessions: [{ id: "session" }], metrics: [], settings: {}, exerciseNotes: {}, deloadDates: [], progression: {}, aiCoach: {} };
  const edited = updateProgramme(state, primary.id, draft, "2026-08-01T12:00:00.000Z");
  assert.equal(edited.programmes[0].name, "Transformation Command Center", "editing trims only persisted name metadata");
  assert.equal(edited.programmes[0].templates, primary.templates, "editing preserves templates by reference");
  assert.equal(edited.programmes[0].templates[0].id, primary.templates[0].id, "editing preserves template IDs");
  assert.equal(edited.programmes[0].templates[0].exercises[0].id, primary.templates[0].exercises[0].id, "editing preserves exercise IDs");
  assert.equal(edited.sessions, state.sessions, "editing leaves workout history untouched");
  assert.equal(edited.programmes[0].version, primary.version, "editing does not create a programme version");
}

{
  const duplicate = validateProgrammeDraft({ name: " transformation command center ", description: "", startDate: "", durationWeeks: "", equipmentProfileId: "" }, [primary], equipmentProfiles);
  assert.match(duplicate.name, /already exists/, "duplicate programme names are rejected case-insensitively");
  const sameNameEdit = validateProgrammeDraft({ name: primary.name, description: "", startDate: "", durationWeeks: "", equipmentProfileId: "" }, [primary], equipmentProfiles, primary.id);
  assert.equal(sameNameEdit.name, undefined, "editing may retain its current name");
  assert.match(validateProgrammeDraft({ name: "   ", description: "", startDate: "", durationWeeks: "", equipmentProfileId: "" }, [], equipmentProfiles).name, /required/, "whitespace-only names are rejected");
  assert.match(validateProgrammeDraft({ name: "Valid", description: "", startDate: "", durationWeeks: "1.5", equipmentProfileId: "" }, [], equipmentProfiles).durationWeeks, /positive whole number/, "fractional duration is rejected");
  assert.match(validateProgrammeDraft({ name: "Valid", description: "", startDate: "not-a-date", durationWeeks: "", equipmentProfileId: "" }, [], equipmentProfiles).startDate, /valid start date/, "malformed start dates are rejected");
  assert.match(validateProgrammeDraft({ name: "Valid", description: "", startDate: "", durationWeeks: "", equipmentProfileId: "missing" }, [], equipmentProfiles).equipmentProfileId, /existing equipment profile/, "unknown equipment profiles are rejected");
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
  assert.match(component, /Set the foundations for your new training programme/, "create form uses product wording");
  assert.match(component, /Update the programme details without changing its workout structure\./, "edit form explains metadata-only changes");
  assert.doesNotMatch(component, /available in the next sprint|implementation phases|development progress/i, "no development-process wording is visible");
  assert.match(component, /ProgrammeSetupForm/, "one form supports both create and edit modes");
  assert.match(component, /onClick=\{onBack\}[^>]*>Cancel/, "cancel returns without calling the save path");
  assert.doesNotMatch(plan, /<details[\s\S]*?Manage Programme/, "Plan has no nested programme-management disclosure");
  assert.equal((plan.match(/Manage programmes/g) || []).length, 1, "Plan exposes one clear programme-management action");
  assert.match(plan, /onManageProgrammes/, "Plan management action enters the Programme Library");
  assert.match(page, /type ProgrammeManagementView = "plan" \| "library" \| "create" \| "edit"/, "single-page navigation uses bounded programme view state");
}

console.log("programme library tests passed");
