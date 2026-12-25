import type { Page } from "@playwright/test";

/**
 * Draws a small fighter of our own (64 by 80, six flat colours) in the page and
 * imports it as sprite 0, 0 through the Sprites section: the sheet of a new
 * character holds no sprite, and the tests that need one draw it themselves
 * rather than ship anyone's picture. Leaves the Sprites section open.
 */
export async function importOwnSprite(page: Page): Promise<void> {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 80;
    const g = canvas.getContext("2d");
    if (g === null) throw new Error("no 2d context");
    const rect = (
      colour: string,
      x: number,
      y: number,
      w: number,
      h: number,
    ) => {
      g.fillStyle = colour;
      g.fillRect(x, y, w, h);
    };
    rect("#1b4f72", 24, 52, 8, 22);
    rect("#1b4f72", 34, 52, 8, 22);
    rect("#922b21", 22, 74, 12, 4);
    rect("#922b21", 34, 74, 12, 4);
    rect("#2e86c1", 24, 28, 18, 26);
    rect("#f4d03f", 24, 48, 18, 4);
    rect("#f0b27a", 26, 14, 14, 14);
    rect("#4a235a", 26, 10, 14, 6);
    rect("#2e86c1", 40, 32, 10, 7);
    rect("#f0b27a", 50, 32, 6, 7);
    return canvas.toDataURL("image/png");
  });
  await page.locator('wuik-nav-item[value="sprites"]').click();
  await page
    .locator('.sprite-browser input[type="file"]')
    .first()
    .setInputFiles({
      name: "fighter.png",
      mimeType: "image/png",
      buffer: Buffer.from(dataUrl.split(",")[1], "base64"),
    });
  await page.locator(".sprite-browser__import-submit").click();
  await page.waitForSelector(".sprite-browser__unsaved");
}
