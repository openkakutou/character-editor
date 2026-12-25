import "@openkakutou/web-ui-kit/tokens.css";
import "@openkakutou/web-ui-kit";
import { version as webUiKitVersion } from "@openkakutou/web-ui-kit";
import "./style.css";
import "./shell/shell.css";
import "./fighter/fighter.css";
import "./problems/problems.css";
import {
  type AnimationEditorOptions,
  renderAnimationEditor,
} from "./animations/animation-editor.ts";
import { emptyAnimationsReplaced } from "./animations/animation-logic.ts";
import {
  type CommandEditorHandle,
  renderCommandEditor,
} from "./commands/command-editor.ts";
import {
  addSoundEdit,
  addSpriteEdit,
  applyDocumentChange,
  getCharacterDocument,
  replaceUnreadableFile,
  seedCommandFile,
  setCharacterDocument,
  setCommandFile,
  updateCharacterFields,
} from "./document/character-document.ts";
import { renderCharacteristicsEditor } from "./editors/characteristics-editor.ts";
import {
  type StateEditorOptions,
  renderStateEditor,
} from "./editors/state-editor.ts";
import { knownAttacks } from "./fighter/attack.ts";
import { type FighterView, createFighterView } from "./fighter/fighter-view.ts";
import { getAppHistory, isDirty } from "./history/app-history.ts";
import type { HistoryMeta } from "./history/app-history.ts";
import { installUnsavedChangesGuard } from "./history/unsaved-changes-guard.ts";
import { getI18n, initAppI18n, onLocaleChange, t } from "./i18n/i18n.ts";
import { tCount } from "./i18n/plural.ts";
import type {
  CharacterFileInputOptions,
  LoadedFileBytes,
  UnreadableFile,
} from "./input/character-file-input.ts";
import { parseGlbInfo } from "./model3d/glb-info.ts";
import type { PaletteEditorHandle } from "./palettes/palette-editor.ts";
import {
  defaultTriggerDownload,
  renderPaletteEditor,
} from "./palettes/palette-editor.ts";
import {
  type DependencyCards,
  createDependencyCards,
} from "./problems/dependency-cards.ts";
import { createEngineRetry } from "./problems/engine-retry.ts";
import type { ProblemSink } from "./problems/inline-error.ts";
import {
  ACTION_SOURCE,
  type ActionProblem,
  ENGINE_SOURCE,
  LOAD_SOURCE,
  actionIssues,
  engineIssues,
  loadIssues,
} from "./problems/problem-issues.ts";
import { type Problem, detailOf, problemSentence } from "./problems/problem.ts";
import {
  type BannerState,
  createProblemsBanner,
} from "./problems/problems-banner.ts";
import {
  SECTION_BY_KIND,
  checkReplacement,
  pickReplacementFile,
} from "./problems/replace-file.ts";
import { createExportController } from "./save/export-controller.ts";
import { readStateText, readStateTitles } from "./save/state-text.ts";
import { checkBlockBody } from "./scripts/script-check.ts";
import { createAppShell } from "./shell/app-shell.ts";
import { createEmptyAnimationDialog } from "./shell/empty-animation-dialog.ts";
import { createExportConfirmDialog } from "./shell/export-confirm-dialog.ts";
import { createHelpDialog } from "./shell/help-dialog.ts";
import { createHomeView } from "./shell/home-view.ts";
import { createLeaveDialog } from "./shell/leave-dialog.ts";
import { renderOutputSection } from "./shell/output-section.ts";
import { createScriptLeftOutDialog } from "./shell/script-left-out-dialog.ts";
import type { SectionId } from "./shell/sections.ts";
import { installShellShortcuts } from "./shell/shell-shortcuts.ts";
import { startTheme } from "./shell/theme-switch.ts";
import { installGlobalShortcutListener } from "./shortcuts/global-shortcut-listener.ts";
import {
  type SoundBrowserEditing,
  renderSoundBrowser,
} from "./sounds/sound-browser.ts";
import { prepareSoundEdit } from "./sounds/sound-editing.ts";
import { type SoundEdit, countSoundReferences } from "./sounds/sound-edits.ts";
import { renderSpriteBrowser } from "./sprites/sprite-browser.ts";
import { validateCharacterDocument } from "./validation/character-validation.ts";
import type { ValidationIssue } from "./validation/character-validation.ts";
import { getValidationStore } from "./validation/validation-store.ts";
import { appVersion } from "./version.ts";
import { warmUpEngine } from "./wasm/bridge.ts";
import type { SndBridgeOptions } from "./wasm/snd-bridge.ts";
import type { CharacterData, CommandFile } from "./wasm/types.ts";
import {
  MIN_SUPPORTED_WEB_UI_KIT_VERSION,
  isWebUiKitVersionSupported,
} from "./web-ui-kit-version.ts";
import type { CreateCharacterOptions } from "./wizard/new-character-wizard.ts";

// The app's own brand name -- a proper noun, deliberately never translated
// (see .vibe/decisions/015-i18n-integration-approach.md).
const APP_TITLE = "Character Editor";

