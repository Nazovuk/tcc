import { expect, test } from "@playwright/test";
import { installBrowserFixture } from "./fixtures";

test.describe("TCC visual regression", () => {
  test("high-value mobile surfaces remain stable", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install({ time: new Date("2026-08-02T08:00:00.000Z") });
    await installBrowserFixture(page);
    await page.goto("/");
    await expect(page).toHaveScreenshot("today-mobile.png", { fullPage: true });

    await page.getByRole("button", { name: "Body" }).click();
    await expect(page).toHaveScreenshot("body-mobile.png", { fullPage: true });

    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page).toHaveScreenshot("settings-mobile.png", { fullPage: true });
  });

  test("high-value desktop surfaces remain stable", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.clock.install({ time: new Date("2026-08-03T08:00:00.000Z") });
    await installBrowserFixture(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Progress", exact: true })).toBeVisible();
    await expect(page).toHaveScreenshot("progress-desktop.png", { fullPage: true });

    await page.getByRole("tab", { name: "Body" }).click();
    await expect(page).toHaveScreenshot("body-analytics-desktop.png", { fullPage: true });

    await page.getByRole("button", { name: "Settings" }).click();
    await expect(page).toHaveScreenshot("settings-desktop.png", { fullPage: true });
    await page.getByRole("button", { name: /Profile/ }).click();
    await expect(page.getByLabel("Display name")).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Profile" })).toHaveScreenshot("profile-dialog-desktop.png");
  });
});
