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
import { EMPTY_SND } from "../sounds/empty-snd.ts";
import {
  type SoundPlayer,
  createWebAudioPlayer,
} from "../sounds/sound-browser.ts";
import { prepareSoundEdit } from "../sounds/sound-editing.ts";
import {
  type ImageDecodeResult,
  decodeImageFile,
} from "../sprites/image-decode.ts";
import { defaultDrawPixels } from "../sprites/sprite-browser.ts";
import { spriteEditFor } from "../sprites/sprite-edits.ts";
import { type WasmBridgeOptions, resolveSpritePixels } from "../wasm/bridge.ts";
import type { SndBridgeOptions } from "../wasm/snd-bridge.ts";
import { attackAnimations, knownAttacks } from "./attack.ts";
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
import { fillThumbnail, makeThumbnail } from "./fighter-context.ts";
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
  sndBridgeOptions?: SndBridgeOptions;
  createPlayer?: () => SoundPlayer;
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
  /** The thumbnails drawn before the pixels of their picture were known. */
  let emptyThumbnails: { ref: PictureRef; holder: HTMLElement }[] = [];
  const drawPixels = options.drawPixels ?? defaultDrawPixels;

  const resolvePixels = options.resolvePixels ?? resolveSpritePixels;
  const pictures = createPictureSource({
    getDocument: options.getDocument,
    resolvePixels: (sheet, refs) => {
      const palette = options.getDocument()?.files.defaultPalette?.bytes;
      return resolvePixels(sheet, refs, palette ?? null, options.bridgeOptions);
    },
    onReady: picturesCame,
    onEngineFailure: (error) => options.onEngineFailure?.(error),
  });

  function thumbnail(ref: PictureRef): HTMLElement {
    const holder = makeThumbnail();
    const picture = pictures.get(ref);
    if (picture === null) emptyThumbnails.push({ ref, holder });
    else fillThumbnail(holder, picture, drawPixels);
    return holder;
  }

  /** Pictures of the sheet were decoded: what is on the screen is completed, not all drawn again. */
  function picturesCame(): void {
    const now = read();
    if (now === null) return;
    emptyThumbnails = emptyThumbnails.filter(({ ref, holder }) => {
      const picture = pictures.get(ref);
      if (picture === null) return true;
      fillThumbnail(holder, picture, drawPixels);
      return false;
    });
    keepingFocus(() => {
      for (const panel of panels) panel.picturesCame?.(now);
    });
  }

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
    const attackOf = new Map(
      knownAttacks(stateDefs, doc.commandFile).flatMap((attack) =>
        attackAnimations(attack, stateDefs).map(
          (number) =>
            [
              number,
              attack.commands[0]?.name ?? String(attack.state.number),
            ] as const,
        ),
      ),
    );
    // A throw and a projectile show their pictures in several animations: counted on from one to the next.
    const counts = new Map<string, number>();
    for (const animation of boxedAnimations(animations, stateDefs)) {
      const attack = attackOf.get(animation.number) ?? String(animation.number);
      for (const frame of animation.frames) {
        const key = refKey(frame);
        if (names.has(key)) continue;
        const index = (counts.get(attack) ?? 0) + 1;
        counts.set(attack, index);
        const name = t(
          "fighter.pictureOfAttack",
          "{{attack}}, picture {{index}}",
          { attack, index: String(index) },
        );
        names.set(key, name);
      }
    }
    return names;
  }

  const { createPlayer = createWebAudioPlayer } = options;
  const player = createPlayer();

  const context: FighterContext = {
    read,
    apply: options.onChange,
    announce: options.announce,
    pictures,
    decodeImage: options.decodeImage ?? ((file) => decodeImageFile(file)),
    drawPixels,
    thumbnail,
    prepareSound({ files, soundEdits }, request) {
      const { snd = EMPTY_SND } = files;
      return prepareSoundEdit(
        snd,
        soundEdits,
        request,
        options.sndBridgeOptions,
      );
    },
    player,
    nameOf,
    rememberFile: (pixels, fileName) => fileNames.set(pixels, fileName),
    keepFileName(from, to) {
      const name = fileNames.get(from);
      if (name !== undefined) fileNames.set(to, name);
    },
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
    emptyThumbnails = [];
    keepingFocus(() => {
      for (const panel of panels) panel.render(now);
    });
  }

  /** Draws, then gives the focus to what an action asked for, else back to the control the user is on, found by its key. */
  function keepingFocus(draw: () => void): void {
    const active = document.activeElement as HTMLElement | null;
    const held = container.contains(active) ? active?.dataset.focus : undefined;
    const wanted = held === undefined ? nextFocus : [...nextFocus, held];
    nextFocus = [];
    draw();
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
      player.stop();
      for (const panel of panels) panel.destroy?.();
      container.remove();
    },
  };
}
