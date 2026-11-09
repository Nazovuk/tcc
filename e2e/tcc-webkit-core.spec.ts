import { expect, test } from "@playwright/test";
import { exerciseFromCatalogue } from "../lib/exercise-catalogue";
import type { AppState } from "../lib/types";
import {
  appStateStorageKey,
  assertNoHorizontalOverflow,
  establishedState,
  installBrowserFixture,
  localTccAvatarDataUrl,
  stateWithPrivateProgressPhotos,
  syntheticSupabaseAuthCookieValueFor,
  syntheticSupabaseAuthStorageKey
} from "./fixtures";

function twoExerciseState() {
  const state = structuredClone(establishedState);
  const monday = state.templates.find((template) => template.id === "e2e-monday");
  if (!monday) throw new Error("The WebKit workout fixture needs a Monday template.");
  monday.exercises = [...monday.exercises, { ...monday.exercises[0], id: "e2e-bench-press-monday-second", name: "Second Bench Press" }];
  return state;
}

function ownerScaleState() {
  const state = structuredClone(establishedState);
  const sourceSession = state.sessions[0];
  if (!sourceSession) throw new Error("The WebKit owner-scale fixture needs a source session.");
  state.sessions = Array.from({ length: 80 }, (_, index) => ({
    ...sourceSession,
    id: `webkit-history-${index}`,
    date: `2026-${String((index % 7) + 1).padStart(2, "0")}-15`,
    results: sourceSession.results.map((result) => ({
      ...result,
      completedAt: `2026-${String((index % 7) + 1).padStart(2, "0")}-15T08:00:00.000Z`
    }))
  }));
  return state;
}

