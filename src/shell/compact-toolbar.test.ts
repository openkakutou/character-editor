import "@openkakutou/web-ui-kit";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import { createAppShell } from "./app-shell.ts";
import { createThemeSwitch } from "./theme-switch.ts";

beforeAll(async () => {
  await initAppI18n();
});

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
  vi.unstubAllGlobals();
});

/** A window too narrow for the long labels: only the compact query matches. */
function stubCompactWindow(compact: boolean): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: compact && query === "(max-width: 1279px)",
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
    const toggle = createThemeSwitch();
    const label = toggle.element.shadowRoot?.querySelector("wuik-button");
    expect(label?.textContent).toBe("Switch to light mode");
    expect(toggle.element.hasAttribute("compact")).toBe(false);
    toggle.destroy();
    toggle.element.remove();
    built.destroy();
  });

  it("shortens the two longest labels and keeps their full names for assistive technology", () => {
    stubCompactWindow(true);
    document.documentElement.setAttribute("data-theme", "dark");
    const built = shell();
    const open = toolbarButton(built.element, "open-another");
    expect(open.textContent).toBe("Open");
    expect(open.getAttribute("aria-label")).toBe("Open another character…");
    const toggle = createThemeSwitch();
    document.body.append(toggle.element);
    const label = toggle.element.shadowRoot?.querySelector("wuik-button");
    expect(label?.textContent).toBe("Light");
    expect(label?.getAttribute("aria-label")).toBe("Switch to light mode");
    toggle.destroy();
    toggle.element.remove();
    built.destroy();
  });
});
