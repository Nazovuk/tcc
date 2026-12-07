import { expect, test } from "@playwright/test";
import { appStateStorageKey, installBrowserFixture } from "./fixtures";
import { upperAEnergyFixture } from "./upper-a-energy-fixture";

test("Upper A shows lifting and 20-minute walking calories before a result", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: new Date("2028-02-07T12:00:00Z") });
  const fixture = upperAEnergyFixture();
  await installBrowserFixture(page, fixture, { preserveStateOnReload: true });
  await page.route(/^https:\/\/(?!127\.0\.0\.1|localhost)/, route => route.abort());
  await page.goto("/");
  const estimate = page.getByRole("region", { name: "Planned calorie estimate" });
  await expect(page.getByRole("heading", { name: "Upper A" })).toBeVisible();
  await expect(estimate.getByText("≈120 kcal")).toBeVisible();
  await expect(estimate.getByText("≈68 kcal")).toBeVisible();
  await expect(estimate.getByText("~20 min")).toBeVisible();
  await expect(estimate.getByText("≈188 kcal")).toBeVisible();
  await estimate.getByText("How this is estimated").click();
  await expect(estimate.getByText(/not a calorie measurement/)).toBeVisible();
  await page.reload();
  await expect(estimate.getByText("≈188 kcal")).toBeVisible();
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), appStateStorageKey);
  expect(saved.sessions).toEqual(fixture.sessions);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
