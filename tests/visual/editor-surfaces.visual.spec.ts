import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { waitForVisualReady } from "@openkakutou/web-ui-kit/testing/visual-preset";
import { expect, test } from "@playwright/test";
import { importOwnSprite } from "../support/own-sprite.ts";

/**
 * Visual-regression baselines for this app's three real rendered surfaces
 * (backlog item 016) — the sprite browser's decoded sprite preview, the
 * palette editor's live-recolored sprite preview, and the animation
 * editor's Clsn1/Clsn2 box overlay — all driven through the app's real New
 * Character Wizard ("basic" template), not a hand-authored folder fixture:
 * the wizard round-trips a real character through the actual `character`
 * WASM save/load path (.vibe/decisions/013), ending up indistinguishable
 * from an imported one, with one sprite drawn by the suite itself (group 0, image 0, never someone's
 * picture) and one real animation frame referencing it. See
 * .vibe/decisions/017-visual-regression-fixture-via-wizard-not-folder-upload.md
 * for why this suite doesn't need a real folder-based fixture the way
 * lifebar-editor's/stage-editor's own equivalents do.
 */

/**
 * Creates the basic character through the wizard, then opens `section` in the
 * application shell (only one section is visible at a time, see
 * `.ux/flows/001-application-shell.md`) and waits for `readySelector`.
 */
async function createBasicCharacter(
  page: import("@playwright/test").Page,
  section: string,
  readySelector: string,
): Promise<void> {
  // The theme follows the system on a first visit; the baselines are dark.
  await page.addInitScript(() => {
    window.localStorage.setItem("character-editor-theme-choice", "dark");
  });
  await page.goto("/");
  await page.locator('[data-action="open-wizard"]').click();
  await page
    .locator('wuik-radio-group input[type="radio"][value="basic"]')
    .click();
  // `wizard-name` is a `<wuik-text-input>` (backlog item 013) -- the
  // `data-field` attribute lives on the host, its real, fillable `<input>`
  // inside its shadow DOM; Playwright's CSS engine pierces shadow
  // boundaries, so this still resolves in one selector. See
  // .vibe/decisions/019-text-input-migration-to-wuik-text-input.md.
  await page
    .locator('wuik-text-input[data-field="wizard-name"] input')
    .fill("Visual Test");
  await page.locator('[data-action="create-character"]').click();
  // The sheet of a new character holds no sprite: draw one of our own.
  await importOwnSprite(page);
  await page.locator(`wuik-nav-item[value="${section}"]`).click();
  await expect(page.locator(readySelector)).toBeVisible();
}

test.describe("sprite browser", () => {
  test("matches its baseline after expanding a group and decoding a real sprite", async ({
    page,
  }) => {
    await createBasicCharacter(page, "sprites", ".sprite-browser");

    const group = page.locator(".sprite-browser__group").first();
    await group.locator(".sprite-browser__group-toggle").click();
    await group
      .locator('.sprite-browser__sprite[data-group="0"][data-image="0"]')
      .click();

    const preview = page.locator(".sprite-browser__preview");
    await expect(preview.locator(".sprite-browser__canvas")).toBeVisible();

    await waitForVisualReady(page);
    await expect(preview).toHaveScreenshot("sprite-browser-decoded-sprite.png");
  });
});

/**
 * The palette editor draws its preview from the sprite sheet as it is in the
 * file: a sprite imported a moment ago has no palette index to recolour. So
 * this baseline opens a folder (the unit tests' own fixture files) instead of a
 * new character.
 */
async function openFixtureFolder(
  page: import("@playwright/test").Page,
  section: string,
  readySelector: string,
): Promise<void> {
  const data = path.resolve("src/wasm/testdata");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fixture-"));
  fs.writeFileSync(
    path.join(dir, "fixture.def"),
    "[Info]\nname = Fixture\n[Files]\nsprite = fixture.sff\nanim = fixture.air\ncns = fixture.cns\n",
  );
  fs.copyFileSync(path.join(data, "sample.air"), path.join(dir, "fixture.air"));
  fs.copyFileSync(
    path.join(data, "v1-basic.sff"),
    path.join(dir, "fixture.sff"),
  );
  fs.copyFileSync(path.join(data, "sample.cns"), path.join(dir, "fixture.cns"));
  await page.addInitScript(() => {
    window.localStorage.setItem("character-editor-theme-choice", "dark");
  });
  await page.goto("/");
  await page.setInputFiles('input[type="file"]', dir);
  await page.waitForSelector(".shell:not([hidden])");
  await page.locator(`wuik-nav-item[value="${section}"]`).click();
  await expect(page.locator(readySelector)).toBeVisible();
}

