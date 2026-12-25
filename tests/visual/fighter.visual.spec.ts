import { waitForVisualReady } from "@openkakutou/web-ui-kit/testing/visual-preset";
import { type Page, expect, test } from "@playwright/test";
import { drawPoses } from "../support/own-poses.ts";

/** A new character in the Fighter section with three pictures of our own to place. */
async function openNewFighter(
  page: Page,
  theme: "light" | "dark",
  locale: "en" | "fr",
  paper?: string,
): Promise<void> {
  await page.addInitScript(
    ([chosenTheme, chosenLocale]) => {
      window.localStorage.setItem("character-editor-theme-choice", chosenTheme);
      window.localStorage.setItem("character-editor-locale", chosenLocale);
    },
    [theme, locale],
  );
  await page.goto("/");
  await page.locator('[data-action="open-wizard"]').click();
  await page
    .locator('wuik-text-input[data-field="wizard-name"] input')
    .fill("Bolt");
  await page.locator('[data-action="create-character"]').click();
  await page
    .locator('[data-field="fighter-files"] input[type="file"]')
    .setInputFiles(await drawPoses(page, paper));
}

/** A fighter of three pictures of our own, one attack made, its hurt boxes still proposed, in the Fighter section. */
async function makeFighter(
  page: Page,
  theme: "light" | "dark",
  locale: "en" | "fr",
): Promise<void> {
  await openNewFighter(page, theme, locale);
  for (const use of ["stand", "crouch", "punch"]) {
    await page.locator('[data-focus="waiting:0"] select').selectOption(use);
  }
  await page.locator('[data-action="fighter-make-attack"]').click();
  await expect(page.locator('[data-attack="200"]')).toBeVisible();
  // The focus ring is not what these baselines are about.
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.mouse.move(0, 0);
  await waitForVisualReady(page);
}

test.describe("fighter section", () => {
  test("shows the places, the boxes and the portraits at 1440 px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1700 });
    await makeFighter(page, "dark", "en");

    await expect(page.locator(".fighter-places")).toHaveScreenshot(
      "fighter-places-1440.png",
    );
    await expect(page.locator('[data-panel="attacks"]')).toHaveScreenshot(
      "fighter-attacks-1440.png",
    );
    await expect(page.locator('[data-panel="boxes"]')).toHaveScreenshot(
      "fighter-boxes-1440.png",
    );
    await expect(page.locator('[data-panel="portraits"]')).toHaveScreenshot(
      "fighter-portraits-1440.png",
    );
  });

  test("shows what cutting a plain background gives", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await openNewFighter(page, "dark", "en", "#d9e8d0");
    await expect(page.locator(".fighter-background")).toBeVisible();
    await page.evaluate(() =>
      (document.activeElement as HTMLElement | null)?.blur(),
    );
    await waitForVisualReady(page);
    await expect(page.locator(".fighter-background")).toHaveScreenshot(
      "fighter-background-1024.png",
    );
  });

  test("fits a phone in French, in the light theme", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await makeFighter(page, "light", "fr");

    const main = page.locator(".shell__main");
    expect(await main.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(
      0,
    );
    await expect(page.locator('[data-panel="attacks"]')).toHaveScreenshot(
      "fighter-attacks-390.png",
    );
  });
});