test.describe("TCC WebKit CORE compatibility", () => {
  test("a stalled access check times out without reading private state and retries without losing local history", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.clock.install({ time: new Date("2026-08-24T08:00:00Z") });
    await installBrowserFixture(page, establishedState, { preserveStateOnReload: true });
    await page.addInitScript((key) => {
      const get = Storage.prototype.getItem;
      (window as Window & { privateReads?: number }).privateReads = 0;
      Storage.prototype.getItem = function(name) {
        if (name === key) {
          const tracked = window as Window & { privateReads?: number };
          tracked.privateReads = (tracked.privateReads || 0) + 1;
        }
        return get.call(this, name);
      };
    }, appStateStorageKey);
    await page.unroute("**/api/tcc-owner/status");
    let calls = 0;
    await page.route("**/api/tcc-owner/status", async route => {
      if (++calls === 1) return;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ state: "owner" }) });
    });
    await page.goto("/");
    await expect(page.getByText("Checking private access…", { exact: true })).toBeVisible();
    await page.clock.fastForward(12_100);
    await expect(page.getByRole("alert").filter({ hasText: "This private TCC instance is unavailable." })).toHaveText("This private TCC instance is unavailable.");
    expect(await page.evaluate(() => (window as Window & { privateReads?: number }).privateReads)).toBe(0);
    await expect(page.getByRole("navigation")).toHaveCount(0);
    const retry = page.getByRole("button", { name: "Try again", exact: true });
    await retry.focus();
    await expect(retry).toBeFocused();
    await page.screenshot({ path: test.info().outputPath("startup-retry-mobile.png") });
    await retry.press("Enter");
    await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), appStateStorageKey);
    expect(saved.sessions).toEqual(establishedState.sessions);
    await page.goto("/private-instance?reason=unavailable");
    await expect(page.getByRole("link", { name: "Try again", exact: true })).toHaveAttribute("href", "/");
  });
  test("additional catalogue and legacy custom movements render matching cards and guides without changing recorded state", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install({ time: new Date("2026-08-24T08:00:00Z") });
    const state = structuredClone(establishedState) as unknown as AppState;
    const monday = state.templates!.find(t => t.id === "e2e-monday")!;
    monday.exercises = ["machine-chest-press", "incline-machine-press", "pec-deck", "db-lateral-raise", "leg-extension", "lying-leg-curl", "gym-db-rdl"].map(id => exerciseFromCatalogue(id, `synthetic-media-${id}`));
    monday.exercises.push({ ...monday.exercises[0], id: "synthetic-custom-neutral", catalogueId: undefined, name: "Neutral-Grip Lat Pulldown", type: "compound", muscleGroup: "back" });
    await installBrowserFixture(page, state, { preserveStateOnReload: true });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: monday.exercises[0].name, exact: true })).toBeVisible();
    const before = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), appStateStorageKey);
    for (const exercise of monday.exercises) {
      await page.getByRole("button", { name: exercise.name, exact: true }).click();
      const demonstration = page.getByRole("button", { name: `Open ${exercise.name} movement demonstration`, exact: true });
      const card = demonstration.locator("img");
      await expect(card).toBeVisible();
      await expect.poll(() => card.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
      if (exercise.catalogueId === "db-lateral-raise") await expect(card).toHaveAttribute("src", /dumbbell-lateral-raise/);
      await demonstration.click();
      const guide = page.getByRole("dialog").locator("img");
      await expect(guide).toBeVisible();
      await expect.poll(() => guide.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
      await expect(page.getByText("Reference image pending", { exact: true })).toHaveCount(0);
      if (exercise.catalogueId === "db-lateral-raise") await page.screenshot({ path: test.info().outputPath("dumbbell-lateral-raise-mobile.png") });
      await page.getByRole("button", { name: "Close movement demonstration", exact: true }).click();
    }
    await assertNoHorizontalOverflow(page);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();
    const after = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), appStateStorageKey);
    expect(after.programmes).toEqual(before.programmes);
    expect(after.sessions).toEqual(before.sessions);
    expect(after.progression).toEqual(before.progression);
  });
  test("boots, hydrates owner-scale state, renders Today and reloads without recovery", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
    await installBrowserFixture(page, ownerScaleState());
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
    await expect.poll(() => page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}").sessions?.length || 0, appStateStorageKey)).toBe(80);

    await page.reload();
    await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
  });

  test("records Done once and advances the active exercise without recovery", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
    await page.addInitScript(() => { Object.defineProperty(Crypto.prototype, "randomUUID", { value: undefined, configurable: true }); });
    await installBrowserFixture(page, twoExerciseState(), { preserveStateOnReload: true });
    await page.goto("/");

    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Second Bench Press", exact: true })).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
    const state = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
    const session = state.sessions.find((item: { templateId: string; results: unknown[] }) => item.templateId === "e2e-monday" && item.results.length === 1);
    expect(session?.results).toHaveLength(1);
    await page.reload();
    await expect.poll(() => page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}").sessions?.find((item: { date: string }) => item.date === "2026-08-24")?.results?.length || 0, appStateStorageKey)).toBe(1);
  });

  test("records Fail as work and advances without a fatal recovery screen", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
    await page.addInitScript(() => { Object.defineProperty(Crypto.prototype, "randomUUID", { value: undefined, configurable: true }); });
    await installBrowserFixture(page, twoExerciseState(), { preserveStateOnReload: true });
    await page.goto("/");

    await page.getByRole("button", { name: "Fail", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Second Bench Press", exact: true })).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
    const state = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
    const session = state.sessions.find((item: { templateId: string; date: string; results: { status: string }[] }) => item.templateId === "e2e-monday" && item.date === "2026-08-24");
    expect(session?.results[0]?.status).toBe("failed");
    await page.reload();
    await expect.poll(() => page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}").sessions?.find((item: { date: string }) => item.date === "2026-08-24")?.results?.[0]?.status, appStateStorageKey)).toBe("failed");
  });

  test("keeps the rest timer safe through start, restart and end", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
    await installBrowserFixture(page);
    await page.goto("/");

    const start = page.getByRole("button", { name: /^Start rest/ });
    await start.click();
    const timer = page.locator('[aria-label="Rest timer"]');
    await expect(timer).toBeVisible();
    await timer.getByRole("button", { name: "Restart" }).click();
    await expect(timer.getByText("Rest 02:00", { exact: true })).toBeVisible();
    await timer.getByRole("button", { name: "End" }).click();
    await expect(page.getByRole("button", { name: /^Start rest/ })).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
  });

  test("renders a truthful completed workout recap", async ({ page }) => {
    const state = structuredClone(establishedState);
    state.sessions = [{
      ...state.sessions[0],
      id: "webkit-completed-session",
      date: "2026-08-24",
      completed: true
    }];
    await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
    await installBrowserFixture(page, state);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Workout complete" })).toBeVisible();
    await expect(page.getByText("1 Done · 0 Fail", { exact: true })).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
  });

  test("navigates the week strip without changing canonical workout state", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
    await installBrowserFixture(page);
    await page.goto("/");

    const navigator = page.getByRole("region", { name: "Current training week" });
    await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate((key) => Object.keys(JSON.parse(window.localStorage.getItem(key) || "{}").progression || {}).length, appStateStorageKey)).toBeGreaterThan(0);
    const before = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
    await navigator.getByRole("button", { name: "Next week" }).click();
    await expect(navigator.locator("button[aria-pressed=true]")).toHaveCount(1);
    await navigator.getByRole("button", { name: "Previous week" }).click();
    const after = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
    expect(after.sessions).toEqual(before.sessions);
    expect(after.progression).toEqual(before.progression);
    await assertNoHorizontalOverflow(page);
  });

  test("opens the reschedule dialog without implicit mutation", async ({ page }) => {
    const state = structuredClone(establishedState);
    const templates = state.templates.filter((template) => template.day === "monday" || template.day === "wednesday");
    const programme = { id: "webkit-reschedule-programme", name: "WebKit QA", createdAt: "2026-05-01T00:00:00.000Z", updatedAt: "2026-05-01T00:00:00.000Z", archived: false, version: 1, startDate: "2026-08-24", durationWeeks: 3, trainingMode: "progressive" as const, templates };
    const scheduledState = { ...state, programmes: [programme], activeProgrammeId: programme.id, templates, sessions: [], workoutReschedules: [] };
    await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
    await installBrowserFixture(page, scheduledState);
    await page.goto("/");
    await page.getByRole("button", { name: "Plan", exact: true }).click();

    const sourceDay = page.locator("details details").filter({ hasText: "Wednesday Strength" }).first();
    await sourceDay.locator("summary").click();
    await sourceDay.getByRole("button", { name: "Move workout" }).click();
    await expect(page.getByRole("dialog", { name: "Move Wednesday Strength" })).toBeVisible();
    const after = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}"), appStateStorageKey);
    expect(after.workoutReschedules).toEqual([]);
  });

  test("opens account presentation with the local avatar fallback", async ({ page }) => {
    await page.route("https://invalid-avatar.example/avatar.png", (route) => route.abort());
    await page.context().addCookies([{ name: syntheticSupabaseAuthStorageKey, value: syntheticSupabaseAuthCookieValueFor("https://invalid-avatar.example/avatar.png"), domain: "127.0.0.1", path: "/" }]);
    const state = structuredClone(establishedState) as typeof establishedState & { userProfile: typeof establishedState.userProfile & { avatarDataUrl?: string } };
    state.userProfile.avatarDataUrl = localTccAvatarDataUrl;
    await installBrowserFixture(page, state);
    await page.goto("/");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("button", { name: "Open TCC Account details" }).click();

    const dialog = page.getByRole("dialog", { name: "TCC Account" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Synthetic Account", { exact: true })).toBeVisible();
    await expect(dialog.getByTestId("account-avatar-fallback")).toHaveCount(0);
  });

  test("renders private-photo presentation without browser API failure", async ({ page }) => {
    await installBrowserFixture(page, stateWithPrivateProgressPhotos());
    await page.goto("/");
    await page.getByRole("button", { name: "Body", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Body", exact: true })).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
  });

  test("invokes the backup Blob/download path without crashing", async ({ page }) => {
    await installBrowserFixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("button", { name: /^Backup & Restore/ }).click();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export JSON", exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^TCC-backup-\d{6}\.json$/);
  });

  test("degrades safely when crypto, IndexedDB and Wake Lock are unavailable", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(globalThis, "crypto", { configurable: true, value: undefined });
      Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: undefined });
      Object.defineProperty(navigator, "wakeLock", { configurable: true, value: undefined });
    });
    await installBrowserFixture(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
  });

  test("surfaces quota persistence degradation without losing the loaded state", async ({ page }) => {
    await page.addInitScript((storageKey) => {
      const originalSetItem = Storage.prototype.setItem;
      let writes = 0;
      Object.defineProperty(Storage.prototype, "setItem", {
        configurable: true,
        writable: true,
        value(key: string, value: string) {
          if (this === window.localStorage && key === storageKey && writes++ > 0) throw new DOMException("quota", "QuotaExceededError");
          return originalSetItem.call(this, key, value);
        }
      });
    }, appStateStorageKey);
    await installBrowserFixture(page, ownerScaleState());
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Not safely saved" })).toBeVisible();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
  });
});
