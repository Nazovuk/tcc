import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { appStateStorageKey, establishedState, installBrowserFixture } from "./fixtures";
import { exerciseFromCatalogue } from "../lib/exercise-catalogue";
import { equipmentPreset } from "../lib/exercise-equipment";
import type { AppState, Exercise } from "../lib/types";
import { initialProgressionState } from "../lib/training";
import { migratePackage2State } from "../lib/state-migration";

test("notes-only save preserves calibrated, provisional and manual prescriptions after reload", async ({ page }) => {
  test.setTimeout(60_000);
  const fixture = migratePackage2State(structuredClone(establishedState) as unknown as AppState) as AppState;
  const exercises: Exercise[] = [
    { ...exerciseFromCatalogue("leg-press", "qa-note-pending"), targetWeightKg: 117, referenceWeightKg: 123, calibrationRequired: true, loadProgression: true, progressionRule: { kind: "double-progression", incrementKg: 4 }, loadMetadata: { equipmentType: "plate-loaded-machine", displayedLoad: "total", loadBasis: "including-sled", incrementVerified: true, smallestIncrementKg: 2, incrementMode: "per-side", symmetricLoadingPoints: 2, availableLoadsKg: [113, 117, 121] } },
    { ...exerciseFromCatalogue("machine-chest-press", "qa-note-provisional"), targetWeightKg: 37.5, loadProgression: false, progressionRule: { kind: "double-progression", incrementKg: 2.5 }, loadMetadata: { equipmentType: "selectorised-machine", displayedLoad: "stack", incrementVerified: false, smallestIncrementKg: 2.5 } },
    { ...exerciseFromCatalogue("db-curl", "qa-note-manual"), targetWeightKg: 7.5, maximumWeightKg: 10, loadProgression: false, progressionRule: { kind: "reps-first", incrementKg: 1.25 }, loadMetadata: { equipmentType: "dumbbell-pair", displayedLoad: "per-dumbbell", incrementVerified: true, smallestIncrementKg: 1.25, availableLoadsKg: [5, 7.5, 10] } }
  ];
  fixture.programmes.push({ id: "qa-notes-programme", name: "Notes preservation QA", startDate: "2028-02-01", endDate: "2028-03-15", periodPolicy: "authored", trainingMode: "progressive", archived: false, version: 1, createdAt: "2028-01-31", updatedAt: "2028-01-31", templates: [
    { id: "qa-notes-day", day: "tuesday", title: "Notes QA", focus: "", exercises }
  ] });
  fixture.activeProgrammeId = "qa-notes-programme";
  for (const exercise of exercises) fixture.progression[exercise.id] = initialProgressionState(exercise);
  await installBrowserFixture(page, fixture, { preserveStateOnReload: true });
  await page.route(/^https:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page.getByRole("button", { name: "Manage programmes" }).click();
  const before = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), appStateStorageKey);
  await page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Notes preservation QA", exact: true }) }).getByRole("button", { name: "Edit Programme", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  for (const exercise of exercises) {
    await page.getByRole("article").filter({ has: page.getByText(exercise.name, { exact: true }) }).getByRole("button", { name: "Edit", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: /^Notes/ }).fill("A concise technique cue.");
    await dialog.getByRole("button", { name: "Save Exercise", exact: true }).click();
    await expect(dialog).not.toBeVisible();
  }
  await page.getByRole("button", { name: "Continue to Review", exact: true }).click();
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Programmes", exact: true })).toBeVisible();
  await page.reload();
  const after = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), appStateStorageKey);
  const previousProgramme = before.programmes.find((item: { id: string }) => item.id === "qa-notes-programme");
  const savedProgramme = after.programmes.find((item: { id: string }) => item.id === "qa-notes-programme");
  expect(savedProgramme.templates[0].exercises).toEqual(previousProgramme.templates[0].exercises.map((exercise: Exercise) => ({ ...exercise, note: "A concise technique cue." })));
  for (const key of ["startDate", "endDate", "trainingMode", "periodPolicy"]) expect(savedProgramme[key]).toEqual(previousProgramme[key]);
  expect(after.programmes.filter((item: { id: string }) => item.id !== "qa-notes-programme")).toEqual(before.programmes.filter((item: { id: string }) => item.id !== "qa-notes-programme"));
  for (const key of ["sessions", "progression", "activeProgrammeId", "equipmentProfiles"]) expect(after[key]).toEqual(before[key]);
});

