import { expect, test } from "@playwright/test";
import { installBrowserFixture } from "./fixtures";

test("M2.1 Today mobile Linux baseline", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: new Date("2026-08-02T08:00:00.000Z") });
  await installBrowserFixture(page);
  await page.goto("/");
  await expect(page).toHaveScreenshot("today-mobile.png", { fullPage: true });
});
