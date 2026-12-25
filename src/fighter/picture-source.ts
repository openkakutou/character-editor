// The pixels of the pictures the Fighter section draws and measures: those
// brought in this session are in the document, those of the opened sheet are
// decoded by the library, in one call for all that were asked together.
import type { CharacterDocument } from "../document/character-document.ts";
import { mergeSpriteGroups, spriteEditFor } from "../sprites/sprite-edits.ts";
import type { SpritePixelResult } from "../wasm/bridge.ts";
import type { Sprite } from "../wasm/types.ts";
import type { Picture } from "./boxes-from-pixels.ts";
import type { PictureRef } from "./places.ts";
import { refKey } from "./roster.ts";

export interface PictureSourceOptions {
  getDocument: () => CharacterDocument | null;
  resolvePixels: (
    sheet: Uint8Array,
    refs: readonly (readonly [number, number])[],
  ) => Promise<SpritePixelResult[]>;
  /** Called when pictures of the sheet were decoded: what shows them can draw them. */
  onReady: () => void;
  onEngineFailure: (error: unknown) => void;
}

export interface PictureSource {
  /** The picture if its pixels are known; else `null`, and they are asked for. */
  get(ref: PictureRef): Picture | null;
  /** Waits until the pixels of `refs` are known (or cannot be). */
  load(refs: readonly PictureRef[]): Promise<void>;
}

interface Decoded {
  pixels: Uint8Array;
  width: number;
  height: number;
}

export function createPictureSource(
  options: PictureSourceOptions,
): PictureSource {
  let sheet: Uint8Array | null = null;
  let decoded = new Map<string, Decoded | null>();
  let asked: PictureRef[] = [];
  let batch: Promise<void> | null = null;

  /** Another character: nothing decoded before is its own. */
  function followSheet(doc: CharacterDocument): void {
    if (doc.files.sff === sheet) return;
    sheet = doc.files.sff;
    decoded = new Map();
    asked = [];
  }

  /** The sprites by their numbers, for the document they were last asked of: a sheet holds thousands. */
  let sprites = new Map<string, Sprite>();
  let spritesOf: CharacterDocument | null = null;

  function spriteOf(
    doc: CharacterDocument,
    ref: PictureRef,
  ): Sprite | undefined {
    if (spritesOf !== doc) {
      spritesOf = doc;
      const groups = mergeSpriteGroups(doc.character.sprites, doc.spriteEdits);
      sprites = new Map(
        groups.flatMap((g) => g.sprites.map((s) => [refKey(s), s] as const)),
      );
    }
    return sprites.get(refKey(ref));
  }

  function known(ref: PictureRef): Decoded | null | undefined {
    const doc = options.getDocument();
    if (doc === null) return null;
    followSheet(doc);
    const edit = spriteEditFor(doc.spriteEdits, ref);
    if (edit !== undefined) return edit;
    return decoded.get(refKey(ref));
  }

  async function decodeAsked(): Promise<void> {
    // The refs asked while one screen is drawn go in one call, and the screen
    // is shown first: a sheet of 30 MB takes half a second to be read.
    await new Promise((resolve) => setTimeout(resolve));
    const refs = asked;
    const from = sheet;
    asked = [];
    batch = null;
    if (from === null || refs.length === 0) return;
    let results: SpritePixelResult[];
    try {
      results = await options.resolvePixels(
        from,
        refs.map((ref) => [ref.group, ref.image] as const),
      );
    } catch (error) {
      // Not kept as undecodable: asked again once the engine is back.
      options.onEngineFailure(error);
      return;
    }
    if (from !== sheet) return;
    refs.forEach((ref, index) => {
      const result = results[index];
      decoded.set(refKey(ref), result?.ok ? result : null);
    });
    options.onReady();
  }

  function ask(ref: PictureRef): Promise<void> {
    if (!asked.some((other) => refKey(other) === refKey(ref))) asked.push(ref);
    batch ??= decodeAsked();
    return batch;
  }

  return {
    get(ref) {
      const doc = options.getDocument();
      const found = known(ref);
      if (doc === null || found === null) return null;
      if (found === undefined) {
        void ask(ref);
        return null;
      }
      const sprite = spriteOf(doc, ref);
      if (sprite === undefined) return null;
      const { pixels, width, height } = found;
      return {
        pixels,
        width,
        height,
        axisX: sprite.axisX,
        axisY: sprite.axisY,
      };
    },
    async load(refs) {
      const unknown = refs.filter((ref) => known(ref) === undefined);
      await Promise.all(unknown.map(ask));
    },
  };
}
