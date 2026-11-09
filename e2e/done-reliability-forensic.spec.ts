import { expect, test, type Page } from "@playwright/test";
import {
  appStateStorageKey,
  establishedState,
  installBrowserFixture,
  syntheticSupabaseAuthCookieValue,
  syntheticSupabaseAuthStorageKey
} from "./fixtures";

function twoExerciseState() {
  const state = structuredClone(establishedState);
  const monday = state.templates.find((template) => template.id === "e2e-monday");
  if (!monday) throw new Error("The reliability fixture needs a Monday template.");
  monday.exercises.push({ ...monday.exercises[0], id: "e2e-second", name: "Second Bench Press" });
  return state;
}

async function persistedResultCount(page: Page) {
  return page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    return saved.sessions?.find((session: { date: string }) => session.date === "2026-08-24")?.results?.length || 0;
  }, appStateStorageKey);
}

async function installSyntheticCloud(page: Page, state: unknown) {
  await page.context().addCookies([{
    name: syntheticSupabaseAuthStorageKey,
    value: syntheticSupabaseAuthCookieValue,
    domain: "127.0.0.1",
    path: "/"
  }]);
  await page.route("https://synthetic.supabase.test/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { "content-type": "application/json", "content-range": "0-0/1" };
    if (url.pathname.includes("/rest/v1/cloud_user_state") && request.method() === "GET" && url.searchParams.has("user_id")) {
      await route.fulfill({ status: 200, headers, body: JSON.stringify([{
        user_id: "synthetic-account-user",
        migration_status: "complete",
        cloud_schema_version: 7,
        state_payload: state,
        state_domain_revisions: {},
        last_successful_sync_at: null
      }]) });
      return;
    }
    if (url.pathname.includes("/rest/v1/cloud_user_state")) {
      await route.fulfill({ status: 200, headers, body: "[]" });
      return;
    }
    if (/\/rest\/v1\/(workout_sessions|exercise_results|body_measurements|tcc_tombstones)/.test(url.pathname)) {
      await route.fulfill({ status: 200, headers: { ...headers, "content-range": "*/0" }, body: "[]" });
      return;
    }
    await route.fulfill({ status: 200, headers, body: "{}" });
  });
}

test("delayed stale cloud hydration cannot erase a durably accepted Done", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
  const state = twoExerciseState();

  await page.context().addCookies([{
    name: syntheticSupabaseAuthStorageKey,
    value: syntheticSupabaseAuthCookieValue,
    domain: "127.0.0.1",
    path: "/"
  }]);
  await installBrowserFixture(page, state, { preserveStateOnReload: true });

  let releaseCloudState!: () => void;
  const cloudStateRelease = new Promise<void>((resolve) => { releaseCloudState = resolve; });
  let staleReadStarted!: () => void;
  const staleRead = new Promise<void>((resolve) => { staleReadStarted = resolve; });

  await page.route("https://synthetic.supabase.test/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = {
      "content-type": "application/json",
      "content-range": "0-0/1"
    };
    if (url.pathname.includes("/rest/v1/cloud_user_state") && request.method() === "GET" && url.searchParams.has("user_id")) {
      staleReadStarted();
      await cloudStateRelease;
      await route.fulfill({ status: 200, headers, body: JSON.stringify([{
        user_id: "synthetic-account-user",
        migration_status: "complete",
        cloud_schema_version: 7,
        state_payload: state,
        state_domain_revisions: {},
        last_successful_sync_at: null
      }]) });
      return;
    }
    if (url.pathname.includes("/rest/v1/cloud_user_state")) {
      await route.fulfill({ status: 200, headers, body: "[]" });
      return;
    }
    if (/\/rest\/v1\/(workout_sessions|exercise_results|body_measurements|tcc_tombstones)/.test(url.pathname)) {
      await route.fulfill({ status: 200, headers: { ...headers, "content-range": "*/0" }, body: "[]" });
      return;
    }
    await route.fulfill({ status: 200, headers, body: "{}" });
  });

  await page.goto("/");
  await staleRead;
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Second Bench Press", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    return saved.sessions?.find((session: { date: string }) => session.date === "2026-08-24")?.results?.length || 0;
  }, appStateStorageKey)).toBe(1);

  releaseCloudState();

  await expect.poll(() => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    return saved.sessions?.some((session: { date: string }) => session.date === "2026-08-24");
  }, appStateStorageKey)).toBe(true);
  await expect(page.getByRole("heading", { name: "Second Bench Press", exact: true })).toBeVisible();
  const navigator = page.getByRole("region", { name: "Current training week" });
  await navigator.getByRole("button", { name: /^Tue 25/ }).click();
  await navigator.getByRole("button", { name: /^Mon 24/ }).click();
  await expect(page.getByRole("button", { name: "Done", exact: true })).toBeDisabled();
  await expect.poll(() => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    return saved.sessions?.find((session: { date: string }) => session.date === "2026-08-24")?.results?.length || 0;
  }, appStateStorageKey)).toBe(1);
});

for (const status of ["Done", "Fail"] as const) {
  test(`${status} reaches durable local state before advance and survives immediate reload`, async ({ page }) => {
    await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
    await installBrowserFixture(page, twoExerciseState(), { preserveStateOnReload: true });
    await page.goto("/");

    await page.getByRole("button", { name: status, exact: true }).click();
    await expect(page.getByRole("heading", { name: "Second Bench Press", exact: true })).toBeVisible();
    await expect.poll(() => persistedResultCount(page)).toBe(1);
    await page.reload();

    await expect.poll(() => persistedResultCount(page)).toBe(1);
    await page.getByRole("button", { name: "Bench Press", exact: true }).click();
    await expect(page.getByRole("button", { name: status, exact: true })).toBeDisabled();
    await expect(page.getByText("Something needs another try", { exact: true })).toHaveCount(0);
  });
}

