require("./register-typescript.cjs");

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createDefaultProgramme, effectiveWorkoutDayEquipmentProfileId, programmeSummary, activeProgramme, createProgramme, createWorkoutDayDraft, exerciseDraft, exerciseFromDraft, exerciseRemovalReason, legacyExerciseValidationWarnings, presetWeekdays, programmeDraft, programmeWizardHasChanges, saveProgrammeWizard, updateProgramme, validateExerciseDraft, validateProgrammeDraft, validateProgrammeExercises, validateProgrammeWizard, validateWorkoutDayDrafts, workoutDayDrafts, workoutDayRemovalReason } = require("../lib/programme.ts");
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
const equipmentProfiles = [{ id: "home", name: "Home", active: true, availableEquipment: ["dumbbells"], constraints: { maxDumbbellWeightKg: 10, dumbbellPairAvailable: true }, createdAt: "2026-07-01T00:00:00.000Z", updatedAt: "2026-07-01T00:00:00.000Z" }];

{
  const summary = programmeSummary(primary);
  assert.equal(summary.workoutDays, workoutTemplates.length, "card workout-day count comes from programme templates");
  assert.equal(summary.totalExercises, workoutTemplates.reduce((total, template) => total + template.exercises.length, 0), "card exercise total comes from programme templates");
  assert.equal(summary.startDate, primary.startDate, "optional start date is preserved without fabrication");
}

{
  const exercise = exerciseFromDraft(Object.assign(exerciseDraft(undefined, "exercise-review"), { name: "Row", muscleGroup: "back", targetSets: "3", targetReps: "8-10", restSeconds: "60", targetWeightKg: "20", maximumWeightKg: "", progressionMode: "load", loadIncrementKg: "2.5", equipmentProfileId: "" }));
  const days = [{ ...createWorkoutDayDraft("monday", "template-review"), exercises: [exercise] }];
  const draft = { name: "Reviewed Programme", description: "", startDate: "", durationWeeks: "", equipmentProfileId: "" };
  const blank = { programmes: [], activeProgrammeId: undefined, equipmentProfiles, sessions: [], metrics: [], settings: {}, exerciseNotes: {}, deloadDates: [], progression: {}, aiCoach: {} };
  assert.deepEqual(validateProgrammeWizard(blank, draft, days).errors, [], "final review reruns the complete wizard validation successfully");
  const created = saveProgrammeWizard(blank, draft, days, "create", undefined, "programme-review", "2026-08-01T12:00:00.000Z");
  assert.equal(created.programmes.length, 1, "final confirmation creates exactly one programme");
  assert.equal(created.activeProgrammeId, "programme-review", "first programme activates when selected");
  assert.equal(created.programmes[0].templates[0].id, "template-review", "final confirmation preserves draft template IDs");
  assert.equal(created.programmes[0].templates[0].exercises[0].id, "exercise-review", "final confirmation preserves draft exercise IDs");
  const existing = { ...blank, programmes: [primary], activeProgrammeId: primary.id };
  const second = saveProgrammeWizard(existing, draft, days, "create", undefined, "programme-second-review", "2026-08-01T12:00:00.000Z");
  assert.equal(second.activeProgrammeId, primary.id, "a new programme does not silently replace the active programme");
  assert.equal(second.programmes[0], primary, "creating an available programme does not modify the active programme");
  const edited = saveProgrammeWizard(existing, { ...draft, name: "Edited active" }, workoutDayDrafts(primary), "edit", primary, primary.id, "2026-08-01T12:00:00.000Z");
  assert.equal(edited.activeProgrammeId, primary.id, "editing an active programme keeps it active");
  assert.equal(edited.programmes[0].createdAt, primary.createdAt, "final edit preserves createdAt");
}

