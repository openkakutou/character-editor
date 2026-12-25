// Pictures drawn facing left, turned all at once (backlog item 038): the game
// draws a fighter facing right and mirrors it by itself.
import type { SpriteEdit } from "../sprites/sprite-edits.ts";
import type { Animation, ClsnBox } from "../wasm/types.ts";
import { refKey } from "./roster.ts";

function mirrored(pixels: Uint8Array, width: number): Uint8Array {
  const out = new Uint8Array(pixels.length);
  const row = width * 4;
  for (let start = 0; start < pixels.length; start += row) {
    for (let x = 0; x < width; x++) {
      const from = start + x * 4;
      out.set(pixels.subarray(from, from + 4), start + (width - 1 - x) * 4);
    }
  }
  return out;
}

function mirroredBox(box: ClsnBox): ClsnBox {
  // `0 -` and not `-`: a box at 0 would be written -0.
  return { ...box, left: 0 - box.right, right: 0 - box.left };
}

/** A hit box is in front: drawn on a fist that was behind it turns, put in front of the body it is right already. */
function hitBoxInFront(box: ClsnBox): ClsnBox {
  return box.left + box.right < 0 ? mirroredBox(box) : box;
}

/** Turns every picture brought in the session about its axis, with its boxes wherever it is shown. Never mutates its input. */
export function turnPictures(
  edits: readonly SpriteEdit[],
  animations: readonly Animation[],
): { spriteEdits: SpriteEdit[]; animations: Animation[] } {
  const turned = new Set<string>();
  const spriteEdits = edits.map((edit) => {
    if (edit.kind !== "add" && edit.kind !== "replace") return edit;
    turned.add(refKey(edit));
    const { axisX } = edit;
    return {
      ...edit,
      pixels: mirrored(edit.pixels, edit.width),
      ...(axisX === undefined ? {} : { axisX: edit.width - axisX }),
    };
  });
  return {
    spriteEdits,
    animations: animations.map((animation) => {
      if (!animation.frames.some((frame) => turned.has(refKey(frame)))) {
        return animation;
      }
      return {
        ...animation,
        frames: animation.frames.map((frame) =>
          turned.has(refKey(frame))
            ? {
                ...frame,
                clsn1: frame.clsn1.map(hitBoxInFront),
                clsn2: frame.clsn2.map(mirroredBox),
              }
            : frame,
        ),
      };
    }),
  };
}
