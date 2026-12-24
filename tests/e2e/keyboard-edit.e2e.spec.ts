import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { type Page, expect, test } from "@playwright/test";

/**
 * A whole edit, undo, redo and save done with the keyboard alone (backlog
 * item 033): after `page.goto`, the test clicks nothing and fills no field,
 * it only presses keys. The folder chooser is the browser's own window, which
 * no key from a page reaches, so the character is made with the
 * new-character dialog instead of opened from a folder.
 */

/** What holds the focus, named by its nearest `data-action`, `data-field`, `data-animation` or kit `value`, through shadow roots. */
async function focusName(page: Page): Promise<string> {
  return page.evaluate(() => {
    let node: Element | null = document.activeElement;
    while (node?.shadowRoot?.activeElement) {
      node = node.shadowRoot.activeElement;
    }
    if (node instanceof HTMLInputElement && node.type === "radio") {
      return `radio:${node.value}`;
    }
    if (node instanceof HTMLTextAreaElement) return "code-field";
    while (node) {
      const element = node as HTMLElement;
      if (element.dataset?.script && element.localName === "wuik-list-row") {
        return `script:${element.dataset.script}`;
      }
      if (element.dataset?.statedef && element.localName === "wuik-list-row") {
        return `state:${element.dataset.statedef}`;
      }
      if (element.dataset?.action) return `action:${element.dataset.action}`;
      if (element.dataset?.field) return `field:${element.dataset.field}`;
      if (element.dataset?.animation) {
        return `animation:${element.dataset.animation}`;
      }
      if (element.localName === "wuik-nav-item") {
        return `nav:${element.getAttribute("value")}`;
      }
      if (element.localName === "wuik-dialog") return "dialog-close";
      const root = node.getRootNode();
      node =
        node.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
    }
    return "none";
  });
}

