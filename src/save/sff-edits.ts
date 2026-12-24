// The sprite edits of a session as `character`'s `saveSff` takes them (its
// docs/wasm.md): a JSON list of edits applied in order, whose pictures are
// positions in a list of buffers, so that no pixel goes through JSON. The
// browser keeps one pending edit per sprite and does not know the sheet, the
// library does: a picture over a sprite the sheet holds is a `replace`, over a
// number it lacks an `add`; the delete of a sprite that was only added in the
// session is nothing to write.
import type { SpriteEdit } from "../sprites/sprite-edits.ts";
import type { SpriteGroup } from "../wasm/types.ts";

/** The picture of a sprite as the sheet draws it, to write again under a new axis. */
export interface SpritePicture {
  pixels: Uint8Array;
  width: number;
  height: number;
}

interface LibraryEdit {
  kind: "add" | "replace" | "delete";
  group: number;
  image: number;
  width?: number;
  height?: number;
  axisX?: number;
  axisY?: number;
  colors?: "rgba";
  pixels?: number;
}

function key(group: number, image: number): string {
  return `${group},${image}`;
}

function sheetHolds(sheet: readonly SpriteGroup[]): Set<string> {
  return new Set(
    sheet.flatMap((g) => g.sprites.map((s) => key(s.group, s.image))),
  );
}

/** The `[group, image]` of each sprite of the sheet that a move edit names: their pictures are read from the sheet to be written again. */
export function movedSprites(
  sheet: readonly SpriteGroup[],
  edits: readonly SpriteEdit[],
): [number, number][] {
  const held = sheetHolds(sheet);
  return edits
    .filter((e) => e.kind === "move" && held.has(key(e.group, e.image)))
    .map((e) => [e.group, e.image]);
}

export function toSffEdits(
  sheet: readonly SpriteGroup[],
  edits: readonly SpriteEdit[],
  pictures: ReadonlyMap<string, SpritePicture>,
): { json: string; buffers: Uint8Array[] } {
  const held = sheetHolds(sheet);
  const list: LibraryEdit[] = [];
  const buffers: Uint8Array[] = [];

  function withPicture(
    kind: "add" | "replace",
    edit: SpriteEdit,
    picture: SpritePicture,
    axis?: { axisX?: number; axisY?: number },
  ): void {
    buffers.push(picture.pixels);
    const out: LibraryEdit = {
      kind,
      group: edit.group,
      image: edit.image,
      width: picture.width,
      height: picture.height,
      colors: "rgba",
      pixels: buffers.length - 1,
    };
    if (axis?.axisX !== undefined) out.axisX = axis.axisX;
    if (axis?.axisY !== undefined) out.axisY = axis.axisY;
    list.push(out);
  }

  for (const edit of edits) {
    const inSheet = held.has(key(edit.group, edit.image));
    if (edit.kind === "delete") {
      if (inSheet)
        list.push({ kind: "delete", group: edit.group, image: edit.image });
      continue;
    }
    if (edit.kind === "move") {
      const picture = pictures.get(key(edit.group, edit.image));
      if (inSheet && picture !== undefined) {
        withPicture("replace", edit, picture, edit);
      }
      continue;
    }
    withPicture(inSheet ? "replace" : "add", edit, edit, edit);
  }
  return { json: JSON.stringify(list), buffers };
}
