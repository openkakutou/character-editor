// The pure math of a 3D frame's preview (`character`'s
// docs/3d-character-extension.md, sections 2 to 5): which time of a clip to
// sample, where the model goes, how facing and palette slots apply. No
// three.js here, so it runs and is tested without WebGL.
import type { GlbCharacterExtension } from "./glb-info.ts";

export type Facing = 1 | -1;

/**
 * The preview canvas: one character unit is one pixel, and the character's
 * axis (character position (0, 0), where Clsn boxes are measured from) sits
 * at (`axisX`, `axisY`) in it, leaving room above the floor for the body.
 */
export const PREVIEW_LAYOUT = {
  width: 480,
  height: 480,
  axisX: 240,
  axisY: 360,
} as const;

export interface PreviewLayout {
  width: number;
  height: number;
  axisX: number;
  axisY: number;
}

/** The time of the clip to display: `tick` / 60 s, a tick past the end holding the last pose. */
export function poseSeconds(tick: number, clipDuration: number): number {
  const seconds = tick / 60;
  if (seconds < 0) return 0;
  return Math.min(seconds, clipDuration);
}

export interface ModelPlacement {
  /** Character units per glTF unit. */
  scale: number;
  /** Added to the model's glTF coordinates, before scaling, to put `groundOrigin` on the axis. */
  offset: [number, number, number];
  /** Rotation about the vertical axis through the axis point: 180 degrees for facing -1, never a mirror. */
  rotationY: number;
}

export function modelPlacement(
  character: GlbCharacterExtension,
  facing: Facing,
): ModelPlacement {
  const [x, y, z] = character.groundOrigin;
  const rotationY = facing === -1 ? Math.PI : 0;
  return {
    scale: character.scale,
    offset: [-x, -y, -z],
    rotationY,
  };
}

/** The orthographic camera bounds, in character units, along the model's Z axis (Y up). */
export function orthographicFrustum(layout: PreviewLayout): {
  left: number;
  right: number;
  top: number;
  bottom: number;
} {
  return {
    left: -layout.axisX,
    right: layout.width - layout.axisX,
    top: layout.axisY,
    bottom: layout.axisY - layout.height,
  };
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A Clsn box as displayed for `facing`: mirrored about the axis for -1. Display only, never stored. */
export function mirrorBoxForFacing(box: Box, facing: Facing): Box {
  if (facing === 1) return box;
  return {
    left: -box.right,
    top: box.top,
    right: -box.left,
    bottom: box.bottom,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The material index a glTF mesh primitive uses under a `KHR_materials_variants`
 * variant: the mapping that lists the variant, else the primitive's own
 * material. `variantIndex` null means the default materials.
 */
export function primitiveMaterialIndex(
  primitive: unknown,
  variantIndex: number | null,
): number | undefined {
  if (!isRecord(primitive)) return undefined;
  const fallback =
    typeof primitive.material === "number" ? primitive.material : undefined;
  if (variantIndex === null) return fallback;
  const extensions = primitive.extensions;
  if (!isRecord(extensions)) return fallback;
  const variants = extensions.KHR_materials_variants;
  if (!isRecord(variants) || !Array.isArray(variants.mappings)) return fallback;
  for (const mapping of variants.mappings) {
    if (!isRecord(mapping)) continue;
    if (!Array.isArray(mapping.variants)) continue;
    if (!mapping.variants.includes(variantIndex)) continue;
    if (typeof mapping.material === "number") return mapping.material;
  }
  return fallback;
}

/** How many palette slots the preview offers: the highest `palN` variant, or the character's palette count when larger; at least 1. */
export function paletteSlotCount(
  variants: readonly string[],
  characterPaletteCount: number,
): number {
  let highest = 1;
  for (const name of variants) {
    const match = /^pal(\d+)$/i.exec(name);
    if (match === null) continue;
    highest = Math.max(highest, Number(match[1]));
  }
  return Math.max(highest, characterPaletteCount);
}