test("Home RIR and unknown estimates survive editing and reopening without changing Gym", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 950 });
  const fixture = migratePackage2State(structuredClone(establishedState) as unknown as AppState) as AppState;
  const gym = { ...exerciseFromCatalogue("gym-db-rdl", "qa-rir-gym"), targetWeightKg: 12.5, calibrationRequired: false };
  const home = [exerciseFromCatalogue("db-rdl-pump", "qa-rir-rdl"), exerciseFromCatalogue("single-leg-calf-pump", "qa-rir-calf")];
  fixture.programmes.push({ id: "qa-rir-programme", name: "Home prescription QA", startDate: "2028-02-01", endDate: "2028-03-15", periodPolicy: "authored", trainingMode: "progressive", archived: false, version: 1, createdAt: "2028-01-31", updatedAt: "2028-01-31", templates: [
    { id: "qa-rir-gym-day", day: "tuesday", title: "Gym QA", focus: "", exercises: [gym] },
    { id: "qa-rir-home-day", day: "saturday", title: "Home QA", focus: "", optional: true, exercises: home }
  ] });
  for (const exercise of [gym, ...home]) fixture.progression[exercise.id] = initialProgressionState(exercise);
  await installBrowserFixture(page, fixture, { preserveStateOnReload: true });
  await page.route(/^https:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page.getByRole("button", { name: "Manage programmes" }).click();
  await expect(page.getByRole("heading", { name: "Programmes", exact: true })).toBeVisible();
  const before = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), appStateStorageKey);
  await page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Home prescription QA", exact: true }) }).getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: /^saturday · 2$/i }).click();
  for (const exercise of home) {
    await page.getByRole("article").filter({ has: page.getByText(exercise.name, { exact: true }) }).getByRole("button", { name: "Edit", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Exercise", exact: true });
    await expect(dialog.getByLabel("Target RIR")).toHaveValue(String(exercise.targetRir));
    await dialog.getByLabel("Target RIR").fill("4");
    await dialog.getByText("Time and energy estimates", { exact: true }).click();
    await dialog.getByLabel("Duration minutes").fill("0");
    await dialog.getByLabel("MET estimate", { exact: true }).fill("0");
    expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations).toEqual([]);
    await dialog.getByRole("button", { name: "Save Exercise", exact: true }).click();
  }
  await page.getByRole("button", { name: "Continue to Review", exact: true }).click();
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Programmes", exact: true })).toBeVisible();
  await page.reload();
  const after = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), appStateStorageKey);
  expect(after.programmes[0]).toEqual(before.programmes[0]);
  expect(after.programmes[1].templates[0]).toEqual(before.programmes[1].templates[0]);
  expect(after.programmes[1].templates[1].exercises.map((exercise: Exercise) => [exercise.targetRir, exercise.durationMinutes, exercise.met])).toEqual([[4, 0, 0], [4, 0, 0]]);
  expect(after.sessions).toEqual(before.sessions);
  expect(after.activeProgrammeId).toBe(before.activeProgrammeId);
  expect(after.progression["qa-rir-gym"]).toEqual(before.progression["qa-rir-gym"]);
});

test("unused initialized Home movement can be replaced without touching Gym or history", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 950 });
  const fixture = migratePackage2State(structuredClone(establishedState) as unknown as AppState) as AppState;
  fixture.deloadDates = ["2028-01-24"];
  const gymExercise = { ...exerciseFromCatalogue("gym-db-rdl", "qa-protected-gym"), targetWeightKg: 12.5, calibrationRequired: false };
  const unused = exerciseFromCatalogue("cat-camel", "qa-unused-home");
  const retained = exerciseFromCatalogue("wall-slide", "qa-retained-home");
  fixture.programmes.push({ id: "qa-unused-programme", name: "Unused programme QA", startDate: "2028-02-01", endDate: "2028-03-15", periodPolicy: "authored", trainingMode: "progressive", archived: false, version: 1, createdAt: "2028-01-31", updatedAt: "2028-01-31", templates: [
    { id: "qa-gym-day", day: "tuesday", title: "Gym QA", focus: "", exercises: [gymExercise] },
    { id: "qa-home-day", day: "saturday", title: "Home QA", focus: "", optional: true, exercises: [unused, retained] }
  ] });
  for (const exercise of [gymExercise, unused, retained]) fixture.progression[exercise.id] = initialProgressionState(exercise);
  await installBrowserFixture(page, fixture, { preserveStateOnReload: true });
  await page.route(/^https:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page.getByRole("button", { name: "Manage programmes" }).click();
  await expect(page.getByRole("heading", { name: "Programmes", exact: true })).toBeVisible();
  const before = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), appStateStorageKey);
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Unused programme QA", exact: true }) });
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: /^saturday · 2$/i }).click();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("article").filter({ has: page.getByText("Cat-Camel", { exact: true }) }).getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.getByText("Cat-Camel", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Add Exercise", exact: true }).click();
  await page.getByRole("checkbox", { name: /^Chin Tuck,/ }).check();
  await page.getByRole("button", { name: "Add 1 exercise", exact: true }).click();
  await page.getByRole("button", { name: "Continue to Review", exact: true }).click();
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Programmes", exact: true })).toBeVisible();
  await page.reload();
  const after = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), appStateStorageKey);
  expect(after.programmes[0]).toEqual(before.programmes[0]);
  expect(after.programmes[1].templates[0]).toEqual(before.programmes[1].templates[0]);
  expect(after.programmes[1].startDate).toBe(before.programmes[1].startDate);
  expect(after.programmes[1].endDate).toBe(before.programmes[1].endDate);
  expect(after.programmes[1].templates[1].exercises.map((exercise: Exercise) => exercise.catalogueId)).toEqual(["wall-slide", "chin-tuck"]);
  expect(after.sessions).toEqual(before.sessions);
  expect(after.activeProgrammeId).toBe(before.activeProgrammeId);
  expect(after.progression["qa-protected-gym"]).toEqual(before.progression["qa-protected-gym"]);
});