const DOCUMENT_SOURCE = "document";
const ANNOUNCE_DEBOUNCE_MS = 600;
const ACTION_ANNOUNCEMENT_GRACE_MS = 1500;

/**
 * `renderApp` is only ever really invoked once per page (from `mount()`),
 * but tests call it repeatedly on the same or a fresh root -- torn down at
 * the top of every call, before a fresh one is made, so subscriptions from a
 * previous call never accumulate or fire against content no longer on the
 * page. Mirrors `lifebar-editor`'s own equivalent
 * (`.vibe/decisions/015-i18n-integration-approach.md`).
 */
let teardownPreviousRender: (() => void) | undefined;

/** Applies the resolved locale to `<html lang>` so assistive technology picks the right pronunciation. */
function applyDocumentLang(): void {
  const instance = getI18n();
  const resolved = instance?.resolvedLanguage ?? instance?.language;
  if (resolved) {
    document.documentElement.lang = resolved;
  }
}

/**
 * Re-invoked (replacing its own previous content) on a locale change, so
 * its text stays live even in this degraded state -- the browser-detected/
 * persisted locale still applies via `t()`, but no `<wuik-locale-switcher>`
 * is available to switch it manually here since `web-ui-kit`'s own custom
 * elements may not be usable in this exact failure mode.
 */
function renderVersionError(root: HTMLElement, installedVersion: string): void {
  root.replaceChildren();

  const container = document.createElement("div");
  container.className = "web-ui-kit-version-error";
  container.setAttribute("role", "alert");
  container.setAttribute("aria-live", "assertive");

  const heading = document.createElement("h1");
  heading.textContent = t(
    "errors.versionMismatchHeading",
    "This app can't start",
  );

  const message = document.createElement("p");
  message.textContent = t(
    "errors.versionMismatchBody",
    "{{title}} requires @openkakutou/web-ui-kit v{{minVersion}} or newer, but found v{{installedVersion}}. Update the web-ui-kit dependency and reload.",
    {
      title: APP_TITLE,
      minVersion: MIN_SUPPORTED_WEB_UI_KIT_VERSION,
      installedVersion,
    },
  );

  container.append(heading, message);
  root.appendChild(container);
}

export interface RenderAppOptions {
  /**
   * Forwarded to the file input's, export's, command editor's, and
   * new-character wizard's own WASM bridge calls; injectable for testing.
   * One shared shape (rather than a separate option per screen) since every
   * one of them ultimately calls into the same `character` WASM module.
   */
  bridgeOptions?: CharacterFileInputOptions & CreateCharacterOptions;
  /** Forwarded to the `snd` WASM module the sound edits and the `.snd` export go through; injectable for testing. */
  sndBridgeOptions?: SndBridgeOptions;
  /** Triggers a browser download of an exported file; injectable for testing. */
  triggerDownload?: (bytes: Uint8Array, fileName: string) => void;
}

/** Whether a modal dialog is open, anywhere in the page. */
function isModalDialogOpen(): boolean {
  return document.querySelector("wuik-dialog[open]") !== null;
}

/**
 * Builds the app: the home screen (folder drop zone, New character) shown
 * until a character is open, then the shell -- toolbar, sectioned sidebar and
 * one editor section at a time -- see `.ux/flows/001-application-shell.md`.
 * The parsed character and every supplied file's raw bytes are stored in the
 * in-memory `CharacterDocument` (src/document/character-document.ts); every
 * section stays mounted so selection, zoom and unsaved drafts survive
 * navigation. If the installed `web-ui-kit` version is too old to expose what
 * this relies on, renders a clear, screen-reader-announced error instead --
 * see .vibe/decisions/001-web-ui-kit-adoption-scope.md.
 */
