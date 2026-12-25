// The Fighter section (backlog item 037): a fighter made from its pictures by
// someone who does not know the format's numbers, in four parts on one page.
// Everything it shows is read from the document, and every action is one change
// of it: what it makes is found, and changed, in the other sections.
import type { DocumentChange } from "../document/character-document.ts";
import type { CharacterDocument } from "../document/character-document.ts";
import { t } from "../i18n/i18n.ts";
import {
  type ProblemSink,
  createInlineError,
} from "../problems/inline-error.ts";
import {
  type ImageDecodeResult,
  decodeImageFile,
} from "../sprites/image-decode.ts";
import { defaultDrawPixels } from "../sprites/sprite-browser.ts";
import { spriteEditFor } from "../sprites/sprite-edits.ts";
import { type WasmBridgeOptions, resolveSpritePixels } from "../wasm/bridge.ts";
import { knownAttacks } from "./attack.ts";
import { createAttacksPanel } from "./attacks-panel.ts";
import { boxedAnimations } from "./box-assignment.ts";
import { createBoxesPanel } from "./boxes-panel.ts";
import { rosterOf } from "./fighter-actions.ts";
import type {
  DrawPixels,
  FighterContext,
  FighterPanel,
  FighterReading,
} from "./fighter-context.ts";
import { numbersText, pictureNameIn } from "./fighter-text.ts";
import { createPictureSource } from "./picture-source.ts";
import { createPicturesPanel } from "./pictures-panel.ts";
import type { PictureRef } from "./places.ts";
import { createPortraitsPanel } from "./portraits-panel.ts";
import { refKey } from "./roster.ts";

export interface FighterViewOptions {
  getDocument: () => CharacterDocument | null;
  /** Applies a change as one undo step and brings every section in line, this one too (`update`). */
  onChange: (change: DocumentChange, label: string) => void;
  announce: (message: string) => void;
  openAnimation: (number: number) => void;
  openState: (number: number) => void;
  problems?: ProblemSink;
  onEngineFailure?: (error: unknown) => void;
  bridgeOptions?: WasmBridgeOptions;
  resolvePixels?: typeof resolveSpritePixels;
  decodeImage?: (file: File) => Promise<ImageDecodeResult>;
  drawPixels?: DrawPixels;
}

export interface FighterView {
  /** Draws the section again from the document. */
  update(): void;
  destroy(): void;
}

export function createFighterView(
  root: HTMLElement,
  options: FighterViewOptions,
): FighterView {
  const container = document.createElement("div");
  container.className = "fighter";
  const fileNames = new WeakMap<Uint8Array, string>();
  let nextFocus: string[] = [];
  let reading: FighterReading | null = null;
  let panels: FighterPanel[] = [];

  const resolvePixels = options.resolvePixels ?? resolveSpritePixels;
  const pictures = createPictureSource({
    getDocument: options.getDocument,
    resolvePixels: (sheet, refs) => {
      const palette = options.getDocument()?.files.defaultPalette?.bytes;
      return resolvePixels(sheet, refs, palette ?? null, options.bridgeOptions);
    },
    onReady: () => update(),
    onEngineFailure: (error) => options.onEngineFailure?.(error),
  });

  function read(): FighterReading | null {
    const doc = options.getDocument();
    if (doc === null) return null;
    if (reading?.doc !== doc) reading = { doc, roster: rosterOf(doc) };
    return reading;
  }

  function nameOf(ref: PictureRef): string {
    const now = read();
    if (now === null) return numbersText(ref);
    const placed = pictureNameIn(now.roster, ref);
    if (placed !== null) return placed;
    const ofAttack = pictureOfAnAttack(now, ref);
    if (ofAttack !== null) return ofAttack;
    const edit = spriteEditFor(now.doc.spriteEdits, ref);
    const file = edit === undefined ? undefined : fileNames.get(edit.pixels);
    if (file !== undefined) return file;
    return t("fighter.pictureByNumbers", "Picture {{numbers}}", {
      numbers: numbersText(ref),
    });
  }

  /** The names of the pictures attacks show, for the document they were last asked of: a character has hundreds. */
  let attackNames = new Map<string, string>();
  let attackNamesOf: CharacterDocument | null = null;

  /** "punch, picture 2": a picture an attack shows, by the command that plays it. */
  function pictureOfAnAttack(
    { doc }: FighterReading,
    ref: PictureRef,
  ): string | null {
    if (attackNamesOf !== doc) {
      attackNamesOf = doc;
      attackNames = nameAttackPictures(doc);
    }
    return attackNames.get(refKey(ref)) ?? null;
  }

  function nameAttackPictures(doc: CharacterDocument): Map<string, string> {
    const { animations, stateDefs } = doc.character;
    const names = new Map<string, string>();
    const commandOf = new Map(
      knownAttacks(stateDefs, doc.commandFile).map(({ state, commands }) => [
        state.anim,
        commands[0]?.name,
      ]),
    );
    for (const animation of boxedAnimations(animations, stateDefs)) {
      animation.frames.forEach((frame, index) => {
        const key = refKey(frame);
        if (names.has(key)) return;
        const name = t(
          "fighter.pictureOfAttack",
          "{{attack}}, picture {{index}}",
          {
            attack: commandOf.get(animation.number) ?? String(animation.number),
            index: String(index + 1),
          },
        );
        names.set(key, name);
      });
    }
    return names;
  }

  const context: FighterContext = {
    read,
    apply: options.onChange,
    announce: options.announce,
    pictures,
    decodeImage: options.decodeImage ?? ((file) => decodeImageFile(file)),
    drawPixels: options.drawPixels ?? defaultDrawPixels,
    nameOf,
    rememberFile: (pixels, fileName) => fileNames.set(pixels, fileName),
    createError: (key, onDismiss) =>
      createInlineError({
        section: "fighter",
        key,
        sink: options.problems,
        onDismiss,
      }),
    openAnimation: options.openAnimation,
    openState: options.openState,
    focusNext(...keys) {
      nextFocus = keys;
    },
  };

  function byFocusKey(key: string): HTMLElement | null {
    const found = [
      ...container.querySelectorAll<HTMLElement>("[data-focus]"),
    ].find((element) => element.dataset.focus === key);
    return found ?? null;
  }

  function update(): void {
    const now = read();
    if (now === null) return;
    // Everything is drawn again: the control the user is on is found by its key.
    const active = document.activeElement as HTMLElement | null;
    const held = container.contains(active) ? active?.dataset.focus : undefined;
    const lost = nextFocus.length > 0;
    const wanted = held === undefined ? nextFocus : [...nextFocus, held];
    nextFocus = [];
    for (const panel of panels) panel.render(now);
    if (!lost && held === undefined) return;
    for (const key of wanted) {
      const target = byFocusKey(key);
      if (target === null) continue;
      target.focus();
      return;
    }
  }

  panels = [
    createPicturesPanel(context),
    createAttacksPanel(context),
    createBoxesPanel(context),
    createPortraitsPanel(context),
  ];
  container.append(...panels.map((panel) => panel.element));
  root.replaceChildren(container);

  return {
    update,
    destroy() {
      for (const panel of panels) panel.destroy?.();
      container.remove();
    },
  };
}
