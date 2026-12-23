import type { ClsnBox, Frame, Sprite } from "../wasm/types.ts";
// One box for a whole Animation (backlog item 031): the union of every
// frame's sprite, placed on a fixed origin, so the axis stays still from
// frame to frame and a frame's offset and flip move or mirror it, instead of
// each frame being fitted to the stage on its own. Pure, from sprite metadata
// only (width, height, axis) -- no pixel is decoded to size it. Shared by the
// three stages and the GIF export.
//
// Placement rule, grounded in Ikemen GO (~/.cache/ikemen-go-ref/src @54d4148a):
// - anim.go (frame parser, ~l.73-82): an `H`/`V` flag sets the frame's
//   Hscale/Vscale to -1 *and* negates its Xoffset/Yoffset.
// - anim.go `Animation.Draw` (~l.1056-1150): the offset is multiplied by the
//   same sign (`xoff = xs * xoffBase`, `xs` carrying Hscale), so the two
//   negations cancel: the offset is not mirrored by a flip. The sprite is then
//   drawn from `x = -x + Abs(xs) * spr.Offset[0]` (the axis), i.e. its axis
//   lands at origin + offset whatever the flip.
// - render.go `initRenderSpriteQuad` (~l.896-905) and render_gl33.go (~l.803-806):
//   with `xts < 0` the quad runs from `rp.x` to `rp.x + xts*width`, i.e.
//   leftwards, so the image is mirrored about the axis (same for y with `ys`).
// - char.go `DebugClsn.Add` (~l.179-226): collision boxes are placed from the
//   character's origin and its `facing`, never from the frame's offset or flip,
//   and are not mirrored by a frame's H/V flag.
// Not modelled: a frame's own scale and angle (Ikemen GO `Xscale`, `Yscale`,
// `Angle` columns of an .air line) and the "phantom pixel" adjustment of
// storyboards: the `character` library's `Frame` carries neither, so the
// bridge gives this app no value for them.
/** A frame with nothing to draw: no sprite (a negative group or image, as on a 3D frame). */
function isBlankFrame(frame: Frame): boolean {
  return frame.group < 0 || frame.image < 0;
}

/** Where one frame's sprite rectangle sits in the box, and how its pixels are mirrored inside it. */
export interface FramePlacement {
  /** Left edge of the sprite rectangle, in box pixels. */
  x: number;
  /** Top edge of the sprite rectangle, in box pixels. */
  y: number;
  width: number;
  height: number;
  flipH: boolean;
  flipV: boolean;
}

export interface AnimationBox {
  width: number;
  height: number;
  /** The fixed origin (the axis of every frame at offset 0), in box pixels; may lie outside the box unless `includeOrigin` was set. */
  originX: number;
  originY: number;
  /** Same length and order as the source frames; `null` for a frame with nothing to draw. */
  placements: (FramePlacement | null)[];
}

/** Room kept around the origin when the axis mark is shown, so its arms and ground line are not cut by the box's edge. */
export const ORIGIN_MARK_RADIUS = 4;

export interface AnimationBoxOptions {
  /** Grow the box to hold every collision box (shown in the stages, absent from the GIF). */
  includeClsn: boolean;
  /** Grow the box to hold the origin and `ORIGIN_MARK_RADIUS` pixels around it (the stages draw an axis mark there). */
  includeOrigin: boolean;
}

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function placeSprite(frame: Frame, sprite: Sprite): Bounds {
  const flipH = frame.flip.includes("H");
  const flipV = frame.flip.includes("V");
  const left = flipH
    ? frame.x - (sprite.width - sprite.axisX)
    : frame.x - sprite.axisX;
  const top = flipV
    ? frame.y - (sprite.height - sprite.axisY)
    : frame.y - sprite.axisY;
  return { left, top, right: left + sprite.width, bottom: top + sprite.height };
}

function normalized(box: ClsnBox): Bounds {
  return {
    left: Math.min(box.left, box.right),
    right: Math.max(box.left, box.right),
    top: Math.min(box.top, box.bottom),
    bottom: Math.max(box.top, box.bottom),
  };
}

export function composeAnimationBox(
  frames: readonly Frame[],
  spriteByKey: ReadonlyMap<string, Sprite>,
  options: AnimationBoxOptions,
): AnimationBox {
  const rects = frames.map((frame) => {
    if (isBlankFrame(frame)) return null;
    const sprite = spriteByKey.get(`${frame.group},${frame.image}`);
    if (!sprite) return null;
    return placeSprite(frame, sprite);
  });

  const all: Bounds[] = [];
  if (options.includeOrigin) {
    all.push({
      left: -ORIGIN_MARK_RADIUS,
      top: -ORIGIN_MARK_RADIUS,
      right: ORIGIN_MARK_RADIUS + 1,
      bottom: ORIGIN_MARK_RADIUS + 1,
    });
  }
  frames.forEach((frame, index) => {
    const rect = rects[index];
    if (rect === null) return;
    all.push(rect);
    if (options.includeClsn) {
      for (const clsn of [...frame.clsn1, ...frame.clsn2])
        all.push(normalized(clsn));
    }
  });

  if (all.length === 0 || rects.every((rect) => rect === null)) {
    return {
      width: 1,
      height: 1,
      originX: 0,
      originY: 0,
      placements: rects.map(() => null),
    };
  }

  const left = Math.min(...all.map((b) => b.left));
  const top = Math.min(...all.map((b) => b.top));
  const right = Math.max(...all.map((b) => b.right));
  const bottom = Math.max(...all.map((b) => b.bottom));

  const placements = frames.map((frame, index) => {
    const rect = rects[index];
    if (rect === null) return null;
    return {
      x: rect.left - left,
      y: rect.top - top,
      width: rect.right - rect.left,
      height: rect.bottom - rect.top,
      flipH: frame.flip.includes("H"),
      flipV: frame.flip.includes("V"),
    };
  });

  return {
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
    originX: 0 - left,
    originY: 0 - top,
    placements,
  };
}