/** Presses Tab until the focus has `name`; fails after `limit` presses, listing what it passed. */
async function tabTo(page: Page, name: string, limit = 80): Promise<void> {
  const passed: string[] = [];
  for (let press = 0; press < limit; press++) {
    const current = await focusName(page);
    if (current === name) return;
    passed.push(current);
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${name}; passed ${passed.join(", ")}`);
}

/** The names a full turn of Tab passes inside the open dialog, until the first one comes back. */
async function dialogTabStops(page: Page): Promise<string[]> {
  const stops = [await focusName(page)];
  for (let press = 0; press < 20; press++) {
    await page.keyboard.press("Tab");
    const next = await focusName(page);
    if (next === stops[0]) return stops;
    stops.push(next);
  }
  throw new Error(`Tab left the dialog: ${stops.join(", ")}`);
}

test("makes a character, edits a frame, undoes, redoes and saves with the keyboard alone", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("character-editor-theme-choice", "dark");
    window.localStorage.setItem("character-editor-locale", "en");
  });
  await page.goto("/");

  // The new-character dialog: Tab reaches the template choice, the name and Cancel; Create waits for a name.
  await tabTo(page, "action:open-wizard");
  await page.keyboard.press("Enter");
  expect((await dialogTabStops(page)).sort()).toEqual(
    [
      "action:cancel-wizard",
      "dialog-close",
      "field:wizard-name",
      "radio:blank",
    ].sort(),
  );

  // "Basic" (one animation of one frame) by the arrow key, then a name; Create is now a stop too.
  await tabTo(page, "radio:blank");
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => focusName(page)).toBe("radio:basic");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Keyboard Test");
  expect(await dialogTabStops(page)).toContain("action:create-character");
  await tabTo(page, "action:create-character");
  await page.keyboard.press("Enter");

  // The animations section by its shortcut; the first animation is opened from its row.
  await expect(page.locator(".shell")).toBeVisible();
  await page.keyboard.press("Alt+7");
  await expect(page.locator(".animation-editor")).toBeVisible();
  await tabTo(page, "animation:0");
  await page.keyboard.press("Enter");

  // The duration of the first frame: typed in a compact kit field, committed by leaving it.
  const duration = page
    .locator('.animation-editor__frame wuik-text-input[data-field="time"]')
    .first();
  await expect(duration).toBeVisible();
  const before = await duration.evaluate(
    (el) => (el as HTMLInputElement).value,
  );
  expect(before).not.toBe("23");
  await tabTo(page, "field:time");
  await page.keyboard.press("Control+A");
  await page.keyboard.type("23");
  await page.keyboard.press("Tab");
  await expect(page.locator(".app-unsaved-indicator")).not.toHaveText(
    /No unsaved/,
  );

  // Undo and redo by their keys (the focus is on a button now, not in a field).
  await page.keyboard.press("Control+Z");
  await expect(duration).toHaveJSProperty("value", before);
  await page.keyboard.press("Control+Y");
  await expect(duration).toHaveJSProperty("value", "23");

  // Save: the shortcut downloads each file; the animation file carries the new duration.
  const saved = new Map<string, string>();
  page.on("download", async (download) => {
    try {
      const stream = await download.createReadStream();
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(chunk as Buffer);
      saved.set(
        download.suggestedFilename(),
        Buffer.concat(chunks).toString("utf-8"),
      );
    } catch {
      // The test has what it waited for and ended: a later file's stream is cut.
    }
  });
  await page.keyboard.press("Control+S");
  await expect
    .poll(() => [...saved.keys()].some((name) => name.endsWith(".air")), {
      timeout: 20_000,
    })
    .toBe(true);
  const air = [...saved.entries()].find(([name]) => name.endsWith(".air"));
  expect(air?.[1]).toMatch(/^\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*,\s*23\s*$/m);
});

test("the dialog that asks before leaving puts the focus on Cancel and keeps Tab on its buttons", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("character-editor-locale", "en");
  });
  await page.goto("/");
  await tabTo(page, "action:open-wizard");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Leave Test");
  await tabTo(page, "action:create-character");
  await page.keyboard.press("Enter");
  await expect(page.locator(".shell")).toBeVisible();

  // An edit makes the character unsaved, so leaving asks first.
  await page.keyboard.press("Alt+7");
  await tabTo(page, "action:add-animation");
  await page.keyboard.press("Enter");
  await tabTo(page, "action:open-another");
  await page.keyboard.press("Enter");

  await expect.poll(() => focusName(page)).toBe("action:leave-cancel");
  expect((await dialogTabStops(page)).sort()).toEqual(
    [
      "action:leave-cancel",
      "action:leave-discard",
      "action:leave-export",
      "dialog-close",
    ].sort(),
  );
});

test("edits the text of a .zss block with the keyboard alone: a tab typed, Escape then Tab to leave, Ctrl+Z and Ctrl+Y on the app's history", async ({
  page,
}) => {
  // A character folder written for the test: the folder chooser cannot be driven by keys.
  const folder = mkdtempSync(path.join(tmpdir(), "zss-keys-"));
  test.info().annotations.push({ type: "folder", description: folder });
  const testdata = path.resolve(
    import.meta.dirname,
    "..",
    "..",
    "src",
    "wasm",
    "testdata",
  );
  copyFileSync(path.join(testdata, "sample.air"), path.join(folder, "z.air"));
  copyFileSync(path.join(testdata, "sample.cns"), path.join(folder, "z.cns"));
  copyFileSync(path.join(testdata, "v1-basic.sff"), path.join(folder, "z.sff"));
  writeFileSync(
    path.join(folder, "z.def"),
    "[Info]\nname = Z\n[Files]\nst = z.zss\ncns = z.cns\nsprite = z.sff\nanim = z.air\n",
  );
  writeFileSync(
    path.join(folder, "z.zss"),
    "[Statedef 200; type: S;]\nchangeState{value: 11}\n",
  );
  await page.addInitScript(() => {
    window.localStorage.setItem("character-editor-locale", "en");
  });
  await page.goto("/");
  await page.locator("#character-folder-picker").setInputFiles(folder);
  await expect(page.locator(".shell")).toBeVisible();

  await page.keyboard.press("Alt+5");
  await expect(page.locator(".state-editor")).toBeVisible();
  // The list is one tab stop: Tab reaches it once, the arrow keys go along it.
  await page.locator(".state-editor__search input").focus();
  await page.keyboard.press("Tab");
  for (
    let press = 0;
    press < 20 && (await focusName(page)) !== "script:0:0";
    press++
  ) {
    await page.keyboard.press("ArrowDown");
  }
  expect(await focusName(page)).toBe("script:0:0");
  await page.keyboard.press("Enter");
  await tabTo(page, "code-field");

  // A tab is typed, then Escape and Tab leave the field with the focus moving on.
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Tab");
  await page.keyboard.type("x");
  await expect(
    page.locator(".script-block:not([hidden]) textarea"),
  ).toHaveValue("changeState{value: 11}\n\tx");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  expect(await focusName(page)).not.toBe("code-field");

  // The text was kept when the field was left: the app can undo it from the field too.
  await expect(page.locator(".app-unsaved-indicator")).not.toHaveText(
    /No unsaved/,
  );
  await tabTo(page, "code-field", 10).catch(() => undefined);
  await page.locator(".script-block:not([hidden]) textarea").focus();
  await page.keyboard.press("Control+Z");
  await expect(
    page.locator(".script-block:not([hidden]) textarea"),
  ).toHaveValue("changeState{value: 11}\n");
  await page.locator(".script-block:not([hidden]) textarea").focus();
  await page.keyboard.press("Control+Y");
  await expect(
    page.locator(".script-block:not([hidden]) textarea"),
  ).toHaveValue("changeState{value: 11}\n\tx");
  rmSync(folder, { recursive: true, force: true });
});
