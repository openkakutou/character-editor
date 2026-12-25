// What the panels of the Fighter section share.
import type {
  CharacterDocument,
  DocumentChange,
} from "../document/character-document.ts";
import type { InlineError } from "../problems/inline-error.ts";
import type { SoundPlayer } from "../sounds/sound-browser.ts";
import type {
  PrepareSoundEditResult,
  SoundEditRequest,
} from "../sounds/sound-editing.ts";
import type { ImageDecodeResult } from "../sprites/image-decode.ts";
import type { Picture } from "./boxes-from-pixels.ts";
import type { PictureSource } from "./picture-source.ts";
import type { PictureRef } from "./places.ts";
import type { Roster } from "./roster.ts";

export type DrawPixels = (
  canvas: HTMLCanvasElement,
  pixels: Uint8Array,
  width: number,
  height: number,
) => void;

/** The character as one drawing of the section sees it. */
export interface FighterReading {
  doc: CharacterDocument;
  roster: Roster;
}

export interface FighterContext {
  /** The character now, or `null` when none is open. */
  read(): FighterReading | null;
  /** Applies one action as one undo step; everything is drawn again. */
  apply(change: DocumentChange, label: string): void;
  /** Says what an action did, for those who do not see the screen change. */
  announce(message: string): void;
  pictures: PictureSource;
  decodeImage: (file: File) => Promise<ImageDecodeResult>;
  drawPixels: DrawPixels;
  /** A small drawing of a picture; one whose pixels are not known yet is drawn when they come. */
  thumbnail(ref: PictureRef): HTMLElement;
  /** Checks a sound against the character's own file, or against the empty one it is given. */
  prepareSound(
    doc: CharacterDocument,
    request: SoundEditRequest,
  ): Promise<PrepareSoundEditResult>;
  player: SoundPlayer;
  /** "Walking 2", "Punch 1", or the name of its file. */
  nameOf(ref: PictureRef): string;
  /** Remembers the name of the file a picture came from, for this session. */
  rememberFile(pixels: Uint8Array, fileName: string): void;
  /** Pixels made from others keep the name of their file. */
  keepFileName(from: Uint8Array, to: Uint8Array): void;
  createError(key: string, onDismiss: () => void): InlineError;
  openAnimation(number: number): void;
  openState(number: number): void;
  /** Gives the focus to the control carrying this key once everything is drawn again. */
  focusNext(...keys: string[]): void;
}

/** One numbered part of the section. */
export interface FighterPanel {
  readonly element: HTMLElement;
  render(reading: FighterReading): void;
  /** Pixels of the opened sheet came: draws again what is measured or cut out of them. Absent, the thumbnails say it all. */
  picturesCame?(reading: FighterReading): void;
  destroy?(): void;
}

export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function makeButton(
  action: string,
  variant: "primary" | "secondary" | "ghost",
  text: string,
): HTMLElement {
  const button = document.createElement("wuik-button");
  button.setAttribute("variant", variant);
  button.dataset.action = action;
  button.textContent = text;
  return button;
}

export function makeSelect(
  field: string,
  label: string,
  options: readonly (readonly [string, string])[],
  value: string,
  onChange: (value: string) => void,
): HTMLElement {
  const select = document.createElement("wuik-select");
  select.dataset.field = field;
  select.setAttribute("label", label);
  for (const [optionValue, text] of options) {
    const option = document.createElement("option");
    option.value = optionValue;
    option.textContent = text;
    select.append(option);
  }
  select.setAttribute("value", value);
  select.addEventListener("wuik-change", (event) => {
    onChange((event as CustomEvent<{ value: string }>).detail.value);
  });
  return select;
}

/**
 * Tells the choice once it is made. On a closed list each arrow or letter
 * changes the value on its way to the one wanted: those wait for Enter or
 * for the focus to leave; a choice in the open list is taken at once.
 */
export function onceChosen(
  select: HTMLElement,
  choose: (value: string) => void,
): void {
  let passing = false;
  let waitingFor: string | null = null;
  const settle = () => {
    if (waitingFor === null) return;
    const value = waitingFor;
    waitingFor = null;
    choose(value);
  };
  select.addEventListener("keydown", (event) => {
    const opens = event.key === " " || event.altKey;
    passing = !opens;
    if (event.key !== "Enter" || waitingFor === null) return;
    event.preventDefault();
    settle();
  });
  select.addEventListener("pointerdown", () => {
    passing = false;
  });
  select.addEventListener("focusout", settle);
  select.addEventListener("wuik-change", (event) => {
    waitingFor = (event as CustomEvent<{ value: string }>).detail.value;
    if (!passing) settle();
  });
}

/** Draws a picture in the holder `makeThumbnail` made. */
export function fillThumbnail(
  holder: HTMLElement,
  picture: Omit<Picture, "axisX" | "axisY">,
  drawPixels: DrawPixels,
): void {
  const canvas = holder.querySelector("canvas");
  if (canvas === null) return;
  canvas.hidden = false;
  drawPixels(canvas, picture.pixels, picture.width, picture.height);
}

/** The place of a small drawing of a picture, empty until it is filled. */
export function makeThumbnail(): HTMLElement {
  const holder = make("span", "fighter-thumb");
  const canvas = document.createElement("canvas");
  canvas.className = "fighter-thumb__canvas";
  canvas.setAttribute("aria-hidden", "true");
  canvas.hidden = true;
  holder.append(canvas);
  return holder;
}

/** The title and the sentence that head a panel; the sentence may be empty. */
export function makePanel(name: string): {
  element: HTMLElement;
  setText(title: string, hint: string): void;
  body: HTMLElement;
} {
  const element = make("section", "fighter-panel");
  element.dataset.panel = name;
  const title = make("h2", "editor-title");
  title.id = `fighter-${name}-title`;
  element.setAttribute("aria-labelledby", title.id);
  const hint = make("p", "fighter-panel__hint");
  const body = make("div", "fighter-panel__body");
  element.append(title, hint, body);
  return {
    element,
    body,
    setText(titleText, hintText) {
      title.textContent = titleText;
      hint.textContent = hintText;
    },
  };
}