{
  const draft = exerciseDraft(undefined, "exercise-new");
  Object.assign(draft, { name: "  Goblet Squat  ", muscleGroup: "quads", targetSets: "3", targetReps: "8-10", restSeconds: "90", targetWeightKg: "20", maximumWeightKg: "20", progressionMode: "load", loadIncrementKg: "2.5", equipmentProfileId: "home" });
  assert.deepEqual(validateExerciseDraft(draft, equipmentProfiles), {}, "a valid new exercise draft passes validation");
  const exercise = exerciseFromDraft(draft);
  assert.equal(exercise.id, "exercise-new", "new exercises retain their generated stable ID");
  assert.equal(exercise.name, "Goblet Squat", "new exercise text is trimmed at save time");
  assert.equal(exercise.loadProgression, true, "load progression is stored explicitly on custom loaded exercises");
  assert.equal(exercise.progressionRule.incrementKg, 2.5, "the configured increment persists in the canonical rule");
  const editedDraft = exerciseDraft(exercise);
  editedDraft.name = "Goblet Squat (Paused)";
  assert.equal(exerciseFromDraft(editedDraft).id, exercise.id, "editing an exercise never regenerates its ID");
  assert.match(validateExerciseDraft({ ...draft, name: "   " }, equipmentProfiles).name, /required/, "exercise names are required");
  assert.match(validateExerciseDraft({ ...draft, targetSets: "0" }, equipmentProfiles).targetSets, /positive whole number/, "sets validation is enforced");
  assert.match(validateExerciseDraft({ ...draft, targetReps: "" }, equipmentProfiles).targetReps, /required/, "reps validation is enforced");
  assert.match(validateExerciseDraft({ ...draft, maximumWeightKg: "10" }, equipmentProfiles).maximumWeightKg, /below target/, "maximum weight cannot be below target weight");
  assert.match(validateExerciseDraft({ ...draft, equipmentProfileId: "missing" }, equipmentProfiles).equipmentProfileId, /existing equipment profile/, "exercise equipment profile must exist");
  assert.match(validateExerciseDraft({ ...draft, loadIncrementKg: "0" }, equipmentProfiles).loadIncrementKg, /positive load increment/, "zero is not valid for load progression");
  assert.match(validateExerciseDraft({ ...draft, progressionMode: "", loadIncrementKg: "" }, equipmentProfiles).progressionMode, /Choose how/, "custom loaded exercises must choose a progression mode");
  assert.match(validateExerciseDraft({ ...draft, targetWeightKg: "25", maximumWeightKg: "", equipmentProfileId: "home" }, equipmentProfiles).targetWeightKg, /Home limit/, "a single configured equipment limit rejects impossible target loads");
  assert.match(validateExerciseDraft({ ...draft, targetWeightKg: "20", maximumWeightKg: "25", equipmentProfileId: "home" }, equipmentProfiles).maximumWeightKg, /Home limit/, "a single configured equipment limit rejects impossible maximum loads");
  const nonProgressing = exerciseFromDraft({ ...draft, id: "exercise-non-progressing", progressionMode: "none", loadIncrementKg: "" });
  assert.equal(nonProgressing.loadProgression, false, "non-progressing exercises are represented explicitly");
  assert.equal(nonProgressing.progressionRule.incrementKg, 0, "non-progressing exercises do not carry an ambiguous increment");
  const walking = Object.assign(exerciseDraft(undefined, "walk"), { name: "Walking", muscleGroup: "cardio", targetSets: "1", targetReps: "20 min", restSeconds: "", targetWeightKg: "0", maximumWeightKg: "", progressionMode: "none", loadIncrementKg: "", equipmentProfileId: "" });
  assert.deepEqual(validateExerciseDraft(walking, equipmentProfiles), {}, "cardio remains valid without load progression");
  assert.deepEqual(validateExerciseDraft({ ...walking, restSeconds: "0" }, equipmentProfiles), {}, "continuous cardio accepts intentional zero rest");
  assert.match(validateExerciseDraft({ ...draft, restSeconds: "0" }, equipmentProfiles).restSeconds, /positive whole number/, "standard loaded set-based exercises still require positive rest");
}

