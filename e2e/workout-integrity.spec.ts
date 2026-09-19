import { expect, test } from "@playwright/test";
import { establishedState, installBrowserFixture } from "./fixtures";

test("post-P0 contradictory workout appears only as a compact factual warning", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-09-19T08:00:00.000Z") });
  const state = structuredClone(establishedState);
  const template = state.templates[0];
  template.exercises.push({ ...template.exercises[0], id: "integrity-second", name: "Second exercise" });
  state.sessions.push({
    id: "post-p0-corrupt",
    templateId: template.id,
    date: "2026-09-14",
    readiness: { sleep: "average", energy: "normal", jointPain: false },
    completed: true,
    results: [{
      exerciseId: template.exercises[0].id,
      exerciseName: template.exercises[0].name,
      status: "done",
      completedAt: "2026-09-14T12:00:00.000Z",
      targetWeightKg: 70,
      attemptedWeightKg: 70,
      completedWeightKg: 70,
      nextWeightKg: 70,
      calories: 100
    }]
  });
  await installBrowserFixture(page, state);
  await page.goto("/");

  const warning = page.getByRole("alert").filter({ hasText: "Workout record needs review" });
  await expect(warning).toBeVisible();
  await expect(warning).toContainText("2026-09-14");
  await expect(warning).toContainText(template.title);
  await expect(page.getByText("Everything is healthy", { exact: true })).toHaveCount(0);
  await warning.getByText("Why this appeared", { exact: true }).click();
  await expect(warning).toContainText("Expected 2 results · recorded 1");
});

test("healthy and pre-P0 workout history remains silent", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-09-19T08:00:00.000Z") });
  await installBrowserFixture(page, establishedState);
  await page.goto("/");
  await expect(page.getByText("Workout record needs review", { exact: true })).toHaveCount(0);
});
