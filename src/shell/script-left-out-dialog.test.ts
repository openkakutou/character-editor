import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import { createScriptLeftOutDialog } from "./script-left-out-dialog.ts";

beforeAll(async () => {
  await initAppI18n();
});

function setup() {
  const dialog = createScriptLeftOutDialog();
  // Unregistered in jsdom: the kit's methods are stubbed like the other dialogs' tests do.
  const element = dialog.element as HTMLElement & {
    showModal: () => void;
    close: () => void;
  };
  element.showModal = () => element.toggleAttribute("open", true);
  element.close = () => element.toggleAttribute("open", false);
  document.body.appendChild(element);
  return { dialog, element };
}

function press(element: HTMLElement, action: string): void {
  (element.querySelector(`[data-action="${action}"]`) as HTMLElement).click();
}

const left = [
  { fileName: "kfm.zss", message: 'line 8: unterminated block header "[oops"' },
  { fileName: "hits.zss", message: 'line 3: malformed block header "[x]"' },
];

afterEach(() => {
  document.body.innerHTML = "";
});

describe("script left out dialog", () => {
  it("names each file that will not be saved, the line and why", () => {
    const { dialog, element } = setup();
    void dialog.confirm(left);
    expect(
      [...element.querySelectorAll("li")].map((li) => li.textContent),
    ).toEqual([
      'kfm.zss: line 8: unterminated block header "[oops"',
      'hits.zss: line 3: malformed block header "[x]"',
    ]);
    expect(element.hasAttribute("open")).toBe(true);
  });

  it("says that the other files are saved and these stay as they are in the folder", () => {
    const { dialog, element } = setup();
    void dialog.confirm(left);
    expect(element.textContent).toContain("These files will not be saved");
    expect(element.textContent).toContain(
      "The other files are saved; these stay as they are in the folder.",
    );
  });

  it("opens on Go back, the default, and resolves true only on Save the others", async () => {
    const { dialog, element } = setup();
    const buttons = [...element.querySelectorAll<HTMLElement>("[data-action]")];
    expect(buttons.map((b) => b.dataset.action)).toEqual([
      "script-left-out-cancel",
      "script-left-out-proceed",
    ]);
    expect(buttons[0].hasAttribute("autofocus")).toBe(true);
    // The advised choice is the highlighted one.
    expect(buttons.map((b) => b.getAttribute("variant"))).toEqual([
      "primary",
      "secondary",
    ]);

    const back = dialog.confirm(left);
    press(element, "script-left-out-cancel");
    expect(await back).toBe(false);
    const go = dialog.confirm(left);
    press(element, "script-left-out-proceed");
    expect(await go).toBe(true);
  });

  it("resolves false when closed with Escape", async () => {
    const { dialog, element } = setup();
    const choice = dialog.confirm(left);
    element.dispatchEvent(new Event("wuik-close"));
    expect(await choice).toBe(false);
  });
});
