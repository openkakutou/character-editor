import { pushHistoryCommand } from "../history/app-history.ts";
import { onLocaleChange, t } from "../i18n/i18n.ts";
import {
  type ProblemSink,
  createInlineError,
} from "../problems/inline-error.ts";
import { createPreviewFailure } from "../problems/preview-failure.ts";
import { createPreviewGuard, runPreview } from "../problems/preview-guard.ts";
import { detailOf } from "../problems/problem.ts";
import { defaultDrawPixels } from "../sprites/sprite-browser.ts";
// The palette editor (backlog item 005): edit an existing palette's colors,
// create a new one (blank or duplicated from the current one), preview it
// live against a chosen sprite, and save it as a downloadable `.act` file.
// Builds on the sprite browser (item 004): reuses its own pixel-drawing
// effect rather than duplicating it. See palette.ts's own doc comment and
// .vibe/decisions/005-palette-model-semantic-index-order-shared-reversal.md
// for the semantic-vs-file-order model this screen edits against.
import { createFilePicker } from "../ui/file-picker.ts";
import {
  type SpritePixelResult,
  type WasmBridgeOptions,
  resolveSpritePixels as defaultResolveSpritePixels,
} from "../wasm/bridge.ts";
import type { CharacterData } from "../wasm/types.ts";
import {
  PALETTE_COLOR_COUNT,
  blankPalette,
  colorAt,
  colorToHex,
  duplicatePalette,
  hexToColor,
  isReservedIndex,
  parseActBytes,
  serializeActBytes,
  withColor,
} from "./palette.ts";

/**
 * Reads a File's bytes via `FileReader` rather than `Blob#arrayBuffer()` —
 * the same real-browser/jsdom parity reason every other file input in this
 * app uses `FileReader` instead (the pinned jsdom version's `Blob`
 * implementation is incomplete).
 */
export function defaultReadFileBytes(file: File): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (result instanceof ArrayBuffer) {
        resolve(new Uint8Array(result));
      } else {
        reject(new Error("FileReader did not return an ArrayBuffer"));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("failed to read file"));
    };
    reader.readAsArrayBuffer(file);
  });
}

