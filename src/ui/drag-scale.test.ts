import { describe, expect, it } from "vitest";
import { dragScale } from "./drag-scale.ts";

function sized(drawn: number, own: number): HTMLElement {
  const element = document.createElement("div");
  element.getBoundingClientRect = () => ({ width: drawn }) as DOMRect;
  Object.defineProperty(element, "offsetWidth", { value: own });
  return element;
}

describe("dragScale", () => {
  it("is the zoom the element is drawn at", () => {
    expect(dragScale(sized(120, 30))).toBe(4);
  });

  it("is 1 for an element with no size", () => {
    expect(dragScale(sized(0, 0))).toBe(1);
    expect(dragScale(sized(0, 30))).toBe(1);
  });
});
