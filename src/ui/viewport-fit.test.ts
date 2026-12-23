import { afterEach, describe, expect, it, vi } from "vitest";
import { createViewportFit } from "./viewport-fit.ts";

type ResizeCallback = () => void;

/** A stand-in for the browser's ResizeObserver whose notifications the test fires by hand. */
function stubResizeObserver(): {
  notify: () => void;
  disconnect: ReturnType<typeof vi.fn>;
} {
  const state = { callback: (() => {}) as ResizeCallback, disconnect: vi.fn() };
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: ResizeCallback) {
        state.callback = callback;
      }
      observe(): void {}
      disconnect(): void {
        state.disconnect();
      }
    },
  );
  return { notify: () => state.callback(), disconnect: state.disconnect };
}

function viewportWithSize(width: number, height: number): HTMLElement {
  const viewport = document.createElement("div");
  const resetToFit = vi.fn();
  Object.assign(viewport, { resetToFit });
  setSize(viewport, width, height);
  return viewport;
}

function setSize(viewport: HTMLElement, width: number, height: number): void {
  Object.defineProperty(viewport, "offsetWidth", {
    value: width,
    configurable: true,
  });
  Object.defineProperty(viewport, "offsetHeight", {
    value: height,
    configurable: true,
  });
}

function resetCalls(viewport: HTMLElement): number {
  return (viewport as unknown as { resetToFit: ReturnType<typeof vi.fn> })
    .resetToFit.mock.calls.length;
}

describe("createViewportFit", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fits right away when the viewport is visible, and does not fit again on a later resize", () => {
    const observer = stubResizeObserver();
    const viewport = viewportWithSize(300, 200);
    createViewportFit(viewport).fit();

    observer.notify();

    expect(resetCalls(viewport)).toBe(1);
  });

  it("fits again once a viewport that had no size while hidden gets one", () => {
    const observer = stubResizeObserver();
    const viewport = viewportWithSize(0, 0);
    createViewportFit(viewport).fit();
    expect(resetCalls(viewport)).toBe(1);

    observer.notify(); // still hidden
    expect(resetCalls(viewport)).toBe(1);

    setSize(viewport, 300, 200); // its section becomes visible
    observer.notify();
    expect(resetCalls(viewport)).toBe(2);

    observer.notify(); // later resizes leave the user's zoom alone
    expect(resetCalls(viewport)).toBe(2);
  });

  it("stops observing once destroyed", () => {
    const observer = stubResizeObserver();
    createViewportFit(viewportWithSize(1, 1)).destroy();
    expect(observer.disconnect).toHaveBeenCalledTimes(1);
  });

  it("still fits, without observing, where ResizeObserver does not exist", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const viewport = viewportWithSize(0, 0);
    const fit = createViewportFit(viewport);
    fit.fit();
    fit.destroy();
    expect(resetCalls(viewport)).toBe(1);
  });
});
