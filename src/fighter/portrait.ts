// The two portraits of a character (backlog item 037): sprites 9000,0 (25 x 25,
// the lifebar and the squares of the select screen) and 9000,1 (120 x 140, the
// big picture of the select screen), cut out of a picture under a frame.
import type { ClsnBox } from "../wasm/types.ts";
import { type Picture, bodyRect } from "./boxes-from-pixels.ts";

export const PORTRAIT_IDS = ["small", "large"] as const;
export type PortraitId = (typeof PORTRAIT_IDS)[number];

export interface PortraitSpec {
  group: number;
  image: number;
  width: number;
  height: number;
}

export const PORTRAITS: Readonly<Record<PortraitId, PortraitSpec>> = {
  small: { group: 9000, image: 0, width: 25, height: 25 },
  large: { group: 9000, image: 1, width: 120, height: 140 },
};

/** The part of the body's height a head and its shoulders take. */
const HEAD_SHARE = 0.36;
const SMALLEST_FRAME = 8;

/** A frame in the picture's own pixels, from its top left corner. */
export type CropFrame = ClsnBox;

function frameAround(
  centreX: number,
  top: number,
  width: number,
  height: number,
): CropFrame {
  const left = Math.round(centreX - width / 2);
  return { left, top, right: left + width, bottom: top + height };
}

/** The frame proposed on a picture: the head for the small one, the whole body for the large one. */
export function proposeCrop(id: PortraitId, picture: Picture): CropFrame {
  const { width, height } = PORTRAITS[id];
  const body = bodyRect(picture) ?? {
    left: 0,
    top: 0,
    right: picture.width,
    bottom: picture.height,
  };
  const bodyWidth = body.right - body.left;
  const bodyHeight = body.bottom - body.top;
  const centre = (body.left + body.right) / 2;
  if (id === "small") {
    const side = Math.max(
      SMALLEST_FRAME,
      Math.round(Math.max(bodyHeight * HEAD_SHARE, bodyWidth * 0.5)),
    );
    return frameAround(centre, body.top, side, side);
  }
  const ratio = width / height;
  const tall = Math.max(bodyHeight, Math.ceil(bodyWidth / ratio));
  return frameAround(
    centre,
    Math.round(body.top - (tall - bodyHeight) / 2),
    Math.round(tall * ratio),
    tall,
  );
}

/** Keeps a resized frame in the portrait's proportions, from its top left corner. */
export function keepProportions(id: PortraitId, frame: CropFrame): CropFrame {
  const { width, height } = PORTRAITS[id];
  const ratio = width / height;
  const byWidth = frame.right - frame.left;
  const byHeight = (frame.bottom - frame.top) * ratio;
  const wide = Math.max(
    SMALLEST_FRAME,
    Math.round(Math.max(byWidth, byHeight)),
  );
  return {
    left: frame.left,
    top: frame.top,
    right: frame.left + wide,
    bottom: frame.top + Math.max(1, Math.round(wide / ratio)),
  };
}

interface Sum {
  red: number;
  green: number;
  blue: number;
  drawn: number;
  all: number;
}

function sumUnder(
  picture: Picture,
  left: number,
  top: number,
  right: number,
  bottom: number,
): Sum {
  const sum = { red: 0, green: 0, blue: 0, drawn: 0, all: 0 };
  const lastX = Math.max(left + 1, right);
  const lastY = Math.max(top + 1, bottom);
  for (let y = top; y < lastY; y++) {
    for (let x = left; x < lastX; x++) {
      sum.all++;
      if (x < 0 || y < 0 || x >= picture.width || y >= picture.height) continue;
      const at = (y * picture.width + x) * 4;
      if (picture.pixels[at + 3] < 128) continue;
      sum.red += picture.pixels[at];
      sum.green += picture.pixels[at + 1];
      sum.blue += picture.pixels[at + 2];
      sum.drawn++;
    }
  }
  return sum;
}

/**
 * The portrait under `frame`. A pixel is drawn or not, never half: a sheet of
 * 256 colours has no partial transparency. Enlarged, each pixel is repeated
 * (pixel art stays sharp and keeps its colours); reduced, the pixels under
 * one are averaged.
 */
export function cutPortrait(
  id: PortraitId,
  picture: Picture,
  frame: CropFrame,
): { pixels: Uint8Array; width: number; height: number } {
  const { width, height } = PORTRAITS[id];
  const pixels = new Uint8Array(width * height * 4);
  const stepX = (frame.right - frame.left) / width;
  const stepY = (frame.bottom - frame.top) / height;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sum = sumUnder(
        picture,
        Math.floor(frame.left + x * stepX),
        Math.floor(frame.top + y * stepY),
        Math.floor(frame.left + (x + 1) * stepX),
        Math.floor(frame.top + (y + 1) * stepY),
      );
      if (sum.drawn * 2 < sum.all || sum.drawn === 0) continue;
      const at = (y * width + x) * 4;
      pixels[at] = Math.round(sum.red / sum.drawn);
      pixels[at + 1] = Math.round(sum.green / sum.drawn);
      pixels[at + 2] = Math.round(sum.blue / sum.drawn);
      pixels[at + 3] = 255;
    }
  }
  return { pixels, width, height };
}
