import { type Page, expect, test } from "@playwright/test";
import { drawPoses } from "../support/own-poses.ts";
import { ownWav } from "../support/own-sound.ts";

/**
 * A fighter made from its pictures in the Fighter section (backlog item 037),
 * in a real browser: the pictures are read, their pixels propose the boxes, and
 * the stage is zoomed, none of which jsdom does.
 */
async function newFighter(page: Page, paper?: string): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem("character-editor-locale", "en");
  });
  await page.goto("/");
  await page.locator('[data-action="open-wizard"]').click();
  await page
    .locator('wuik-text-input[data-field="wizard-name"] input')
    .fill("Bolt");
  await page.locator('[data-action="create-character"]').click();
  await page
    .locator('[data-field="fighter-files"] input[type="file"]')
    .setInputFiles(await drawPoses(page, paper));
  await expect(page.locator(".fighter-waiting .fighter-picture")).toHaveCount(
    3,
  );
}

const NEXT = '[data-focus="waiting:0"] select';

test("makes a fighter from three pictures and saves every file its .def names", async ({
  page,
}) => {
  await newFighter(page);
  await page.locator(NEXT).selectOption("stand");
  await page.locator(NEXT).selectOption("crouch");
  await page.locator(NEXT).selectOption("punch");
  await expect(page.locator('[data-place="getUp"]')).toContainText(
    "Made from Crouching 1",
  );
  await page.locator('[data-action="fighter-make-attack"]').click();
  await expect(page.locator('[data-attack="200"]')).toContainText("punch");
  await page.locator('[data-action="fighter-accept-boxes"]').click();
  await expect(
    page.locator('[data-action="fighter-accept-boxes"]'),
  ).toHaveCount(0);
  await page.locator('[data-action="fighter-give-portraits"]').click();

  // The hit box is where the arm reaches out of the standing body.
  await page.locator('.fighter-boxes [data-picture="200,0"]').click();
  await expect(page.locator('[data-box="clsn1:0"]')).toHaveAttribute(
    "aria-label",
    /left 10, top -4\d, width 24/,
  );

  const saved = new Map<string, string>();
  page.on("download", async (download) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of await download.createReadStream()) {
        chunks.push(chunk as Buffer);
      }
      const text = Buffer.concat(chunks).toString("latin1");
      saved.set(download.suggestedFilename(), text);
    } catch {
      // The test has what it waited for and ended.
    }
  });
  await page.keyboard.press("Control+S");
  await expect
    .poll(() => [...saved.keys()].sort(), { timeout: 30_000 })
    .toEqual(["bolt.air", "bolt.cmd", "bolt.cns", "bolt.def", "bolt.sff"]);
  expect(saved.get("bolt.def")).not.toMatch(/\.snd/);
  expect(saved.get("bolt.air")).toContain("[Begin Action 5120]");
  expect(saved.get("bolt.cns")).toContain("[Statedef 200]");

  // The state is there for one who wants to go further.
  await page.locator('wuik-nav-item[value="fighter"]').click();
  await page.locator('[data-action="fighter-open-state"]').click();
  await expect(
    page.locator('.state-editor__statedef-toggle[data-statedef="200"]'),
  ).toHaveAttribute("expanded", "");
  await expect(
    page.locator('.state-editor__statedef-toggle[data-statedef="200"]'),
  ).toContainText("State 200 — punch");
});

test("a box follows the pointer on a zoomed stage", async ({ page }) => {
  await newFighter(page);
  await page.locator(NEXT).selectOption("stand");
  const box = page.locator('[data-box="clsn2:0"]');
  await box.scrollIntoViewIfNeeded();
  const before = await box.boundingBox();
  if (before === null) throw new Error("no box on the stage");
  const x = before.x + before.width / 2;
  const y = before.y + before.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y, { steps: 10 });
  await page.mouse.move(x + 60, y, { steps: 10 });
  await page.mouse.up();
  const after = await box.boundingBox();
  if (after === null) throw new Error("no box after the drag");
  // To the pixel of the picture, which the zoom draws several screen pixels wide.
  expect(Math.abs(after.x - before.x - 60)).toBeLessThan(6);
  await expect(box).not.toHaveClass(/proposed/);
  await page.locator('[data-action="undo"]').click();
  await expect(box).toHaveClass(/proposed/);
});

test("places pictures, makes an attack and moves its box from the keyboard", async ({
  page,
}) => {
  await newFighter(page);
  // The first picture to place has the focus; choosing brings the next one.
  await expect(page.locator('[data-focus="waiting:0"]')).toBeFocused();
  // An arrow on a closed list goes through the choices: Enter takes one.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await expect(page.locator(".fighter-waiting .fighter-picture")).toHaveCount(
    3,
  );
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-place="stand"]')).toContainText(
    "Standing 1",
  );
  await expect(page.locator(".fighter-waiting .fighter-picture")).toHaveCount(
    2,
  );
  await expect(page.locator('[data-focus="waiting:0"]')).toBeFocused();
  await page.keyboard.type("Crouching");
  await page.keyboard.press("Enter");
  await expect(page.locator(".fighter-waiting .fighter-picture")).toHaveCount(
    1,
  );
  await page.keyboard.type("Punch");
  await page.keyboard.press("Enter");
  await page.locator('[data-focus="make-attack"] button').focus();
  await page.keyboard.press("Enter");
  // The focus goes to what was made; its state opens from there.
  await expect(page.locator('[data-focus="open-state:200"]')).toBeFocused();
  // A box is moved by the arrows, one pixel of the picture each.
  const box = page.locator('[data-box="clsn1:0"]');
  await box.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(box).toBeFocused();
  await expect(box).toHaveAttribute("aria-label", /left 12,/);
});

test("cuts out and turns pictures on paper that look left, then makes a throw that is heard", async ({
  page,
}) => {
  await newFighter(page, "#d9e8d0");
  await expect(page.locator(".fighter-background")).toContainText(
    "3 pictures have a plain background",
  );
  await page.locator('[data-action="fighter-cut-background"]').click();
  await expect(page.locator(".fighter-background")).toBeEmpty();
  await page.locator('[data-action="fighter-turn-pictures"]').click();
  await page.locator(NEXT).selectOption("stand");
  await page.locator(NEXT).selectOption("crouch");
  await page.locator(NEXT).selectOption("throw");
  await page.locator('[data-action="fighter-make-attack"]').click();
  await expect(page.locator('[data-attack="800"]')).toContainText("throw");
  // The arm reaches out to the right of the standing body, as when it is drawn so.
  await page.locator('.fighter-boxes [data-picture="800,0"]').click();
  await expect(page.locator('[data-box="clsn1:0"]')).toHaveAttribute(
    "aria-label",
    /left 10, top -4\d, width 24/,
  );

  const thud = Array.from({ length: 2000 }, (_, i) =>
    Math.round(9000 * Math.sin(i / 20)),
  );
  await page
    .locator('[data-focus="sound:hit"] input[type="file"]')
    .setInputFiles({
      name: "thud.wav",
      mimeType: "audio/wav",
      buffer: Buffer.from(ownWav(thud)),
    });
  await expect(
    page.locator('[data-sound="hit"] [data-action="fighter-listen"]'),
  ).toBeVisible();
  // It is one of the character's sounds, and the way back is one step.
  await page.locator('wuik-nav-item[value="sounds"]').click();
  await expect(page.locator(".sound-browser")).toContainText("Group 800 (1)");
  await page.locator('[data-action="undo"]').click();
  await expect(page.locator(".sound-browser")).not.toContainText("Group 800");
});
