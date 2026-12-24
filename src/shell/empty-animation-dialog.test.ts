import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import { createEmptyAnimationDialog } from "./empty-animation-dialog.ts";

beforeAll(async () => {
  await initAppI18n();
});

function setup() {
  const dialog = createEmptyAnimationDialog();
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

afterEach(() => {
  document.body.innerHTML = "";
});

describe("empty animation dialog", () => {
  it("names each empty animation and the one it will play once reloaded", () => {
    const { dialog, element } = setup();
    void dialog.confirm([
      { number: 7, plays: 9 },
      { number: 8, plays: 9 },
    ]);
    const lines = [...element.querySelectorAll("li")].map(
      (li) => li.textContent,
    );
    expect(lines).toEqual([
      "Animation 7 will play animation 9.",
      "Animation 8 will play animation 9.",
    ]);
    expect(element.hasAttribute("open")).toBe(true);
  });

  it("explains that the file cannot keep them empty and what saving anyway writes", () => {
    const { dialog, element } = setup();
    void dialog.confirm([{ number: 7, plays: 9 }]);
    expect(element.textContent).toContain(
      "A file cannot keep an animation empty: it plays the frames of the next one that has some.",
    );
    expect(element.textContent).toContain(
      "Saving anyway writes those frames in place of the empty animation.",
    );
  });

  it("resolves true on Save anyway and false on Go back, closing each time", async () => {
    const { dialog, element } = setup();
    const proceed = dialog.confirm([{ number: 7, plays: 9 }]);
    press(element, "empty-animation-proceed");
    expect(await proceed).toBe(true);
    expect(element.hasAttribute("open")).toBe(false);

    const back = dialog.confirm([{ number: 7, plays: 9 }]);
    press(element, "empty-animation-cancel");
    expect(await back).toBe(false);
  });

  it("resolves false when closed with Escape", async () => {
    const { dialog, element } = setup();
    const choice = dialog.confirm([{ number: 7, plays: 9 }]);
    element.dispatchEvent(new Event("wuik-close"));
    expect(await choice).toBe(false);
  });

  it("opens on Go back, the safe choice, which comes first in the tab order", () => {
    const { element } = setup();
    const buttons = [...element.querySelectorAll<HTMLElement>("[data-action]")];
    expect(buttons.map((b) => b.dataset.action)).toEqual([
      "empty-animation-cancel",
      "empty-animation-proceed",
    ]);
    expect(buttons[0].hasAttribute("autofocus")).toBe(true);
    expect(buttons[1].hasAttribute("autofocus")).toBe(false);
  });
});
