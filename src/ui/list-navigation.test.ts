import { afterEach, describe, expect, it } from "vitest";
import { attachListNavigation } from "./list-navigation.ts";

/** A stand-in for a kit row: a host with an inner button in a shadow root, as `wuik-list-row` builds. */
function fakeRow(text: string): HTMLElement {
  const row = document.createElement("wuik-list-row");
  const shadow = row.attachShadow({ mode: "open" });
  shadow.append(document.createElement("button"));
  row.textContent = text;
  return row;
}

function innerOf(row: HTMLElement): HTMLButtonElement {
  return row.shadowRoot?.querySelector("button") as HTMLButtonElement;
}

function press(row: HTMLElement, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  row.dispatchEvent(event);
  return event;
}

async function build(texts: string[]) {
  const list = document.createElement("div");
  const rows = texts.map(fakeRow);
  list.append(...rows);
  document.body.append(list);
  attachListNavigation(list);
  await Promise.resolve();
  return { list, rows };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("attachListNavigation", () => {
  it("makes the list one tab stop: only the first row is tabbable at the start", async () => {
    const { rows } = await build(["State 0", "State 10", "State 20"]);
    expect(rows.map((row) => innerOf(row).tabIndex)).toEqual([0, -1, -1]);
  });

  it("moves the focus and the tab stop one row with the arrow keys and stops at the ends", async () => {
    const { rows } = await build(["State 0", "State 10", "State 20"]);
    const down = press(rows[0] as HTMLElement, "ArrowDown");
    expect(down.defaultPrevented).toBe(true);
    expect(rows.map((row) => innerOf(row).tabIndex)).toEqual([-1, 0, -1]);
    press(rows[1] as HTMLElement, "ArrowDown");
    press(rows[2] as HTMLElement, "ArrowDown");
    expect(rows.map((row) => innerOf(row).tabIndex)).toEqual([-1, -1, 0]);
    press(rows[2] as HTMLElement, "ArrowUp");
    expect(rows.map((row) => innerOf(row).tabIndex)).toEqual([-1, 0, -1]);
    press(rows[1] as HTMLElement, "ArrowUp");
    press(rows[0] as HTMLElement, "ArrowUp");
    expect(rows.map((row) => innerOf(row).tabIndex)).toEqual([0, -1, -1]);
  });

  it("jumps to the last row with End and back to the first with Home", async () => {
    const { rows } = await build(["a", "b", "c", "d"]);
    press(rows[0] as HTMLElement, "End");
    expect(rows.map((row) => innerOf(row).tabIndex)).toEqual([-1, -1, -1, 0]);
    press(rows[3] as HTMLElement, "Home");
    expect(rows.map((row) => innerOf(row).tabIndex)).toEqual([0, -1, -1, -1]);
  });

  it("skips a row inside a hidden part of the list", async () => {
    const list = document.createElement("div");
    const first = fakeRow("Group 0");
    const hiddenPart = document.createElement("div");
    hiddenPart.hidden = true;
    const hidden = fakeRow("0, 0");
    hiddenPart.append(hidden);
    const last = fakeRow("Group 1");
    list.append(first, hiddenPart, last);
    document.body.append(list);
    attachListNavigation(list);
    await Promise.resolve();
    press(first, "ArrowDown");
    expect(innerOf(last).tabIndex).toBe(0);
    expect(innerOf(hidden).tabIndex).toBe(-1);
  });

  it("still has its tab stop when the whole list sits in a hidden screen", async () => {
    const screen = document.createElement("section");
    screen.hidden = true;
    const list = document.createElement("div");
    const rows = ["a", "b"].map(fakeRow);
    list.append(...rows);
    screen.append(list);
    document.body.append(screen);
    attachListNavigation(list);
    await Promise.resolve();
    expect(rows.map((row) => innerOf(row).tabIndex)).toEqual([0, -1]);
  });

  it("finds a row by the number typed, starting after the current row", async () => {
    const { rows } = await build([
      "State 0",
      "State 200",
      "State 210",
      "State 5120",
    ]);
    press(rows[0] as HTMLElement, "2");
    expect(innerOf(rows[1] as HTMLElement).tabIndex).toBe(0);
    press(rows[1] as HTMLElement, "1");
    expect(innerOf(rows[2] as HTMLElement).tabIndex).toBe(0);
  });

  it("finds a row by the first letters of a name typed", async () => {
    const { rows } = await build([
      "Animation 0 (idle)",
      "Animation 5 (walk)",
      "Animation 20 (kick)",
    ]);
    press(rows[0] as HTMLElement, "k");
    press(rows[0] as HTMLElement, "i");
    expect(innerOf(rows[2] as HTMLElement).tabIndex).toBe(0);
  });

  it("leaves the focus where it is when nothing matches", async () => {
    const { rows } = await build(["State 0", "State 10"]);
    press(rows[0] as HTMLElement, "z");
    expect(rows.map((row) => innerOf(row).tabIndex)).toEqual([0, -1]);
  });

  it("does not take a key typed with Ctrl or Alt", async () => {
    const { rows } = await build(["State 0", "State 10"]);
    const event = new KeyboardEvent("keydown", {
      key: "1",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    (rows[0] as HTMLElement).dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(innerOf(rows[1] as HTMLElement).tabIndex).toBe(-1);
  });

  it("puts the tab stop back on a row added later", async () => {
    const { list, rows } = await build(["a", "b"]);
    press(rows[0] as HTMLElement, "ArrowDown");
    const added = fakeRow("c");
    list.append(added);
    await Promise.resolve();
    expect(innerOf(added).tabIndex).toBe(-1);
    expect(innerOf(rows[1] as HTMLElement).tabIndex).toBe(0);
  });

  it("keeps a tab stop when the row that had it is removed", async () => {
    const { list, rows } = await build(["a", "b"]);
    press(rows[0] as HTMLElement, "ArrowDown");
    rows[1]?.remove();
    await Promise.resolve();
    expect(innerOf(rows[0] as HTMLElement).tabIndex).toBe(0);
    expect(list.children.length).toBe(1);
  });
});
