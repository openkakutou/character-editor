import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import { createAppShell } from "./app-shell.ts";
import { createThemeToggle } from "./theme-toggle.ts";

beforeAll(async () => {
  await initAppI18n();
});

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
  vi.unstubAllGlobals();
});

/** A window as narrow as a phone: only the compact query matches. */
function stubCompactWindow(compact: boolean): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: compact && query === "(max-width: 40rem)",
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function shell() {
  return createAppShell({
    version: "0",
    onUndo: () => undefined,
    onRedo: () => undefined,
    onExport: () => undefined,
    onHelp: () => undefined,
    onOpenAnother: () => undefined,
  });
}

function toolbarButton(root: HTMLElement, action: string): HTMLElement {
  const el = root.querySelector<HTMLElement>(`[data-action="${action}"]`);
  if (!el) throw new Error(`no ${action} button`);
  return el;
}

describe("toolbar on a window as narrow as a phone", () => {
  it("keeps the full labels on a wide window", () => {
    stubCompactWindow(false);
    document.documentElement.setAttribute("data-theme", "dark");
    const built = shell();
    expect(toolbarButton(built.element, "open-another").textContent).toBe(
      "Open another character…",
    );
    const toggle = createThemeToggle();
    expect(toggle.element.textContent).toBe("Switch to light mode");
    toggle.destroy();
    built.destroy();
  });

  it("shortens the two longest labels and keeps their full names for assistive technology", () => {
    stubCompactWindow(true);
    document.documentElement.setAttribute("data-theme", "dark");
    const built = shell();
    const open = toolbarButton(built.element, "open-another");
    expect(open.textContent).toBe("Open");
    expect(open.getAttribute("aria-label")).toBe("Open another character…");
    const toggle = createThemeToggle();
    expect(toggle.element.textContent).toBe("Light");
    expect(toggle.element.getAttribute("aria-label")).toBe(
      "Switch to light mode",
    );
    toggle.destroy();
    built.destroy();
  });
});
