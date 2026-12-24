import path from "node:path";
import { type Locator, type Page, expect, test } from "@playwright/test";

/**
 * The 3D frame preview needs WebGL, which jsdom lacks (decision 022): this
 * loads the real mannequin character through the folder input and checks the
 * pixels three.js drew, in a real browser.
 */
const fixtureDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "src",
  "model3d",
  "testdata",
  "mannequin",
);

async function openBoxEditorOfFrame(
  page: Page,
  frameIndex: number,
): Promise<Locator> {
  await page.goto("/");
  await page.locator("#character-folder-picker").setInputFiles(fixtureDir);
  await page.locator('wuik-nav-item[value="animations"]').click();
  const animation = page.locator(
    '.animation-editor__animation-body[data-animation="200"]',
  );
  await page
    .locator('.animation-editor__animation-toggle[data-animation="200"]')
    .click();
  await animation
    .locator(".animation-editor__frame")
    .nth(frameIndex)
    .locator('[data-action="toggle-clsn"]')
    .click();
  return animation.locator(".animation-editor__clsn-editor");
}

interface Signature {
  visible: number;
  sum: number;
  /** Mean red and blue of the visible pixels. */
  red: number;
  blue: number;
}

/** Counts the visible pixels of a canvas, fingerprints them and averages their colour. */
async function canvasSignature(canvas: Locator): Promise<Signature> {
  return canvas.evaluate((element) => {
    const source = element as HTMLCanvasElement;
    const context = source.getContext("2d");
    if (!context) throw new Error("no 2d context");
    const { data } = context.getImageData(0, 0, source.width, source.height);
    let visible = 0;
    let sum = 0;
    let red = 0;
    let blue = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 0) {
        visible++;
        red += data[i];
        blue += data[i + 2];
      }
      sum = (sum + data[i] * 3 + data[i + 1] * 5 + data[i + 2] * 7 + i) % 1e9;
    }
    return { visible, sum, red: red / visible, blue: blue / visible };
  });
}

/** Remembers which pixels of the canvas are visible, for `maskOverlap`. */
async function rememberMask(canvas: Locator): Promise<void> {
  await canvas.evaluate((element) => {
    const source = element as HTMLCanvasElement;
    const context = source.getContext("2d");
    if (!context) throw new Error("no 2d context");
    const { data } = context.getImageData(0, 0, source.width, source.height);
    const mask = new Uint8Array(source.width * source.height);
    for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 0 ? 1 : 0;
    (window as unknown as { rememberedMask: Uint8Array }).rememberedMask = mask;
  });
}

/**
 * Intersection over union of the canvas's visible pixels with the remembered
 * mask, either as it is or mirrored about the canvas's vertical centre line
 * (the character axis sits there: the layout puts it at half the width).
 */
async function maskOverlap(
  canvas: Locator,
  mirrored: boolean,
): Promise<number> {
  return canvas.evaluate((element, mirror) => {
    const source = element as HTMLCanvasElement;
    const context = source.getContext("2d");
    if (!context) throw new Error("no 2d context");
    const remembered = (window as unknown as { rememberedMask: Uint8Array })
      .rememberedMask;
    const { width, height } = source;
    const { data } = context.getImageData(0, 0, width, height);
    let both = 0;
    let either = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const now = data[(y * width + x) * 4 + 3] > 0;
        const otherX = mirror ? width - 1 - x : x;
        const before = remembered[y * width + otherX] === 1;
        if (now && before) both++;
        if (now || before) either++;
      }
    }
    return both / either;
  }, mirrored);
}

async function setTick(editor: Locator, page: Page, tick: number) {
  const input = page
    .locator('[data-animation="200"] .animation-editor__frame')
    .nth(3)
    .locator('[data-field="tick"] input');
  await input.fill(String(tick));
  await input.blur();
  await expect(editor.locator(".preview-failure")).toBeHidden();
}

test("a 3D frame is drawn, wears the chosen palette and turns with facing", async ({
  page,
}, testInfo) => {
  const editor = await openBoxEditorOfFrame(page, 3);
  const canvas = editor.locator(".animation-editor__canvas");
  await expect(canvas).toBeVisible();
  await expect(editor.locator(".preview-failure")).toBeHidden();

  const first = await canvasSignature(canvas);
  expect(first.visible).toBeGreaterThan(2000);
  // pal1 is the orange mannequin.
  expect(first.red).toBeGreaterThan(first.blue * 2);
  await rememberMask(canvas);
  await editor.screenshot({
    path: testInfo.outputPath("model-preview-pal1-right.png"),
  });

  await editor
    .locator('[data-field="preview-palette"] select')
    .selectOption("2");
  // pal2 is the blue mannequin.
  await expect
    .poll(async () => {
      const now = await canvasSignature(canvas);
      return now.blue > now.red * 2;
    })
    .toBe(true);
  const second = await canvasSignature(canvas);
  expect(second.visible).toBe(first.visible);
  await editor.screenshot({
    path: testInfo.outputPath("model-preview-pal2-right.png"),
  });

  // Facing left turns the model 180 degrees about the vertical axis: seen along Z
  // its silhouette is the mirror image of the facing-right one about the axis.
  expect(await maskOverlap(canvas, true)).toBeLessThan(0.8);
  await editor
    .locator('[data-field="preview-facing"] select')
    .selectOption("-1");
  await expect.poll(() => maskOverlap(canvas, true)).toBeGreaterThan(0.95);
  expect(await maskOverlap(canvas, false)).toBeLessThan(0.8);
  await editor.screenshot({
    path: testInfo.outputPath("model-preview-pal2-left.png"),
  });
});

test("a 3D frame samples its clip at tick / 60 s and holds the last pose past the end", async ({
  page,
}) => {
  // Punch_Jab lasts 0.8333 s, that is 50 ticks.
  const editor = await openBoxEditorOfFrame(page, 3);
  const canvas = editor.locator(".animation-editor__canvas");
  await expect(canvas).toBeVisible();
  const atTick12 = await canvasSignature(canvas);

  await setTick(editor, page, 0);
  await expect
    .poll(async () => (await canvasSignature(canvas)).sum)
    .not.toBe(atTick12.sum);
  const atTick0 = await canvasSignature(canvas);

  await setTick(editor, page, 50);
  await expect
    .poll(async () => (await canvasSignature(canvas)).sum)
    .not.toBe(atTick0.sum);
  const atEnd = await canvasSignature(canvas);
  expect(atEnd.sum).not.toBe(atTick12.sum);

  // Each hold below starts from a different pose, so equality is reached by a redraw.
  for (const tick of [25, 5000, 25, 300]) {
    await setTick(editor, page, tick);
    if (tick === 25) {
      await expect
        .poll(async () => (await canvasSignature(canvas)).sum)
        .not.toBe(atEnd.sum);
    } else {
      await expect
        .poll(async () => (await canvasSignature(canvas)).sum)
        .toBe(atEnd.sum);
    }
  }
});

test("the playback preview draws 3D frames too", async ({ page }, testInfo) => {
  await openBoxEditorOfFrame(page, 3);
  const playback = page.locator(
    '[data-animation="200"] .animation-editor__playback',
  );
  await playback.locator('[data-action="step"]').click();
  const canvas = playback.locator(".animation-editor__playback-canvas");
  await expect(canvas).toBeVisible();
  expect((await canvasSignature(canvas)).visible).toBeGreaterThan(2000);
  await playback.screenshot({
    path: testInfo.outputPath("model-preview-playback.png"),
  });
});
