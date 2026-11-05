import AxeBuilder from "@axe-core/playwright";
import * as fs from "node:fs";
import { expect, test } from "@playwright/test";
import type { AppState } from "@/lib/types";
import { appStateStorageKey, assertNoHorizontalOverflow, coachFixtureReport, establishedState, establishedStateWithCoachReport, installBrowserFixture, localTccAvatarDataUrl, stateWithPrivateProgressPhotos, stateWithThreePrivateProgressPhotos, stateWithTwoPrivateProgressPhotos, syntheticSupabaseAuthCookieValueFor, syntheticSupabaseAuthStorageKey } from "./fixtures";

const viewports = [
  { name: "small mobile", width: 320, height: 568 },
  { name: "modern mobile", width: 390, height: 844 },
  { name: "tablet portrait", width: 768, height: 1024 },
  { name: "tablet landscape", width: 1024, height: 768 },
  { name: "desktop", width: 1440, height: 900 }
];

test.describe("TCC browser smoke and responsive quality", () => {
  test("single-owner gate preserves signed-out access and owner access", async ({ page }) => {
    await installBrowserFixture(page, establishedState, { accessState: "signed-out" });
    await page.goto("/");
    await expect(page.getByRole("navigation")).toBeVisible();

    await page.unroute("**/api/tcc-owner/status");
    await page.route("**/api/tcc-owner/status", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ state: "owner" }) }));
    await page.reload();
    await expect(page.getByRole("navigation")).toBeVisible();
  });

  test("authenticated non-owner is denied before private app-state hydration", async ({ page }) => {
    await page.addInitScript((storageKey) => {
      const original = Storage.prototype.getItem;
      (window as Window & { __tccPrivateStateReads?: number }).__tccPrivateStateReads = 0;
      Object.defineProperty(Storage.prototype, "getItem", {
        configurable: true,
        value(key: string) {
          if (this === window.localStorage && key === storageKey) (window as Window & { __tccPrivateStateReads?: number }).__tccPrivateStateReads = ((window as Window & { __tccPrivateStateReads?: number }).__tccPrivateStateReads || 0) + 1;
          return original.call(this, key);
        }
      });
    }, appStateStorageKey);
    await installBrowserFixture(page, establishedState, { accessState: "denied" });
    await page.goto("/");

    await expect(page.getByText("This private TCC instance is not available for this account.", { exact: true })).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    expect(await page.evaluate(() => (window as Window & { __tccPrivateStateReads?: number }).__tccPrivateStateReads)).toBe(0);
  });

  test("missing owner configuration fails closed without mounting TCC", async ({ page }) => {
    await installBrowserFixture(page, establishedState, { accessState: "unavailable" });
    await page.goto("/");
    await expect(page.getByText("This private TCC instance is unavailable.", { exact: true })).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
  });

  test("service worker permits configured cloud transport without broadening app-shell fallback", async ({ request }) => {
    const response = await request.get("/sw.js");
    expect(response.ok()).toBe(true);
    const enforced = response.headers()["content-security-policy"] || "";
    const reportOnly = response.headers()["content-security-policy-report-only"] || "";
    const configuredCloudOrigins = reportOnly
      .split(";")
      .find((directive) => directive.trim().startsWith("connect-src"))
      ?.trim()
      .split(/\s+/)
      .slice(2) || [];

    expect(enforced).toContain("default-src 'self'");
    expect(enforced).toContain("script-src 'self'");
    expect(enforced).toContain("connect-src 'self'");
    for (const origin of configuredCloudOrigins) expect(enforced).toContain(origin);
  });

  for (const viewport of viewports) {
    test(`${viewport.name} keeps the shell and body navigation reachable`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await installBrowserFixture(page);
      await page.goto("/");

      await expect(page.getByRole("navigation")).toBeVisible();
      await expect(page.getByRole("button", { name: "Today", exact: true })).toHaveAttribute("aria-label", "Today");
      await page.getByRole("button", { name: "Body" }).click();
      await expect(page.getByRole("heading", { name: "Body", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Add Check-in" })).toHaveCount(1);
      await assertNoHorizontalOverflow(page);
    });
  }

  test("TCC identity returns every main surface and Progress detail to Today without mutating canonical state", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installBrowserFixture(page, establishedState, { preserveStateOnReload: true });
    await page.goto("/");

    const home = page.getByRole("button", { name: "Go to Today" });
    await expect(home).toBeVisible();
    const navigator = page.getByRole("region", { name: "Current training week" });
    const selectedDay = navigator.locator('button[aria-pressed]:not([aria-current="date"])').first();
    await selectedDay.click();
    await expect(selectedDay).toHaveAttribute("aria-pressed", "true");
    await home.click();
    await expect(selectedDay).toHaveAttribute("aria-pressed", "true");

    const before = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
    const expectToday = async () => {
      await home.click();
      await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();
    };

    await page.getByRole("button", { name: "Plan", exact: true }).click();
    await expectToday();

    for (const section of ["overview", "strength", "body", "consistency"] as const) {
      await page.getByRole("button", { name: "Progress", exact: true }).click();
      await page.getByRole("tab", { name: section, exact: true }).click();
      await expectToday();
    }

    await page.getByRole("button", { name: "Body", exact: true }).click();
    await expectToday();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expectToday();

    await page.getByRole("button", { name: "Plan", exact: true }).click();
    await home.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();

    const after = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
    for (const key of ["sessions", "progression", "programmes", "activeProgrammeId", "workoutReschedules", "bodyMeasurements"] as const) {
      expect(after[key]).toEqual(before[key]);
    }
    expect(after.aiCoach?.reports).toEqual(before.aiCoach?.reports);
    for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await expect(home).toBeVisible();
      await assertNoHorizontalOverflow(page);
    }
  });

  test("Today shows one visible sync action and accessible health details", async ({ page }) => {
    await installBrowserFixture(page);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Health" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sync now" })).toHaveCount(1);
    await page.getByText(/Last synced/).click();
    await expect(page.getByText(/87\.6 kg/)).toBeVisible();
    await expect(page.getByText("Data source")).toBeVisible();
  });

  test("Today rest timer is manual, ephemeral, timestamp-based and keyboard accessible", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install({ time: new Date("2026-08-22T08:00:00.000Z") });
    await installBrowserFixture(page);
    await page.goto("/");

    const start = page.getByRole("button", { name: /^Start rest/ });
    await expect(start).toBeVisible();
    const before = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
    await start.focus();
    await page.keyboard.press("Enter");

    const timer = page.locator('[aria-label="Rest timer"]');
    await expect(timer.getByText("Rest 02:00", { exact: true })).toBeVisible();
    await expect(page.locator('[role="status"]').filter({ hasText: "Rest started" })).toHaveCount(1);
    await page.clock.fastForward("00:02:00");
    await expect(timer.locator("p").filter({ hasText: "Rest complete" })).toBeVisible();
    await expect(page.locator('[role="status"]').filter({ hasText: "Rest complete" })).toHaveCount(1);

    await timer.getByRole("button", { name: "Restart" }).click();
    await expect(timer.getByText("Rest 02:00", { exact: true })).toBeVisible();
    await timer.getByRole("button", { name: "End" }).click();
    await expect(page.getByRole("button", { name: /^Start rest/ })).toBeVisible();

    for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await start.focus();
      await page.keyboard.press("Enter");
      await expect(timer.locator("p").filter({ hasText: "Rest 02:00" })).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await timer.getByRole("button", { name: "End" }).click();
    }

    await page.getByRole("button", { name: "Plan", exact: true }).click();
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(page.getByRole("button", { name: /^Start rest/ })).toBeVisible();
    const after = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
    expect(after.sessions).toEqual(before.sessions);
    expect(after.progression).toEqual(before.progression);
    expect(after.programmes).toEqual(before.programmes);
    expect(after.workoutReschedules).toEqual(before.workoutReschedules);
    await assertNoHorizontalOverflow(page);
  });

  test("Done records the first exercise when randomUUID is unavailable", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
    await page.addInitScript(() => {
      Object.defineProperty(Crypto.prototype, "randomUUID", { value: undefined, configurable: true });
    });
    const twoExerciseState = structuredClone(establishedState);
    const monday = twoExerciseState.templates.find((template) => template.id === "e2e-monday");
    if (!monday) throw new Error("The Done regression fixture needs a Monday template.");
    monday.exercises = [
      ...monday.exercises,
      { ...monday.exercises[0], id: "e2e-bench-press-monday-second", name: "Second Bench Press" }
    ];
    await installBrowserFixture(page, twoExerciseState);
    await page.goto("/");

    const before = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
    await page.getByRole("button", { name: "Done", exact: true }).click();

    await expect(page.getByText("Bench Press: Done logged. Moving to the next exercise.", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Second Bench Press", exact: true })).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
    const after = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
    const session = after.sessions.find((item: { templateId: string; results: unknown[] }) => item.templateId === "e2e-monday" && item.results.length === 1);
    expect(session?.results).toHaveLength(1);
    expect(session?.results[0]?.status).toBe("done");
    expect(after.progression["e2e-bench-press-monday"]?.outcomeHistory).toHaveLength(1);
    expect(after.sessions.length).toBe(before.sessions.length + 1);
  });

  test("boot preserves a realistic persisted state when local persistence is quota-limited", async ({ page }) => {
    await page.addInitScript((storageKey) => {
      const originalSetItem = Storage.prototype.setItem;
      let stateWrites = 0;
      Object.defineProperty(Storage.prototype, "setItem", {
        configurable: true,
        writable: true,
        value(key: string, value: string) {
          if (this === window.localStorage && key === storageKey && stateWrites++ > 0) {
            (window as Window & { __tccQuotaPersistenceAttempt?: string }).__tccQuotaPersistenceAttempt = value;
            throw new DOMException("Setting the value of 'tcc-state-v1' exceeded the quota.", "QuotaExceededError");
          }
          if (this === window.localStorage && key === storageKey) {
            (window as Window & { __tccQuotaPersistenceInitial?: string }).__tccQuotaPersistenceInitial = value;
          }
          return originalSetItem.call(this, key, value);
        }
      });
    }, appStateStorageKey);
    await installBrowserFixture(page, establishedState);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Not safely saved" })).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
    const persisted = await page.evaluate(() => {
      const scopedWindow = window as Window & { __tccQuotaPersistenceInitial?: string; __tccQuotaPersistenceAttempt?: string };
      return { initial: scopedWindow.__tccQuotaPersistenceInitial, attempted: scopedWindow.__tccQuotaPersistenceAttempt };
    });
    expect(persisted.initial).toBeTruthy();
    expect(persisted.attempted).toBeTruthy();
    const attemptedCanonicalState = JSON.parse(persisted.attempted || "{}");
    expect(attemptedCanonicalState.sessions).toEqual(establishedState.sessions);
    expect(attemptedCanonicalState.bodyMeasurements).toEqual(establishedState.bodyMeasurements);
    expect(attemptedCanonicalState.workoutReschedules).toEqual([]);
    expect(attemptedCanonicalState.settings).toMatchObject(establishedState.settings);
    expect(attemptedCanonicalState.aiCoach.preferences).toEqual(establishedState.aiCoach.preferences);
    expect(attemptedCanonicalState.aiCoach.reports).toEqual(establishedState.aiCoach.reports);
    expect(attemptedCanonicalState.aiCoach.provider).toMatchObject({ providerLabel: "Google Gemini", mockMode: false });
    expect(attemptedCanonicalState.userProfile).toMatchObject(establishedState.userProfile);
    expect(attemptedCanonicalState.programmes).toHaveLength(1);
    expect(attemptedCanonicalState.activeProgrammeId).toBe(attemptedCanonicalState.programmes[0].id);
    expect(attemptedCanonicalState.progression["e2e-bench-press-monday"].currentTargetWeightKg).toBe(72.5);
  });

  test("boot succeeds without persisted state", async ({ page }) => {
    await page.goto("/");
    await page.waitForTimeout(250);

    await expect(page.getByRole("navigation")).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
  });

  test("boot succeeds when the browser crypto object is unavailable", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(globalThis, "crypto", { configurable: true, value: undefined });
    });
    await installBrowserFixture(page, establishedState);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
  });

  test("recovery actions leave the error boundary after a transient hydration error", async ({ page }) => {
    const failureMarker = "tcc-e2e-transient-storage-read";
    await installBrowserFixture(page, establishedState);
    await page.addInitScript(({ storageKey, failureMarker }) => {
      const originalGetItem = Storage.prototype.getItem;
      Object.defineProperty(Storage.prototype, "getItem", {
        configurable: true,
        writable: true,
        value(key: string) {
          if (key === storageKey && !window.sessionStorage.getItem(failureMarker)) {
            window.sessionStorage.setItem(failureMarker, "1");
            throw new Error("Transient browser storage read failure");
          }
          return originalGetItem.call(this, key);
        }
      });
    }, { storageKey: appStateStorageKey, failureMarker });

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Something needs another try", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();

    await page.evaluate((marker) => window.sessionStorage.removeItem(marker), failureMarker);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Something needs another try", exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Go to dashboard", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();
  });

  test("Fail records work and reuses the session when randomUUID is unavailable", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-08-28T08:00:00.000Z") });
    await page.addInitScript(() => {
      Object.defineProperty(Crypto.prototype, "randomUUID", { value: undefined, configurable: true });
    });
    const twoExerciseState = structuredClone(establishedState);
    const friday = twoExerciseState.templates.find((template) => template.id === "e2e-friday");
    if (!friday) throw new Error("The Fail regression fixture needs a Friday template.");
    friday.exercises = [
      ...friday.exercises,
      { ...friday.exercises[0], id: "e2e-bench-press-friday-second", name: "Second Bench Press" }
    ];
    await installBrowserFixture(page, twoExerciseState);
    await page.goto("/");

    const before = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
    await page.getByRole("button", { name: "Fail", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Second Bench Press", exact: true })).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "Done", exact: true }).click();

    const after = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
    const newSessions = after.sessions.filter((item: { templateId: string; date: string }) => item.templateId === "e2e-friday" && item.date === "2026-08-28");
    expect(newSessions).toHaveLength(1);
    expect(new Set(newSessions.map((item: { id: string }) => item.id)).size).toBe(1);
    expect(newSessions[0].results).toHaveLength(2);
    expect(newSessions[0].results.map((item: { status: string }) => item.status)).toEqual(["failed", "done"]);
    expect(after.sessions.length).toBe(before.sessions.length + 1);
  });

  test("completed workout recap separates Done and Fail with truthful lb and non-load details", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install({ time: new Date("2026-08-03T08:00:00.000Z") });
    const recapState = structuredClone(establishedState) as unknown as AppState;
    if (!recapState.userProfile || !recapState.templates) throw new Error("The recap fixture needs profile and templates.");
    recapState.userProfile.preferredWeightUnit = "lb";
    const monday = recapState.templates.find((template) => template.day === "monday");
    if (!monday) throw new Error("The recap fixture needs a Monday template.");
    const loadedExercise = monday.exercises[0];
    const failedExercise = { ...loadedExercise, id: "e2e-row-monday", name: "Row" };
    const nonLoadExercise = { ...loadedExercise, id: "e2e-mobility-monday", name: "Mobility", type: "core" as const, muscleGroup: "recovery" as const, targetWeightKg: 0, loadProgression: false, progressionRule: { kind: "reps-first" as const, incrementKg: 0 } };
    monday.exercises = [loadedExercise, failedExercise, nonLoadExercise];
    recapState.sessions = [{
      id: "e2e-completed-recap",
      templateId: monday.id,
      date: "2026-08-03",
      readiness: { sleep: "good", energy: "normal", jointPain: false },
      completed: true,
      results: [
        { exerciseId: loadedExercise.id, exerciseName: loadedExercise.name, status: "done" as const, completedAt: "2026-08-03T08:00:00.000Z", targetWeightKg: 70, attemptedWeightKg: 70, completedWeightKg: 70, nextWeightKg: 75, calories: 120, progressionReason: "progress_success_threshold" as const },
        { exerciseId: failedExercise.id, exerciseName: failedExercise.name, status: "failed" as const, completedAt: "2026-08-03T08:01:00.000Z", targetWeightKg: 72.5, attemptedWeightKg: 72.5, completedWeightKg: 70, nextWeightKg: 70, calories: 120, progressionReason: "reduce_repeated_failures" as const },
        { exerciseId: nonLoadExercise.id, exerciseName: nonLoadExercise.name, status: "failed" as const, completedAt: "2026-08-03T08:02:00.000Z", targetWeightKg: 0, attemptedWeightKg: 0, completedWeightKg: 0, nextWeightKg: 0, calories: 20, progressionReason: "not_load_eligible" as const }
      ]
    }];
    await installBrowserFixture(page, recapState);
    await page.goto("/");

    const recap = page.getByRole("heading", { name: "Workout complete" });
    await recap.scrollIntoViewIfNeeded();
    await expect(recap).toBeVisible();
    await expect(page.getByText("1 Done · 2 Fail", { exact: true })).toBeVisible();
    await expect(page.getByText(/Bench Press.*154\.3 lb.*Done/)).toBeVisible();
    await expect(page.getByText(/Attempted 159\.8 lb.*completed 154\.3 lb.*Fail/)).toBeVisible();
    await expect(page.getByText("Next: 165.3 lb · increased", { exact: true })).toBeVisible();
    await expect(page.getByText(/Mobility.*Fail/)).toBeVisible();
    await expect(page.getByText(/items completed/)).toHaveCount(0);
    await expect(page.getByText("0 kg", { exact: true })).toHaveCount(0);
    for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await expect(recap).toBeVisible();
      await assertNoHorizontalOverflow(page);
    }
  });

  test("Backup export suggests a local date-stamped filename and remains manually renameable", async ({ page }, testInfo) => {
    await installBrowserFixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("button", { name: /^Backup & Restore/ }).click();

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export JSON", exact: true }).click();
    const download = await downloadPromise;
    const expectedFilename = await page.evaluate(() => {
      const now = new Date();
      const pad = (value: number) => String(value).padStart(2, "0");
      return `TCC-backup-${pad(now.getDate())}${pad(now.getMonth() + 1)}${pad(now.getFullYear() % 100)}.json`;
    });
    expect(download.suggestedFilename()).toBe(expectedFilename);

    const renamedPath = testInfo.outputPath("manually-renamed-backup.json");
    await download.saveAs(renamedPath);
    expect(fs.existsSync(renamedPath)).toBe(true);
  });

  test("External Coach export keeps canonical labels and hides implementation IDs", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-07-29T12:00:00.000Z") });
    await installBrowserFixture(page, establishedState);
    await page.goto("/");

    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("button", { name: /Data Export/ }).click();

    const dialog = page.getByRole("dialog", { name: "Data Export" });
    const exportText = await dialog.locator("textarea").inputValue();
    expect(exportText).toContain("Monday Strength");
    expect(exportText).toContain("Bench Press: attempted 70 kg, completed 70 kg, Done");
    expect(exportText).not.toContain("e2e-monday");
    expect(exportText).not.toContain("e2e-bench-press-monday");
    await assertNoHorizontalOverflow(page);
  });

  test("Today week navigator changes only the viewed date across mobile and desktop", async ({ page }) => {
    // Keep the July history and scheduled workouts inside this fixture's programme period.
    await page.clock.install({ time: new Date("2026-08-03T12:00:00.000Z") });
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await installBrowserFixture(page);
      await page.goto("/");

      const navigator = page.getByRole("region", { name: "Current training week" });
      await expect(navigator.getByRole("button")).toHaveCount(10);
      await expect(page.getByRole("button", { name: "View programme date" })).toHaveCount(0);

      const dayButtons = navigator.locator("button[aria-pressed]");
      const actualTodayDay = navigator.locator('button[aria-current="date"]');
      await expect(actualTodayDay).toHaveCount(1);
      const sourceDay = navigator.locator('button[aria-pressed]:not([aria-current="date"])').first();

      const before = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
      await sourceDay.click();
      await expect(sourceDay).toHaveAttribute("aria-pressed", "true");
      await expect(actualTodayDay).toHaveAttribute("aria-current", "date");
      await expect(actualTodayDay).toHaveAttribute("aria-pressed", "false");
      await expect(page.getByRole("heading", { name: /Strength$/, exact: false })).toBeVisible();
      const afterSelection = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
      expect(afterSelection.sessions).toEqual(before.sessions);
      expect(afterSelection.progression).toEqual(before.progression);
      expect(afterSelection.workoutReschedules).toEqual(before.workoutReschedules);

      await navigator.getByRole("button", { name: "Next week" }).click();
      await expect(navigator.getByRole("button", { name: /Next week/ })).toBeVisible();
      await expect(navigator.locator("button[aria-pressed=true]")).toHaveCount(1);
      await navigator.getByRole("button", { name: "Previous week" }).click();
      await expect(sourceDay).toHaveAttribute("aria-pressed", "true");

      await navigator.getByRole("button", { name: /Choose date/ }).click();
      const dateInput = navigator.locator('input[aria-label="Choose date"]');
      const targetDate = await dateInput.evaluate((element) => {
        const date = new Date(`${(element as HTMLInputElement).value}T12:00:00`);
        date.setDate(date.getDate() + 9);
        return date.toISOString().slice(0, 10);
      });
      await dateInput.fill(targetDate);
      await expect(navigator.locator("button[aria-pressed=true]")).toHaveCount(1);
      await assertNoHorizontalOverflow(page);
    }
  });

  test("Today routes stale canonical AI Coach history to Progress without exposing stale advice", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installBrowserFixture(page, establishedStateWithCoachReport());
    await page.goto("/");

    const refresh = page.getByRole("button", { name: "Review analysis in Progress" });
    await expect(refresh).toBeVisible();
    await expect(page.getByText("AI Coach analysis needs refreshing")).toBeVisible();
    await expect(page.getByText("Your latest analysis is available in Progress, but no longer matches your current data.")).toBeVisible();
    await expect(page.getByText("Complete the next scheduled workout before changing programme variables.")).toHaveCount(0);

    await refresh.click();
    await expect(page.getByRole("heading", { name: "Progress", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "AI Coach", exact: true })).toBeVisible();
    await expect(page.getByText("Analysis needs refreshing", { exact: true })).toBeVisible();
    await expect(page.getByText("One completed workout and recent body check-ins support a cautious, evidence-grounded review.")).toHaveCount(0);
    let generationRequests = 0;
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/ai-coach" && request.method() === "POST") generationRequests += 1;
    });
    await page.getByRole("button", { name: "Review analysis" }).click();
    await expect(page.getByText("One completed workout and recent body check-ins support a cautious, evidence-grounded review.")).toBeVisible();
    expect(generationRequests).toBe(0);
    await assertNoHorizontalOverflow(page);
  });

  test("current canonical AI report shows one compact summary and opens detail without regeneration", async ({ page }) => {
    let generationRequests = 0;
    await installBrowserFixture(page, establishedState);
    await page.route("**/api/ai-coach", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      generationRequests += 1;
      const request = route.request().postDataJSON() as {
        fingerprint: string;
        snapshot: { currentPeriod: { periodStart: string; periodEnd: string } };
      };
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          persisted: true,
          report: {
            ...coachFixtureReport,
            id: "e2e-current-coach-report",
            periodStart: request.snapshot.currentPeriod.periodStart,
            periodEnd: request.snapshot.currentPeriod.periodEnd,
            inputFingerprint: request.fingerprint
          }
        })
      });
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("button", { name: "Run analysis" }).click();
    await page.getByRole("button", { name: "Consent and send" }).click();
    await expect(page.getByRole("dialog", { name: "AI Coach report" })).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();

    const summary = coachFixtureReport.executiveSummary;
    const action = coachFixtureReport.priorityActions[0].action;
    const compactSummary = page.getByText(summary, { exact: true });
    for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await expect(compactSummary).toBeVisible();
      await assertNoHorizontalOverflow(page);
    }
    await expect(page.getByText(action, { exact: true })).toHaveCount(0);
    expect(generationRequests).toBe(1);
    await page.getByRole("button", { name: "Review analysis" }).click();
    await expect(page.getByRole("dialog", { name: "AI Coach report" })).toBeVisible();
    await expect(page.getByText(action, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Analyse again" })).toBeVisible();
    expect(generationRequests).toBe(1);
  });

  test("Body and Progress retain primary metrics, chart interaction, and metric disclosure", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-08-03T12:00:00.000Z") });
    await page.setViewportSize({ width: 390, height: 844 });
    await installBrowserFixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("tab", { name: "Body" }).click();

    await expect(page.getByRole("tab", { name: "Weight" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Waist" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Body fat" })).toBeVisible();
    await page.getByText("More metrics").click();
    await expect(page.getByRole("button", { name: "Neck" })).toBeVisible();
    const bodyChart = page.locator('svg[aria-label="Weight trend chart"]');
    await expect(bodyChart).toHaveAttribute("role", "group");
    expect((await bodyChart.boundingBox())?.y).toBeLessThanOrEqual(650);
    await bodyChart.locator('circle[role="button"]').nth(1).focus();
    await expect(bodyChart.locator("text").filter({ hasText: "from previous" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("Body analytics keeps point details visible for hover, keyboard, and mobile tap until background dismissal", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-08-03T12:00:00.000Z") });
    await page.setViewportSize({ width: 390, height: 844 });
    await installBrowserFixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("tab", { name: "Body" }).click();

    const chart = page.locator('svg[aria-label="Weight trend chart"]');
    const latestPoint = chart.locator('circle[role="button"]').last();
    await expect(latestPoint).toHaveAttribute("aria-label", /Google Health/);
    await latestPoint.evaluate((element) => element.scrollIntoView({ block: "center" }));
    await latestPoint.hover();
    await expect(chart.getByText("2 Aug 2026").first()).toBeVisible();
    await expect(chart.getByText("87.6 kg")).toBeVisible();
    await expect(chart.getByText(/from previous/)).toBeVisible();
    await expect(chart.getByText("Google Health")).toBeVisible();

    await latestPoint.click();
    await expect(chart.getByText("87.6 kg")).toBeVisible();
    await chart.click({ position: { x: 2, y: 2 } });
    await expect(chart.getByText(/from previous/)).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  });

  test("Body analytics requests wider Google Health weight coverage through the server route", async ({ page }) => {
    await installBrowserFixture(page);
    let requestedHistoryStart = "";
    await page.route("**/api/google-health/sync", async (route) => {
      const body = route.request().postDataJSON() as { weightHistoryFrom?: string } | null;
      requestedHistoryStart = body?.weightHistoryFrom || "";
      await route.fulfill({ contentType: "application/json", body: JSON.stringify({ success: true, state: "synced" }) });
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("tab", { name: "Body" }).click();
    await page.getByRole("button", { name: "6 Months", exact: true }).click();
    await expect.poll(() => requestedHistoryStart).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await page.getByRole("button", { name: "Measurement context" }).click();
    await expect(page.getByText(/Google Health observations shown|No Google Health weight observations/)).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("Consistency keeps M2 semantics and exposes collapsed twelve-week training activity", async ({ page }) => {
    // Keep the July history and scheduled workouts inside this fixture's programme period.
    await page.clock.install({ time: new Date("2026-08-03T12:00:00.000Z") });
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await installBrowserFixture(page);
      await page.goto("/");
      await page.getByRole("button", { name: "Progress", exact: true }).click();
      await page.getByRole("tab", { name: "Consistency" }).click();

      await expect(page.getByText(/Partial · \d+%/).first()).toBeVisible();
      await expect(page.getByText(/Missed · 0%/).first()).toBeVisible();

      const activity = page.getByTestId("training-activity-disclosure");
      await expect(activity.getByText("Training activity", { exact: true })).toBeVisible();
      await expect(activity.getByRole("group", { name: "Training activity calendar" })).toBeHidden();
      await activity.locator("summary").click();
      await expect(activity.getByRole("group", { name: "Training activity calendar" })).toBeVisible();
      await expect(activity.getByText(/Last 12 weeks/)).toBeVisible();
      await expect(activity.locator("button[aria-label]").first()).toHaveAttribute("aria-label", /recorded workout|no recorded activity/);
      await activity.locator("button[aria-label]").first().hover();
      await activity.locator("button[aria-label]").first().focus();
      await expect(activity.locator("[aria-live=polite]")).toBeVisible();
      await expect(activity.getByText(/streak/i)).toHaveCount(0);
      await assertNoHorizontalOverflow(page);
    }
  });

  test("Plan exposes its programme-management entry point without changing the workout flow", async ({ page }) => {
    await installBrowserFixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Plan" }).click();
    await expect(page.getByRole("heading", { name: "Plan" })).toBeVisible();
    await expect(page.getByText("Weekly Plan")).toBeVisible();
    await expect(page.getByRole("button", { name: "Manage programmes" })).toHaveCount(1);
    await assertNoHorizontalOverflow(page);
  });

  test("Plan moves one scheduled occurrence, restores it, and blocks occupied targets", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install({ time: new Date("2026-08-03T08:00:00.000Z") });
    const state = structuredClone(establishedState);
    const templates = state.templates.filter((template) => template.day === "monday" || template.day === "wednesday");
    const programme = {
      id: "e2e-reschedule-programme",
      name: "Reschedule QA Programme",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
      archived: false,
      version: 1,
      startDate: "2026-08-03",
      durationWeeks: 3,
      trainingMode: "progressive" as const,
      templates
    };
    await installBrowserFixture(page, { ...state, programmes: [programme], activeProgrammeId: programme.id, templates, sessions: [], workoutReschedules: [] });
    await page.goto("/");
    await page.getByRole("button", { name: "Plan", exact: true }).click();

    const sourceDay = page.locator("details details").filter({ hasText: "Wednesday Strength" }).first();
    await sourceDay.locator("summary").click();
    await sourceDay.getByRole("button", { name: "Move workout" }).click();
    await expect(page.getByRole("dialog", { name: "Move Wednesday Strength" })).toBeVisible();
    await page.getByRole("dialog", { name: "Move Wednesday Strength" }).getByRole("button", { name: "Move workout" }).click();
    await expect(page.getByText(/Moved to Thursday/).first()).toBeVisible();
    const targetDay = page.locator("details details").filter({ hasText: "Moved from Wednesday" }).first();
    await targetDay.locator("summary").click();
    await expect(targetDay.getByText(/Moved from Wednesday/)).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await targetDay.getByRole("button", { name: "Restore original day" }).click();
    await expect(page.getByText(/Moved from Wednesday/)).toHaveCount(0);

    await sourceDay.getByRole("button", { name: "Move workout" }).click();
    const dialog = page.getByRole("dialog", { name: "Move Wednesday Strength" });
    await dialog.getByLabel("Target date").fill("2026-08-03");
    await expect(dialog.getByText("That date already has a scheduled workout.", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Move workout" })).toBeDisabled();
    await assertNoHorizontalOverflow(page);
  });

  test("Programme Statistics communicates active-programme scope on mobile and desktop", async ({ page }) => {
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await installBrowserFixture(page);
      await page.goto("/");
      await page.getByRole("button", { name: "Plan", exact: true }).click();
      await page.getByText("Active programme statistics", { exact: true }).click();
      await expect(page.getByText("Completed workouts", { exact: true })).toBeVisible();
      await expect(page.getByText("All-time consistency", { exact: true })).toBeVisible();
      await assertNoHorizontalOverflow(page);
    }
  });

  test("programme lifecycle actions switch, archive, and restore explicitly across mobile and desktop", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install({ time: new Date("2026-08-09T08:00:00.000Z") });
    const lifecycleState = structuredClone(establishedState);
    const active = { id: "e2e-programme-active", name: "Main Programme", createdAt: "2026-05-01T00:00:00.000Z", updatedAt: "2026-05-01T00:00:00.000Z", archived: false, version: 1, trainingMode: "progressive" as const, templates: lifecycleState.templates };
    const available = { ...active, id: "e2e-programme-travel", name: "Travel Programme", templates: [] };
    const archived = { ...active, id: "e2e-programme-archived", name: "Archived Programme", archived: true, templates: [] };
    await installBrowserFixture(page, { ...lifecycleState, programmes: [active, available, archived], activeProgrammeId: active.id });
    await page.goto("/");
    await page.getByRole("button", { name: "Plan", exact: true }).click();
    await page.getByRole("button", { name: "Manage programmes" }).click();

    const mainCard = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Main Programme", exact: true }) });
    const travelCard = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Travel Programme", exact: true }) });
    await expect(mainCard.getByText("Active", { exact: true })).toBeVisible();
    await expect(mainCard.getByRole("button", { name: "Use programme" })).toHaveCount(0);
    await expect(mainCard.getByRole("button", { name: "Archive" })).toHaveCount(0);
    await expect(travelCard.getByRole("button", { name: "Use programme" })).toBeVisible();

    const archivedDisclosure = page.locator("summary").filter({ hasText: "Archived programmes" });
    await expect(page.getByRole("button", { name: "Restore" })).not.toBeVisible();
    await archivedDisclosure.click();
    await expect(page.getByRole("button", { name: "Restore" })).toBeVisible();
    await page.getByRole("button", { name: "Restore" }).click();
    await expect(page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Archived Programme", exact: true }) }).getByRole("button", { name: "Use programme" })).toBeVisible();
    await expect(mainCard.getByText("Active", { exact: true })).toBeVisible();

    await travelCard.getByRole("button", { name: "Use programme" }).click();
    await expect(page.getByRole("dialog", { name: "Use Travel Programme?" })).toBeVisible();
    await expect(page.getByText("Current-week consistency may recalculate for the newly active programme.")).toBeVisible();
    await page.getByRole("dialog", { name: "Use Travel Programme?" }).getByRole("button", { name: "Use programme" }).click();
    await expect(travelCard.getByText("Active", { exact: true })).toBeVisible();

    await mainCard.getByLabel("More actions for Main Programme").click();
    await mainCard.getByRole("button", { name: "Archive", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Archive Main Programme?" })).toBeVisible();
    await page.getByRole("dialog", { name: "Archive Main Programme?" }).getByRole("button", { name: "Archive programme" }).click();
    await expect(travelCard.getByText("Active", { exact: true })).toBeVisible();
    await expect(page.locator("summary").filter({ hasText: "Archived programmes" })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByRole("heading", { name: "Programmes", exact: true })).toBeVisible();
    await expect(travelCard.getByText("Active", { exact: true })).toBeVisible();
    await expect(page.locator("summary").filter({ hasText: "Archived programmes" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("inactive and archived programme Strength history remains selectable", async ({ page }) => {
    const historicalState = structuredClone(establishedState);
    const archivedExercise = { ...historicalState.templates[0].exercises[0], id: "e2e-archived-press", name: "Archived Press" };
    const archivedProgramme = {
      id: "e2e-programme-archived-history",
      name: "Archived History Programme",
      createdAt: "2026-05-01T00:00:00.000Z",
      updatedAt: "2026-05-01T00:00:00.000Z",
      archived: true,
      version: 1,
      templates: [{ ...historicalState.templates[0], id: "e2e-archived-template", title: "Archived Strength", exercises: [archivedExercise] }]
    };
    const activeProgramme = { ...archivedProgramme, id: "e2e-programme-active-empty", name: "Current Programme", archived: false, templates: [] };
    const archivedResults = [
      { id: "e2e-archived-session-one", date: "2026-07-01", load: 60 },
      { id: "e2e-archived-session-two", date: "2026-07-08", load: 62.5 }
    ].map(({ id, date, load }) => ({
      id,
      templateId: archivedProgramme.templates[0].id,
      date,
      readiness: { sleep: "good" as const, energy: "normal" as const, jointPain: false },
      completed: true,
      results: [{ exerciseId: archivedExercise.id, exerciseName: archivedExercise.name, status: "done" as const, completedAt: `${date}T08:00:00.000Z`, targetWeightKg: load, attemptedWeightKg: load, completedWeightKg: load, nextWeightKg: load, calories: 100 }]
    }));
    await installBrowserFixture(page, { ...historicalState, programmes: [archivedProgramme, activeProgramme], activeProgrammeId: activeProgramme.id, sessions: archivedResults });
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("tab", { name: "Strength" }).click();

    await expect(page.getByRole("button", { name: "Archived Press" })).toBeVisible();
    await expect(page.getByText("62.5 kg", { exact: true }).first()).toBeVisible();
    await page.getByRole("tab", { name: "History" }).click();
    await expect(page.getByText("8 Jul 2026", { exact: true })).toBeVisible();
    await expect(page.getByText("1 Jul 2026", { exact: true })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("Strength uses the selected weight unit without changing load or failure semantics", async ({ page }) => {
    const imperialState = structuredClone(establishedState);
    imperialState.userProfile.preferredWeightUnit = "lb";
    imperialState.sessions = [
      ...imperialState.sessions,
      {
        id: "e2e-strength-failed-target",
        templateId: "e2e-monday",
        date: "2026-08-03",
        readiness: { sleep: "good", energy: "normal", jointPain: false },
        completed: true,
        results: [{ exerciseId: "e2e-bench-press-monday", exerciseName: "Bench Press", status: "failed", completedAt: "2026-08-03T08:00:00.000Z", targetWeightKg: 72.5, attemptedWeightKg: 72.5, completedWeightKg: 70, nextWeightKg: 70, calories: 120 }]
      }
    ];
    const programme = { id: "e2e-imperial-strength-programme", name: "Imperial Strength", createdAt: "2026-05-01T00:00:00.000Z", updatedAt: "2026-05-01T00:00:00.000Z", archived: false, version: 1, templates: imperialState.templates };
    await installBrowserFixture(page, { ...imperialState, programmes: [programme], activeProgrammeId: programme.id });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("tab", { name: "Strength" }).click();
    await page.getByRole("button", { name: /Bench Press.*Imperial Strength/ }).click();
    await page.getByLabel("Search strength history exercises").fill("monday strength");
    await page.getByRole("button", { name: /Bench Press.*Monday Strength/ }).click();

    await expect(page.getByRole("heading", { name: "Strength Progress" })).toBeVisible();
    await expect(page.getByText("154.3 lb", { exact: true }).first()).toBeVisible();
    await page.getByRole("tab", { name: "History" }).click();
    await expect(page.getByText("159.8 lb", { exact: true })).toHaveCount(2);
    await expect(page.getByText("154.3 lb", { exact: true })).toHaveCount(4);
    await expect(page.getByText("Fail", { exact: true })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("Strength chart keeps hover, tap selection and keyboard inspection equivalent", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const strengthState = structuredClone(establishedState);
    strengthState.sessions.push(
      {
        id: "e2e-strength-hover-two",
        templateId: "e2e-monday",
        date: "2026-08-03",
        readiness: { sleep: "good", energy: "normal", jointPain: false },
        completed: true,
        results: [{ exerciseId: "e2e-bench-press-monday", exerciseName: "Bench Press", status: "done", completedAt: "2026-08-03T08:00:00.000Z", targetWeightKg: 72.5, attemptedWeightKg: 72.5, completedWeightKg: 72.5, nextWeightKg: 75, calories: 120 }]
      },
      {
        id: "e2e-strength-hover-three",
        templateId: "e2e-monday",
        date: "2026-08-10",
        readiness: { sleep: "good", energy: "normal", jointPain: false },
        completed: true,
        results: [{ exerciseId: "e2e-bench-press-monday", exerciseName: "Bench Press", status: "done", completedAt: "2026-08-10T08:00:00.000Z", targetWeightKg: 75, attemptedWeightKg: 75, completedWeightKg: 75, nextWeightKg: 77.5, calories: 120 }]
      }
    );
    await installBrowserFixture(page, strengthState);
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("tab", { name: "Strength" }).click();
    await page.getByRole("button", { name: /Bench Press/ }).first().click();
    await page.getByLabel("Search strength history exercises").fill("monday strength");
    await page.getByRole("button", { name: /Bench Press.*Monday Strength/ }).click();

    const chart = page.locator('svg[aria-label="Strength progress chart using full successful completed-load history"]');
    const points = chart.locator('circle[role="button"]');
    await expect(points).toHaveCount(3);

    await points.nth(1).hover();
    await expect(chart.getByText(/\+2\.5 kg vs previous/)).toBeVisible();
    await expect(points.nth(1)).toHaveAttribute("aria-label", /\+2\.5 kg vs previous/);

    await points.nth(2).click();
    await points.nth(1).hover();
    await page.mouse.move(10, 10);
    await expect(chart.getByText(/\+2\.5 kg vs previous/)).toBeVisible();

    await points.first().focus();
    await expect(points.first()).toHaveAttribute("aria-label", /First recorded successful load/);
    await page.keyboard.press("Enter");
    await expect(chart.getByText("70 kg").last()).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await points.nth(1).click();
    await expect(chart.getByText(/\+2\.5 kg vs previous/)).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("Strength summary explains recent successful-load context without changing the detail flow", async ({ page }) => {
    const strengthState = structuredClone(establishedState);
    strengthState.sessions.push({
      id: "e2e-strength-summary-second-success",
      templateId: "e2e-monday",
      date: "2026-08-03",
      readiness: { sleep: "good", energy: "normal", jointPain: false },
      completed: true,
      results: [{ exerciseId: "e2e-bench-press-monday", exerciseName: "Bench Press", status: "done", completedAt: "2026-08-03T08:00:00.000Z", targetWeightKg: 72.5, attemptedWeightKg: 72.5, completedWeightKg: 72.5, nextWeightKg: 75, calories: 120 }]
    });
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await installBrowserFixture(page, strengthState);
      await page.goto("/");
      await page.getByRole("button", { name: "Progress", exact: true }).click();
      await page.getByRole("tab", { name: "overview", exact: true }).click();
      await expect(page.getByText("Recent successful training · latest two comparable sessions", { exact: true })).toBeVisible();
      await expect(page.getByText(/Strongest recent improvement:/)).toBeVisible();
      await page.locator('[data-m4a-overview="true"] > button').first().click();
      await page.getByRole("button", { name: /Bench Press/ }).first().click();
      await page.getByRole("button", { name: /Bench Press.*Monday Strength/ }).last().click();
      await expect(page.getByText(/Latest successful completed load/)).toBeVisible();
      await assertNoHorizontalOverflow(page);
    }
  });

  test("programme mode is editable and persists through the existing setup flow", async ({ page }) => {
    await installBrowserFixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Plan", exact: true }).click();
    await expect(page.getByText("Training mode").first()).toBeVisible();
    await expect(page.getByText("Progressive").first()).toBeVisible();
    await page.getByRole("button", { name: "Manage programmes" }).click();
    await page.getByRole("button", { name: "Edit Programme" }).click();
    const mode = page.getByLabel("Training mode");
    await expect(mode).toHaveValue("progressive");
    await mode.selectOption("manual");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("button", { name: "Continue to Review", exact: true }).click();
    await page.getByRole("button", { name: "Save Changes", exact: true }).click();
    await expect(page.getByText("Manual").first()).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("Manual mode updates the visible target without changing history", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-08-03T08:00:00.000Z") });
    const manualState = structuredClone(establishedState) as typeof establishedState;
    const manualProgramme = { id: "e2e-manual-programme", name: "Manual QA Programme", createdAt: "2026-05-01T00:00:00.000Z", updatedAt: "2026-05-01T00:00:00.000Z", archived: false, version: 1, trainingMode: "manual" as const, templates: manualState.templates };
    await installBrowserFixture(page, { ...manualState, programmes: [manualProgramme], activeProgrammeId: manualProgramme.id, progression: { "e2e-bench-press-monday": { currentTargetWeightKg: 70, availableLoadsKg: [70] } } }, { preserveStateOnReload: true });
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Bench Press", exact: true })).toBeVisible();
    const increase = page.getByRole("button", { name: "Increase Bench Press target weight" });
    await expect(increase).toBeVisible();
    await expect(page.getByText("70 kg", { exact: true })).toBeVisible();
    await increase.click();
    await expect(page.getByText("72.5 kg", { exact: true })).toBeVisible();
    await expect(page.getByText("70 kg", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Result logged for this session.", { exact: true })).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("72.5 kg", { exact: true })).toBeVisible();
  });

  test("desktop screens share one aligned shell and centered dock", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await installBrowserFixture(page);
    await page.goto("/");

    const shell = page.locator("main.app-shell");
    const header = page.locator("header.app-header");
    await expect(shell).toBeVisible();
    await expect(header).toBeVisible();
    await expect(page.getByRole("navigation")).toBeVisible();
    const shellBox = await shell.boundingBox();
    const headerBox = await header.boundingBox();
    const dockBox = await page.getByRole("navigation").boundingBox();
    expect(shellBox).not.toBeNull();
    expect(headerBox).not.toBeNull();
    expect(dockBox).not.toBeNull();
    expect(Math.abs((shellBox!.x + shellBox!.width / 2) - (dockBox!.x + dockBox!.width / 2))).toBeLessThanOrEqual(1);

    for (const [tab, selector] of [["Today", ".tcc-reading-width"], ["Plan", ".tcc-dashboard-width"], ["Progress", ".tcc-dashboard-width"], ["Body", ".tcc-dashboard-width"], ["Settings", ".tcc-reading-width"]] as const) {
      await page.getByRole("button", { name: tab, exact: true }).click();
      await expect(page.locator(selector).first()).toBeVisible();
      const contentBox = await page.locator(selector).first().boundingBox();
      expect(contentBox).not.toBeNull();
      expect(Math.abs(contentBox!.x - headerBox!.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(contentBox!.width - headerBox!.width)).toBeLessThanOrEqual(1);
    }
    await assertNoHorizontalOverflow(page);
  });

  test("desktop dock leaves the final row of long screens reachable", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await installBrowserFixture(page);
    await page.goto("/");

    for (const [tab, target] of [["Plan", page.getByText("Active programme statistics", { exact: true })], ["Body", page.getByText("Measurement History", { exact: true })], ["Settings", page.getByRole("button", { name: /Photo guidance/ })]] as const) {
      await page.getByRole("button", { name: tab, exact: true }).click();
      await target.waitFor({ state: "visible" });
      const dockBox = await page.getByRole("navigation").boundingBox();
      expect(dockBox).not.toBeNull();
      await page.evaluate(() => {
        const scroller = document.scrollingElement;
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      });
      await page.waitForTimeout(50);
      const targetBox = await target.boundingBox();
      expect(targetBox).not.toBeNull();
      expect(targetBox!.y + targetBox!.height).toBeLessThanOrEqual(dockBox!.y - 8);
    }
  });

  test("a ready personal provider opens consent without a false configuration warning", async ({ page }) => {
    await installBrowserFixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.getByText("Google Gemini", { exact: true })).toBeVisible();
    await expect(page.getByText("Ready", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Progress", exact: true }).click();

    await expect(page.getByText("In-app AI analysis requires a separately configured AI API connection.")).toHaveCount(0);
    await expect(page.getByText("Set up AI Coach in Settings to run an analysis.")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Run analysis" })).toBeEnabled();
    await page.getByRole("button", { name: "Run analysis" }).click();
    await expect(page.getByRole("heading", { name: "Review AI data sharing" })).toBeVisible();
    const analysisRequest = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/ai-coach" && request.method() === "POST");
    await page.getByRole("button", { name: "Consent and send" }).click();
    const request = await analysisRequest;
    expect(JSON.parse(request.postData() || "{}").consent).toBe(true);
  });

  test("AI Coach keeps its default state concise while preserving data sharing disclosure", async ({ page }) => {
    await installBrowserFixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();

    await expect(page.getByText("No analysis yet")).toBeVisible();
    await expect(page.getByRole("button", { name: "Run analysis" })).toHaveCount(1);
    await expect(page.getByText("Report history", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Body measurements", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Set up AI Coach in Settings before running an analysis.")).toHaveCount(0);
  });

  test("Body keeps photo management separate from visual analysis", async ({ page }) => {
    await installBrowserFixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Body", exact: true }).click();

    const photoManagement = page.getByRole("heading", { name: "Progress photos" }).locator("xpath=ancestor::section[1]");
    await expect(photoManagement.getByText("No progress photos yet.")).toBeVisible();
    await expect(photoManagement.getByRole("button", { name: "Manage progress photos" })).toHaveCount(1);
    await expect(photoManagement.getByText("Latest", { exact: true })).toHaveCount(0);
    await expect(photoManagement.getByText("Previous", { exact: true })).toHaveCount(0);
    await expect(photoManagement.getByText("Baseline", { exact: true })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  });

  test("mobile photo source choice keeps the primary camera, selfie, and device fallback actions reachable", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await installBrowserFixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Body", exact: true }).click();
    await page.getByRole("button", { name: "Add Check-in" }).click();
    await page.getByRole("button", { name: "Enter manually" }).click();
    await page.getByRole("button", { name: /Front.*Add photo/ }).click();
    await expect(page.getByText("How would you like to take this photo?")).toBeVisible();
    await expect(page.getByRole("button", { name: "Use camera", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Use selfie camera" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Use rear camera" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Choose photo from device" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await page.getByRole("button", { name: "Close Add Front photo" }).click();
  });

  test("Progress > Body keeps private visual comparison available without duplicating check-in entry", async ({ page }) => {
    const state = stateWithPrivateProgressPhotos();
    const latest = state.bodyMeasurements?.at(-1);
    if (!latest) throw new Error("Progress fixture needs a latest check-in.");
    latest.visualPhotos = {
      front: { view: "front", storagePath: `private/${latest.id}/front/latest.jpg`, capturedAt: "2026-08-01T08:00:00.000Z", width: 1, height: 1, fileSizeBytes: 68, mimeType: "image/jpeg", pose: "unknown", lighting: "unknown", cameraHeight: "unknown", distance: "unknown", framing: "unknown" },
      side: { view: "side", storagePath: `private/${latest.id}/side/latest.jpg`, capturedAt: "2026-08-01T08:00:00.000Z", width: 1, height: 1, fileSizeBytes: 68, mimeType: "image/jpeg", pose: "unknown", lighting: "unknown", cameraHeight: "unknown", distance: "unknown", framing: "unknown" }
    };
    await installBrowserFixture(page, state);
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("tab", { name: "Body" }).click();

    const visualDisclosure = page.getByRole("button", { name: /Visual Progress/ });
    const visualProgress = visualDisclosure.locator("xpath=ancestor::section[1]");
    await expect(visualProgress).toBeVisible();
    await expect(visualDisclosure).toHaveAttribute("aria-expanded", "false");
    await expect(visualProgress.locator("img")).toHaveCount(0);
    await visualDisclosure.click();
    await expect(visualProgress.getByText("Previous", { exact: true })).toBeVisible();
    await expect(visualProgress.getByText("Latest", { exact: true })).toBeVisible();
    await expect(visualProgress.getByText("Baseline", { exact: true })).toHaveCount(0);
    await expect(visualProgress.getByRole("button", { name: "Compare photos" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add Check-in" })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  });

  test("Progress > Body keeps secondary context and Visual Progress collapsed until requested", async ({ page }) => {
    await installBrowserFixture(page, stateWithTwoPrivateProgressPhotos());
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("tab", { name: "Body" }).click();

    const measurementContext = page.getByRole("button", { name: "Measurement context" });
    await expect(measurementContext).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("heading", { name: "Recent check-ins" })).toHaveCount(0);
    await measurementContext.click();
    await expect(measurementContext).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("heading", { name: "Recent check-ins" })).toBeVisible();
    await measurementContext.click();
    await expect(page.getByRole("heading", { name: "Recent check-ins" })).toHaveCount(0);

    const visualDisclosure = page.getByRole("button", { name: /Visual Progress/ });
    const visualProgress = visualDisclosure.locator("xpath=ancestor::section[1]");
    await expect(visualDisclosure).toHaveAttribute("aria-expanded", "false");
    await expect(visualProgress.locator("img")).toHaveCount(0);
    await visualDisclosure.click();
    await expect(visualDisclosure).toHaveAttribute("aria-expanded", "true");
    await expect(visualProgress.getByRole("button", { name: "Compare photos" })).toBeVisible();

    await page.getByRole("button", { name: "Manage in Body" }).click();
    await expect(page.getByRole("heading", { name: "Body", exact: true })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("Progress > Body disclosures stay usable across mobile, tablet, and desktop", async ({ page }) => {
    await installBrowserFixture(page, stateWithTwoPrivateProgressPhotos());
    for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await page.goto("/");
      await page.getByRole("button", { name: "Progress", exact: true }).click();
      await page.getByRole("tab").filter({ hasText: /^body$/i }).click();
      await expect(page.getByRole("button", { name: "Measurement context" })).toBeVisible();
      await expect(page.getByRole("button", { name: /Visual Progress/ })).toBeVisible();
      await expect(page.getByRole("button", { name: "Manage in Body" })).toBeVisible();
      await assertNoHorizontalOverflow(page);
    }
  });

  test("Progress > Body shows one usable photo date as Latest only", async ({ page }) => {
    await installBrowserFixture(page, stateWithPrivateProgressPhotos());
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("tab", { name: "Body" }).click();
    const visualDisclosure = page.getByRole("button", { name: /Visual Progress/ });
    const visualProgress = visualDisclosure.locator("xpath=ancestor::section[1]");
    await visualDisclosure.click();
    await expect(visualProgress.getByText(/Latest · 2026-06-01/)).toBeVisible();
    await expect(visualProgress.getByText("Add another photo check-in to compare visual progress over time.")).toBeVisible();
    await expect(visualProgress.getByText("Previous", { exact: true })).toHaveCount(0);
    await expect(visualProgress.getByRole("button", { name: "Compare photos" })).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  });

  test("Progress > Body shows two usable photo dates as Previous and Latest", async ({ page }) => {
    await installBrowserFixture(page, stateWithTwoPrivateProgressPhotos());
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("tab", { name: "Body" }).click();
    const visualDisclosure = page.getByRole("button", { name: /Visual Progress/ });
    const visualProgress = visualDisclosure.locator("xpath=ancestor::section[1]");
    await visualDisclosure.click();
    await expect(visualProgress.getByText("Previous", { exact: true })).toBeVisible();
    await expect(visualProgress.getByText("Latest", { exact: true })).toBeVisible();
    await expect(visualProgress.getByText("Baseline", { exact: true })).toHaveCount(0);
    await expect(visualProgress.getByRole("button", { name: "Compare photos" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("Progress > Body compares three photo check-ins as Previous and Latest without a fake Baseline", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installBrowserFixture(page, stateWithThreePrivateProgressPhotos());
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("tab", { name: "Body" }).click();

    const visualDisclosure = page.getByRole("button", { name: /Visual Progress/ });
    const visualProgress = visualDisclosure.locator("xpath=ancestor::section[1]");
    await visualDisclosure.click();
    await visualProgress.getByRole("button", { name: "Compare photos" }).click();
    const dialog = page.getByRole("dialog", { name: "Compare photos" });
    await expect(dialog.getByText("Previous · 2026-07-01", { exact: true })).toBeVisible();
    await expect(dialog.getByText("Latest · 2026-08-01", { exact: true })).toBeVisible();
    await expect(dialog.getByText(/Baseline ·/, { exact: false })).toHaveCount(0);
    await dialog.getByRole("button", { name: "Side" }).click();
    await expect(dialog.getByAltText("Previous Side progress photo")).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("saved private check-in photos stay visible after reload and in Visual Progress", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installBrowserFixture(page, stateWithPrivateProgressPhotos(), { preserveStateOnReload: true });
    const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
    await page.context().route(/\/api\/body-checkins\/[^/]+\/photos\/(?:front|side|back)(?:\?.*)?$/, async (route) => {
      const request = route.request();
      if (request.method() === "POST") {
        const [, checkInId = "check-in"] = new URL(request.url()).pathname.match(/body-checkins\/([^/]+)/) || [];
        const view = new URL(request.url()).pathname.split("/").at(-1) || "front";
        await route.fulfill({ contentType: "application/json", body: JSON.stringify({ photo: { view, storagePath: `private/${checkInId}/${view}/saved.jpg`, capturedAt: "2026-08-03T12:00:00.000Z", width: 1, height: 1, fileSizeBytes: image.length, mimeType: "image/jpeg", pose: "unknown", lighting: "unknown", cameraHeight: "unknown", distance: "unknown", framing: "unknown" } }) });
        return;
      }
      await route.fulfill({ contentType: "image/png", headers: { "cache-control": "private, no-store" }, body: image });
    });
    await page.context().route(/\/api\/body-checkins\/[^/]+$/, async (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      await route.fulfill({ contentType: "application/json", body: JSON.stringify({ deleted: true, cleanupIncomplete: false }) });
    });

    await page.goto("/");
    await page.getByRole("button", { name: "Body", exact: true }).click();
    await page.getByRole("button", { name: "Add Check-in" }).click();
    await page.getByRole("button", { name: "Enter manually" }).click();
    const checkInDialog = page.locator('[role="dialog"]').filter({ hasText: "Record measurements, notes and optional private progress photos together." });
    await checkInDialog.locator('input[type="date"]').fill("2026-08-03");
    await page.getByRole("button", { name: "Enter manually" }).click();
    await page.getByLabel(/Body Weight/).fill("87.2");
    await page.getByLabel(/Waist Circumference/).fill("90");
    for (const view of ["front", "side", "back"]) await page.locator(`input[data-photo-view="${view}"]`).setInputFiles({ name: `${view}.png`, mimeType: "image/png", buffer: image });
    await expect(page.getByAltText("Front draft preview")).toBeVisible();
    await expect(page.getByAltText("Side draft preview")).toBeVisible();
    await expect(page.getByAltText("Back draft preview")).toBeVisible();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saving...", { exact: true })).toHaveCount(0);

    const savedPhoto = page.getByAltText("front progress photo from 2026-08-03");
    await expect(savedPhoto).toBeVisible();
    await expect(page.getByAltText("side progress photo from 2026-08-03")).toBeVisible();
    await expect(page.getByAltText("back progress photo from 2026-08-03")).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.reload();
    await page.getByRole("button", { name: "Body", exact: true }).click();
    await expect(page.getByAltText("front progress photo from 2026-08-03")).toBeVisible();

    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("tab", { name: "Body" }).click();
    await page.getByRole("button", { name: /Visual Progress/ }).click();
    await page.getByRole("button", { name: "Compare photos" }).click();
    await expect(page.getByAltText(/Previous Front progress photo/)).toBeVisible();
    await expect(page.getByAltText(/Latest Front progress photo/)).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByRole("button", { name: "Close Compare photos" }).click();
    await page.getByRole("button", { name: "Body", exact: true }).click();
    await page.getByRole("button", { name: "Edit Check-in", exact: true }).first().click();
    await page.getByRole("button", { name: "Enter manually" }).click();
    await page.getByRole("button", { name: "Delete check-in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Delete check-in" })).toBeVisible();
    await expect(page.getByText(/all private progress photos from 3 August 2026/)).toBeVisible();
    await page.getByRole("button", { name: "Delete check-in", exact: true }).click();
    await expect(page.getByText("Check-in deleted for 2026-08-03.")).toBeVisible();
    await expect(page.getByAltText("front progress photo from 2026-08-03")).toHaveCount(0);

    await page.reload();
    await page.getByRole("button", { name: "Body", exact: true }).click();
    await expect(page.getByText("3 Aug 2026", { exact: true })).toHaveCount(0);
  });

  test("AI Coach V1 report uses human labels and accessible secondary disclosures across screen sizes", async ({ page }) => {
    await installBrowserFixture(page, establishedStateWithCoachReport());
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 }
    ]) {
      await page.setViewportSize(viewport);
      await page.goto("/");
      await page.getByRole("button", { name: "Progress", exact: true }).click();

      await expect(page.getByRole("heading", { name: "Progress" })).toBeVisible();
      await expect(page.getByText("One completed workout and recent body check-ins support a cautious, evidence-grounded review.")).toHaveCount(0);
      await page.getByRole("button", { name: "Review analysis" }).click();
      await expect(page.getByText("One completed workout and recent body check-ins support a cautious, evidence-grounded review.")).toBeVisible();
      await expect(page.getByText("Moderate confidence · Training and body data available; recovery data is not available.")).toBeVisible();

      const dialog = page.getByRole("dialog", { name: "AI Coach report" });
      const coverage = dialog.locator("details").filter({ hasText: "Data coverage · 4 sources" });
      const limitations = dialog.locator("details").filter({ hasText: "Limitations · 1" });
      await expect(dialog.getByText("Top findings")).toBeVisible();
      await expect(dialog.getByText("Priority actions")).toBeVisible();
      await expect(dialog.getByText(/Google Gemini · gemini-3\.6-flash · generated/)).toBeVisible();
      await expect(coverage).not.toHaveAttribute("open", "");
      await expect(limitations).not.toHaveAttribute("open", "");
      await expect(dialog.getByText("programme", { exact: true })).toHaveCount(0);
      await expect(dialog.getByText("adherence", { exact: true })).toHaveCount(0);
      await expect(dialog.getByText("checkInNotes", { exact: true })).toHaveCount(0);

      await coverage.locator("summary").click();
      await expect(coverage).toHaveAttribute("open", "");
      await expect(dialog.getByText("Training programme", { exact: true })).toBeVisible();
      await expect(dialog.getByText("Workout consistency", { exact: true })).toBeVisible();
      await expect(dialog.getByText("Check-in notes were not included.", { exact: true })).toBeVisible();

      await limitations.locator("summary").click();
      await expect(limitations).toHaveAttribute("open", "");
      await expect(dialog.getByText("Recovery data is not available.", { exact: true })).toBeVisible();
      if (viewport.width === 1440) {
        const results = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
        const blocking = results.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical");
        expect(blocking, blocking.map((violation) => `${violation.id}: ${violation.help}`).join("\n")).toEqual([]);
      }
      await assertNoHorizontalOverflow(page);
      await page.getByRole("button", { name: "Close", exact: true }).click();
    }
  });

  test("Progress overview keeps CORE entries primary and AI compact across mobile and desktop", async ({ page }) => {
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(viewport);
      await installBrowserFixture(page, establishedStateWithCoachReport());
      await page.goto("/");
      await page.getByRole("button", { name: "Progress", exact: true }).click();

      const overview = page.locator('[data-m4a-overview="true"]');
      await expect(overview.locator(':scope > button')).toHaveCount(3);
      await expect(overview.getByRole("button", { name: /Strength/ })).toBeVisible();
      await expect(overview.getByRole("button", { name: /Body/ })).toBeVisible();
      await expect(overview.getByRole("button", { name: /Consistency/ })).toBeVisible();
      await expect(overview.getByText("View strength", { exact: true })).toHaveCount(0);
      await expect(overview.getByText("View body", { exact: true })).toHaveCount(0);
      await expect(overview.getByText("View consistency", { exact: true })).toHaveCount(0);
      await expect(overview.getByText("Training activity", { exact: true })).toHaveCount(0);
      await expect(page.getByText("Analysis needs refreshing", { exact: true })).toBeVisible();
      await expect(page.getByText("One completed workout and recent body check-ins support a cautious, evidence-grounded review.")).toHaveCount(0);
      if (viewport.width === 390) await assertNoHorizontalOverflow(page);
    }
  });

  test("failed Analyse again keeps the previous report separate and clears its notice after a successful retry", async ({ page }) => {
    const state = establishedStateWithCoachReport();
    const previousReport = state.aiCoach.reports[0];
    const regeneratedReport = {
      ...previousReport,
      id: "e2e-regenerated-coach-report",
      generatedAt: "2026-08-03T10:00:00.000Z",
      executiveSummary: "A fresh, valid report replaced the previous analysis.",
      inputFingerprint: "fresh-e2e-fingerprint"
    };
    let providerRequests = 0;

    await installBrowserFixture(page, state);
    await page.route("**/api/ai-coach", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      providerRequests += 1;
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(
          providerRequests === 1
            ? { ok: false, code: "INVALID_PROVIDER_RESPONSE", message: "The AI report made a claim about unavailable recovery data." }
            : { ok: true, report: regeneratedReport, persisted: true }
        )
      });
    });

    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("button", { name: "Review analysis" }).click();
    await expect(page.getByText(previousReport.executiveSummary)).toBeVisible();

    await page.getByRole("button", { name: "Analyse again" }).click();
    await page.getByRole("button", { name: "Consent and send" }).click();
    const regenerationAlert = page.locator('[role="alert"]').filter({ hasText: "New analysis could not be generated. Your previous report is still shown." });
    await expect(regenerationAlert).toContainText("New analysis could not be generated. Your previous report is still shown.");
    await expect(page.getByText(previousReport.executiveSummary)).toHaveCount(0);
    expect(providerRequests).toBe(1);
    const failedReports = await page.evaluate((storageKey) => JSON.parse(window.localStorage.getItem(storageKey) || "{}").aiCoach.reports, appStateStorageKey);
    expect(failedReports).toHaveLength(1);
    expect(failedReports[0].generatedAt).toBe(previousReport.generatedAt);

    await page.getByRole("button", { name: "Dismiss" }).click();
    await expect(regenerationAlert).toHaveCount(0);
    await page.getByRole("button", { name: "Review analysis" }).click();
    await expect(page.getByText(previousReport.executiveSummary)).toBeVisible();
    await page.getByRole("button", { name: "Analyse again" }).click();
    await page.getByRole("button", { name: "Consent and send" }).click();
    await expect(page.getByText(regeneratedReport.executiveSummary).first()).toBeVisible();
    await expect(regenerationAlert).toHaveCount(0);
    expect(providerRequests).toBe(2);
  });

  test("fresh authenticated client hydrates canonical AI Coach history without duplicates", async ({ page }) => {
    const persistedState = establishedStateWithCoachReport();
    const report = persistedState.aiCoach.reports[0];
    const freshState = structuredClone(establishedStateWithCoachReport());
    freshState.aiCoach.reports = [];
    freshState.aiCoach.persistedReportIds = [];

    await installBrowserFixture(page, freshState, { preserveStateOnReload: true });
    await page.route("**/api/ai-coach/reports", (route) => route.fulfill({
      contentType: "application/json",
      headers: { "cache-control": "private, no-store" },
      body: JSON.stringify({ ok: true, reports: [report] })
    }));

    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("button", { name: "Review analysis" }).click();
    await expect(page.getByText(report.executiveSummary)).toBeVisible();
    let cached = await page.evaluate((storageKey) => JSON.parse(window.localStorage.getItem(storageKey) || "{}").aiCoach, appStateStorageKey);
    expect(cached.reports.map((item: { id: string }) => item.id)).toEqual([report.id]);
    expect(cached.persistedReportIds).toEqual([report.id]);

    await page.reload();
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.getByRole("button", { name: "Review analysis" }).click();
    await expect(page.getByText(report.executiveSummary)).toBeVisible();
    cached = await page.evaluate((storageKey) => JSON.parse(window.localStorage.getItem(storageKey) || "{}").aiCoach, appStateStorageKey);
    expect(cached.reports.map((item: { id: string }) => item.id)).toEqual([report.id]);
  });

  test("Settings dialogs trap focus, return focus, and dismiss by Escape and backdrop", async ({ page }) => {
    await installBrowserFixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByText("Configured", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Available", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Manage", { exact: true })).toHaveCount(0);
    const profile = page.getByRole("button", { name: /Profile/ });
    await profile.click();
    const dialog = page.getByRole("dialog", { name: "Profile" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(profile).toBeFocused();

    await profile.click();
    await page.locator(".app-dialog-backdrop").click({ position: { x: 4, y: 4 } });
    await expect(dialog).toBeHidden();
  });

  test("TCC Account resolves remote, local, initials, and generic avatar fallbacks", async ({ page }) => {
    // The avatar matrix exercises browser cookie metadata, not server auth.
    // Keep its synthetic cookie in the browser but do not send it to SSR, where
    // the deliberately nonexistent provider can stall every document navigation.
    await page.route(/^http:\/\/127\.0\.0\.1:\d+\/$/, route => route.continue({ headers: { ...route.request().headers(), cookie: "" } }));
    await page.route("https://synthetic.supabase.test/**", (route) => route.fulfill({ contentType: "application/json", body: "{}" }));
    await page.route("https://invalid-avatar.example/avatar.png", (route) => route.abort());
    await page.route("https://valid-avatar.example/avatar.png", (route) => route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64") }));
    const cases = [
      { name: "valid remote avatar", remote: "https://valid-avatar.example/avatar.png", local: localTccAvatarDataUrl, expected: "remote" },
      { name: "invalid remote avatar uses local TCC avatar", remote: "https://invalid-avatar.example/avatar.png", local: localTccAvatarDataUrl, expected: "local" },
      { name: "missing remote avatar uses local TCC avatar", remote: undefined, local: localTccAvatarDataUrl, expected: "local" },
      { name: "failed local avatar uses initials", remote: undefined, local: "data:image/png;base64,invalid", expected: "initials" }
    ] as const;
    for (const avatarCase of cases) {
      await page.context().clearCookies();
      await page.context().addCookies([{
        name: syntheticSupabaseAuthStorageKey,
        value: syntheticSupabaseAuthCookieValueFor(avatarCase.remote),
        domain: "127.0.0.1",
        path: "/",
      }]);
      const state = structuredClone(establishedState) as typeof establishedState & { userProfile: typeof establishedState.userProfile & { avatarDataUrl?: string } };
      state.userProfile.avatarDataUrl = avatarCase.local;
      await installBrowserFixture(page, state);
      for (const viewport of [
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
      ]) {
      await page.setViewportSize(viewport);
      await page.goto("/");
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByRole("button", { name: "Open TCC Account details" }).click();

      const dialog = page.getByRole("dialog", { name: "TCC Account" });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText("Synthetic Account", { exact: true })).toBeVisible();
      await expect(dialog.getByText("qa-account@example.test", { exact: true })).toBeVisible();
      if (avatarCase.expected === "initials") {
        await expect(dialog.getByTestId("account-avatar-fallback")).toHaveText("SA");
        await expect(dialog.locator("img")).toHaveCount(0);
      } else {
        await expect(dialog.locator("img")).toHaveCount(1);
        await expect(dialog.getByTestId("account-avatar-fallback")).toHaveCount(0);
        if (avatarCase.expected === "remote") await expect(dialog.locator("img")).toHaveAttribute("src", avatarCase.remote);
      }
      await assertNoHorizontalOverflow(page);
      }
    }
  });

  test("critical screens have no serious or critical axe violations", async ({ page }) => {
    await installBrowserFixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("button", { name: /Profile/ }).click();

    const results = await new AxeBuilder({ page }).analyze();
    const blocking = results.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical");
    expect(blocking, blocking.map((violation) => `${violation.id}: ${violation.help}`).join("\n")).toEqual([]);
  });
});
