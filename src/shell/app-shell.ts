// The application shell (UX flow 001, screen app-shell): toolbar, sectioned
// sidebar, one visible section at a time inside the workspace, status bar and
// the below-1024px drawer. Pure view: it owns layout, focus and ARIA, and
// reports what the user asked for through callbacks; the document, history,
// validation and export logic stay with the caller.
import type { WuikLocaleSwitcherElement } from "@openkakutou/web-ui-kit";
import { getI18n, onLocaleChange, t } from "../i18n/i18n.ts";
import { tCount } from "../i18n/plural.ts";
import type { ExportState } from "../save/export-controller.ts";
import type { SectionCounts } from "../validation/validation-store.ts";
import { createSectionIcon } from "./section-icons.ts";
import {
  groupLabel,
  sectionDescription,
  sectionHelp,
  sectionHelpLabel,
  sectionTitle,
} from "./section-text.ts";
import {
  SECTION_GROUPS,
  SECTION_IDS,
  type SectionId,
  sectionNumber,
} from "./sections.ts";
import { sheetProgressText } from "./sheet-progress.ts";
import { COMPACT_QUERY, createThemeSwitch } from "./theme-switch.ts";

const APP_TITLE = "Character Editor";
const FOLD_STORAGE_KEY = "character-editor-sidebar-collapsed";
const NARROW_QUERY = "(max-width: 1023px)";

export interface AppShellOptions {
  version: string;
  onUndo: () => void;
  onRedo: () => void;
  onExport: () => void;
  onHelp: () => void;
  onOpenAnother: () => void;
  /** Called after the user chose a section (click or drawer), before focus moves to its heading. */
  onNavigate?: (id: SectionId) => void;
  /** Called each time a section is brought on screen, however it was reached. */
  onShow?: (id: SectionId) => void;
}

export interface AppShell {
  readonly element: HTMLElement;
  /** Where each section's editor mounts, inside its header card's panel. */
  readonly content: Record<SectionId, HTMLElement>;
  /** Between the toolbar and the workspace: where the problems banner mounts. */
  readonly banner: HTMLElement;
  readonly undoButton: HTMLElement;
  readonly redoButton: HTMLElement;
  readonly exportButton: HTMLElement;
  readonly current: SectionId;
  readonly drawerOpen: boolean;
  goTo(id: SectionId, options?: { focus?: boolean }): void;
  /** Shows the badge of each section, or none when `countsFor` returns `null`. */
  setBadges(countsFor: (id: SectionId) => SectionCounts | null): void;
  setUndoRedoEnabled(canUndo: boolean, canRedo: boolean): void;
  setModified(modified: boolean): void;
  /** The name of the loaded character, shown in the toolbar; empty hides it. */
  setCharacterName(name: string): void;
  setExportState(state: ExportState): void;
  /** Polite announcement for assistive technology. */
  announce(message: string): void;
  /** Assertive announcement for a failure. */
  alert(message: string): void;
  openDrawer(): void;
  closeDrawer(options?: { restoreFocus?: boolean }): void;
  destroy(): void;
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  return el;
}