{
  const legacyProgramme = createDefaultProgramme(workoutTemplates);
  const legacyDays = workoutDayDrafts(legacyProgramme);
  const state = { programmes: [legacyProgramme], activeProgrammeId: legacyProgramme.id, equipmentProfiles: [], sessions: [], metrics: [], settings: {}, exerciseNotes: {}, deloadDates: [], progression: {}, aiCoach: {} };
  const validation = validateProgrammeWizard(state, programmeDraft(legacyProgramme), legacyDays, legacyProgramme);
  assert.deepEqual(validation.errors, [], "unchanged legacy programme records do not block Review");
  assert.ok(validation.warnings.length > 0, "unchanged legacy progression records surface non-blocking compatibility warnings");
  const legacyExercise = legacyDays.find((day) => day.day === "saturday").exercises.find((exercise) => exercise.id === "db-rdl-pump");
  const unchangedLegacyDraft = exerciseDraft(legacyExercise);
  assert.equal(validateExerciseDraft(unchangedLegacyDraft, []).loadIncrementKg, undefined, "unchanged legacy zero-increment exercise remains saveable");
  assert.match(legacyExerciseValidationWarnings(unchangedLegacyDraft)[0], /older progression setup/, "legacy progression warning explains the compatibility rule");
  const modifiedLegacyDraft = { ...unchangedLegacyDraft, progressionMode: "load", loadIncrementKg: "" };
  modifiedLegacyDraft.progressionKind = "double-progression";
  assert.match(validateExerciseDraft(modifiedLegacyDraft, []).loadIncrementKg, /positive load increment/, "editing a legacy progression configuration applies current increment validation");
  const establishedExercise = legacyDays[0].exercises.find((exercise) => exercise.targetWeightKg > 0 && exercise.progressionRule.incrementKg > 0);
  const clearedEstablishedIncrement = { ...exerciseDraft(establishedExercise), loadIncrementKg: "" };
  assert.match(validateExerciseDraft(clearedEstablishedIncrement, []).loadIncrementKg, /positive load increment/, "clearing a valid existing increment is rejected");
  const beforeSave = JSON.stringify(state.programmes[0]);
  const saved = saveProgrammeWizard(state, programmeDraft(legacyProgramme), legacyDays, "edit", legacyProgramme, legacyProgramme.id, "2026-08-01T12:00:00.000Z");
  assert.equal(JSON.stringify(state.programmes[0]), beforeSave, "wizard validation and save preparation never mutate canonical programme records");
  const savedLegacyExercise = saved.programmes[0].templates.flatMap((template) => template.exercises).find((exercise) => exercise.id === "db-rdl-pump");
  assert.equal(savedLegacyExercise.source, undefined, "temporary exercise source metadata is never persisted canonically");
}

{
  const historical = primary.templates[0].exercises[0];
  assert.match(exerciseRemovalReason(exerciseDraft(historical), { sessions: [{ results: [{ exerciseId: historical.id }] }], progression: {} }), /recorded history/, "historical exercises cannot be removed");
  assert.match(exerciseRemovalReason(exerciseDraft(historical), { sessions: [], progression: { [historical.id]: {} } }), /progression data/, "progression-referenced exercises cannot be removed");
  assert.equal(exerciseRemovalReason(exerciseDraft(undefined, "exercise-unsaved"), { sessions: [], progression: {} }), undefined, "new unreferenced exercises can be removed");
  const day = createWorkoutDayDraft("monday", "template-exercise");
  assert.match(validateProgrammeExercises([day])[day.id], /at least one exercise/, "only empty training days are blocked before review");
  assert.equal(validateProgrammeExercises([{ ...day, exercises: [historical] }])[day.id], undefined, "training days with exercises can continue");
}