test.describe("palette editor", () => {
  test("matches its baseline after recoloring a swatch, live in the preview", async ({
    page,
  }) => {
    await openFixtureFolder(page, "palettes", ".palette-editor");

    const panel = page.locator(".palette-editor");
    await panel.locator(".palette-editor__new-blank").click();

    // Index 244 -- the palette index the fixture sprite's pixels reference
    // most (confirmed by decoding it once against a synthetic index-mapped
    // palette), so recoloring it visibly changes a large, unmistakable area
    // of the preview rather than a few scattered pixels a screenshot diff
    // could miss.
    const swatch = panel
      .locator(".palette-editor__grid .palette-editor__swatch")
      .nth(244);
    await swatch.click();

    // Drives the native color input the same way a real user's pick does:
    // sets its value and fires the "input" event `<wuik-color-picker>`
    // itself listens for (see its own source in web-ui-kit), since headless
    // Chromium has no OS color-picker dialog for Playwright to drive
    // through a click alone.
    const colorInput = panel.locator('wuik-color-picker input[type="color"]');
    await colorInput.evaluate((el: HTMLInputElement) => {
      el.value = "#3399ff";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });

    // Confirms the recolor actually committed (not a no-op) before trusting
    // the screenshot below -- reads the swatch's `aria-label`, not
    // `.style.background`: jsdom re-serializes a hex color assigned to
    // `background` as `rgb(...)`, the same reason this app's own unit
    // tests read color state this way (see docs/testing.md).
    await expect(swatch).toHaveAttribute("aria-label", /#3399ff/i);

    const preview = panel.locator(".palette-editor__preview");
    await expect(
      preview.locator(".palette-editor__preview-canvas"),
    ).toBeVisible();

    await waitForVisualReady(page);
    await expect(preview).toHaveScreenshot(
      "palette-editor-recolored-preview.png",
    );
  });
});

test.describe("animation editor", () => {
  test("matches its baseline after adding, dragging, and resizing Clsn boxes", async ({
    page,
  }) => {
    await createBasicCharacter(page, "animations", ".animation-editor");

    const animationPanel = page
      .locator(".animation-editor__animation-body")
      .first();
    await page.locator(".animation-editor__animation-toggle").first().click();

    const frame = animationPanel.locator(".animation-editor__frame").first();
    await frame.locator('[data-action="toggle-clsn"]').click();

    const clsnEditor = animationPanel.locator(".animation-editor__clsn-editor");
    await expect(clsnEditor.locator(".animation-editor__canvas")).toBeVisible();

    await clsnEditor.locator('[data-action="add-clsn1"]').click();
    await clsnEditor.locator('[data-action="add-clsn2"]').click();

    // Drags the Clsn1 box's body via a real pointer gesture, dispatched
    // in-page. Playwright's CDP-based page.mouse drag was already found
    // unreliable in this exact headless setup for this exact interaction
    // (see docs/testing.md's animation editor real-browser verification
    // notes); direct PointerEvent dispatch exercises the identical
    // wireMoveDrag listener a real drag would, deterministically.
    const clsn1Box = clsnEditor
      .locator(".animation-editor__box--clsn1")
      .first();
    await clsn1Box.evaluate((el: HTMLElement) => {
      const rect = el.getBoundingClientRect();
      const startX = rect.left + rect.width / 2;
      const startY = rect.top + rect.height / 2;
      el.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          clientX: startX,
          clientY: startY,
        }),
      );
      window.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          clientX: startX + 15,
          clientY: startY + 10,
        }),
      );
      window.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          clientX: startX + 15,
          clientY: startY + 10,
        }),
      );
    });

    // Resizes the Clsn2 box via its bottom-right ("se") corner handle, same
    // in-page-dispatch technique.
    const clsn2Handle = clsnEditor
      .locator(
        ".animation-editor__box--clsn2 .animation-editor__box-handle--se",
      )
      .first();
    await clsn2Handle.evaluate((el: HTMLElement) => {
      const rect = el.getBoundingClientRect();
      const startX = rect.left + rect.width / 2;
      const startY = rect.top + rect.height / 2;
      el.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          clientX: startX,
          clientY: startY,
        }),
      );
      window.dispatchEvent(
        new PointerEvent("pointermove", {
          bubbles: true,
          clientX: startX + 20,
          clientY: startY + 15,
        }),
      );
      window.dispatchEvent(
        new PointerEvent("pointerup", {
          bubbles: true,
          clientX: startX + 20,
          clientY: startY + 15,
        }),
      );
    });

    // Scoped to the viewport itself (the sprite canvas plus the Clsn box
    // overlay), not the whole `.animation-editor__clsn-editor` wrapper
    // (which also includes the numeric box-fields list/buttons below it)
    // -- a real color/geometry regression in the tiny overlay would
    // otherwise be diluted under the shared preset's diff-pixel-ratio
    // threshold by all that unrelated surrounding chrome.
    const viewport = clsnEditor.locator(".animation-editor__viewport");
    await waitForVisualReady(page);
    await expect(viewport).toHaveScreenshot("animation-editor-clsn-boxes.png");
  });
});

test.describe("animation screen layout", () => {
  async function openFirstAnimation(page: import("@playwright/test").Page) {
    await createBasicCharacter(page, "animations", ".animation-editor");
    await page.locator(".animation-editor__animation-toggle").first().click();
    await expect(
      page.locator(".animation-editor__frame").first(),
    ).toBeVisible();
    await waitForVisualReady(page);
  }

  async function box(page: import("@playwright/test").Page, selector: string) {
    const found = await page.locator(selector).first().boundingBox();
    if (!found) throw new Error(`${selector} is not drawn`);
    return found;
  }

  test("keeps the frames beside the stage at 1024 px (item 033)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await openFirstAnimation(page);

    const stage = await box(page, ".animation-editor__stage");
    const frames = await box(page, ".animation-editor__fields");
    expect(frames.x).toBeGreaterThanOrEqual(stage.x + stage.width);
    expect(frames.y).toBeLessThan(stage.y + stage.height);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(1024);

    await expect(page.locator(".animation-editor__list")).toHaveScreenshot(
      "animation-list-1024.png",
    );
  });

  test("gives the stage as much room as the frames at 1440 px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openFirstAnimation(page);

    const stage = await box(page, ".animation-editor__stage");
    const frames = await box(page, ".animation-editor__fields");
    expect(stage.width).toBeGreaterThanOrEqual(frames.width - 8);
    expect(stage.width * stage.height).toBeGreaterThan(
      frames.width * frames.height,
    );
    expect(frames.x).toBeGreaterThanOrEqual(stage.x + stage.width);

    await expect(page.locator(".animation-editor__list")).toHaveScreenshot(
      "animation-list-1440.png",
    );
  });
});