function readFoldPreference(): boolean {
  try {
    return window.localStorage.getItem(FOLD_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeFoldPreference(collapsed: boolean): void {
  try {
    window.localStorage.setItem(FOLD_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    // Storage blocked: the fold simply is not remembered.
  }
}

function formatTime(date: Date): string {
  const language = getI18n()?.resolvedLanguage ?? getI18n()?.language;
  return new Intl.DateTimeFormat(language, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function badgeLabel(counts: SectionCounts): string {
  const parts: string[] = [];
  if (counts.errors > 0) {
    parts.push(
      tCount("nav.badge.errors", counts.errors, {
        one: "{{count}} error",
        other: "{{count}} errors",
      }),
    );
  }
  if (counts.warnings > 0) {
    parts.push(
      tCount("nav.badge.warnings", counts.warnings, {
        one: "{{count}} warning",
        other: "{{count}} warnings",
      }),
    );
  }
  return parts.join(", ");
}

/** Sets or removes an attribute; the kit forwards `aria-*` to its inner button. */
function setAria(host: HTMLElement, name: string, value: string | null): void {
  if (value === null) host.removeAttribute(name);
  else host.setAttribute(name, value);
}

function button(
  action: string,
  variant: "primary" | "secondary" | "ghost",
): HTMLElement {
  const el = document.createElement("wuik-button");
  el.setAttribute("variant", variant);
  el.dataset.action = action;
  return el;
}

export function createAppShell(options: AppShellOptions): AppShell {
  const root = element("div", "shell");
  const narrowQuery = window.matchMedia?.(NARROW_QUERY);
  const compactQuery = window.matchMedia?.(COMPACT_QUERY);

  const skipLink = element("a", "shell__skip");
  skipLink.href = "#main";

  // -- Toolbar -------------------------------------------------------------
  const toolbarHost = element("header", "shell__toolbar");
  const toolbar = document.createElement("wuik-toolbar");
  const menuButton = button("menu", "ghost");
  menuButton.classList.add("shell__menu");
  setAria(menuButton, "aria-expanded", "false");
  menuButton.setAttribute("aria-controls", "shell-sidebar");
  const title = element("span", "app-title");
  const openAnotherButton = button("open-another", "ghost");
  const undoButton = button("undo", "secondary");
  const redoButton = button("redo", "secondary");
  const loadedName = element("span", "app-character");
  const modifiedIndicator = element("span", "app-unsaved-indicator");
  const spacer = element("div", "toolbar-spacer");
  const helpButton = button("help", "ghost");
  const themeToggle = createThemeSwitch();
  const localeSwitcher = document.createElement(
    "wuik-locale-switcher",
  ) as unknown as WuikLocaleSwitcherElement;
  localeSwitcher.className = "locale-switcher";
  localeSwitcher.i18n = getI18n();
  const exportButton = button("download-all", "primary");
  exportButton.classList.add("shell__export");
  toolbar.append(
    menuButton,
    title,
    loadedName,
    openAnotherButton,
    undoButton,
    redoButton,
    modifiedIndicator,
    spacer,
    helpButton,
    localeSwitcher,
    themeToggle.element,
    exportButton,
  );
  toolbarHost.appendChild(toolbar);

  // -- Sidebar -------------------------------------------------------------
  const sidebar = element("aside", "shell__sidebar");
  sidebar.id = "shell-sidebar";
  const nav = document.createElement("wuik-sidebar-nav") as HTMLElement & {
    current: string | null;
  };
  const navItems = new Map<SectionId, HTMLElement>();
  const navGroups: Array<{
    id: (typeof SECTION_GROUPS)[number]["id"];
    el: HTMLElement;
  }> = [];
  for (const group of SECTION_GROUPS) {
    const groupEl = document.createElement("wuik-nav-group");
    navGroups.push({ id: group.id, el: groupEl });
    for (const id of group.sections) {
      const item = document.createElement("wuik-nav-item");
      item.setAttribute("value", id);
      item.setAttribute("shortcut", String(sectionNumber(id)));
      item.append(createSectionIcon(id), document.createTextNode(""));
      navItems.set(id, item);
      groupEl.appendChild(item);
    }
    nav.appendChild(groupEl);
  }
  const foldButton = button("fold-sidebar", "ghost");
  foldButton.classList.add("shell__fold");
  sidebar.append(nav, foldButton);
  const backdrop = element("div", "shell__backdrop");
  backdrop.hidden = true;

  // -- Workspace -----------------------------------------------------------
  const main = element("main", "shell__main");
  main.id = "main";
  const narrowNotice = element("p", "shell__notice");
  main.appendChild(narrowNotice);
  const panels = new Map<SectionId, HTMLElement>();
  const headers = new Map<SectionId, HTMLElement & { focusHeading(): void }>();
  const content = {} as Record<SectionId, HTMLElement>;
  for (const id of SECTION_IDS) {
    const panel = element("section", "shell__section");
    panel.dataset.section = id;
    const header = document.createElement(
      "wuik-section-header",
    ) as HTMLElement & {
      focusHeading(): void;
    };
    header.setAttribute("level", "1");
    // The explanation sits behind the "?" next to the title, not on a second
    // line under it: the line goes to the work.
    const hint = document.createElement("wuik-help-hint");
    hint.setAttribute("slot", "help");
    hint.dataset.help = id;
    header.appendChild(hint);
    // A kit panel: the one wrapper every section's content shares.
    const body = document.createElement("wuik-panel");
    body.className = "shell__content";
    panel.append(header, body);
    panel.hidden = true;
    main.appendChild(panel);
    panels.set(id, panel);
    headers.set(id, header);
    content[id] = body;
  }

  // -- Status bar and live regions ----------------------------------------
  const statusBar = element("footer", "shell__status");
  const saveStatus = element("span", "shell__save-status");
  const localeStatus = element("span", "shell__locale");
  statusBar.append(saveStatus, localeStatus);
  const liveRegion = element("div", "shell__live visually-hidden");
  liveRegion.setAttribute("role", "status");
  const alertRegion = element("div", "shell__live visually-hidden");
  alertRegion.setAttribute("role", "alert");

  const body = element("div", "shell__body");
  body.append(sidebar, main);
  const banner = element("div", "shell__banner");
  root.append(
    skipLink,
    toolbarHost,
    banner,
    body,
    statusBar,
    backdrop,
    liveRegion,
    alertRegion,
  );

  // -- State ---------------------------------------------------------------
  let current: SectionId = SECTION_IDS[0];
  let collapsed = readFoldPreference();
  let drawerOpen = false;
  let modified = false;
  let characterName = "";
  let exportState: ExportState = { phase: "idle" };
  let lastCounts: (id: SectionId) => SectionCounts | null = () => null;

  function isNarrow(): boolean {
    return narrowQuery?.matches ?? false;
  }

  function setInert(el: HTMLElement, inert: boolean): void {
    el.toggleAttribute("inert", inert);
  }

  function applyLayout(): void {
    const narrow = isNarrow();
    root.classList.toggle("is-narrow", narrow);
    if (!narrow && drawerOpen) closeDrawer({ restoreFocus: false });
    nav.toggleAttribute("collapsed", !narrow && collapsed);
    sidebar.classList.toggle("is-collapsed", !narrow && collapsed);
    setInert(sidebar, narrow && !drawerOpen);
    foldButton.hidden = narrow;
    setAria(foldButton, "aria-expanded", String(!collapsed));
  }

  function renderBadges(): void {
    for (const [id, item] of navItems) {
      const counts = lastCounts(id);
      const label = counts === null ? "" : badgeLabel(counts);
      if (counts !== null && counts.errors > 0) {
        item.setAttribute("badge-error", String(counts.errors));
      } else {
        item.removeAttribute("badge-error");
      }
      if (counts !== null && counts.warnings > 0) {
        item.setAttribute("badge-warning", String(counts.warnings));
      } else {
        item.removeAttribute("badge-warning");
      }
      if (label === "") item.removeAttribute("badge-label");
      else item.setAttribute("badge-label", label);
    }
  }

  function renderExportState(): void {
    const label = t("toolbar.export", "Save");
    switch (exportState.phase) {
      case "running":
        exportButton.textContent =
          exportState.total > 0
            ? t("export.running", "Saving {{done}}/{{total}}", {
                done: String(exportState.done),
                total: String(exportState.total),
              })
            : label;
        setAria(exportButton, "aria-busy", "true");
        saveStatus.textContent =
          exportState.sheetBytes === undefined
            ? t("export.working", "Saving…")
            : sheetProgressText(exportState.sheetBytes);
        return;
      case "saved":
        exportButton.textContent = label;
        setAria(exportButton, "aria-busy", null);
        saveStatus.textContent = modified
          ? ""
          : t("export.saved", "Saved at {{time}}", {
              time: formatTime(exportState.at),
            });
        return;
      case "error":
        exportButton.textContent = label;
        setAria(exportButton, "aria-busy", null);
        saveStatus.textContent = t(
          "export.failed",
          "Saving failed. See the Save section.",
        );
        return;
      default:
        exportButton.textContent = label;
        setAria(exportButton, "aria-busy", null);
        saveStatus.textContent = "";
    }
  }

  function renderStaticText(): void {
    skipLink.textContent = t("skip", "Skip to content");
    title.textContent = t("app.title", "{{title}} — v{{version}}", {
      title: APP_TITLE,
      version: options.version,
    });
    menuButton.textContent = t("toolbar.menu", "Menu");
    setAria(menuButton, "aria-label", t("toolbar.menuLabel", "Open sections"));
    const openAnother = t("toolbar.openAnother", "Open another character…");
    if (compactQuery?.matches) {
      openAnotherButton.textContent = t("toolbar.openAnotherShort", "Open");
      setAria(openAnotherButton, "aria-label", openAnother);
    } else {
      openAnotherButton.textContent = openAnother;
      setAria(openAnotherButton, "aria-label", null);
    }
    undoButton.textContent = t("app.undo", "Undo");
    setAria(
      undoButton,
      "aria-label",
      t("app.undoAriaLabel", "Undo last change"),
    );
    redoButton.textContent = t("app.redo", "Redo");
    setAria(
      redoButton,
      "aria-label",
      t("app.redoAriaLabel", "Redo last undone change"),
    );
    helpButton.textContent = t("toolbar.help", "Help");
    setAria(
      helpButton,
      "aria-label",
      t("toolbar.helpLabel", "Help and keyboard shortcuts"),
    );
    localeSwitcher.setAttribute("label", t("app.languageLabel", "Language"));
    modifiedIndicator.textContent = modified
      ? t("app.unsavedChanges", "Unsaved changes")
      : t("app.noUnsavedChanges", "No unsaved changes");
    modifiedIndicator.title = modifiedIndicator.textContent;
    modifiedIndicator.dataset.state = modified ? "unsaved" : "saved";
    loadedName.textContent = characterName;
    loadedName.title = characterName;
    loadedName.hidden = characterName === "";
    nav.setAttribute("label", t("nav.label", "Sections"));
    for (const { id, el } of navGroups)
      el.setAttribute("label", groupLabel(id));
    for (const [id, item] of navItems) {
      const text = item.lastChild;
      if (text) text.textContent = sectionTitle(id);
    }
    for (const id of SECTION_IDS) {
      const header = headers.get(id);
      header?.setAttribute("heading", sectionTitle(id));
      header?.removeAttribute("description");
      const hint = header?.querySelector("wuik-help-hint");
      if (hint) {
        hint.setAttribute("label", sectionHelpLabel(id));
        hint.textContent = [sectionDescription(id), sectionHelp(id)]
          .filter((text) => text !== undefined && text !== "")
          .join(" ");
      }
    }
    const foldLabel = collapsed
      ? t("nav.expand", "Expand sidebar")
      : t("nav.collapse", "Collapse sidebar");
    // In the 56 px rail only a glyph fits; the label stays the accessible name.
    foldButton.textContent = collapsed ? "»" : foldLabel;
    setAria(foldButton, "aria-label", collapsed ? foldLabel : null);
    narrowNotice.textContent = t(
      "narrow.notice",
      "This window is narrow for editing; widen it to at least 1024 px.",
    );
    const language = getI18n()?.resolvedLanguage ?? getI18n()?.language ?? "en";
    localeStatus.textContent = language.toUpperCase();
    localeStatus.setAttribute(
      "aria-label",
      t("status.language", "Language: {{language}}", { language }),
    );
    document.title = documentTitle();
    renderExportState();
  }

  function documentTitle(): string {
    return `${sectionTitle(current)} — ${t("home.title", APP_TITLE)}`;
  }

  // -- Behaviour -----------------------------------------------------------
  function goTo(id: SectionId, goOptions: { focus?: boolean } = {}): void {
    current = id;
    for (const [sectionId, panel] of panels) panel.hidden = sectionId !== id;
    nav.current = id;
    document.title = documentTitle();
    if (drawerOpen) closeDrawer({ restoreFocus: false });
    options.onShow?.(id);
    if (goOptions.focus) headers.get(id)?.focusHeading();
  }

  function openDrawer(): void {
    if (!isNarrow() || drawerOpen) return;
    drawerOpen = true;
    sidebar.classList.add("is-open");
    backdrop.hidden = false;
    for (const el of [toolbarHost, main, statusBar]) setInert(el, true);
    setInert(sidebar, false);
    setAria(menuButton, "aria-expanded", "true");
    const first = navItems.get(current) ?? navItems.values().next().value;
    first?.focus();
  }

  function closeDrawer(closeOptions: { restoreFocus?: boolean } = {}): void {
    if (!drawerOpen) return;
    drawerOpen = false;
    sidebar.classList.remove("is-open");
    backdrop.hidden = true;
    for (const el of [toolbarHost, main, statusBar]) setInert(el, false);
    setInert(sidebar, isNarrow());
    setAria(menuButton, "aria-expanded", "false");
    if (closeOptions.restoreFocus) {
      menuButton.focus();
    }
  }

  nav.addEventListener("wuik-navigate", (event) => {
    const value = (event as CustomEvent<{ value: string }>).detail.value;
    if (!SECTION_IDS.includes(value as SectionId)) return;
    event.preventDefault();
    options.onNavigate?.(value as SectionId);
    goTo(value as SectionId, { focus: true });
  });

  menuButton.addEventListener("click", () =>
    drawerOpen ? closeDrawer({ restoreFocus: true }) : openDrawer(),
  );
  backdrop.addEventListener("click", () => closeDrawer({ restoreFocus: true }));
  const onDrawerKeydown = (event: KeyboardEvent): void => {
    if (drawerOpen && event.key === "Escape") {
      event.preventDefault();
      closeDrawer({ restoreFocus: true });
    }
  };
  document.addEventListener("keydown", onDrawerKeydown);

  foldButton.addEventListener("click", () => {
    collapsed = !collapsed;
    writeFoldPreference(collapsed);
    applyLayout();
    renderStaticText();
  });

  undoButton.addEventListener("click", options.onUndo);
  redoButton.addEventListener("click", options.onRedo);
  exportButton.addEventListener("click", options.onExport);
  helpButton.addEventListener("click", options.onHelp);
  openAnotherButton.addEventListener("click", options.onOpenAnother);

  narrowQuery?.addEventListener("change", applyLayout);
  compactQuery?.addEventListener("change", renderStaticText);
  const stopLocale = onLocaleChange(() => {
    renderStaticText();
    renderBadges();
  });

  renderStaticText();
  applyLayout();
  goTo(current);
  setUndoRedoEnabled(false, false);

  function setUndoRedoEnabled(canUndo: boolean, canRedo: boolean): void {
    undoButton.toggleAttribute("disabled", !canUndo);
    redoButton.toggleAttribute("disabled", !canRedo);
  }

  const sayTimers = new WeakMap<HTMLElement, number>();
  function say(region: HTMLElement, message: string): void {
    // Cleared first so an identical message is announced again; one timer per
    // region so two quick messages never interleave.
    window.clearTimeout(sayTimers.get(region));
    region.textContent = "";
    sayTimers.set(
      region,
      window.setTimeout(() => {
        region.textContent = message;
      }, 50),
    );
  }

  return {
    element: root,
    content,
    banner,
    undoButton,
    redoButton,
    exportButton,
    get current() {
      return current;
    },
    get drawerOpen() {
      return drawerOpen;
    },
    goTo,
    setBadges(countsFor) {
      lastCounts = countsFor;
      renderBadges();
    },
    setUndoRedoEnabled,
    setModified(next) {
      modified = next;
      renderStaticText();
    },
    setCharacterName(name) {
      characterName = name;
      renderStaticText();
    },
    setExportState(next) {
      exportState = next;
      renderExportState();
    },
    announce: (message) => say(liveRegion, message),
    alert: (message) => say(alertRegion, message),
    openDrawer,
    closeDrawer,
    destroy() {
      stopLocale();
      themeToggle.destroy();
      document.removeEventListener("keydown", onDrawerKeydown);
      narrowQuery?.removeEventListener("change", applyLayout);
      compactQuery?.removeEventListener("change", renderStaticText);
      root.remove();
    },
  };
}
