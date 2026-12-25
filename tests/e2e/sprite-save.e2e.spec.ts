import { expect, test } from "@playwright/test";
import { importOwnSprite } from "../support/own-sprite.ts";

/**
 * A moved axis is saved (backlog item 032) in a real browser: a character made
 * by the wizard, one sprite's axis changed, Save, and the sprite sheet is one of
 * the files downloaded, a real `.sff` that the saved status confirms.
 */
test("saves a sprite sheet with a moved axis, without a refusal", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("character-editor-locale", "en");
  });
  await page.goto("/");
  await page.locator('[data-action="open-wizard"]').click();
  await page
    .locator('wuik-radio-group input[type="radio"][value="basic"]')
    .click();
  await page
    .locator('wuik-text-input[data-field="wizard-name"] input')
    .fill("Sheet Test");
  await page.locator('[data-action="create-character"]').click();
  await importOwnSprite(page);
  await page.locator(".sprite-browser__group-toggle").first().click();
  await page.locator(".sprite-browser__sprite").first().click();

  const axis = page.locator('[data-field="axisX"] input');
  await axis.fill("23");
  await axis.press("Tab");
  await expect(page.locator(".sprite-browser__unsaved")).toContainText(
    "1 unsaved sprite change",
  );

  const saved = new Map<string, Buffer>();
  page.on("download", async (download) => {
    try {
      const stream = await download.createReadStream();
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(chunk as Buffer);
      saved.set(download.suggestedFilename(), Buffer.concat(chunks));
    } catch {
      // The test has what it waited for and ended.
    }
  });
  await page.keyboard.press("Control+S");
  await expect
    .poll(() => [...saved.keys()].some((name) => name.endsWith(".sff")), {
      timeout: 30_000,
    })
    .toBe(true);
  const sheet = [...saved.entries()].find(([name]) => name.endsWith(".sff"));
  expect(sheet?.[1].subarray(0, 11).toString("latin1")).toBe("ElecbyteSpr");
  await expect(page.locator(".shell__status")).toContainText("Saved at");
});