/** Triggers a browser download of `bytes` as `fileName` via a throwaway object URL. */
export function defaultTriggerDownload(
  bytes: Uint8Array,
  fileName: string,
): void {
  // `Blob`'s TS lib type only accepts a `Uint8Array<ArrayBuffer>`, not the
  // more general `Uint8Array<ArrayBufferLike>` every `Uint8Array` value is
  // typed as by default -- a real browser accepts any `Uint8Array` here
  // regardless of its backing buffer type, so this cast reconciles a type
  // system distinction (ArrayBuffer vs. SharedArrayBuffer) with no runtime
  // consequence for bytes that, as here, are never actually shared memory.
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], {
    type: "application/octet-stream",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Handed back by `renderPaletteEditor` so an external undo/redo click (item
 * 010) can ask this screen to reflect a history change. `refresh()` is a
 * full rebuild of the palette body -- acceptable for this discrete,
 * infrequent trigger, unlike the fine-grained in-place updates every normal
 * edit inside this screen already uses (never rebuilding the color picker
 * element mid-interaction). See .vibe/decisions/011.
 */
export interface PaletteEditorHandle {
  refresh(): void;
}

export interface PaletteEditorOptions {
  /** Batch-decodes sprite pixels. Defaults to the real WASM bridge; injectable for testing. */
  resolveSpritePixels?: (
    sffBytes: Uint8Array,
    requests: readonly (readonly [number, number])[],
    overridePaletteBytes: Uint8Array | null,
    options?: WasmBridgeOptions,
  ) => Promise<SpritePixelResult[]>;
  /** Forwarded to the default resolveSpritePixels; ignored if resolveSpritePixels is overridden. */
  bridgeOptions?: WasmBridgeOptions;
  /** Draws decoded pixels onto the preview canvas. Defaults to the sprite browser's own real canvas 2D draw; injectable for testing. */
  drawPixels?: (
    canvas: HTMLCanvasElement,
    pixels: Uint8Array,
    width: number,
    height: number,
  ) => void;
  /** Where an upload failure is reported, so the sidebar badge counts it and the shell announces it. */
  problems?: ProblemSink;
  /** Called when a preview request rejects: the engine itself is unavailable. */
  onEngineFailure?: (error: unknown) => void;
  /** Reads an uploaded .act file's bytes. Defaults to the real FileReader-based read; injectable for testing. */
  readFileBytes?: (file: File) => Promise<Uint8Array>;
  /** Triggers the "Save as .act" download. Defaults to the real browser download; injectable for testing. */
  triggerDownload?: (bytes: Uint8Array, fileName: string) => void;
  /**
   * Called every time a local edit records an entry on the shared undo/redo
   * history (item 010) -- since this screen manages that history itself
   * rather than through a caller-supplied `onChange` (see
   * `PaletteEditorHandle`'s own doc comment), an external toolbar has no
   * other way to learn a push just happened and refresh its own
   * Undo/Redo-button/dirty-indicator state to match.
   */
  onHistoryPush?: () => void;
}

function firstSprite(
  character: CharacterData,
): { group: number; image: number } | null {
  for (const group of character.sprites) {
    const sprite = group.sprites[0];
    if (sprite) return { group: sprite.group, image: sprite.image };
  }
  return null;
}

const NOOP_HANDLE: PaletteEditorHandle = { refresh() {} };

// `main.ts` can call `renderPaletteEditor` more than once per page (e.g. the
// new-character wizard replacing an already-loaded character) -- unsubscribed
// at the top of every call, before a fresh one is registered, so a
// locale-change subscription from a previous mount never accumulates. See
// .vibe/decisions/015-i18n-integration-approach.md.
let currentUnsubscribeLocaleChange: (() => void) | undefined;

/**
 * Renders the palette editor into `root`, replacing its previous content.
 * `character === null` or `sffBytes === null` renders nothing, mirroring
 * the sprite browser's own convention (and returns a no-op handle). Called
 * once, from `main.ts`'s character-load callback — like the sprite browser,
 * this screen never needs a full external re-render to reflect its *own*
 * edits, but the returned handle's `refresh()` lets an external undo/redo
 * click (item 010) reflect a *history* change instead — see
 * `PaletteEditorHandle`'s own doc comment.
 */
let teardownUploadFailure: (() => void) | undefined;

export function renderPaletteEditor(
  root: HTMLElement,
  character: CharacterData | null,
  sffBytes: Uint8Array | null,
  options: PaletteEditorOptions = {},
): PaletteEditorHandle {
  root.replaceChildren();
  currentUnsubscribeLocaleChange?.();
  currentUnsubscribeLocaleChange = undefined;
  // A message that vanishes with this screen leaves the registry too.
  teardownUploadFailure?.();
  teardownUploadFailure = undefined;
  if (character === null || sffBytes === null) return NOOP_HANDLE;
  const characterNonNull = character;
  const sffBytesNonNull = sffBytes;

  const resolvePixels =
    options.resolveSpritePixels ?? defaultResolveSpritePixels;
  const drawPixels = options.drawPixels ?? defaultDrawPixels;
  const readFileBytes = options.readFileBytes ?? defaultReadFileBytes;
  const triggerDownload = options.triggerDownload ?? defaultTriggerDownload;

  let activePalette: Uint8Array | null = null;
  let selectedIndex = 0;
  let previewSprite = firstSprite(characterNonNull);

  /** A snapshot of everything an undo/redo entry needs to restore. */
  function snapshotState(): { palette: Uint8Array | null; index: number } {
    return { palette: activePalette, index: selectedIndex };
  }

  /**
   * Records an undo/redo entry (item 010) for a data change already applied
   * (and already reflected in the DOM by the caller's own in-place update or
   * `renderBody()` call, exactly as before this feature). The pushed
   * `do`/`undo` only ever touch `activePalette`/`selectedIndex` data, never
   * the DOM themselves — reapplying the DOM side is the returned handle's
   * `refresh()`'s job, so a normal edit here never risks rebuilding the
   * color picker element mid-interaction the way `refresh()`'s full rebuild
   * would.
   */
  function recordChange(
    before: { palette: Uint8Array | null; index: number },
    coalesceKey?: string,
  ): void {
    const after = snapshotState();
    pushHistoryCommand({
      coalesceKey,
      meta: {
        section: "palettes",
        label: t("history.palettes", "palette change"),
      },
      do: () => {
        activePalette = after.palette;
        selectedIndex = after.index;
      },
      undo: () => {
        activePalette = before.palette;
        selectedIndex = before.index;
      },
    });
    options.onHistoryPush?.();
  }

  const panel = document.createElement("div");
  panel.className = "palette-editor";

  const heading = document.createElement("h2");

  heading.className = "editor-title";
  panel.appendChild(heading);

  const sourceSection = document.createElement("div");
  sourceSection.className = "palette-editor__source";

  const uploadPicker = createFilePicker({
    accept: ".act",
    buttonKey: "palettes.loadActFile",
    buttonDefault: "Load .act file to edit",
    typeKey: "palettes.actFileType",
    typeDefault: "An .act palette file",
  });
  const uploadInputEl = uploadPicker.input;

  const newBlankButton = document.createElement("wuik-button");
  newBlankButton.className = "palette-editor__new-blank";
  newBlankButton.setAttribute("variant", "secondary");

  const duplicateButtonEl = document.createElement("wuik-button");
  duplicateButtonEl.className = "palette-editor__duplicate";
  duplicateButtonEl.setAttribute("variant", "secondary");
  duplicateButtonEl.setAttribute("disabled", "");

  function renderStaticText(): void {
    heading.textContent = t("palettes.heading", "Palette editor");
    newBlankButton.textContent = t(
      "palettes.newBlankPalette",
      "New blank palette",
    );
    duplicateButtonEl.textContent = t(
      "palettes.duplicateCurrentPalette",
      "Duplicate current palette",
    );
  }
  renderStaticText();

  const uploadFailure = createInlineError({
    section: "palettes",
    key: "upload",
    sink: options.problems,
    onDismiss: () => uploadPicker.focus(),
  });
  teardownUploadFailure = () => uploadFailure.destroy();
  const sourceErrorEl = uploadFailure.element;
  sourceErrorEl.classList.add("palette-editor__source-error");

  sourceSection.append(
    uploadPicker.element,
    newBlankButton,
    duplicateButtonEl,
    sourceErrorEl,
  );
  panel.appendChild(sourceSection);

  const bodyContainer = document.createElement("div");
  panel.appendChild(bodyContainer);

  root.appendChild(panel);

  newBlankButton.addEventListener("click", () => {
    const before = snapshotState();
    activePalette = blankPalette();
    selectedIndex = 0;
    uploadFailure.clear();
    renderBody();
    recordChange(before);
  });

  duplicateButtonEl.addEventListener("click", () => {
    if (!activePalette || duplicateButtonEl.hasAttribute("disabled")) return;
    const before = snapshotState();
    activePalette = duplicatePalette(activePalette);
    renderBody();
    recordChange(before);
  });

  uploadInputEl.addEventListener("change", () => {
    void handleUpload();
  });

  function showUploadFailure(detail: string): void {
    uploadFailure.show({ code: "import.palette", params: {}, detail });
    uploadInputEl.setAttribute("aria-describedby", sourceErrorEl.id);
  }

  async function handleUpload(): Promise<void> {
    const file = uploadInputEl.files?.[0];
    if (!file) return;
    let bytes: Uint8Array;
    try {
      bytes = await readFileBytes(file);
    } catch (error) {
      uploadInputEl.value = "";
      uploadPicker.refresh();
      showUploadFailure(detailOf(error));
      return;
    }
    uploadInputEl.value = "";
    uploadPicker.refresh();
    const result = parseActBytes(bytes);
    if (!result.ok) {
      showUploadFailure(result.error);
      return;
    }
    uploadFailure.clear();
    uploadInputEl.removeAttribute("aria-describedby");
    const before = snapshotState();
    activePalette = result.palette;
    selectedIndex = 0;
    renderBody();
    recordChange(before);
  }

  function renderBody(): void {
    if (activePalette === null) {
      duplicateButtonEl.setAttribute("disabled", "");
    } else {
      duplicateButtonEl.removeAttribute("disabled");
    }
    const focusedSwatch = bodyContainer.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.swatchIndex
      : undefined;
    bodyContainer.replaceChildren();
    if (activePalette === null) {
      const empty = document.createElement("p");
      empty.className = "palette-editor__empty";
      empty.textContent = t(
        "palettes.noPaletteOpen",
        "No palette is open. Load an .act file to edit, or start from a blank palette.",
      );
      bodyContainer.appendChild(empty);
      return;
    }

    const body = document.createElement("div");
    body.className = "palette-editor__body";

    const grid = document.createElement("div");
    grid.className = "palette-editor__grid";
    const swatchButtons: HTMLButtonElement[] = [];

    function updateSwatch(swatch: HTMLButtonElement, index: number): void {
      const hex = colorToHex(colorAt(activePalette as Uint8Array, index));
      swatch.style.background = hex;
      swatch.setAttribute(
        "aria-label",
        t("palettes.swatchAriaLabel", "Index {{index}}: {{hex}}", {
          index: String(index),
          hex,
        }),
      );
      swatch.classList.toggle("is-selected", index === selectedIndex);
      swatch.setAttribute("aria-pressed", String(index === selectedIndex));
    }

    for (let i = 0; i < PALETTE_COLOR_COUNT; i++) {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.className = "palette-editor__swatch";
      swatch.dataset.swatchIndex = String(i);
      const mark = document.createElement("span");
      mark.className = "palette-editor__swatch-mark";
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = "✓";
      swatch.appendChild(mark);
      updateSwatch(swatch, i);
      swatch.addEventListener("click", () => selectIndex(i));
      grid.appendChild(swatch);
      swatchButtons.push(swatch);
    }

    const detail = document.createElement("div");
    detail.className = "palette-editor__detail";

    const indexLabel = document.createElement("p");
    indexLabel.className = "palette-editor__selected-index";
    detail.appendChild(indexLabel);

    const reservedNoteEl = document.createElement("p");
    reservedNoteEl.className = "palette-editor__reserved-note";
    reservedNoteEl.setAttribute("role", "status");
    reservedNoteEl.textContent = t(
      "palettes.reservedNote",
      "Index 0 is always fully transparent in-game — this color has no visual effect.",
    );
    detail.appendChild(reservedNoteEl);

    const picker = document.createElement("wuik-color-picker");
    picker.className = "palette-editor__color-picker";
    detail.appendChild(picker);

    function updateDetail(): void {
      indexLabel.textContent = t("palettes.indexLabel", "Index {{index}}", {
        index: String(selectedIndex),
      });
      reservedNoteEl.hidden = !isReservedIndex(selectedIndex);
      picker.setAttribute(
        "label",
        t("palettes.colorAtIndex", "Color at index {{index}}", {
          index: String(selectedIndex),
        }),
      );
      picker.setAttribute(
        "value",
        colorToHex(colorAt(activePalette as Uint8Array, selectedIndex)),
      );
    }

    function selectIndex(index: number): void {
      selectedIndex = index;
      for (const [i, swatch] of swatchButtons.entries())
        updateSwatch(swatch, i);
      updateDetail();
    }

    // Updates the model and the one affected swatch in place — never
    // rebuilds the color picker element itself, so an in-progress
    // interaction on it (or its focus) survives every edit.
    picker.addEventListener("wuik-change", (event) => {
      const value = (event as CustomEvent<{ value: string }>).detail.value;
      const color = hexToColor(value);
      if (!color) return;
      const before = snapshotState();
      activePalette = withColor(
        activePalette as Uint8Array,
        selectedIndex,
        color,
      );
      updateSwatch(swatchButtons[selectedIndex], selectedIndex);
      renderPreview();
      // Coalesced per swatch index, not globally — repeatedly adjusting the
      // *same* swatch within the coalesce window merges into one undo step
      // (matching a slider-drag); switching to a different swatch never
      // merges into the previous swatch's edit.
      recordChange(before, `palette-color:${selectedIndex}`);
    });

    body.append(grid, detail);

    const previewSection = document.createElement("div");
    previewSection.className = "palette-editor__preview";

    const spriteSelect = document.createElement("wuik-select");
    spriteSelect.className = "palette-editor__preview-sprite";
    spriteSelect.setAttribute(
      "label",
      t("palettes.previewSprite", "Preview sprite"),
    );
    const allSprites = characterNonNull.sprites.flatMap((g) => g.sprites);
    for (const sprite of allSprites) {
      const option = document.createElement("option");
      option.value = `${sprite.group},${sprite.image}`;
      option.textContent = `${sprite.group}, ${sprite.image}`;
      if (
        previewSprite &&
        sprite.group === previewSprite.group &&
        sprite.image === previewSprite.image
      ) {
        spriteSelect.setAttribute("value", option.value);
      }
      spriteSelect.appendChild(option);
    }
    spriteSelect.addEventListener("wuik-change", (event) => {
      const value = (event as CustomEvent<{ value: string }>).detail.value;
      const [group, image] = value.split(",").map(Number);
      previewSprite = { group, image };
      renderPreview();
    });

    const canvas = document.createElement("canvas");
    canvas.className = "palette-editor__preview-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      t("palettes.previewCanvasEmpty", "Recolored preview"),
    );
    canvas.hidden = true;

    const previewStatus = document.createElement("p");
    previewStatus.className = "palette-editor__preview-status";
    previewStatus.setAttribute("role", "status");

    previewSection.append(spriteSelect, canvas, previewStatus);

    const saveButtonEl = document.createElement("wuik-button");

    saveButtonEl.setAttribute("variant", "secondary");
    saveButtonEl.className = "palette-editor__save";
    saveButtonEl.textContent = t("palettes.saveAsAct", "Save as .act");
    saveButtonEl.addEventListener("click", () => {
      triggerDownload(
        serializeActBytes(activePalette as Uint8Array),
        "palette.act",
      );
    });

    body.append(previewSection, saveButtonEl);
    bodyContainer.appendChild(body);

    const previewGuard = createPreviewGuard();
    const previewFailure = createPreviewFailure(() => renderPreview());
    previewSection.append(previewFailure.element);
    let drawnOnce = false;

    // The earlier good recolor stays on screen, dimmed, and is called outdated.
    function showPreviewFailure(detail: string): void {
      previewStatus.textContent = "";
      canvas.hidden = !drawnOnce;
      canvas.classList.toggle("is-outdated", drawnOnce);
      previewFailure.show(detail, drawnOnce);
    }

    function renderPreview(): void {
      if (!previewSprite) {
        canvas.hidden = true;
        previewStatus.textContent = t(
          "palettes.noPreviewSprites",
          "No sprite in the saved sprite file to preview. A sprite imported in this session shows here once the character is saved and opened again.",
        );
        return;
      }
      const sprite = previewSprite;
      canvas.setAttribute(
        "aria-label",
        t(
          "palettes.previewCanvasLabel",
          "Recolored preview, sprite {{group}}, {{image}}",
          {
            group: String(sprite.group),
            image: String(sprite.image),
          },
        ),
      );
      void runPreview(
        previewGuard,
        () =>
          resolvePixels(
            sffBytesNonNull,
            [[sprite.group, sprite.image]],
            serializeActBytes(activePalette as Uint8Array),
            options.bridgeOptions,
          ),
        {
          onLoading() {
            previewFailure.hide();
            previewStatus.textContent = t("palettes.loading", "Loading…");
          },
          onPixels(result) {
            drawPixels(canvas, result.pixels, result.width, result.height);
            canvas.hidden = false;
            canvas.classList.remove("is-outdated");
            drawnOnce = true;
            previewStatus.textContent = "";
          },
          onFailure: showPreviewFailure,
          onEngineFailure(error) {
            showPreviewFailure(detailOf(error));
            options.onEngineFailure?.(error);
          },
        },
      );
    }

    updateDetail();
    renderPreview();
    if (focusedSwatch !== undefined) {
      swatchButtons[Number(focusedSwatch)]?.focus();
    }
  }

  // This screen is only ever mounted once per loaded character (see
  // main.ts's `handleCharacterLoaded`) -- unsubscribed at the top of every
  // call above, so a locale-change subscription from a previous mount never
  // accumulates. `renderBody()` already rebuilds the whole body fresh from
  // `activePalette`/`selectedIndex`/`previewSprite` -- current data, not
  // reset -- on every call, the same full-rebuild mechanism this screen's
  // own external `refresh()` (item 010's undo/redo) already uses, so a
  // locale switch preserves the active palette, selection and preview
  // sprite exactly as well as an Undo/Redo click already does. See
  // .vibe/decisions/015-i18n-integration-approach.md.
  currentUnsubscribeLocaleChange = onLocaleChange(() => {
    renderStaticText();
    renderBody();
  });

  renderBody();
  return { refresh: renderBody };
}
