import { createThemeController } from "@openkakutou/web-ui-kit";

/** A window too narrow for the long labels: short ones keep the toolbar on one row down to 1024 px. */
export const COMPACT_QUERY = "(max-width: 1279px)";
const THEME_STORAGE_KEY = "character-editor-theme-choice";

/**
 * Sets the theme the page starts with (the choice remembered last time, else
 * the system's). The kit follows no system theme by itself: call this first,
 * before anything is drawn.
 */
export function startTheme(): void {
  createThemeController(THEME_STORAGE_KEY).start();
}

/**
 * The kit's theme switch, short ("Light", "Dark") on a window as narrow as a
 * phone, where the toolbar has no room for the long label.
 */
export function createThemeSwitch(): { element: HTMLElement; destroy(): void } {
  const element = document.createElement("wuik-theme-switch");
  element.setAttribute("storage-key", THEME_STORAGE_KEY);
  element.dataset.action = "theme-toggle";

  const compactQuery = window.matchMedia?.(COMPACT_QUERY);
  function refresh(): void {
    element.toggleAttribute("compact", compactQuery?.matches ?? false);
  }
  compactQuery?.addEventListener("change", refresh);
  refresh();

  return {
    element,
    destroy() {
      compactQuery?.removeEventListener("change", refresh);
    },
  };
}