test("final Done durably completes one session and restores the recap after reload", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
  await installBrowserFixture(page, establishedState, { preserveStateOnReload: true });
  await page.goto("/");

  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Workout complete" })).toBeVisible();
  await expect.poll(() => page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    const session = saved.sessions?.find((item: { date: string }) => item.date === "2026-08-24");
    return { completed: session?.completed, results: session?.results?.length || 0 };
  }, appStateStorageKey)).toEqual({ completed: true, results: 1 });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Workout complete" })).toBeVisible();
});

test("offline Done remains locally durable and advances", async ({ page, context }) => {
  await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
  await installBrowserFixture(page, twoExerciseState());
  await page.goto("/");
  await context.setOffline(true);

  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Second Bench Press", exact: true })).toBeVisible();
  await expect.poll(() => persistedResultCount(page)).toBe(1);
});

test("IndexedDB queue durability permits advance when localStorage fails", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
  const state = twoExerciseState();
  await installSyntheticCloud(page, state);
  await installBrowserFixture(page, state);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Health", exact: true })).toBeVisible();
  await page.evaluate((stateKey) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === stateKey || key === "tcc-pending-workout-result-v1") throw new DOMException("Quota exceeded", "QuotaExceededError");
      return original.call(this, key, value);
    };
  }, appStateStorageKey);

  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Second Bench Press", exact: true })).toBeVisible();
  await expect(page.getByText("Not safely saved. Keep this tab open and retry.", { exact: true })).toHaveCount(0);
});

test("localStorage durability permits advance when no Cloud queue is available", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
  await installBrowserFixture(page, twoExerciseState());
  await page.goto("/");

  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Second Bench Press", exact: true })).toBeVisible();
  await expect.poll(() => persistedResultCount(page)).toBe(1);
});

test("failure of both durable mechanisms is explicit and does not falsely advance", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
  await installBrowserFixture(page, twoExerciseState());
  await page.goto("/");
  await page.evaluate((stateKey) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === stateKey || key === "tcc-pending-workout-result-v1") throw new DOMException("Quota exceeded", "QuotaExceededError");
      return original.call(this, key, value);
    };
  }, appStateStorageKey);

  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByText("Not safely saved. Keep this tab open and retry.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bench Press", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Second Bench Press", exact: true })).toHaveCount(0);
  await expect.poll(() => persistedResultCount(page)).toBe(0);
});

test("visibility loss and resume cannot erase an accepted Done", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
  await installBrowserFixture(page, twoExerciseState(), { preserveStateOnReload: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => persistedResultCount(page)).toBe(1);
  await page.reload();
  await expect.poll(() => persistedResultCount(page)).toBe(1);
});

test("rapid Done and Fail input creates one result and one progression outcome", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-08-24T08:00:00.000Z") });
  await installBrowserFixture(page, twoExerciseState());
  await page.goto("/");

  await page.getByRole("button", { name: "Done", exact: true }).dispatchEvent("click");
  await page.getByRole("button", { name: "Fail", exact: true }).dispatchEvent("click");
  await expect.poll(() => persistedResultCount(page)).toBe(1);
  const outcome = await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    const session = saved.sessions.find((item: { date: string }) => item.date === "2026-08-24");
    const progression = saved.progression[session.results[0].exerciseId];
    return { status: session.results[0].status, outcomeCount: progression.outcomeHistory.length };
  }, appStateStorageKey);
  expect(outcome).toEqual({ status: "done", outcomeCount: 1 });
});

test("Cloud Sync shows progress and the result of a manual load on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = twoExerciseState();
  await installBrowserFixture(page, state, { preserveStateOnReload: true });
  await installSyntheticCloud(page, state);
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Open Cloud Sync details" }).click();
  const dialog = page.getByRole("dialog", { name: "Cloud Sync" });
  const load = dialog.getByRole("button", { name: "Load cloud" });
  await expect(load).toBeEnabled();

  let release!: () => void;
  const response = new Promise<void>(resolve => { release = resolve; });
  await page.route("https://synthetic.supabase.test/rest/v1/cloud_user_state?*", async route => {
    if (new URL(route.request().url()).searchParams.has("user_id")) await response;
    await route.fallback();
  });

  await load.click();
  try {
    await expect(dialog.getByRole("button", { name: "Loading…" })).toBeDisabled();
    await expect(dialog.getByText("Loading cloud data…", { exact: true })).toBeVisible();
  } finally {
    release();
  }
  await expect(dialog.getByText("Cloud data loaded on this device.", { exact: true })).toBeVisible();
  await expect(load).toBeEnabled();

  await dialog.getByRole("button", { name: "Sync now" }).click();
  await expect(dialog.getByText("No device changes to sync.", { exact: true })).toBeVisible();

  await page.route("https://synthetic.supabase.test/rest/v1/cloud_user_state?*", route =>
    route.fulfill({ status: 403, json: { message: "Synthetic cloud error" } })
  );
  await load.click();
  await expect(dialog.getByText("Couldn’t load cloud data. Try again.", { exact: true })).toBeVisible();
});
