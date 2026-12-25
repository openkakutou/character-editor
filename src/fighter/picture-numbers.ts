// The two numbers of a picture, given by the app and changed by a maker who
// knows them (backlog item 037). Only a picture brought in this session can
// take another number: one of the opened sheet is referred to by files this
// editor does not read (stories, other characters), and the library has no
// edit that renames a sprite.
import {
  type SpriteEdit,
  mergeSpriteGroups,
  nextAvailableImageIndex,
} from "../sprites/sprite-edits.ts";
import type { Animation, SpriteGroup } from "../wasm/types.ts";
import type { PictureRef } from "./places.ts";
import { sameRef } from "./roster.ts";

const MAX_NUMBER = 65535;

export interface NumberedPictures {
  sheet: readonly SpriteGroup[];
  spriteEdits: readonly SpriteEdit[];
  animations: readonly Animation[];
}

export function spriteExists(
  sheet: readonly SpriteGroup[],
  edits: readonly SpriteEdit[],
): (ref: PictureRef) => boolean {
  const keys = new Set(
    mergeSpriteGroups(sheet, edits).flatMap((group) =>
      group.sprites.map((s) => `${s.group},${s.image}`),
    ),
  );
  return (ref) => keys.has(`${ref.group},${ref.image}`);
}

export function canRenumber(
  sheet: readonly SpriteGroup[],
  edits: readonly SpriteEdit[],
  ref: PictureRef,
): boolean {
  if (!edits.some((e) => e.kind !== "delete" && sameRef(e, ref))) return false;
  return !sheet.some((group) => group.sprites.some((s) => sameRef(s, ref)));
}

/** The first free image number of `group`. */
export function freeImage(
  sheet: readonly SpriteGroup[],
  edits: readonly SpriteEdit[],
  group: number,
): PictureRef {
  const held = mergeSpriteGroups(sheet, edits).find((g) => g.index === group);
  return { group, image: nextAvailableImageIndex(held) };
}

export type RenumberProblem = "notANumber" | "taken" | "inTheSheet";

export function renumberProblem(
  pictures: Pick<NumberedPictures, "sheet" | "spriteEdits">,
  from: PictureRef,
  to: PictureRef,
): RenumberProblem | null {
  const valid = [to.group, to.image].every(
    (n) => Number.isInteger(n) && n >= 0 && n <= MAX_NUMBER,
  );
  if (!valid) return "notANumber";
  if (!canRenumber(pictures.sheet, pictures.spriteEdits, from)) {
    return "inTheSheet";
  }
  if (sameRef(from, to)) return null;
  if (spriteExists(pictures.sheet, pictures.spriteEdits)(to)) return "taken";
  return null;
}

/** The pictures and the animations once `from` is numbered `to`: every frame that shows it follows. Never mutates its input. */
export function renumber(
  pictures: NumberedPictures,
  from: PictureRef,
  to: PictureRef,
): { spriteEdits: SpriteEdit[]; animations: Animation[] } {
  const spriteEdits = pictures.spriteEdits.map((edit) =>
    sameRef(edit, from) ? { ...edit, group: to.group, image: to.image } : edit,
  );
  const animations = pictures.animations.map((animation) => {
    if (!animation.frames.some((frame) => sameRef(frame, from))) {
      return animation;
    }
    return {
      ...animation,
      frames: animation.frames.map((frame) =>
        sameRef(frame, from)
          ? { ...frame, group: to.group, image: to.image }
          : frame,
      ),
    };
  });
  return { spriteEdits, animations };
}