{
  assert.deepEqual(presetWeekdays(3), ["monday", "wednesday", "friday"], "three-day preset uses a sensible weekly pattern");
  assert.deepEqual(presetWeekdays(4), ["monday", "tuesday", "thursday", "friday"], "four-day preset uses a sensible weekly pattern");
  assert.deepEqual(presetWeekdays(5), ["monday", "tuesday", "thursday", "friday", "saturday"], "five-day preset uses the current weekly pattern");
  assert.deepEqual(presetWeekdays(6), ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"], "six-day preset covers Monday through Saturday");
  const newDay = createWorkoutDayDraft("monday", "template-new-monday");
  assert.equal(newDay.id, "template-new-monday", "new workout days retain their generated stable template ID in the local draft");
  assert.deepEqual(newDay.exercises, [], "new workout days do not fabricate exercises");
  const defaultDay = createWorkoutDayDraft("saturday", "template-home", "home");
  assert.equal(defaultDay.equipmentProfileId, "home", "new workout days inherit the programme default environment");
  assert.equal(effectiveWorkoutDayEquipmentProfileId({ equipmentProfileId: undefined }, { equipmentProfileId: "gym" }), "gym", "legacy days fall back to the programme environment");
  assert.equal(effectiveWorkoutDayEquipmentProfileId({ equipmentProfileId: "home" }, { equipmentProfileId: "gym" }), "home", "day environments override the programme default");
}

{
  assert.match(validateWorkoutDayDrafts([]).days, /at least one training day/, "final save requires at least one training day");
  const monday = createWorkoutDayDraft("monday", "template-monday");
  const duplicate = { ...createWorkoutDayDraft("monday", "template-monday-duplicate"), title: "Second Monday" };
  assert.match(validateWorkoutDayDrafts([monday, duplicate]).byId[duplicate.id], /one workout/, "duplicate weekdays are rejected");
  assert.match(validateWorkoutDayDrafts([{ ...monday, title: "   " }]).byId[monday.id], /title is required/, "workout titles are required");
}

{
  const existing = workoutDayDrafts(primary)[0];
  assert.match(workoutDayRemovalReason(existing, []), /contains exercises/, "existing workout days with exercises cannot be silently removed");
  const historicalEmpty = { ...createWorkoutDayDraft("sunday", "template-history"), isExisting: true };
  assert.match(workoutDayRemovalReason(historicalEmpty, [{ templateId: "template-history" }]), /recorded history/, "historical workout days cannot be silently removed");
  assert.equal(workoutDayRemovalReason(createWorkoutDayDraft("sunday", "template-empty"), []), undefined, "new empty workout days can be removed before save");
}

{
  const details = { name: "New Programme", description: "", startDate: "", durationWeeks: "", equipmentProfileId: "" };
  const templates = [createWorkoutDayDraft("monday", "template-created")].map(({ isExisting, ...template }) => template);
  const noProgramme = { programmes: [], activeProgrammeId: undefined, equipmentProfiles, sessions: [], metrics: [], settings: {}, exerciseNotes: {}, deloadDates: [], progression: {}, aiCoach: {} };
  const created = createProgramme(noProgramme, details, "programme-created", "2026-08-01T12:00:00.000Z", templates);
  assert.equal(created.programmes[0].templates[0].id, "template-created", "final create persists local workout-day template IDs");
  assert.equal(created.activeProgrammeId, "programme-created", "final create activates only the first programme");
  const originalTemplates = primary.templates;
  const edited = updateProgramme({ ...noProgramme, programmes: [primary], activeProgrammeId: primary.id }, primary.id, details, "2026-08-01T12:00:00.000Z", originalTemplates);
  assert.equal(edited.programmes[0].templates[0].exercises[0].id, primary.templates[0].exercises[0].id, "final edit preserves exercise IDs");
  assert.equal(edited.programmes[0].createdAt, primary.createdAt, "final edit preserves programme creation timestamp");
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
  const initial = { draft: programmeDraft(primary), days: workoutDayDrafts(primary) };
  assert.equal(programmeWizardHasChanges(initial, initial), false, "an untouched edit draft does not enable Save Changes");
  const editedExerciseDays = workoutDayDrafts(primary).map((day, dayIndex) => ({ ...day, exercises: day.exercises.map((exercise, exerciseIndex) => dayIndex === 0 && exerciseIndex === 0 ? { ...exercise, name: "Edited exercise" } : exercise) }));
  assert.equal(programmeWizardHasChanges(initial, { ...initial, days: editedExerciseDays }), true, "exercise edits mark the wizard draft as changed");
  const reorderedDays = workoutDayDrafts(primary).reverse();
  assert.equal(programmeWizardHasChanges(initial, { ...initial, days: reorderedDays }), true, "workout-day reordering marks the wizard draft as changed");
}

{
  const component = fs.readFileSync("components/programme-library.tsx", "utf8");
  const plan = fs.readFileSync("components/programme-hub.tsx", "utf8");
  const page = fs.readFileSync("app/page.tsx", "utf8");
  assert.match(component, /Create, review and manage your training programmes\./, "library explains its purpose");
  assert.match(component, /No programmes yet/, "library has a genuine empty state");
  assert.match(component, /Create Programme/, "empty state offers programme creation entry");
  assert.match(component, /Create New Programme/, "non-empty library offers a create entry");
  assert.match(component, /Active programme/, "library gives the active programme a dedicated section");
  assert.match(component, /Available programmes/, "library separates programmes available for use");
  assert.match(component, /Archived programmes/, "archived programmes use a dedicated disclosure");
  assert.match(component, /Use programme/, "available programmes expose an explicit switch action");
  assert.match(component, /Archive programme/, "available programmes expose a confirmed archive action");
  assert.match(component, />Restore</, "archived programmes expose restore without implicit activation");
  assert.match(component, /Finish or undo the current workout before switching programmes/, "in-progress workout switching is explained clearly");
  assert.match(component, /Current-week consistency may recalculate/, "switch confirmation explains the derived consistency impact");
  assert.doesNotMatch(component, /Make active programme/, "the setup wizard cannot silently activate a later programme");
  assert.doesNotMatch(component, /Delete programme|Delete Programme/, "programme lifecycle UI does not expose hard deletion");
  assert.match(component, /Edit Programme/, "active and available programme cards expose editing");
  assert.match(component, /Set the foundations for your new training programme/, "create form uses product wording");
  assert.match(component, /Update the programme details without changing its workout structure\./, "edit form explains metadata-only changes");
  assert.doesNotMatch(component, /available in the next sprint|implementation phases|development progress/i, "no development-process wording is visible");
  assert.match(component, /\["Programme", "Workout Days", "Exercises", "Review"\]/, "wizard uses simplified progress labels");
  assert.match(component, /continueToDays/, "details step advances without saving canonical state");
  assert.match(component, /How many training days per week\?/, "workout-day builder is rendered in step two");
  assert.match(component, /Default equipment environment/, "programme setup labels the programme-level environment as a default");
  assert.match(component, /Equipment environment/, "workout days expose an environment override");
  assert.match(component, /Some exercises may not match the equipment available/, "exercise selection warns about environment mismatches without blocking");
  assert.match(component, /Environment:/, "workout-day review shows each day's effective environment");
  assert.match(component, /Convert to Training Day/, "custom day selection is available from rest-day cards");
  assert.match(component, /Continue to Review/, "exercise step advances without committing canonical state");
  assert.match(component, /ProgrammeSetupForm/, "one wizard supports both create and edit modes");
  assert.match(component, /aria-label="Workout day"/, "step three exposes direct per-day exercise management");
  assert.match(component, /Add Exercise/, "exercise builder supports direct entry");
  assert.match(component, /Move Up/, "exercise builder supports keyboard-accessible reordering");
  assert.match(component, /Continue to Review/, "step three advances without persisting canonical state");
  assert.match(component, /Discard unsaved programme changes/, "cancel confirms unsaved wizard changes without calling the save path");
  assert.match(component, /<ResponsiveDialog title="Edit Exercise"/, "exercise edits use the responsive overlay instead of rendering below the list");
  assert.match(component, /requestedExercise/, "review validation can target a specific exercise");
  assert.match(component, /Open exercise/, "blocking exercise errors expose direct navigation");
  assert.match(component, /No changes to save\./, "unchanged review state explains why Save Changes is disabled");
  assert.match(component, /Resolve the validation issues above before saving\./, "invalid review state explains why Save Changes is disabled");
  assert.match(component, /Array\.from\(new Set\(validation\.errors\)\)/, "duplicate review validation errors are collapsed");
  const dialog = fs.readFileSync("components/responsive-dialog.tsx", "utf8");
  assert.match(dialog, /role="dialog"/, "shared dialog exposes dialog semantics");
  assert.match(dialog, /event\.key === "Escape"/, "shared dialog supports Escape cancellation");
  assert.match(dialog, /document\.body\.style\.overflow = "hidden"/, "shared dialog locks background scrolling");
  assert.match(dialog, /safe-area-inset-bottom/, "shared dialog respects mobile safe areas");
  assert.match(dialog, /sm:items-center/, "shared dialog becomes a centred modal on wider screens");
  assert.doesNotMatch(plan, /<details[\s\S]*?Manage Programme/, "Plan has no nested programme-management disclosure");
  assert.equal((plan.match(/Manage programmes/g) || []).length, 1, "Plan exposes one clear programme-management action");
  assert.match(plan, /onManageProgrammes/, "Plan management action enters the Programme Library");
  assert.match(page, /type ProgrammeManagementView = "plan" \| "library" \| "create" \| "edit"/, "single-page navigation uses bounded programme view state");
}

console.log("programme library tests passed");
