import { onLocaleChange, t } from "../i18n/i18n.ts";

const THEME_EVENT = "character-editor-theme";
const THEME_STORAGE_KEY = "character-editor-theme-choice";

function readChoice(): string | null {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeChoice(theme: string): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage blocked: the choice simply is not remembered.
  }
}

/**
 * Sets the theme the page starts with: the one chosen last time, else the
 * system's. The kit follows no system theme by itself, an app sets `data-theme`.
 */
export function applyInitialTheme(): void {
  const choice = readChoice();
  let theme = "dark";
  if (choice === "light" || choice === "dark") {
    theme = choice;
  } else if (window.matchMedia?.("(prefers-color-scheme: light)").matches) {
    theme = "light";
  }
  document.documentElement.setAttribute("data-theme", theme);
}

/** Dark is the kit's default: only an explicit `light` makes it light. */
export function isDarkTheme(): boolean {
  return document.documentElement.getAttribute("data-theme") !== "light";
}

/**
 * A button that switches between dark and light. Every toggle on the page
 * refreshes its label when any of them (or the locale) changes.
 */
export function createThemeToggle(): { element: HTMLElement; destroy(): void } {
  const element = document.createElement("wuik-button");
  element.setAttribute("variant", "secondary");
  element.dataset.action = "theme-toggle";

  function refresh(): void {
    element.textContent = isDarkTheme()
      ? t("app.themeToggleLight", "Switch to light mode")
      : t("app.themeToggleDark", "Switch to dark mode");
  }

  element.addEventListener("click", () => {
    const next = isDarkTheme() ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    writeChoice(next);
    document.dispatchEvent(new Event(THEME_EVENT));
  });
  document.addEventListener(THEME_EVENT, refresh);
  const stopLocale = onLocaleChange(refresh);
  refresh();

  return {
    element,
    destroy() {
      document.removeEventListener(THEME_EVENT, refresh);
      stopLocale();
    },
  };
}