for (const width of [320, 1440]) {
  test(`exact-period additive import and truthful loads at ${width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height: 950 });
    await page.clock.install({ time: new Date("2028-02-01T12:00:00Z") });
    const fixture = structuredClone(establishedState) as unknown as AppState;
    fixture.backup = { lastExportAt: "2028-01-31T12:00:00Z" };
    const gym = equipmentPreset("gym", [], "2028-01-31T12:00:00Z");
    const loaded: Exercise = { ...exerciseFromCatalogue("leg-press", "synthetic-new-total"), targetWeightKg: 123, loadProgression: false, loadMetadata: { equipmentType: "plate-loaded-machine", displayedLoad: "total", loadBasis: "including-sled", incrementVerified: false } };
    const mobility = exerciseFromCatalogue("cat-camel", "synthetic-new-mobility");
    const band = exerciseFromCatalogue("band-pull-apart", "synthetic-new-band");
    const pending = { ...exerciseFromCatalogue("gym-db-rdl", "synthetic-pending"), referenceWeightKg: 17.5 };
    const input = { format: "tcc-programme-v1", equipmentProfiles: [gym], programme: { id: "synthetic-import", name: "Synthetic import QA", startDate: "2028-02-01", endDate: "2028-03-15", trainingMode: "progressive", equipmentProfileId: gym.id, templates: [{ id: "synthetic-day", day: "tuesday", title: "Synthetic prescription", focus: "", exercises: [loaded, mobility, band, pending] }] } };
    await installBrowserFixture(page, fixture, { preserveStateOnReload: true });
    await page.route(/^https:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
    await page.goto("/");
    await page.getByRole("button", { name: "Plan", exact: true }).click();
    await page.getByRole("button", { name: "Manage programmes" }).click();
    await page.getByRole("button", { name: "Create New Programme", exact: true }).click();
    await page.getByLabel("Programme Name", { exact: true }).fill("Synthetic period UI");
    await page.getByLabel("Exact End Date (optional)").fill("2028-03-15");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", { name: "How many training days per week?" })).toBeVisible();
    page.once("dialog", dialog => dialog.accept());
    await page.getByRole("button", { name: "Back to Programmes" }).click();
    await page.getByRole("button", { name: "Import programme", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Import programme", exact: true });
    await dialog.getByLabel("Programme JSON").fill(JSON.stringify(input));
    await dialog.getByRole("button", { name: "Validate programme" }).click();
    await expect(dialog.getByText("Start: 2028-02-01 · End: 2028-03-15")).toBeVisible();
    expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations).toEqual([]);
    await dialog.getByRole("button", { name: "Add programme", exact: true }).click();
    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Synthetic import QA", exact: true }) });
    await card.getByRole("button", { name: "Use programme", exact: true }).click();
    await page.getByRole("dialog", { name: "Use Synthetic import QA?" }).getByRole("button", { name: "Use programme", exact: true }).click();
    await page.reload();
    await page.getByRole("button", { name: "Today", exact: true }).first().click();
    await expect(page.getByText("123 kg including sled", { exact: true })).toBeVisible();
    await expect(page.getByText(/equipment steps are not verified/)).toBeVisible();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(page.getByText("No external load", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(page.getByText("Band resistance · unquantified", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Fail", exact: true }).click();
    await expect(page.getByText("Calibration required", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Done", exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Fail", exact: true })).toBeDisabled();
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), appStateStorageKey);
    expect(saved.programmes).toHaveLength(2);
    expect(saved.programmes[1].endDate).toBe("2028-03-15");
    expect(saved.sessions.find((session: { id: string }) => session.id === "e2e-session-one")).toEqual(fixture.sessions[0]);
    const current = saved.sessions.find((session: { date: string }) => session.date === "2028-02-01");
    expect(current.results[1].loadKind).toBe("mobility");
    expect(current.results[1].completedWeightKg).toBeUndefined();
    expect(current.results[2].loadKind).toBe("band");
    expect(current.results[2].attemptedWeightKg).toBeUndefined();
    expect(current.results[0].loadBasis).toBe("including-sled");
    await page.getByLabel("Calibrated target kg per dumbbell").fill("12.5");
    await page.getByRole("button", { name: "Set initial target", exact: true }).click();
    await expect(page.getByText("12.5 kg per dumbbell", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Done", exact: true })).toBeEnabled();
    await page.screenshot({ path: `output/playwright/prescription-${width}.png`, fullPage: true });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.getByRole("button", { name: "Fail", exact: true }).click();
    await page.clock.setFixedTime(new Date("2028-02-08T12:00:00Z"));
    await page.reload();
    await page.getByRole("button", { name: "Today", exact: true }).first().click();
    await page.getByRole("button", { name: "Dumbbell Romanian Deadlift (Gym)", exact: true }).click();
    await expect(page.getByText(/performed load unrecorded/)).toBeVisible();
    await expect(page.getByText(/0 kg completed/)).toHaveCount(0);
  });
}
