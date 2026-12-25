import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addSpriteEdit,
  getCharacterDocument,
  resetCharacterDocumentForTests,
} from "./document/character-document.ts";
import { getAppHistory, isDirty } from "./history/app-history.ts";
import { getI18n, initAppI18n } from "./i18n/i18n.ts";
import { readFileAsBytes } from "./input/character-file-input.ts";
import { renderApp } from "./main.ts";
import { resetWasmBridgeForTests } from "./wasm/bridge.ts";
import type { WasmBridgeOptions } from "./wasm/bridge.ts";
import { MIN_SUPPORTED_WEB_UI_KIT_VERSION } from "./web-ui-kit-version.ts";

const publicWasmDir = path.resolve(import.meta.dirname, "..", "public", "wasm");
const blankSffPath = path.resolve(
  import.meta.dirname,
  "wasm",
  "testdata",
  "v1-basic.sff",
);
const bridgeOptions: WasmBridgeOptions & {
  fetchBlankSffBytes: () => Promise<Uint8Array>;
} = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(publicWasmDir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(publicWasmDir, "character.wasm"))),
  fetchBlankSffBytes: async () => new Uint8Array(readFileSync(blankSffPath)),
};

const testdataDir = path.resolve(import.meta.dirname, "wasm", "testdata");
function fixtureBytes(name: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(testdataDir, name)));
}

function textBytes(text: string): Uint8Array {
  return new Uint8Array(new TextEncoder().encode(text));
}

function fileFromBytes(name: string, bytes: Uint8Array): File {
  return new File([bytes as BufferSource], name);
}

/** Simulates typing into a `<wuik-text-input>` (backlog item 013) -- it reports every keystroke live via `wuik-input`, never a native "input" event. See .vibe/decisions/019. */
function typeIntoTextInput(el: Element, value: string): void {
  el.dispatchEvent(new CustomEvent("wuik-input", { detail: { value } }));
}

/** Simulates leaving a `<wuik-text-input>` (edited or not) -- `focusout` is the one event that still crosses its shadow boundary, unlike the native, uncomposed `blur` this app used to listen to directly. See .vibe/decisions/019. */
function leaveTextInput(el: Element): void {
  el.dispatchEvent(new Event("focusout", { bubbles: true, composed: true }));
}

function defText(name: string, extra = ""): string {
  return `[Info]\nname = ${name}\n\n[Files]\nsprite = ryu.sff\nanim = ryu.air\ncns = ryu.cns\n${extra}`;
}

function requiredFiles(): File[] {
  return [
    fileFromBytes("ryu.def", textBytes(defText("Main Wiring Test Character"))),
    fileFromBytes("ryu.air", fixtureBytes("sample.air")),
    fileFromBytes("ryu.sff", fixtureBytes("v1-basic.sff")),
    fileFromBytes("ryu.cns", fixtureBytes("sample.cns")),
  ];
}

/** Same as `requiredFiles`, but the `.def` also references a `.cmd` file. */
function requiredFilesWithCmdReference(): File[] {
  return [
    fileFromBytes(
      "ryu.def",
      textBytes(defText("Main Wiring Test Character", "cmd = ryu.cmd\n")),
    ),
    ...requiredFiles().slice(1),
    fileFromBytes("ryu.cmd", fixtureBytes("sample.cmd")),
  ];
}

/**
 * Simulates dropping a folder: builds a `DataTransfer`-like object whose
 * `items` yield one flat `FileSystemFileEntry`-like per file — matching
 * `character-file-input-view.ts`'s real drag-and-drop gathering contract
 * (`folder-entries.ts`'s `filesFromDataTransferItems`), not the old
 * per-file `dataTransfer.files` shape item 014 replaced.
 */
function dispatchDrop(dropZone: Element, files: File[]): void {
  const dataTransfer = {
    items: files.map((file) => ({
      webkitGetAsEntry: () => ({
        isFile: true,
        isDirectory: false,
        fullPath: `/${file.name}`,
        file: (success: (file: File) => void) => success(file),
      }),
    })),
  } as unknown as DataTransfer;
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
  // A real drop lands on the kit zone's inner element, inside its shadow root.
  (
    dropZone.shadowRoot?.querySelector('[role="button"]') ?? dropZone
  ).dispatchEvent(event);
}

/** A drop is handled at the window, so the app must be in the document. */
function newRoot(): HTMLElement {
  const root = document.createElement("div");
  document.body.appendChild(root);
  return root;
}

function section(root: HTMLElement, id: string): HTMLElement {
  const el = root.querySelector<HTMLElement>(`[data-section="${id}"]`);
  if (!el) throw new Error(`section ${id} not found`);
  return el;
}

function visibleSections(root: HTMLElement): string[] {
  return [...root.querySelectorAll<HTMLElement>("[data-section]")]
    .filter((el) => !el.hidden)
    .map((el) => el.dataset.section ?? "");
}

function navigateTo(root: HTMLElement, id: string): void {
  root.querySelector("wuik-sidebar-nav")?.dispatchEvent(
    new CustomEvent("wuik-navigate", {
      detail: { value: id },
      bubbles: true,
      cancelable: true,
    }),
  );
}

async function loadCharacter(
  root: HTMLElement,
  files: File[] = requiredFiles(),
): Promise<void> {
  const dropZone = root.querySelector(".file-input__dropzone");
  if (!dropZone) throw new Error("dropzone not found");
  dispatchDrop(dropZone, files);
  await vi.waitFor(
    () => {
      expect(getCharacterDocument()).not.toBeNull();
      expect(root.querySelector<HTMLElement>(".shell")?.hidden).toBe(false);
    },
    { timeout: 10_000 },
  );
}

