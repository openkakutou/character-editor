// The boxes proposed from a picture's own opaque pixels (backlog item 037):
// where the body is, and where the picture of a blow reaches out. A proposal
// is a start the maker moves, so the rules are few and said here.
import type { ClsnBox } from "../wasm/types.ts";

export interface Picture {
  /** Row-major RGBA, straight alpha. */
  pixels: Uint8Array;
  width: number;
  height: number;
  axisX: number;
  axisY: number;
}

/** From this alpha a pixel counts as drawn. */
const OPAQUE = 128;
/** A side column with less than this share of the tallest column is an arm, a hair, a weapon: not the body. */
const BODY_SHARE = 0.35;
/** A blow that sticks out by less than this shows no reach. */
const MIN_REACH = 3;
const MIN_HIT_HEIGHT = 8;

function isDrawn(picture: Picture, x: number, y: number): boolean {
  return picture.pixels[(y * picture.width + x) * 4 + 3] >= OPAQUE;
}

/** How many pixels are drawn in each column. */
function columnCounts(picture: Picture): number[] {
  const counts = new Array<number>(picture.width).fill(0);
  for (let y = 0; y < picture.height; y++) {
    for (let x = 0; x < picture.width; x++) {
      if (isDrawn(picture, x, y)) counts[x]++;
    }
  }
  return counts;
}

interface PixelRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The smallest rectangle holding the drawn pixels of the columns from `left` to `right` (excluded), or `null` when none is. */
function drawnRect(
  picture: Picture,
  left: number,
  right: number,
): PixelRect | null {
  const rect = { left: right, top: picture.height, right: left, bottom: 0 };
  for (let y = 0; y < picture.height; y++) {
    for (let x = left; x < right; x++) {
      if (!isDrawn(picture, x, y)) continue;
      rect.left = Math.min(rect.left, x);
      rect.right = Math.max(rect.right, x + 1);
      rect.top = Math.min(rect.top, y);
      rect.bottom = Math.max(rect.bottom, y + 1);
    }
  }
  return rect.right > rect.left ? rect : null;
}

/** From the pixels of a picture to the coordinates of a collision box, counted from its axis. */
function fromAxis(picture: Picture, rect: PixelRect): ClsnBox {
  return {
    left: rect.left - picture.axisX,
    top: rect.top - picture.axisY,
    right: rect.right - picture.axisX,
    bottom: rect.bottom - picture.axisY,
  };
}

/** The columns the body stands on, arms and weapons left out; `null` for a picture with nothing drawn. */
export function bodyRect(picture: Picture): PixelRect | null {
  const counts = columnCounts(picture);
  const tallest = Math.max(0, ...counts);
  if (tallest === 0) return null;
  const isBody = (count: number) => count >= tallest * BODY_SHARE;
  const first = counts.findIndex(isBody);
  const last = counts.map(isBody).lastIndexOf(true);
  return drawnRect(picture, first, last + 1);
}

/** The body box (hurt box) proposed for a picture. */
export function proposeBodyBox(picture: Picture): ClsnBox | null {
  const rect = bodyRect(picture);
  return rect === null ? null : fromAxis(picture, rect);
}

/** How far to the front (the right) the picture is drawn, from its axis. */
export function reach(picture: Picture): number {
  const last = columnCounts(picture)
    .map((count) => count > 0)
    .lastIndexOf(true);
  return last === -1 ? 0 : last + 1 - picture.axisX;
}

/** The picture that reaches the furthest, the last of those that reach as far (the arm is out, then stays): the blow, unless the maker says another. */
export function proposeBlow(pictures: readonly Picture[]): number {
  const reaches = pictures.map(reach);
  return Math.max(0, reaches.lastIndexOf(Math.max(...reaches)));
}

export interface HitBoxProposal {
  box: ClsnBox;
  /** False when nothing sticks out in front of the standing body: the box is only put in front of it. */
  reachesOut: boolean;
}

/**
 * The attack box (hit box) proposed on the picture of a blow: from the front of
 * the standing body to the furthest drawn pixel, as high as the outer half of
 * what sticks out (the fist, not the shoulder behind it).
 */
export function proposeHitBox(
  blow: Picture,
  standing: Picture | null,
): HitBoxProposal | null {
  const body = bodyRect(blow);
  if (body === null) return null;
  const standingBody = standing === null ? null : proposeBodyBox(standing);
  const front =
    standingBody === null ? body.right - blow.axisX : standingBody.right;
  const furthest = reach(blow);
  if (furthest - front < MIN_REACH) {
    return { box: inFrontOf(fromAxis(blow, body)), reachesOut: false };
  }
  const middle = Math.floor((front + furthest) / 2) + blow.axisX;
  const limb = drawnRect(blow, Math.max(0, middle), blow.width);
  if (limb === null) {
    return { box: inFrontOf(fromAxis(blow, body)), reachesOut: false };
  }
  const box = fromAxis(blow, limb);
  return {
    box: atLeastTall({ ...box, left: front, right: furthest }),
    reachesOut: true,
  };
}

function atLeastTall(box: ClsnBox): ClsnBox {
  const lacking = MIN_HIT_HEIGHT - (box.bottom - box.top);
  if (lacking <= 0) return box;
  const above = Math.ceil(lacking / 2);
  return { ...box, top: box.top - above, bottom: box.bottom + lacking - above };
}

/** A box over the upper front of a body that nothing sticks out of. */
function inFrontOf(body: ClsnBox): ClsnBox {
  const width = body.right - body.left;
  const height = body.bottom - body.top;
  return {
    left: body.right - Math.round(width / 3),
    top: body.top + Math.round(height * 0.2),
    right: body.right + Math.round(width / 3),
    bottom: body.top + Math.round(height * 0.5),
  };
}

/** Whether the picture has a background: no transparent pixel, so the game would draw a rectangle. */
export function hasBackground(picture: Picture): boolean {
  for (let i = 3; i < picture.pixels.length; i += 4) {
    if (picture.pixels[i] < OPAQUE) return false;
  }
  return picture.pixels.length > 0;
}