export function renderApp(
  root: HTMLElement,
  version: string,
  installedWebUiKitVersion: string,
  options: RenderAppOptions = {},
): void {
  teardownPreviousRender?.();
  teardownPreviousRender = undefined;
  root.replaceChildren();
  applyDocumentLang();

  if (!isWebUiKitVersionSupported(installedWebUiKitVersion)) {
    renderVersionError(root, installedWebUiKitVersion);
    const stop = onLocaleChange(() => {
      applyDocumentLang();
      renderVersionError(root, installedWebUiKitVersion);
    });
    teardownPreviousRender = stop;
    return;
  }

  const validation = getValidationStore();
  validation.reset();
  const cleanups: Array<() => void> = [];

  const exportController = createExportController({
    getDocument: getCharacterDocument,
    validation,
    triggerDownload: options.triggerDownload ?? defaultTriggerDownload,
    exportOptions: {
      bridgeOptions: options.bridgeOptions,
      sndBridgeOptions: options.sndBridgeOptions,
    },
    onSaved: () => refreshChrome(),
    onEngineFailure: (error) => engine.report(error),
  });
  const helpDialog = createHelpDialog();
  const leaveDialog = createLeaveDialog(exportController, () =>
    confirmIncompleteExport(),
  );
  const exportConfirmDialog = createExportConfirmDialog();
  const emptyAnimationDialog = createEmptyAnimationDialog();
  const scriptLeftOutDialog = createScriptLeftOutDialog();
  const engine = createEngineRetry(() => warmUpEngine(options.bridgeOptions));
  // Failed user actions (a refused import…): shown under the control, counted
  // on the section's badge, announced once, gone when dismissed.
  const actionProblems = new Map<string, ActionProblem>();
  const problemSink: ProblemSink = {
    report(section, key, problem) {
      actionProblems.set(`${section}:${key}`, { section, key, problem });
      shell.alert(problemSentence(problem));
      revalidate();
    },
    clear(section, key) {
      if (actionProblems.delete(`${section}:${key}`)) revalidate();
    },
  };

  // The palette editor manages its own local state and its own commands on
  // the shared history (see .vibe/decisions/011 and palette-editor.ts's own
  // PaletteEditorHandle doc comment) -- this only needs its returned
  // handle to ask it to reflect a history change from the outside.
  let paletteEditorHandle: PaletteEditorHandle | null = null;
  let commandEditorHandle: CommandEditorHandle | null = null;
  // Reads the whole character: drawn again when it is shown, not at each change made elsewhere.
  let fighterView: FighterView | null = null;
  // A sprite edit is made in the Sprites section: the Animations section, which
  // checks its frames against the sprites, is drawn again when it is opened.
  let animationsStale = false;
  const pendingDraws = new Map<SectionId, () => void>();

  const shell = createAppShell({
    version,
    onUndo: () => stepHistory("undo"),
    onRedo: () => stepHistory("redo"),
    onExport: requestExport,
    onHelp: () => helpDialog.open(),
    onOpenAnother: () => void openAnotherCharacter(),
    onShow: (id) => {
      const draw = pendingDraws.get(id);
      if (draw !== undefined) {
        pendingDraws.delete(id);
        draw();
      }
      if (id === "animations" && animationsStale) rerenderAnimationEditor();
      if (id === "fighter") fighterView?.update();
    },
    onNavigate: (id) => {
      if (id === "output") void exportController.preview();
    },
  });
  shell.element.hidden = true;

  const home = createHomeView({
    fileInput: {
      onLoaded: handleCharacterLoaded,
      bridgeOptions: options.bridgeOptions,
      isActive: () => shell.element.hidden,
    },
    wizard: {
      onCreated: (character, files) => {
        // It has a name and nothing else: what comes next is its pictures.
        handleCharacterLoaded(character, files, [], "fighter");
      },
      bridgeOptions: options.bridgeOptions,
    },
  });

  root.append(
    home.element,
    shell.element,
    helpDialog.element,
    leaveDialog.element,
    exportConfirmDialog.element,
    emptyAnimationDialog.element,
    scriptLeftOutDialog.element,
  );
  cleanups.push(
    () => home.destroy(),
    () => shell.destroy(),
    () => helpDialog.destroy(),
    () => leaveDialog.destroy(),
    () => exportConfirmDialog.destroy(),
    () => emptyAnimationDialog.destroy(),
    () => scriptLeftOutDialog.destroy(),
  );

  // -- Status, badges and announcements -----------------------------------

  let announceTimer: number | undefined;
  let lastAnnouncedTotals = "";
  // An action announcement ("Undone: …", export done) is the more useful
  // message: the problem totals that follow within this window are skipped.
  let lastActionAnnouncementAt = 0;

  function announceAction(message: string): void {
    lastActionAnnouncementAt = Date.now();
    shell.announce(message);
  }

  function announceValidationTotals(): void {
    const { errors, warnings } = validation.totals();
    const summary = `${errors}/${warnings}`;
    if (summary === lastAnnouncedTotals) return;
    lastAnnouncedTotals = summary;
    window.clearTimeout(announceTimer);
    announceTimer = window.setTimeout(() => {
      if (
        Date.now() - lastActionAnnouncementAt <
        ACTION_ANNOUNCEMENT_GRACE_MS
      ) {
        return;
      }
      if (errors === 0 && warnings === 0) {
        shell.announce(t("validation.allClear", "No problem found."));
        return;
      }
      shell.announce(
        [
          tCount("nav.badge.errors", errors, {
            one: "{{count}} error",
            other: "{{count}} errors",
          }),
          tCount("nav.badge.warnings", warnings, {
            one: "{{count}} warning",
            other: "{{count}} warnings",
          }),
        ].join(", "),
      );
    }, ANNOUNCE_DEBOUNCE_MS);
  }
  cleanups.push(() => window.clearTimeout(announceTimer));

  cleanups.push(
    validation.subscribe(() => {
      shell.setBadges((id) =>
        validation.hasRun ? validation.countsFor(id) : null,
      );
      announceValidationTotals();
    }),
  );

  cleanups.push(
    exportController.subscribe(() => {
      const state = exportController.state;
      shell.setExportState(state);
      if (state.phase === "error") shell.alert(state.message);
      if (state.phase === "saved") {
        announceAction(
          t("export.savedAnnounce", "Export complete. All files downloaded."),
        );
      }
    }),
  );

  /** Re-runs the validation rules and rebuilds the registry's sources from the live state. */
  function revalidate(): void {
    const doc = getCharacterDocument();
    validation.batch(() => {
      validation.setIssues(
        DOCUMENT_SOURCE,
        doc === null ? [] : validateCharacterDocument(doc),
      );
      validation.setIssues(LOAD_SOURCE, loadIssues(doc?.unreadable ?? []));
      validation.setIssues(ENGINE_SOURCE, engineIssues(engine.state.problem));
      validation.setIssues(
        ACTION_SOURCE,
        actionIssues(actionProblems.values()),
      );
    });
  }

  // -- Problems banner -----------------------------------------------------
  // One more view of the registry: it lists what could not be read and what
  // the engine reports, and fixes them without leaving the user's work.

  /** Files whose replacement is being checked, and why the last one failed. */
  const replacing = new Set<UnreadableFile["kind"]>();
  const replaceFailures = new Map<UnreadableFile["kind"], Problem>();

  const banner = createProblemsBanner(shell.banner, {
    onReplace: (file) => void replaceFile(file),
    onRetryEngine: () => void retryEngine(),
  });
  cleanups.push(() => banner.destroy());

  const dependencyCards: DependencyCards = createDependencyCards(
    shell.content,
    {
      onReplace: (file) => void replaceFile(file),
      onRetryEngine: () => void retryEngine(),
    },
  );
  cleanups.push(() => dependencyCards.destroy());

  function bannerState(): BannerState {
    const doc = getCharacterDocument();
    return {
      files: (doc?.unreadable ?? []).map((file) => ({
        file,
        busy: replacing.has(file.kind),
        failure: replaceFailures.get(file.kind),
      })),
      engine:
        engine.state.problem === undefined
          ? undefined
          : { problem: engine.state.problem, busy: engine.state.busy },
    };
  }

  function refreshBanner(): void {
    const state = bannerState();
    banner.setState(state);
    dependencyCards.update(state);
  }

  /** Files unreadable at open, to know when the resource editors must be mounted again. */
  let mountedUnreadableKey = "";
  function unreadableKey(): string {
    return (getCharacterDocument()?.unreadable ?? [])
      .map((file) => file.kind)
      .join(",");
  }

  async function replaceFile(file: UnreadableFile): Promise<void> {
    if (replacing.has(file.kind)) return;
    const picked = await pickReplacementFile(file.kind);
    const doc = getCharacterDocument();
    if (picked === null || doc === null) return;

    replacing.add(file.kind);
    replaceFailures.delete(file.kind);
    refreshBanner();
    let check: Awaited<ReturnType<typeof checkReplacement>>;
    try {
      check = await checkReplacement(
        doc,
        file.kind,
        picked,
        options.bridgeOptions,
      );
    } catch (error) {
      // The engine itself rejected: say so, and never leave the row busy.
      engine.report(error);
      check = {
        ok: false,
        problem: {
          code: "file.unreadable",
          params: { fileName: picked.name },
          detail: detailOf(error),
        },
      };
    }
    replacing.delete(file.kind);
    // Another character was opened while the file was being checked.
    if (getCharacterDocument() !== doc) return;
    if (!check.ok) {
      replaceFailures.set(file.kind, check.problem);
      refreshBanner();
      shell.alert(problemSentence(check.problem));
      return;
    }

    replaceUnreadableFile(file.kind, check.bytes, check.patch, {
      section: SECTION_BY_KIND[file.kind],
      label: t("history.replaceFile", "replacement of {{fileName}}", {
        fileName: picked.name,
      }),
    });
    onHistoryChange();
    const remaining = getCharacterDocument()?.unreadable.length ?? 0;
    announceAction(
      remaining === 0
        ? t("banner.replacedLast", "File replaced, none remaining")
        : tCount("banner.replaced", remaining, {
            one: "File replaced, {{count}} remaining",
            other: "File replaced, {{count}} remaining",
          }),
    );
    if (!banner.focusFirstReplace()) shell.goTo(shell.current, { focus: true });
  }

  async function retryEngine(): Promise<void> {
    const recovered = await engine.retry();
    if (!recovered) return;
    // Previews that failed for lack of the engine ask again.
    const doc = getCharacterDocument();
    if (doc) {
      renderDocumentBackedEditors(doc.character, doc.files);
      mountResourceEditors(doc.character, doc.files);
    }
    // The banner is gone: keep keyboard focus in the user's work.
    shell.goTo(shell.current, { focus: true });
  }

  let engineAnnounced = false;
  cleanups.push(
    engine.subscribe(() => {
      const failed = engine.state.problem !== undefined;
      if (failed && !engineAnnounced) {
        shell.alert(problemSentence(engine.state.problem as Problem));
      }
      engineAnnounced = failed;
      revalidate();
      refreshBanner();
    }),
  );

  /** Brings every piece of chrome that depends on history and document in line. */
  function refreshChrome(): void {
    const history = getAppHistory();
    shell.setUndoRedoEnabled(history.canUndo, history.canRedo);
    shell.setModified(isDirty());
    let characterName = "";
    const loaded = getCharacterDocument();
    if (loaded !== null) characterName = loaded.character.name;
    shell.setCharacterName(characterName);
    revalidate();
    refreshBanner();
  }

  // -- Navigation -----------------------------------------------------------

  function goTo(id: SectionId, focus = true): void {
    shell.goTo(id, { focus });
    if (id === "output") void exportController.preview();
  }

  /** Moves to the element an issue is about, falling back to the section title. */
  function goToIssue(issue: ValidationIssue): void {
    goTo(issue.section, false);
    const container = shell.content[issue.section];
    const matches = issue.target
      ? container.querySelectorAll<HTMLElement>(issue.target.selector)
      : [];
    const target = matches[issue.target?.index ?? 0];
    if (target) {
      target.scrollIntoView?.({ block: "center" });
      const focusable =
        target.matches("input, button, select, textarea, [tabindex]") ||
        target.shadowRoot
          ? target
          : target.querySelector<HTMLElement>(
              "input, button, select, textarea, [tabindex]",
            );
      (focusable ?? target).focus?.();
      if ((focusable ?? target) !== document.activeElement) {
        shell.goTo(issue.section, { focus: true });
      }
    } else {
      shell.goTo(issue.section, { focus: true });
    }
  }

  // -- Export, history, leaving ---------------------------------------------

  function requestExport(): void {
    if (validation.totals().errors > 0) {
      goTo("output");
      announceAction(
        t(
          "export.blockedByErrors",
          "Fix the problems listed here before exporting.",
        ),
      );
      return;
    }
    void confirmIncompleteExport().then((proceed) => {
      if (proceed) void exportController.run({ useLastPreview: true });
    });
  }

  /** Asks first when files could not be read, so nothing is exported as if complete. */
  async function confirmIncompleteExport(): Promise<boolean> {
    const doc = getCharacterDocument();
    const unreadable = doc?.unreadable ?? [];
    if (unreadable.length > 0) {
      const proceed = await exportConfirmDialog.confirm(
        unreadable.map((file) => file.fileName),
      );
      if (!proceed) return false;
    }
    const replaced = emptyAnimationsReplaced(doc?.character.animations ?? []);
    if (replaced.length > 0) {
      const proceed = await emptyAnimationDialog.confirm(replaced);
      if (!proceed) return false;
    }
    // The scripts whose text does not read would be left out: said before, by
    // file, line and cause, so that no one believes them saved.
    await exportController.preview();
    const leftOut = exportController.leftOut;
    if (leftOut.length === 0) return true;
    const saveOthers = await scriptLeftOutDialog.confirm(leftOut);
    if (!saveOthers) goTo("states");
    return saveOthers;
  }

  function stepHistory(direction: "undo" | "redo"): void {
    const history = getAppHistory();
    const meta: HistoryMeta | undefined =
      direction === "undo" ? history.undoMeta : history.redoMeta;
    const done = direction === "undo" ? history.undo() : history.redo();
    if (!done) return;
    onHistoryChange();
    const action = meta?.label ?? "";
    announceAction(
      direction === "undo"
        ? t("undo.announce", "Undone: {{action}}", { action })
        : t("undo.redone", "Redone: {{action}}", { action }),
    );
    if (meta !== undefined && meta.section !== shell.current) {
      goTo(meta.section);
    } else if (shell.current === "output") {
      void exportController.preview();
    }
  }

  async function openAnotherCharacter(): Promise<void> {
    // Leaving mid-export would discard the files still being downloaded.
    if (exportController.state.phase === "running") return;
    if (isDirty() && !(await leaveDialog.confirm())) return;
    goHome();
  }

  function goHome(): void {
    setCharacterDocument(null);
    exportController.reset();
    validation.reset();
    paletteEditorHandle = null;
    fighterView?.destroy();
    fighterView = null;
    replacing.clear();
    replaceFailures.clear();
    actionProblems.clear();
    mountedUnreadableKey = "";
    refreshBanner();
    for (const container of Object.values(shell.content)) {
      container.replaceChildren();
    }
    shell.element.hidden = true;
    shell.setModified(false);
    shell.setUndoRedoEnabled(false, false);
    home.reset();
    home.element.hidden = false;
    home.focusTitle();
  }

  // -- Editors ---------------------------------------------------------------

  function patchHandler(
    section: SectionId,
    key: string,
    fallback: string,
  ): (patch: Partial<CharacterData>) => void {
    return (patch) => {
      updateCharacterFields(patch, { section, label: t(key, fallback) });
      refreshChrome();
    };
  }

  const onIdentityPatch = patchHandler(
    "identity",
    "history.identity",
    "identity change",
  );
  const onStatesPatch = patchHandler(
    "states",
    "history.states",
    "state change",
  );
  /** What the States screen needs: the edit sink, the library's reading of a script's text, and the app's history for Ctrl+Z in a script field. */
  /** Reads a `.cns` state as its file will have it, from the states as they now are; nothing when the character has no `.cns` to read. */
  function stateTextReader(): StateEditorOptions["stateText"] {
    return async (index) => {
      const doc = getCharacterDocument();
      if (doc === null || !doc.files.cns) return null;
      return readStateText(
        doc.files.cns,
        doc.character.stateDefs,
        index,
        options.bridgeOptions,
      );
    };
  }

  function stateEditorOptions(): StateEditorOptions {
    return {
      onChange: onStatesPatch,
      checkScriptBody: (body) => checkBlockBody(body, options.bridgeOptions),
      stateText: stateTextReader(),
      stateTitles: async () => {
        const doc = getCharacterDocument();
        if (doc === null || !doc.files.cns) return new Map();
        const titles = await readStateTitles(
          doc.files.cns,
          options.bridgeOptions,
        );
        // An attack its file says nothing about is called by its command, read
        // meanwhile when the character has just been opened.
        const now = getCharacterDocument() ?? doc;
        const { stateDefs } = now.character;
        for (const attack of knownAttacks(stateDefs, now.commandFile)) {
          const [command] = attack.commands;
          if (command === undefined || titles.has(attack.state.number))
            continue;
          titles.set(attack.state.number, command.name);
        }
        return titles;
      },
      onUndo: () => stepHistory("undo"),
      onRedo: () => stepHistory("redo"),
    };
  }
  const onAnimationsPatch = patchHandler(
    "animations",
    "history.animations",
    "animation change",
  );

  // Re-renders the animation editor against the document's latest character
  // (so a prior animation-editor commit isn't clobbered by a stale
  // `character` closure) and spriteEdits overlay -- called on load and
  // again on every sprite browser edit and every history change, so a
  // frame's "sprite exists" check (and its live Clsn preview) stays
  // current. animation-editor.ts itself persists expand/Clsn-panel-open
  // state across this repeated call (keyed off the container staying the
  // same element), so this doesn't collapse the user's place the way a
  // naive full re-render would.
  function animationModel(
    files: LoadedFileBytes,
  ): Pick<AnimationEditorOptions, "model" | "modelIssue" | "modelSource"> {
    if (files.modelIssue) return { modelIssue: files.modelIssue };
    if (!files.model) return {};
    const parsed = parseGlbInfo(files.model);
    if (!parsed.ok) return { modelIssue: parsed.error };
    return {
      model: { clips: parsed.info.clips.map((clip) => clip.name) },
      modelSource: { bytes: files.model, info: parsed.info },
    };
  }

  function rerenderAnimationEditor(): void {
    animationsStale = false;
    const doc = getCharacterDocument();
    if (!doc) return;
    const model = animationModel(doc.files);
    renderAnimationEditor(
      shell.content.animations,
      doc.character,
      doc.files.sff,
      doc.spriteEdits,
      {
        ...model,
        paletteBytes: doc.files.defaultPalette?.bytes ?? null,
        onChange: onAnimationsPatch,
        onEngineFailure: (error) => engine.report(error),
        onGoToSprites: () => goTo("sprites"),
      },
    );
  }

  // Re-renders just the characteristics editor and the state editor from
  // the document's current character -- the two document-backed screens
  // with no locale-sensitive session state a re-render would lose (unlike
  // the sprite browser's pending edit overlay or the animation editor's
  // expand/Clsn state, each retranslating themselves internally instead).
  // See .vibe/decisions/015-i18n-integration-approach.md.
  function retranslateSimpleEditors(): void {
    const doc = getCharacterDocument();
    if (!doc) return;
    renderCharacteristicsEditor(shell.content.identity, doc.character, {
      onChange: onIdentityPatch,
    });
    renderStates();
  }

  function renderStates(): void {
    const doc = getCharacterDocument();
    if (doc === null) return;
    renderStateEditor(
      shell.content.states,
      doc.character,
      stateEditorOptions(),
    );
  }

  /**
   * Draws a section's editor now when it is on screen, else when it is next
   * shown: an Undo or a locale change redraws one section, not all of them (the
   * state and animation lists of a large character are thousands of elements).
   */
  function drawWhenShown(
    id: SectionId,
    draw: () => void,
    deferOthers: boolean,
  ): void {
    if (!deferOthers || shell.current === id) {
      pendingDraws.delete(id);
      draw();
      return;
    }
    pendingDraws.set(id, draw);
  }

  function renderDocumentBackedEditors(
    character: CharacterData,
    files: LoadedFileBytes,
    deferOthers = false,
  ): void {
    drawWhenShown(
      "identity",
      () =>
        renderCharacteristicsEditor(shell.content.identity, character, {
          onChange: onIdentityPatch,
        }),
      deferOthers,
    );
    drawWhenShown(
      "sprites",
      () =>
        renderSpriteBrowser(
          shell.content.sprites,
          character,
          files.sff,
          getCharacterDocument()?.spriteEdits ?? [],
          {
            paletteBytes: files.defaultPalette?.bytes ?? null,
            problems: problemSink,
            onEngineFailure: (error) => engine.report(error),
            onSpriteEdit: (edit) => {
              addSpriteEdit(edit);
              refreshChrome();
              animationsStale = true;
            },
          },
        ),
      deferOthers,
    );
    drawWhenShown("states", renderStates, deferOthers);
    drawWhenShown("animations", rerenderAnimationEditor, deferOthers);
    if (shell.current === "fighter") fighterView?.update();
    // Sound edits are undoable, so the browser follows Undo/Redo like the
    // sprite browser: the open groups and the selected sound survive the
    // re-render (they live per root), only playback stops.
    drawWhenShown(
      "sounds",
      () =>
        renderSoundBrowser(shell.content.sounds, character, files, {
          editing: soundEditing(files),
          problems: problemSink,
        }),
      deferOthers,
    );
  }

  /**
   * What the sound browser needs to edit sounds, or `undefined` for a
   * character with no `.snd` to edit. Everything is read from the document
   * store at call time, so a states edit made since the last render is
   * reflected in the controller counts.
   */
  function soundEditing(
    files: LoadedFileBytes,
  ): SoundBrowserEditing | undefined {
    if (!files.snd) return undefined;
    // Which edit log each prepared edit was checked against: committing it on
    // top of another log (an Undo, another edit, in the meantime) would record
    // a step that no longer replays on the file.
    const preparedAgainst = new WeakMap<SoundEdit, readonly SoundEdit[]>();
    return {
      edits: () => getCharacterDocument()?.soundEdits ?? [],
      prepare: async (request) => {
        const doc = getCharacterDocument();
        if (!doc?.files.snd) {
          return {
            ok: false as const,
            error: "no character with a sound file is loaded",
          };
        }
        const pending = doc.soundEdits;
        const result = await prepareSoundEdit(
          doc.files.snd,
          pending,
          request,
          options.sndBridgeOptions,
        );
        if (result.ok) preparedAgainst.set(result.edit, pending);
        return result;
      },
      commit: (edit) => {
        const doc = getCharacterDocument();
        if (!doc || doc.soundEdits !== preparedAgainst.get(edit)) return false;
        addSoundEdit(edit);
        refreshChrome();
        return true;
      },
      references: (group, sample) => {
        const doc = getCharacterDocument();
        const states = [
          ...(doc?.character.stateDefs ?? []),
          ...(doc?.commandFile.states ?? []),
        ];
        return countSoundReferences(states, group, sample);
      },
    };
  }

  /**
   * Mounts the command editor at the initial character load, parsing the
   * `.cmd` bytes and seeding the document with the result (a one-time,
   * load-time normalization, never an undo entry). After an Undo or a Redo
   * that changed the commands, it is mounted again with `resume`: the
   * commands the document holds are shown as they are, with no parsing and no
   * seed, so the screen and the document agree and the next edit builds on
   * the restored commands.
   */
  function mountCommandEditor(
    character: CharacterData,
    files: LoadedFileBytes,
    resume?: CommandFile,
  ): void {
    commandEditorHandle = renderCommandEditor(
      shell.content.commands,
      character,
      files.cmd ?? null,
      {
        resume,
        stateNumbers: () =>
          (getCharacterDocument()?.character.stateDefs ?? []).map(
            (state) => state.number,
          ),
        onChange: (commandFile, isInitialLoad) => {
          if (isInitialLoad) {
            // The one-time mount seed is not a user edit -- never recorded as
            // an undo/redo entry.
            seedCommandFile(commandFile);
            // The states drawn before the commands were read lack their names.
            drawWhenShown("states", renderStates, true);
            revalidate();
            return;
          }
          setCommandFile(commandFile);
          refreshChrome();
        },
        bridgeOptions: options.bridgeOptions,
      },
    );
  }

  /**
   * Refreshes every document-backed editor screen from the restored
   * character after an Undo/Redo click -- undo/redo mutate the document store
   * directly without going through any editor's DOM at all. The palette
   * editor refreshes itself through its handle, the command editor is mounted
   * again when the commands changed (see `mountCommandEditor`), and the Export
   * section recomputes on its own.
   */
  function onHistoryChange(): void {
    const doc = getCharacterDocument();
    if (doc) renderDocumentBackedEditors(doc.character, doc.files, true);
    if (doc && unreadableKey() !== mountedUnreadableKey) {
      // A file was replaced or put back: the editors built from it start over.
      mountResourceEditors(doc.character, doc.files);
    } else {
      paletteEditorHandle?.refresh();
      if (doc && doc.commandFile !== commandEditorHandle?.currentFile()) {
        mountCommandEditor(doc.character, doc.files, doc.commandFile);
      }
    }
    refreshChrome();
  }

  function mountFighterView(): void {
    fighterView?.destroy();
    fighterView = createFighterView(shell.content.fighter, {
      getDocument: getCharacterDocument,
      onChange: (change, label) => {
        applyDocumentChange(change, { section: "fighter", label });
        onHistoryChange();
      },
      announce: announceAction,
      openAnimation: (number) =>
        openRow(
          "animations",
          `.animation-editor__animation-toggle[data-animation="${number}"]`,
        ),
      openState: (number) =>
        openRow(
          "states",
          `.state-editor__statedef-toggle[data-statedef="${number}"]`,
        ),
      problems: problemSink,
      onEngineFailure: (error) => engine.report(error),
      bridgeOptions: options.bridgeOptions,
    });
  }

  /** Shows a section with one row of its list open. */
  function openRow(section: SectionId, selector: string): void {
    goTo(section, false);
    const row = shell.content[section].querySelector<HTMLElement>(selector);
    if (row === null) return;
    if (!row.hasAttribute("expanded")) row.click();
    row.scrollIntoView?.({ block: "nearest" });
    row.focus();
  }

  /** The resource editors that read their file once, at mount: sounds, palettes, commands. */
  function mountResourceEditors(
    character: CharacterData,
    files: LoadedFileBytes,
  ): void {
    mountedUnreadableKey = unreadableKey();
    mountCommandEditor(character, files);
    paletteEditorHandle = renderPaletteEditor(
      shell.content.palettes,
      character,
      files.sff,
      {
        onHistoryPush: refreshChrome,
        problems: problemSink,
        onEngineFailure: (error) => engine.report(error),
      },
    );
  }

  // Shared by both ways to arrive at a loaded character -- the file input
  // (an import) and the new-character wizard (created from scratch) -- so
  // a wizard-created character is wired up identically to an imported one.
  function handleCharacterLoaded(
    character: CharacterData,
    files: LoadedFileBytes,
    unreadable: readonly UnreadableFile[] = [],
    firstSection: SectionId = "identity",
  ): void {
    setCharacterDocument({ character, files, unreadable: [...unreadable] });
    exportController.reset();
    validation.reset();
    replacing.clear();
    replaceFailures.clear();
    actionProblems.clear();
    renderDocumentBackedEditors(character, files);
    mountResourceEditors(character, files);
    mountFighterView();
    refreshChrome();
    home.element.hidden = true;
    shell.element.hidden = false;
    goTo(firstSection);
    if (unreadable.length > 0) {
      // The banner does not take focus: the user starts on the Identity title.
      announceAction(
        tCount("banner.partial", unreadable.length, {
          one: "Opened, 1 file could not be read",
          other: "Opened, {{count}} files could not be read",
        }),
      );
    }
  }

  cleanups.push(
    renderOutputSection(shell.content.output, {
      validation,
      controller: exportController,
      onGoToIssue: goToIssue,
    }),
  );

  // Live locale switching (backlog item 012): the shell, home, dialogs and
  // output section retranslate themselves; this re-invokes the
  // characteristics/state editors' own existing render calls (no
  // locale-sensitive state of their own to lose) plus the animation editor's
  // own `rerenderAnimationEditor`, and recomputes the problem messages. Every
  // other screen with session-important state (the sprite browser, the
  // palette/command editors, the sound browser) retranslates itself.
  cleanups.push(
    onLocaleChange(() => {
      applyDocumentLang();
      retranslateSimpleEditors();
      rerenderAnimationEditor();
      fighterView?.update();
      if (getCharacterDocument()) refreshChrome();
    }),
  );

  cleanups.push(() => fighterView?.destroy());
  teardownPreviousRender = () => {
    for (const cleanup of cleanups) cleanup();
    shellShortcutsRemoval?.();
    shellShortcutsRemoval = undefined;
  };

  // Alt+1…9 and `?`: re-installed with every render so they always act on
  // the current shell (tests render more than once per page).
  shellShortcutsRemoval?.();
  shellShortcutsRemoval = installShellShortcuts({
    isShellVisible: () => !shell.element.hidden,
    isModalOpen: () => isModalDialogOpen() || shell.drawerOpen,
    goTo: (id) => goTo(id),
    openHelp: () => helpDialog.open(),
  });
}

let shellShortcutsRemoval: (() => void) | undefined;

/**
 * `initAppI18n` is awaited here, before the very first `renderApp` call --
 * never inside `renderApp` itself, which stays synchronous so tests can
 * keep calling it directly with deterministic English defaults (see
 * .vibe/decisions/015-i18n-integration-approach.md). This is also why the
 * real app never flashes English before a persisted locale resolves: the
 * first paint already has the right language.
 */
async function mount(): Promise<void> {
  startTheme();
  await initAppI18n();
  const app = document.querySelector<HTMLDivElement>("#app");
  if (app) {
    renderApp(app, appVersion, webUiKitVersion);
  }

  // Registered once here (bootstrap), not inside `renderApp` -- that
  // function runs on every re-render in tests, which would otherwise stack
  // up a fresh `beforeunload` listener on `window` each time. See
  // .vibe/decisions/012.
  installUnsavedChangesGuard();

  // Same "install once at bootstrap" reasoning as the guard above --
  // otherwise every `renderApp` call in tests would stack up another
  // `keydown` listener on `window`. See .vibe/decisions/014.
  installGlobalShortcutListener();
}

if (document.readyState === "complete") {
  void mount();
} else {
  window.addEventListener("load", () => void mount(), { once: true });
}
