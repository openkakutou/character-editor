// What the panels of the Fighter section share.
import type {
  CharacterDocument,
  DocumentChange,
} from "../document/character-document.ts";
import type { InlineError } from "../problems/inline-error.ts";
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
  /** "Walking 2", "Punch 1", or the name of its file. */
  nameOf(ref: PictureRef): string;
  /** Remembers the name of the file a picture came from, for this session. */
  rememberFile(pixels: Uint8Array, fileName: string): void;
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

/** A small drawing of a picture; empty until its pixels are known. */
export function makeThumbnail(
  picture: Picture | null,
  drawPixels: DrawPixels,
): HTMLElement {
  const holder = make("span", "fighter-thumb");
  const canvas = document.createElement("canvas");
  canvas.className = "fighter-thumb__canvas";
  canvas.setAttribute("aria-hidden", "true");
  holder.append(canvas);
  if (picture === null) {
    canvas.hidden = true;
    return holder;
  }
  drawPixels(canvas, picture.pixels, picture.width, picture.height);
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