describe("renderApp", () => {
  beforeEach(() => {
    document.documentElement.removeAttribute("data-theme");
    resetWasmBridgeForTests();
    resetCharacterDocumentForTests();
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("starts on the home screen, with no shell, and a toolbar showing the title and version once the shell is built", () => {
    const root = newRoot();

    renderApp(root, "0.1.0", "0.17.0");

    expect(root.querySelector<HTMLElement>(".home")?.hidden).toBe(false);
    expect(root.querySelector<HTMLElement>(".shell")?.hidden).toBe(true);
    expect(root.querySelector(".home h1")?.textContent).toBe(
      "Character Editor",
    );
    expect(root.querySelector(".shell__toolbar")?.textContent).toContain(
      "Character Editor — v0.1.0",
    );
  });

  it("offers the language and theme controls on the home screen, and nothing else in its chrome", () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0");

    const chrome = root.querySelector(".home__chrome");
    expect(chrome?.querySelector("wuik-locale-switcher")).not.toBeNull();
    expect(
      chrome?.querySelector('[data-action="theme-toggle"]'),
    ).not.toBeNull();
    expect(chrome?.querySelectorAll("wuik-button")).toHaveLength(0);
  });

  it("toggles the page theme from the kit's dark default to light, then back, when the theme button is activated", () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0");

    const host = root.querySelector<HTMLElement>(
      '.shell [data-action="theme-toggle"]',
    );
    const toggle = host?.shadowRoot?.querySelector<HTMLElement>("wuik-button");
    if (!toggle) throw new Error("theme toggle not found");
    expect(toggle.textContent).toBe("Switch to light mode");

    toggle.click();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(toggle.textContent).toBe("Switch to dark mode");

    toggle.click();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(toggle.textContent).toBe("Switch to light mode");
  });

  describe("the .zss scripts of a character", () => {
    function filesWithScript(): File[] {
      return [
        fileFromBytes(
          "ryu.def",
          textBytes(defText("Script Character", "st = ryu.zss\n")),
        ),
        ...requiredFiles().slice(1),
        fileFromBytes(
          "ryu.zss",
          textBytes("[Statedef 200; type: S;]\nchangeState{value: 11}\n"),
        ),
      ];
    }

    /** The kit's code field, which holds a `value` and says each change with `wuik-input`. */
    type CodeFieldElement = HTMLElement & { value: string };
    function typeIntoField(field: CodeFieldElement, value: string): void {
      field.dispatchEvent(
        new CustomEvent("wuik-input", { detail: { value }, bubbles: true }),
      );
    }

    async function openScript(): Promise<{
      root: HTMLElement;
      area: CodeFieldElement;
    }> {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadCharacter(root, filesWithScript());
      navigateTo(root, "states");
      root.querySelector<HTMLElement>(".state-editor__script-toggle")?.click();
      const area = root.querySelector<CodeFieldElement>(
        ".script-block wuik-code-field",
      );
      if (!area) throw new Error("no script field");
      return { root, area };
    }

    it("lists a block of the script the .def declares, with its text in a code field", async () => {
      const { root, area } = await openScript();
      expect(
        root.querySelector(".state-editor__script-toggle")?.firstChild
          ?.textContent,
      ).toBe("State 200 (type: S, physics: ?)");
      expect(area.value).toBe("changeState{value: 11}\n");
    });

    it("asks before saving when a script would be left out, naming the file, the line and why, and saves the others only if told to", async () => {
      const downloads: string[] = [];
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", {
        bridgeOptions,
        triggerDownload: (_bytes, name) => downloads.push(name),
      });
      await loadCharacter(root, filesWithScript());
      navigateTo(root, "states");
      root.querySelector<HTMLElement>(".state-editor__script-toggle")?.click();
      const area = root.querySelector<CodeFieldElement>(
        ".script-block wuik-code-field",
      );
      if (!area) throw new Error("no script field");
      typeIntoField(area, "changeState{value: 12}\n[oops\n");
      area.dispatchEvent(new Event("focusout", { bubbles: true }));
      const dialog = root.querySelector<HTMLElement>(".script-left-out-dialog");
      const save = root.querySelector<HTMLElement>(
        '[data-action="download-all"]',
      );

      save?.click();
      await vi.waitFor(() => expect(dialog?.hasAttribute("open")).toBe(true), {
        timeout: 10_000,
      });
      expect(
        [...(dialog?.querySelectorAll("li") ?? [])].map((li) => li.textContent),
      ).toEqual([
        'ryu.zss: State 200 (type: S, physics: ?), line 2: unterminated block header "[oops"',
      ]);
      expect(downloads).toEqual([]);

      dialog
        ?.querySelector<HTMLElement>('[data-action="script-left-out-cancel"]')
        ?.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(downloads).toEqual([]);
      expect(visibleSections(root)).toEqual(["states"]);

      save?.click();
      await vi.waitFor(() => expect(dialog?.hasAttribute("open")).toBe(true), {
        timeout: 10_000,
      });
      dialog
        ?.querySelector<HTMLElement>('[data-action="script-left-out-proceed"]')
        ?.click();
      await vi.waitFor(() => expect(downloads.length).toBe(3), {
        timeout: 10_000,
      });
      expect(downloads).toEqual(["ryu.def", "ryu.air", "ryu.cns"]);
    });

    it("keeps an edit on the document, shares the app's undo and redo with the field, and writes the changed block when saved", async () => {
      const downloads: [Uint8Array, string][] = [];
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", {
        bridgeOptions,
        triggerDownload: (bytes, name) => downloads.push([bytes, name]),
      });
      await loadCharacter(root, filesWithScript());
      navigateTo(root, "states");
      root.querySelector<HTMLElement>(".state-editor__script-toggle")?.click();
      const area = root.querySelector<CodeFieldElement>(
        ".script-block wuik-code-field",
      );
      if (!area) throw new Error("no script field");

      typeIntoField(area, "changeState{value: 12}\n");
      area.dispatchEvent(new Event("focusout", { bubbles: true }));
      expect(
        getCharacterDocument()?.character.scripts?.[0].script.blocks[0].body,
      ).toBe("changeState{value: 12}\n");
      expect(isDirty()).toBe(true);

      // Ctrl+Z in the field is the app's Undo: the screen is built again from the document.
      area.dispatchEvent(new Event("wuik-undo", { cancelable: true }));
      expect(
        getCharacterDocument()?.character.scripts?.[0].script.blocks[0].body,
      ).toBe("changeState{value: 11}\n");
      expect(isDirty()).toBe(false);
      const rebuilt = root.querySelector<CodeFieldElement>(
        ".script-block wuik-code-field",
      );
      expect(rebuilt?.value).toBe("changeState{value: 11}\n");

      rebuilt?.dispatchEvent(new Event("wuik-redo", { cancelable: true }));
      expect(
        getCharacterDocument()?.character.scripts?.[0].script.blocks[0].body,
      ).toBe("changeState{value: 12}\n");

      root.querySelector<HTMLElement>('[data-action="download-all"]')?.click();
      await vi.waitFor(
        () => expect(downloads.map((d) => d[1])).toContain("ryu.zss"),
        { timeout: 10_000 },
      );
      const zss = downloads.find((d) => d[1] === "ryu.zss");
      expect(new TextDecoder().decode(zss?.[0])).toBe(
        "[Statedef 200; type: S;]\nchangeState{value: 12}\n",
      );
    });
  });

  it("replaces previous content instead of appending on repeated renders", () => {
    const root = newRoot();

    renderApp(root, "0.1.0", "0.17.0");
    renderApp(root, "0.2.0", "0.17.0");

    expect(root.querySelectorAll(".shell")).toHaveLength(1);
    expect(root.querySelectorAll(".home")).toHaveLength(1);
    expect(root.querySelector(".shell__toolbar")?.textContent).toContain(
      "Character Editor — v0.2.0",
    );
  });

  it("shows a clear, announced error instead of an unstyled shell when web-ui-kit is too old", () => {
    const root = newRoot();

    renderApp(root, "0.1.0", "0.3.0");

    expect(root.querySelector(".shell")).toBeNull();
    const alert = root.querySelector('.web-ui-kit-version-error[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.getAttribute("aria-live")).toBe("assertive");
    expect(alert?.textContent).toContain(MIN_SUPPORTED_WEB_UI_KIT_VERSION);
    expect(alert?.textContent).toContain("0.3.0");
  });

  it("replaces a previously rendered error state once a supported version is given", () => {
    const root = newRoot();

    renderApp(root, "0.1.0", "0.3.0");
    renderApp(root, "0.1.0", "0.17.0");

    expect(
      root.querySelector('.web-ui-kit-version-error[role="alert"]'),
    ).toBeNull();
    expect(root.querySelector(".shell")).not.toBeNull();
  });

  it("mounts the character file input into the home screen", () => {
    const root = newRoot();

    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    const dropZone = root.querySelector(".file-input__dropzone");
    expect(dropZone).not.toBeNull();
  });

  describe("new-character wizard (backlog item 010)", () => {
    it("mounts a New Character trigger alongside the file input", () => {
      const root = newRoot();

      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

      expect(root.querySelector('[data-action="open-wizard"]')).not.toBeNull();
      expect(root.querySelector('[data-action="open-folder"]')).not.toBeNull();
    });

    it("creates a valid blank character through the wizard and wires it up exactly like an import", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

      root.querySelector<HTMLElement>('[data-action="open-wizard"]')?.click();
      const nameField = root.querySelector<HTMLElement>(
        '[data-field="wizard-name"]',
      );
      if (!nameField) throw new Error("wizard name field not found");
      typeIntoTextInput(nameField, "Wizard Fighter");

      root
        .querySelector<HTMLElement>('[data-action="create-character"]')
        ?.click();

      await vi.waitFor(() => {
        expect(root.querySelector(".characteristics-editor")).not.toBeNull();
      });
      expect(getCharacterDocument()?.character.name).toBe("Wizard Fighter");
      expect(
        root
          .querySelector<HTMLElement>('[data-field="name"]')
          ?.getAttribute("value"),
      ).toBe("Wizard Fighter");
      // The dialog closes once the character is created.
      expect(
        root
          .querySelector(".new-character-wizard__dialog")
          ?.hasAttribute("open"),
      ).toBe(false);
      // It has a name and nothing else: its pictures come next.
      expect(
        root.querySelector<HTMLElement>(
          '.shell__section[data-section="fighter"]',
        )?.hidden,
      ).toBe(false);
    });

    it("creates a basic-template character with real content in the state and animation editors", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

      root.querySelector<HTMLElement>('[data-action="open-wizard"]')?.click();
      root
        .querySelector(".new-character-wizard__template")
        ?.dispatchEvent(
          new CustomEvent("wuik-change", { detail: { value: "basic" } }),
        );
      const nameField = root.querySelector<HTMLElement>(
        '[data-field="wizard-name"]',
      );
      if (!nameField) throw new Error("wizard name field not found");
      typeIntoTextInput(nameField, "Templated Fighter");

      root
        .querySelector<HTMLElement>('[data-action="create-character"]')
        ?.click();

      await vi.waitFor(() => {
        expect(getCharacterDocument()?.character.name).toBe(
          "Templated Fighter",
        );
      });
      expect(getCharacterDocument()?.character.animations).toHaveLength(1);
      expect(getCharacterDocument()?.character.stateDefs).toEqual([]);
    });
  });

  it("stores the loaded character and raw file bytes in the in-memory document once the 4 required files load successfully", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    const dropZone = root.querySelector(".file-input__dropzone");
    if (!dropZone) throw new Error("dropzone not found");
    dispatchDrop(dropZone, requiredFiles());

    await vi.waitFor(() => {
      expect(getCharacterDocument()).not.toBeNull();
    });

    const doc = getCharacterDocument();
    expect(doc?.character.name).toBe("Main Wiring Test Character");
    expect(doc?.files.def).toBeInstanceOf(Uint8Array);
  });

  it("mounts the characteristics editor once a character loads successfully", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    expect(root.querySelector(".characteristics-editor")).toBeNull();

    const dropZone = root.querySelector(".file-input__dropzone");
    if (!dropZone) throw new Error("dropzone not found");
    dispatchDrop(dropZone, requiredFiles());

    await vi.waitFor(() => {
      expect(root.querySelector(".characteristics-editor")).not.toBeNull();
    });
    const nameInput = root.querySelector<HTMLElement>('[data-field="name"]');
    expect(nameInput?.getAttribute("value")).toBe("Main Wiring Test Character");
  });

  it("reflects a characteristics-editor edit in the in-memory document immediately", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    const dropZone = root.querySelector(".file-input__dropzone");
    if (!dropZone) throw new Error("dropzone not found");
    dispatchDrop(dropZone, requiredFiles());
    await vi.waitFor(() => {
      expect(root.querySelector(".characteristics-editor")).not.toBeNull();
    });

    const nameInput = root.querySelector<HTMLElement>('[data-field="name"]');
    if (!nameInput) throw new Error("name field not found");
    typeIntoTextInput(nameInput, "Renamed");

    expect(getCharacterDocument()?.character.name).toBe("Renamed");
  });

  describe("undo/redo (backlog item 010)", () => {
    async function loadAndRename(root: HTMLElement): Promise<HTMLElement> {
      const dropZone = root.querySelector(".file-input__dropzone");
      if (!dropZone) throw new Error("dropzone not found");
      dispatchDrop(dropZone, requiredFiles());
      await vi.waitFor(() => {
        expect(root.querySelector(".characteristics-editor")).not.toBeNull();
      });
      const nameInput = root.querySelector<HTMLElement>('[data-field="name"]');
      if (!nameInput) throw new Error("name field not found");
      return nameInput;
    }

    function requireButton(root: HTMLElement, action: string): HTMLElement {
      const button = root.querySelector<HTMLElement>(
        `[data-action="${action}"]`,
      );
      if (!button) throw new Error(`${action} button not found`);
      return button;
    }

    it("renders Undo and Redo buttons in the toolbar, disabled while there is nothing to undo/redo", () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

      expect(requireButton(root, "undo").hasAttribute("disabled")).toBe(true);
      expect(requireButton(root, "redo").hasAttribute("disabled")).toBe(true);
    });

    it("enables Undo after an edit, reverts the edit and enables Redo when Undo is clicked", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

      const nameInput = await loadAndRename(root);
      typeIntoTextInput(nameInput, "Renamed");

      expect(requireButton(root, "undo").hasAttribute("disabled")).toBe(false);

      requireButton(root, "undo").dispatchEvent(
        new Event("click", { bubbles: true }),
      );

      expect(getCharacterDocument()?.character.name).toBe(
        "Main Wiring Test Character",
      );
      expect(requireButton(root, "redo").hasAttribute("disabled")).toBe(false);
      const nameInputAfterUndo = root.querySelector<HTMLElement>(
        '[data-field="name"]',
      );
      if (!nameInputAfterUndo) throw new Error("name field not found");
      expect(nameInputAfterUndo.getAttribute("value")).toBe(
        "Main Wiring Test Character",
      );
    });

    it("re-applies the edit when Redo is clicked after an Undo", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

      const nameInput = await loadAndRename(root);
      typeIntoTextInput(nameInput, "Renamed");
      requireButton(root, "undo").dispatchEvent(
        new Event("click", { bubbles: true }),
      );
      expect(getCharacterDocument()?.character.name).toBe(
        "Main Wiring Test Character",
      );

      requireButton(root, "redo").dispatchEvent(
        new Event("click", { bubbles: true }),
      );

      expect(getCharacterDocument()?.character.name).toBe("Renamed");
    });

    it("undoes edits across two different editors in the correct order, without the command editor's own mount re-seeding corrupting the redo stack", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

      const nameInput = await loadAndRename(root);
      typeIntoTextInput(nameInput, "Renamed");

      const addStateDefButton = requireButton(root, "add-statedef");
      const statedefCountBefore = root.querySelectorAll(
        ".state-editor__statedef-toggle",
      ).length;
      addStateDefButton.click();
      expect(
        root.querySelectorAll(".state-editor__statedef-toggle"),
      ).toHaveLength(statedefCountBefore + 1);

      // Undo the state-editor edit: only the statedef count reverts, the
      // characteristics-editor rename is untouched.
      requireButton(root, "undo").dispatchEvent(
        new Event("click", { bubbles: true }),
      );
      expect(
        root.querySelectorAll(".state-editor__statedef-toggle"),
      ).toHaveLength(statedefCountBefore);
      expect(getCharacterDocument()?.character.name).toBe("Renamed");
      expect(requireButton(root, "redo").hasAttribute("disabled")).toBe(false);

      // Undo the characteristics-editor rename too.
      requireButton(root, "undo").dispatchEvent(
        new Event("click", { bubbles: true }),
      );
      expect(getCharacterDocument()?.character.name).toBe(
        "Main Wiring Test Character",
      );
      expect(requireButton(root, "undo").hasAttribute("disabled")).toBe(true);

      // Redo both back in order.
      requireButton(root, "redo").dispatchEvent(
        new Event("click", { bubbles: true }),
      );
      expect(getCharacterDocument()?.character.name).toBe("Renamed");
      requireButton(root, "redo").dispatchEvent(
        new Event("click", { bubbles: true }),
      );
      expect(
        root.querySelectorAll(".state-editor__statedef-toggle"),
      ).toHaveLength(statedefCountBefore + 1);
      expect(requireButton(root, "redo").hasAttribute("disabled")).toBe(true);
    });

    it("clicking Undo or Redo when there is nothing to undo/redo is a safe no-op", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadAndRename(root);

      expect(() =>
        requireButton(root, "undo").dispatchEvent(
          new Event("click", { bubbles: true }),
        ),
      ).not.toThrow();
      expect(() =>
        requireButton(root, "redo").dispatchEvent(
          new Event("click", { bubbles: true }),
        ),
      ).not.toThrow();
      expect(getCharacterDocument()?.character.name).toBe(
        "Main Wiring Test Character",
      );
    });

    it("shows an unsaved-changes indicator once an edit is made, and none beforehand", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      expect(isDirty()).toBe(false);
      expect(root.querySelector(".app-unsaved-indicator")?.textContent).toBe(
        "No unsaved changes",
      );

      const nameInput = await loadAndRename(root);
      expect(root.querySelector(".app-unsaved-indicator")?.textContent).toBe(
        "No unsaved changes",
      );
      typeIntoTextInput(nameInput, "Renamed");

      expect(isDirty()).toBe(true);
      expect(root.querySelector(".app-unsaved-indicator")?.textContent).toBe(
        "Unsaved changes",
      );
    });

    it("names the loaded character in the toolbar, in full as a tooltip, and follows a rename", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      const nameInput = await loadAndRename(root);
      const loaded = root.querySelector<HTMLElement>(".app-character");
      expect(loaded?.textContent).toBe("Main Wiring Test Character");
      expect(loaded?.title).toBe("Main Wiring Test Character");

      typeIntoTextInput(nameInput, "Renamed");

      expect(root.querySelector(".app-character")?.textContent).toBe("Renamed");
    });

    it("offers Save as the one primary action and marks Open another character as opening a dialog", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadAndRename(root);
      const save = root.querySelector('[data-action="download-all"]');
      expect(save?.textContent).toBe("Save");
      expect(save?.getAttribute("variant")).toBe("primary");
      expect(
        root.querySelectorAll('.shell__toolbar wuik-button[variant="primary"]'),
      ).toHaveLength(1);
      expect(
        root.querySelector('[data-action="open-another"]')?.textContent,
      ).toBe("Open another character…");
    });

    it("keeps the shared history usable directly, not just through the toolbar buttons", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      const nameInput = await loadAndRename(root);
      typeIntoTextInput(nameInput, "Renamed");

      expect(getAppHistory().canUndo).toBe(true);
    });
  });

  it("mounts the sprite browser once a character loads successfully", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    expect(root.querySelector(".sprite-browser")).toBeNull();

    const dropZone = root.querySelector(".file-input__dropzone");
    if (!dropZone) throw new Error("dropzone not found");
    dispatchDrop(dropZone, requiredFiles());

    await vi.waitFor(() => {
      expect(root.querySelector(".sprite-browser")).not.toBeNull();
    });
  });

  it("reflects a sprite browser edit in the in-memory document's spriteEdits", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    const dropZone = root.querySelector(".file-input__dropzone");
    if (!dropZone) throw new Error("dropzone not found");
    dispatchDrop(dropZone, requiredFiles());
    await vi.waitFor(() => {
      expect(root.querySelector(".sprite-browser")).not.toBeNull();
    });

    root
      .querySelector<HTMLButtonElement>(".sprite-browser__group-toggle")
      ?.click();
    root
      .querySelectorAll<HTMLButtonElement>(".sprite-browser__sprite")[0]
      ?.click();
    root.querySelector<HTMLButtonElement>(".sprite-browser__delete")?.click();
    root
      .querySelector<HTMLButtonElement>(".sprite-browser__delete-confirm")
      ?.click();

    expect(getCharacterDocument()?.spriteEdits).toEqual([
      { kind: "delete", group: 0, image: 0 },
    ]);
  });

  it("mounts the palette editor once a character loads successfully", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    expect(root.querySelector(".palette-editor")).toBeNull();

    const dropZone = root.querySelector(".file-input__dropzone");
    if (!dropZone) throw new Error("dropzone not found");
    dispatchDrop(dropZone, requiredFiles());

    await vi.waitFor(() => {
      expect(root.querySelector(".palette-editor")).not.toBeNull();
    });
  });

  it("undoes a palette-editor edit through the shared toolbar Undo button, not just the palette editor's own history", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    const dropZone = root.querySelector(".file-input__dropzone");
    if (!dropZone) throw new Error("dropzone not found");
    dispatchDrop(dropZone, requiredFiles());
    await vi.waitFor(() => {
      expect(root.querySelector(".palette-editor")).not.toBeNull();
    });

    const newBlank = root.querySelector<HTMLElement>(
      ".palette-editor__new-blank",
    );
    if (!newBlank) throw new Error("new-blank button not found");
    newBlank.click();

    const undoButton = root.querySelector<HTMLElement>('[data-action="undo"]');
    if (!undoButton) throw new Error("undo button not found");
    expect(undoButton.hasAttribute("disabled")).toBe(false);

    undoButton.dispatchEvent(new Event("click", { bubbles: true }));

    expect(root.querySelectorAll(".palette-editor__swatch").length).toBe(0);
  });

  it("mounts the state editor once a character loads successfully", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    expect(root.querySelector(".state-editor")).toBeNull();

    const dropZone = root.querySelector(".file-input__dropzone");
    if (!dropZone) throw new Error("dropzone not found");
    dispatchDrop(dropZone, requiredFiles());

    await vi.waitFor(() => {
      expect(root.querySelector(".state-editor")).not.toBeNull();
    });
  });

  it("mounts the animation editor once a character loads successfully", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    expect(root.querySelector(".animation-editor")).toBeNull();

    const dropZone = root.querySelector(".file-input__dropzone");
    if (!dropZone) throw new Error("dropzone not found");
    dispatchDrop(dropZone, requiredFiles());

    await vi.waitFor(() => {
      expect(root.querySelector(".animation-editor")).not.toBeNull();
    });
  });

  it("keeps the animation editor's sprite-existence check current after a sprite browser edit", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    const dropZone = root.querySelector(".file-input__dropzone");
    if (!dropZone) throw new Error("dropzone not found");
    dispatchDrop(dropZone, requiredFiles());
    await vi.waitFor(() => {
      expect(root.querySelector(".animation-editor")).not.toBeNull();
    });

    // Animation 200 of the fixture has a frame on sprite (0, 0), which exists
    // in the fixture `.sff` -- no warning yet.
    navigateTo(root, "animations");
    root
      .querySelector<HTMLElement>(
        '.animation-editor__animation-toggle[data-animation="200"]',
      )
      ?.click();
    expect(
      root.querySelector<HTMLElement>(".animation-editor__sprite-warning")
        ?.hidden,
    ).toBe(true);

    // Deleting that exact sprite via the sprite browser (same flow the
    // "reflects a sprite browser edit" test above exercises) should make
    // the animation editor's warning for it appear, proving the two stay
    // in sync through the shared spriteEdits overlay rather than each
    // reading a stale snapshot.
    root
      .querySelector<HTMLButtonElement>(".sprite-browser__group-toggle")
      ?.click();
    root
      .querySelectorAll<HTMLButtonElement>(".sprite-browser__sprite")[0]
      ?.click();
    root.querySelector<HTMLButtonElement>(".sprite-browser__delete")?.click();
    root
      .querySelector<HTMLButtonElement>(".sprite-browser__delete-confirm")
      ?.click();
    // The Animations section is drawn again with the sprites as they now are
    // when it is shown, not at every sprite edit.
    navigateTo(root, "animations");

    const warning = root.querySelector<HTMLElement>(
      ".animation-editor__sprite-warning",
    );
    expect(warning?.hidden).toBe(false);
    expect(warning?.textContent).toContain("0, 0");
  });

  it("mounts the command editor once a character loads successfully", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    expect(root.querySelector(".command-editor")).toBeNull();

    const dropZone = root.querySelector(".file-input__dropzone");
    if (!dropZone) throw new Error("dropzone not found");
    dispatchDrop(dropZone, requiredFiles());

    await vi.waitFor(() => {
      expect(root.querySelector(".command-editor")).not.toBeNull();
    });
  });

  it("loads an existing .cmd file's commands into the shared document", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    const dropZone = root.querySelector(".file-input__dropzone");
    if (!dropZone) throw new Error("dropzone not found");
    dispatchDrop(dropZone, requiredFilesWithCmdReference());

    await vi.waitFor(() => {
      expect(root.querySelectorAll(".command-editor__row")).toHaveLength(2);
    });
    expect(getCharacterDocument()?.commandFile.commands).toEqual([
      { name: "a", input: "a", time: 1, bufferTime: 0 },
      { name: "QCF_a", input: "~D, DF, F, a", time: 0, bufferTime: 0 },
    ]);
  });

  it("reflects a command editor edit in the shared document immediately", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });

    const dropZone = root.querySelector(".file-input__dropzone");
    if (!dropZone) throw new Error("dropzone not found");
    dispatchDrop(dropZone, requiredFiles());
    await vi.waitFor(() => {
      expect(root.querySelector(".command-editor")).not.toBeNull();
    });

    root
      .querySelector<HTMLButtonElement>('[data-action="add-command"]')
      ?.click();
    const row = root.querySelector<HTMLElement>(".command-editor__row");
    if (!row) throw new Error("command row not found");
    const nameInput = row.querySelector<HTMLElement>(
      'wuik-text-input[data-field="name"]',
    );
    if (!nameInput) throw new Error("name input not found");
    typeIntoTextInput(nameInput, "NewCommand");
    leaveTextInput(nameInput);
    const inputInput = row.querySelector<HTMLElement>(
      'wuik-text-input[data-field="input"]',
    );
    if (!inputInput) throw new Error("input field not found");
    typeIntoTextInput(inputInput, "a");
    leaveTextInput(inputInput);

    expect(getCharacterDocument()?.commandFile.commands).toEqual([
      { name: "NewCommand", input: "a", time: 0, bufferTime: 0 },
    ]);
  });

  it("lists the def/air/cns files unchanged in the Export section once a character loads", async () => {
    const root = newRoot();
    renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
    await loadCharacter(root);

    navigateTo(root, "output");

    await vi.waitFor(() => {
      expect(root.querySelectorAll(".output-section__file")).toHaveLength(3);
    });
    const names = [...root.querySelectorAll(".output-section__file span")].map(
      (el) => el.textContent,
    );
    expect(names).toEqual([
      "ryu.def (unchanged)",
      "ryu.air (unchanged)",
      "ryu.cns (unchanged)",
    ]);
  });

  describe("localization (backlog item 012)", () => {
    afterEach(() => {
      window.localStorage.clear();
    });

    it("renders a language switcher in the toolbar", () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0");

      const switcher = root.querySelector("wuik-locale-switcher");
      expect(switcher).not.toBeNull();
      expect(switcher?.getAttribute("label")).toBe("Language");
    });

    it("retranslates the toolbar's title, indicator and buttons in place when the locale changes, without resetting the loaded character", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      const dropZone = root.querySelector(".file-input__dropzone");
      if (!dropZone) throw new Error("dropzone not found");
      dispatchDrop(dropZone, requiredFiles());
      await vi.waitFor(() => {
        expect(root.querySelector(".characteristics-editor")).not.toBeNull();
      });

      await initAppI18n();
      await getI18n()?.changeLanguage("fr");

      expect(
        root.querySelector("wuik-locale-switcher")?.getAttribute("label"),
      ).toBe("Langue");
      expect(root.querySelector(".shell__toolbar")?.textContent).toContain(
        "Character Editor — v0.1.0",
      );
      expect(
        root.querySelector<HTMLElement>('.shell [data-action="undo"]')
          ?.textContent,
      ).toBe("Annuler");
      expect(
        root.querySelector<HTMLElement>('.shell [data-action="redo"]')
          ?.textContent,
      ).toBe("Rétablir");
      // The already-loaded character survives the locale switch untouched.
      expect(getCharacterDocument()?.character.name).toBe(
        "Main Wiring Test Character",
      );
      expect(
        root
          .querySelector<HTMLElement>('[data-field="name"]')
          ?.getAttribute("value"),
      ).toBe("Main Wiring Test Character");

      await getI18n()?.changeLanguage("en");
    });

    it("sets the document's lang attribute to the resolved locale", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0");

      await initAppI18n();
      await getI18n()?.changeLanguage("fr");
      expect(document.documentElement.lang).toBe("fr");

      await getI18n()?.changeLanguage("en");
      expect(document.documentElement.lang).toBe("en");
    });
  });

  describe("application shell (UX flow 001)", () => {
    function pressKey(init: KeyboardEventInit): KeyboardEvent {
      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        composed: true,
        ...init,
      });
      window.dispatchEvent(event);
      return event;
    }

    function navItem(root: HTMLElement, id: string): HTMLElement {
      const item = root.querySelector<HTMLElement>(
        `wuik-nav-item[value="${id}"]`,
      );
      if (!item) throw new Error(`nav item ${id} not found`);
      return item;
    }

    it("opens on Identity once a character loads, hiding the home screen and showing only that section", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadCharacter(root);

      expect(root.querySelector<HTMLElement>(".home")?.hidden).toBe(true);
      expect(visibleSections(root)).toEqual(["identity"]);
      expect(
        root.querySelector("wuik-sidebar-nav")?.getAttribute("label"),
      ).toBe("Sections");
      expect(document.title).toBe("Identity — Character Editor");
    });

    it("wraps every section's content in one kit panel (flow 003, F12)", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadCharacter(root);

      const contents = [
        ...root.querySelectorAll<HTMLElement>(".shell__content"),
      ];
      expect(contents).toHaveLength(9);
      for (const content of contents) {
        expect(content.localName).toBe("wuik-panel");
      }
    });

    it("keeps the toolbar Export as the only primary button in the sections (flow 003, F12)", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadCharacter(root);

      expect(
        root.querySelectorAll(
          '.shell__content wuik-button:not([variant]), .shell__content wuik-button[variant="primary"]',
        ),
      ).toHaveLength(0);
      expect(
        root
          .querySelector('.shell__toolbar [data-action="download-all"]')
          ?.getAttribute("variant"),
      ).toBe("primary");
    });

    it("shows one section at a time when navigating, and keeps the other sections mounted with their state", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadCharacter(root);
      const nameInput = root.querySelector<HTMLElement>('[data-field="name"]');
      if (!nameInput) throw new Error("name field not found");

      navigateTo(root, "commands");

      expect(visibleSections(root)).toEqual(["commands"]);
      expect(document.title).toBe("Commands — Character Editor");
      expect(section(root, "identity").contains(nameInput)).toBe(true);
      expect(root.querySelector('[data-field="name"]')).toBe(nameInput);
    });

    it("goes to a section with Alt+digit read from the key code, and ignores it with a dialog open", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadCharacter(root);

      pressKey({ altKey: true, code: "Digit6", key: "-" });
      expect(visibleSections(root)).toEqual(["states"]);

      const dialog = document.createElement("wuik-dialog");
      dialog.setAttribute("open", "");
      document.body.appendChild(dialog);
      pressKey({ altKey: true, code: "Digit2" });
      expect(visibleSections(root)).toEqual(["states"]);
    });

    it("brings the other sections in line with a change made in the Fighter section, and with its Undo", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadCharacter(root);
      const sheet = getCharacterDocument()?.character.sprites ?? [];
      const held = sheet.reduce((sum, g) => sum + g.sprites.length, 0);
      const heading = () =>
        section(root, "sprites").querySelector(".editor-title")?.textContent;
      addSpriteEdit({
        kind: "add",
        group: 9900,
        image: 0,
        pixels: new Uint8Array(4).fill(255),
        width: 1,
        height: 1,
      });
      addSpriteEdit({
        kind: "add",
        group: 9900,
        image: 1,
        pixels: new Uint8Array(4).fill(255),
        width: 1,
        height: 1,
      });

      navigateTo(root, "fighter");
      const next = section(root, "fighter").querySelector(
        '[data-focus="waiting:0"]',
      );
      next?.dispatchEvent(
        new CustomEvent("wuik-change", { detail: { value: "run" } }),
      );
      navigateTo(root, "animations");
      expect(
        section(root, "animations").querySelector('[data-animation="100"]'),
      ).not.toBeNull();
      navigateTo(root, "sprites");
      expect(heading()).toBe(`Sprites (${held + 2})`);

      root.querySelector<HTMLElement>('[data-action="undo"]')?.click();
      expect(visibleSections(root)).toEqual(["fighter"]);
      navigateTo(root, "sprites");
      // The pictures brought in before are still there, still to place.
      expect(heading()).toBe(`Sprites (${held + 2})`);
      expect(
        getCharacterDocument()?.character.animations.some(
          (a) => a.number === 100,
        ),
      ).toBe(false);
    });

    it("names an attack of an opened character by its command, though its commands are read after its states", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      const states = [
        "[Statedef 200]",
        "type = S",
        "movetype = A",
        "anim = 200",
        "",
      ].join("\n");
      const commands = [
        "[Command]",
        'name = "fist"',
        "command = x",
        "",
        "[Statedef -1]",
        "",
        "[State -1, fist]",
        "type = ChangeState",
        "value = 200",
        'trigger1 = command = "fist" && ctrl',
        "",
      ].join("\n");
      const files = requiredFilesWithCmdReference().map((file) => {
        if (file.name.endsWith(".cns")) {
          return fileFromBytes(file.name, textBytes(states));
        }
        if (file.name.endsWith(".cmd")) {
          return fileFromBytes(file.name, textBytes(commands));
        }
        return file;
      });
      await loadCharacter(root, files);
      navigateTo(root, "states");
      await vi.waitFor(() =>
        expect(
          section(root, "states").querySelector('[data-statedef="200"]')
            ?.textContent,
        ).toContain("State 200 — fist"),
      );
    });

    it("does not react to Alt+digit on the home screen", () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      pressKey({ altKey: true, code: "Digit2" });
      expect(root.querySelector<HTMLElement>(".home")?.hidden).toBe(false);
    });

    it("opens the help dialog with ? and not while typing in a field", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadCharacter(root);
      const help = root.querySelector("wuik-dialog.help-dialog");

      const input = document.createElement("input");
      document.body.appendChild(input);
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "?",
          bubbles: true,
          composed: true,
        }),
      );
      expect(help?.hasAttribute("open")).toBe(false);

      pressKey({ key: "?" });
      expect(help?.hasAttribute("open")).toBe(true);
    });

    it("shows no badge before the first validation and none for a clean character", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      expect(navItem(root, "identity").hasAttribute("badge-error")).toBe(false);

      await loadCharacter(root);

      for (const id of ["identity", "commands", "states", "animations"]) {
        expect(navItem(root, id).hasAttribute("badge-error")).toBe(false);
      }
    });

    function namelessFiles(): File[] {
      return [
        fileFromBytes("ryu.def", textBytes(defText(""))),
        ...requiredFiles().slice(1),
      ];
    }

    it("puts an error badge on Identity for a nameless imported character, and clears it once the name is filled in", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadCharacter(root, namelessFiles());

      const item = navItem(root, "identity");
      expect(item.getAttribute("badge-error")).toBe("1");
      expect(item.getAttribute("badge-label")).toBe("1 error, 1 warning");

      const nameInput = root.querySelector<HTMLElement>('[data-field="name"]');
      if (!nameInput) throw new Error("name field not found");
      typeIntoTextInput(nameInput, "Fixed");
      expect(navItem(root, "identity").hasAttribute("badge-error")).toBe(false);

      root.querySelector<HTMLElement>('.shell [data-action="undo"]')?.click();
      expect(navItem(root, "identity").getAttribute("badge-error")).toBe("1");
    });

    it("opens the Export section with the problem list instead of exporting when there are errors", async () => {
      const root = newRoot();
      const triggerDownload = vi.fn();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions, triggerDownload });
      await loadCharacter(root, namelessFiles());

      root.querySelector<HTMLElement>('[data-action="download-all"]')?.click();

      expect(visibleSections(root)).toEqual(["output"]);
      expect(root.querySelectorAll("[data-issue]").length).toBeGreaterThan(0);
      expect(triggerDownload).not.toHaveBeenCalled();
    });

    it("exports every file with progress, then shows a persistent saved status and clears the modified indicator", async () => {
      const root = newRoot();
      const triggerDownload = vi.fn();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions, triggerDownload });
      await loadCharacter(root);
      const nameInput = root.querySelector<HTMLElement>('[data-field="name"]');
      if (!nameInput) throw new Error("name field not found");
      typeIntoTextInput(nameInput, "Edited");
      expect(isDirty()).toBe(true);

      const exportButton = root.querySelector<HTMLElement>(
        '[data-action="download-all"]',
      );
      exportButton?.click();
      exportButton?.click();

      await vi.waitFor(
        () => {
          expect(
            root.querySelector(".shell__save-status")?.textContent,
          ).toMatch(/^Saved at \d{1,2}:\d{2}/);
        },
        { timeout: 3000 },
      );
      expect(triggerDownload).toHaveBeenCalledTimes(3);
      expect(isDirty()).toBe(false);
      expect(root.querySelector(".app-unsaved-indicator")?.textContent).toBe(
        "No unsaved changes",
      );
    });

    it("navigates to the section an Undo touched and announces what was undone", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout"] });
      try {
        const root = newRoot();
        renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
        await vi.waitFor(() => {}, { timeout: 0 }).catch(() => {});
        vi.useRealTimers();
        await loadCharacter(root);
        const nameInput = root.querySelector<HTMLElement>(
          '[data-field="name"]',
        );
        if (!nameInput) throw new Error("name field not found");
        typeIntoTextInput(nameInput, "Renamed");
        navigateTo(root, "commands");
        expect(visibleSections(root)).toEqual(["commands"]);

        root.querySelector<HTMLElement>('.shell [data-action="undo"]')?.click();

        expect(visibleSections(root)).toEqual(["identity"]);
        await vi.waitFor(() => {
          expect(
            root.querySelector('.shell__live[role="status"]')?.textContent,
          ).toBe("Undone: identity change");
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it("leaves directly for the home screen when nothing is modified", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadCharacter(root);

      root.querySelector<HTMLElement>('[data-action="open-another"]')?.click();

      await vi.waitFor(() => {
        expect(root.querySelector<HTMLElement>(".home")?.hidden).toBe(false);
      });
      expect(root.querySelector<HTMLElement>(".shell")?.hidden).toBe(true);
      expect(getCharacterDocument()).toBeNull();
    });

    it("asks before leaving a modified character; Cancel keeps it, Discard goes home", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadCharacter(root);
      const nameInput = root.querySelector<HTMLElement>('[data-field="name"]');
      if (!nameInput) throw new Error("name field not found");
      typeIntoTextInput(nameInput, "Edited");

      const leave = root.querySelector("wuik-dialog.leave-dialog");
      root.querySelector<HTMLElement>('[data-action="open-another"]')?.click();
      expect(leave?.hasAttribute("open")).toBe(true);

      root.querySelector<HTMLElement>('[data-action="leave-cancel"]')?.click();
      expect(leave?.hasAttribute("open")).toBe(false);
      expect(root.querySelector<HTMLElement>(".shell")?.hidden).toBe(false);
      expect(getCharacterDocument()).not.toBeNull();

      root.querySelector<HTMLElement>('[data-action="open-another"]')?.click();
      root.querySelector<HTMLElement>('[data-action="leave-discard"]')?.click();
      await vi.waitFor(() => {
        expect(root.querySelector<HTMLElement>(".home")?.hidden).toBe(false);
      });
      expect(getCharacterDocument()).toBeNull();
    });

    it("ignores a folder dropped while a character is open instead of replacing it", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      await loadCharacter(root);
      const before = getCharacterDocument();

      dispatchDrop(document.body, requiredFiles());
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(getCharacterDocument()).toBe(before);
    });

    it("keeps the sidebar fold choice in localStorage and tolerates storage being unavailable", async () => {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", { bridgeOptions });
      const fold = root.querySelector<HTMLElement>(
        '[data-action="fold-sidebar"]',
      );
      fold?.click();
      expect(
        window.localStorage.getItem("character-editor-sidebar-collapsed"),
      ).toBe("1");
      expect(
        root.querySelector("wuik-sidebar-nav")?.hasAttribute("collapsed"),
      ).toBe(true);
      expect(fold?.getAttribute("aria-expanded")).toBe("false");

      const spy = vi
        .spyOn(Storage.prototype, "setItem")
        .mockImplementation(() => {
          throw new Error("blocked");
        });
      expect(() => fold?.click()).not.toThrow();
      expect(
        root.querySelector("wuik-sidebar-nav")?.hasAttribute("collapsed"),
      ).toBe(false);
      spy.mockRestore();
      window.localStorage.clear();
    });
  });

  describe("robust states (UX flow 002)", () => {
    const unreadableSffOptions = {
      ...bridgeOptions,
      readFileBytes: async (file: File): Promise<Uint8Array> => {
        if (file.name === "ryu.sff") throw new Error("NotReadableError");
        return await readFileAsBytes(file);
      },
    };

    async function openPartialCharacter(
      triggerDownload?: (bytes: Uint8Array, fileName: string) => void,
    ): Promise<HTMLElement> {
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", {
        bridgeOptions: unreadableSffOptions,
        triggerDownload,
      });
      await loadCharacter(root);
      return root;
    }

    /** Answers the native picker the Replace button opens, scoped to its role. */
    async function chooseReplacement(file: File): Promise<void> {
      const input = await vi.waitFor(() => {
        const found = document.body.querySelector<HTMLInputElement>(
          'input[type="file"][accept=".sff"]',
        );
        if (!found) throw new Error("picker not opened");
        return found;
      });
      Object.defineProperty(input, "files", { value: [file] });
      input.dispatchEvent(new Event("change"));
    }

    function bannerRows(root: HTMLElement): string[] {
      return [...root.querySelectorAll(".problems-banner__row")].map(
        (row) => row.textContent ?? "",
      );
    }

    function liveText(root: HTMLElement, role: "status" | "alert"): string {
      return (
        root.querySelector<HTMLElement>(`.shell > [role="${role}"]`)
          ?.textContent ?? ""
      );
    }

    it("opens a character whose sprite sheet could not be read and lists the file in the banner, a badge and the document", async () => {
      const root = await openPartialCharacter();

      expect(visibleSections(root)).toEqual(["identity"]);
      expect(getCharacterDocument()?.unreadable).toHaveLength(1);
      expect(root.querySelector("h2.problems-banner__title")?.textContent).toBe(
        "1 file could not be read",
      );
      expect(bannerRows(root)[0]).toContain("Couldn't read ryu.sff");
      const sprites = root.querySelector('wuik-nav-item[value="sprites"]');
      expect(sprites?.getAttribute("badge-warning")).toBe("1");
      // The banner does not take focus, and is no live region of its own.
      expect(
        root
          .querySelector(".problems-banner")
          ?.contains(document.activeElement),
      ).toBe(false);
      expect(
        root.querySelector(
          ".problems-banner [role=alert], .problems-banner [aria-live]",
        ),
      ).toBeNull();
    });

    it("announces the partial open once, politely", async () => {
      const root = await openPartialCharacter();
      await vi.waitFor(() =>
        expect(liveText(root, "status")).toBe(
          "Opened, 1 file could not be read",
        ),
      );
    });

    it("lists the unreadable file among the problems of the Output section", async () => {
      const root = await openPartialCharacter();
      navigateTo(root, "output");
      expect(
        section(root, "output").querySelector(".output-section__problems")
          ?.textContent,
      ).toContain("Couldn't read ryu.sff");
    });

    it("replaces the file: banner and badge go away, one undoable entry is recorded, Undo brings the row back", async () => {
      const root = await openPartialCharacter();
      root.querySelector<HTMLElement>('[data-action="replace-file"]')?.click();
      await chooseReplacement(
        fileFromBytes("replacement.sff", fixtureBytes("v1-basic.sff")),
      );

      await vi.waitFor(() =>
        expect(root.querySelector(".problems-banner")).toBeNull(),
      );
      expect(getCharacterDocument()?.unreadable).toEqual([]);
      expect(
        root
          .querySelector('wuik-nav-item[value="sprites"]')
          ?.hasAttribute("badge-warning"),
      ).toBe(false);
      expect(getAppHistory().undoMeta?.label).toBe(
        "replacement of replacement.sff",
      );
      await vi.waitFor(() =>
        expect(liveText(root, "status")).toBe("File replaced, none remaining"),
      );

      root.querySelector<HTMLElement>('[data-action="undo"]')?.click();
      expect(bannerRows(root)).toHaveLength(1);
      expect(getCharacterDocument()?.unreadable).toHaveLength(1);

      root.querySelector<HTMLElement>('[data-action="redo"]')?.click();
      expect(root.querySelector(".problems-banner")).toBeNull();
    });

    it("keeps the row, shows the new cause and records nothing when the replacement is refused", async () => {
      const root = await openPartialCharacter();
      const before = getAppHistory().canUndo;
      root.querySelector<HTMLElement>('[data-action="replace-file"]')?.click();
      await chooseReplacement(fileFromBytes("bad.sff", textBytes("nonsense")));

      await vi.waitFor(() =>
        expect(bannerRows(root)[0]).toContain("Couldn't read bad.sff"),
      );
      expect(getCharacterDocument()?.unreadable).toHaveLength(1);
      expect(getAppHistory().canUndo).toBe(before);
      await vi.waitFor(() =>
        expect(liveText(root, "alert")).toContain("bad.sff"),
      );
    });

    it("asks before exporting with a file left out, naming it, and exports only when confirmed", async () => {
      const downloads: string[] = [];
      const root = await openPartialCharacter((_bytes, name) =>
        downloads.push(name),
      );
      const exportButton = root.querySelector<HTMLElement>(
        '[data-action="download-all"]',
      );
      const dialog = root.querySelector<HTMLElement>(".export-confirm-dialog");

      exportButton?.click();
      expect(dialog?.hasAttribute("open")).toBe(true);
      expect(dialog?.textContent).toContain("ryu.sff");
      expect(downloads).toEqual([]);

      dialog
        ?.querySelector<HTMLElement>('[data-action="export-confirm-cancel"]')
        ?.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(downloads).toEqual([]);

      exportButton?.click();
      dialog
        ?.querySelector<HTMLElement>('[data-action="export-confirm-proceed"]')
        ?.click();
      await vi.waitFor(() => expect(downloads.length).toBeGreaterThan(0));
    });

    it("asks before saving an animation left empty before another, naming what it will play, and saves it as those frames", async () => {
      const downloads: string[] = [];
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", {
        bridgeOptions,
        triggerDownload: (_bytes, name) => downloads.push(name),
      });
      await loadCharacter(root);
      const character = getCharacterDocument()?.character;
      if (!character) throw new Error("no character loaded");
      const withFrames = character.animations.find((a) => a.frames.length > 0);
      if (!withFrames) throw new Error("fixture has no animation with frames");
      character.animations = [
        { number: 777, frames: [], loopStart: 0 },
        withFrames,
      ];
      const dialog = root.querySelector<HTMLElement>(".empty-animation-dialog");
      const exportButton = root.querySelector<HTMLElement>(
        '[data-action="download-all"]',
      );

      exportButton?.click();
      await vi.waitFor(() => expect(dialog?.hasAttribute("open")).toBe(true));
      expect(dialog?.textContent).toContain(
        `Animation 777 will play animation ${withFrames.number}.`,
      );
      expect(downloads).toEqual([]);

      dialog
        ?.querySelector<HTMLElement>('[data-action="empty-animation-cancel"]')
        ?.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(downloads).toEqual([]);

      exportButton?.click();
      await vi.waitFor(() => expect(dialog?.hasAttribute("open")).toBe(true));
      dialog
        ?.querySelector<HTMLElement>('[data-action="empty-animation-proceed"]')
        ?.click();
      await vi.waitFor(() => expect(downloads.length).toBeGreaterThan(0));
    });

    it("also asks before exporting from the leave dialog when files are left out", async () => {
      const downloads: string[] = [];
      const root = await openPartialCharacter((_bytes, name) =>
        downloads.push(name),
      );
      const nameInput = root.querySelector<HTMLElement>('[data-field="name"]');
      if (nameInput) typeIntoTextInput(nameInput, "Edited");
      root.querySelector<HTMLElement>('[data-action="open-another"]')?.click();
      await vi.waitFor(() =>
        expect(root.querySelector(".leave-dialog")?.hasAttribute("open")).toBe(
          true,
        ),
      );

      root.querySelector<HTMLElement>('[data-action="leave-export"]')?.click();
      await vi.waitFor(() =>
        expect(
          root.querySelector(".export-confirm-dialog")?.hasAttribute("open"),
        ).toBe(true),
      );
      expect(downloads).toEqual([]);
    });

    it("lets the user cancel an export started from the leave dialog, which stops the remaining downloads", async () => {
      const downloads: string[] = [];
      const root = newRoot();
      renderApp(root, "0.1.0", "0.17.0", {
        bridgeOptions,
        triggerDownload: (_bytes, name) => downloads.push(name),
      });
      await loadCharacter(root);
      const nameInput = root.querySelector<HTMLElement>('[data-field="name"]');
      if (nameInput) typeIntoTextInput(nameInput, "Edited");
      root.querySelector<HTMLElement>('[data-action="open-another"]')?.click();
      await vi.waitFor(() =>
        expect(root.querySelector(".leave-dialog")?.hasAttribute("open")).toBe(
          true,
        ),
      );

      root.querySelector<HTMLElement>('[data-action="leave-export"]')?.click();
      await vi.waitFor(() => expect(downloads.length).toBe(1));
      const cancel = root.querySelector<HTMLElement>(
        '[data-action="leave-cancel"]',
      );
      expect(cancel?.hasAttribute("disabled")).toBe(false);
      cancel?.click();

      await new Promise((resolve) => setTimeout(resolve, 800));
      expect(downloads).toHaveLength(1);
      expect(root.querySelector(".leave-dialog")?.hasAttribute("open")).toBe(
        false,
      );
      expect(root.querySelector<HTMLElement>(".home")?.hidden).toBe(true);
    });

    it("clears the banner when another character is opened", async () => {
      const root = await openPartialCharacter();
      root.querySelector<HTMLElement>('[data-action="open-another"]')?.click();
      await vi.waitFor(() =>
        expect(root.querySelector<HTMLElement>(".home")?.hidden).toBe(false),
      );
      expect(root.querySelector(".problems-banner")).toBeNull();
    });

    it("shows the blocking version screen, mounts no shell, and leads back to an idle Home", async () => {
      const root = newRoot();
      const newer = new Uint8Array(fixtureBytes("v1-basic.sff"));
      newer[15] = 3;
      renderApp(root, "0.1.0", "0.17.0", {
        bridgeOptions: {
          ...bridgeOptions,
          readFileBytes: async (file: File) =>
            file.name === "ryu.sff" ? newer : await readFileAsBytes(file),
        },
      });
      const dropZone = root.querySelector(".file-input__dropzone") as Element;
      dispatchDrop(dropZone, requiredFiles());

      await vi.waitFor(() =>
        expect(
          root.querySelector<HTMLElement>(".version-blocked")?.hidden,
        ).toBe(false),
      );
      expect(root.querySelector<HTMLElement>(".shell")?.hidden).toBe(true);
      expect(getCharacterDocument()).toBeNull();
      expect(root.querySelector(".version-blocked h1")?.textContent).toBe(
        "This file version isn't supported",
      );
      expect(root.querySelector(".version-blocked")?.textContent).toContain(
        "ryu.sff uses version 3.0.1.0",
      );
      expect(root.querySelector(".version-blocked dl")?.textContent).toContain(
        "1 – 2",
      );
      expect(document.activeElement).toBe(
        root.querySelector(".version-blocked h1"),
      );

      root.querySelector<HTMLElement>('[data-action="version-back"]')?.click();
      expect(root.querySelector<HTMLElement>(".version-blocked")?.hidden).toBe(
        true,
      );
      expect(
        root.querySelector<HTMLElement>(".home__column:not(.version-blocked)")
          ?.hidden,
      ).toBe(false);
      expect(root.querySelector<HTMLElement>(".home")?.hidden).toBe(false);
    });

    /** Whether the section's editor is replaced by a message card. */
    function isBlocked(root: HTMLElement, id: string): boolean {
      return section(root, id).querySelector("[data-blocked]") !== null;
    }

    it("replaces the Sprites editor with a message card while its file is unreadable, and brings the editor back once replaced", async () => {
      const root = await openPartialCharacter();
      const sprites = section(root, "sprites");
      expect(isBlocked(root, "sprites")).toBe(true);
      expect(sprites.querySelector(".dependency-card h3")?.textContent).toBe(
        "Sprites can't be shown",
      );
      expect(sprites.querySelector(".sprite-browser")).not.toBeNull();
      // The sounds file was readable: its editor is untouched.
      expect(isBlocked(root, "sounds")).toBe(false);

      sprites
        .querySelector<HTMLElement>(
          '.dependency-card [data-action="replace-file"]',
        )
        ?.click();
      await chooseReplacement(
        fileFromBytes("replacement.sff", fixtureBytes("v1-basic.sff")),
      );
      await vi.waitFor(() => expect(isBlocked(root, "sprites")).toBe(false));
      expect(sprites.querySelector(".dependency-card")).toBeNull();
    });

    describe("engine unavailable", () => {
      async function openWithEngineThatCanBreak() {
        const state = { broken: false, attempts: 0 };
        const real = bridgeOptions.fetchWasmExecSource;
        const root = newRoot();
        renderApp(root, "0.1.0", "0.17.0", {
          bridgeOptions: {
            ...bridgeOptions,
            fetchWasmExecSource: async () => {
              if (state.broken) {
                state.attempts += 1;
                throw new Error("Failed to fetch");
              }
              return (real as () => Promise<string>)();
            },
          },
        });
        await loadCharacter(root);
        // The engine is already running; make the next start fail.
        resetWasmBridgeForTests();
        state.broken = true;
        navigateTo(root, "sprites");
        root
          .querySelector<HTMLElement>(".sprite-browser__group-toggle")
          ?.click();
        root.querySelector<HTMLElement>(".sprite-browser__sprite")?.click();
        await vi.waitFor(() =>
          expect(root.querySelector(".problems-banner")).not.toBeNull(),
        );
        return { root, state };
      }

      it("shows the banner once, local errors with Retry where the engine is needed, and keeps the rest editable", async () => {
        const { root } = await openWithEngineThatCanBreak();

        expect(
          root.querySelector("h2.problems-banner__title")?.textContent,
        ).toBe("The editor engine didn't load");
        await vi.waitFor(() =>
          expect(liveText(root, "alert")).toContain(
            "The editor engine didn't load",
          ),
        );
        for (const id of ["sprites", "palettes", "animations"]) {
          expect(
            section(root, id).querySelector(".dependency-card"),
          ).not.toBeNull();
        }
        expect(section(root, "identity").hasAttribute("data-blocked")).toBe(
          false,
        );
        expect(section(root, "states").hasAttribute("data-blocked")).toBe(
          false,
        );
        // It is a problem of the Output section too, so export says why it is stopped.
        navigateTo(root, "output");
        expect(
          section(root, "output").querySelector(".output-section__problems")
            ?.textContent,
        ).toContain("The editor engine didn't load");
      });

      it("runs one attempt however many times Retry is pressed, and recovers without a reload", async () => {
        const { root, state } = await openWithEngineThatCanBreak();
        const attemptsBefore = state.attempts;
        const retry = root.querySelector<HTMLElement>(
          '.problems-banner [data-action="retry-engine"]',
        ) as HTMLElement;

        retry.click();
        retry.click();
        retry.click();
        await vi.waitFor(() =>
          expect(state.attempts).toBeGreaterThan(attemptsBefore),
        );
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(state.attempts - attemptsBefore).toBe(1);
        // Still down: the banner is still there, retryable again.
        expect(root.querySelector(".problems-banner")).not.toBeNull();

        state.broken = false;
        root
          .querySelector<HTMLElement>(
            '.problems-banner [data-action="retry-engine"]',
          )
          ?.click();
        await vi.waitFor(() =>
          expect(root.querySelector(".problems-banner")).toBeNull(),
        );
        expect(section(root, "sprites").hasAttribute("data-blocked")).toBe(
          false,
        );
        expect(
          section(root, "palettes").querySelector(".dependency-card"),
        ).toBeNull();
      });
    });
  });
});
