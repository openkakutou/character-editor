import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import { applyInitialTheme, createThemeToggle } from "./theme-toggle.ts";

beforeAll(async () => {
  await initAppI18n();
});

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  vi.unstubAllGlobals();
});

function stubSystemPrefersLight(light: boolean): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: light && query === "(prefers-color-scheme: light)",
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe("theme", () => {
  it("follows the system when nothing was chosen before", () => {
    stubSystemPrefersLight(true);

    applyInitialTheme();

    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("stays dark by default when the system does not ask for light", () => {
    stubSystemPrefersLight(false);

    applyInitialTheme();

    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("remembers the choice made with the toggle for the next visit", () => {
    stubSystemPrefersLight(false);
    applyInitialTheme();
    const toggle = createThemeToggle();

    toggle.element.click();
    document.documentElement.removeAttribute("data-theme");
    applyInitialTheme();

    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    toggle.destroy();
  });

  it("a remembered choice wins over the system", () => {
    stubSystemPrefersLight(true);
    window.localStorage.setItem("character-editor-theme-choice", "dark");

    applyInitialTheme();

    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });
});
