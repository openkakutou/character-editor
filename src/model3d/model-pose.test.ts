import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseGlbInfo } from "./glb-info.ts";
import {
  PREVIEW_LAYOUT,
  mirrorBoxForFacing,
  modelPlacement,
  orthographicFrustum,
  paletteSlotCount,
  poseSeconds,
  primitiveMaterialIndex,
} from "./model-pose.ts";

const mannequinPath = path.resolve(
  import.meta.dirname,
  "testdata",
  "mannequin",
  "mannequin.glb",
);

function mannequinJson(): {
  meshes: { primitives: unknown[] }[];
} {
  const bytes = new Uint8Array(readFileSync(mannequinPath));
  const length = new DataView(bytes.buffer).getUint32(12, true);
  const text = new TextDecoder().decode(bytes.subarray(20, 20 + length));
  return JSON.parse(text);
}

describe("poseSeconds", () => {
  it("samples the clip at tick / 60 seconds", () => {
    expect(poseSeconds(30, 2)).toBe(0.5);
    expect(poseSeconds(0, 2)).toBe(0);
  });

  it("holds the last pose for a tick past the end of the clip", () => {
    expect(poseSeconds(600, 1.25)).toBe(1.25);
  });

  it("never goes before the start", () => {
    expect(poseSeconds(-5, 1)).toBe(0);
  });
});

describe("modelPlacement", () => {
  const character = {
    scale: 93,
    groundOrigin: [0.5, 0.1, -0.25] as [number, number, number],
    rootBone: "root",
  };

  it("scales glTF units to character units and puts groundOrigin on the axis", () => {
    const placement = modelPlacement(character, 1);
    expect(placement.scale).toBe(93);
    expect(placement.offset).toEqual([-0.5, -0.1, 0.25]);
    expect(placement.rotationY).toBe(0);
  });

  it("turns the model 180 degrees about the vertical axis for facing -1, without mirroring", () => {
    const placement = modelPlacement(character, -1);
    expect(placement.rotationY).toBe(Math.PI);
    expect(placement.scale).toBe(93);
  });
});

describe("orthographicFrustum", () => {
  it("puts the character axis at the layout's axis point, one unit per pixel", () => {
    const frustum = orthographicFrustum(PREVIEW_LAYOUT);
    expect(frustum.left).toBe(-PREVIEW_LAYOUT.axisX);
    expect(frustum.right - frustum.left).toBe(PREVIEW_LAYOUT.width);
    expect(frustum.top).toBe(PREVIEW_LAYOUT.axisY);
    expect(frustum.top - frustum.bottom).toBe(PREVIEW_LAYOUT.height);
  });
});

describe("mirrorBoxForFacing", () => {
  const box = { left: -10, top: -60, right: 40, bottom: -20 };

  it("leaves a box alone for facing 1", () => {
    expect(mirrorBoxForFacing(box, 1)).toEqual(box);
  });

  it("mirrors x about the axis for facing -1 and keeps left < right", () => {
    expect(mirrorBoxForFacing(box, -1)).toEqual({
      left: -40,
      top: -60,
      right: 10,
      bottom: -20,
    });
  });
});

describe("primitiveMaterialIndex with the mannequin's real JSON", () => {
  const [body, joints] = mannequinJson().meshes[0].primitives;

  it("uses the primitive's own material when no variant is chosen", () => {
    expect(primitiveMaterialIndex(body, null)).toBe(0);
    expect(primitiveMaterialIndex(joints, null)).toBe(1);
  });

  it("uses the material mapped to the chosen variant, per primitive", () => {
    expect(primitiveMaterialIndex(body, 1)).toBe(2);
    expect(primitiveMaterialIndex(joints, 1)).toBe(3);
    expect(primitiveMaterialIndex(body, 0)).toBe(0);
  });

  it("falls back to the default material for a variant the primitive does not list", () => {
    expect(primitiveMaterialIndex(body, 7)).toBe(0);
  });

  it("returns undefined for a primitive without any material", () => {
    expect(primitiveMaterialIndex({}, 1)).toBeUndefined();
  });
});

describe("paletteSlotCount", () => {
  it("counts the highest palN variant of the mannequin", () => {
    const parsed = parseGlbInfo(new Uint8Array(readFileSync(mannequinPath)));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(paletteSlotCount(parsed.info.variants, 0)).toBe(2);
  });

  it("takes the character's palette count when it is larger", () => {
    expect(paletteSlotCount(["PAL1"], 4)).toBe(4);
  });

  it("is 1 for a model with no palette variant and no palette file", () => {
    expect(paletteSlotCount(["other"], 0)).toBe(1);
  });
});
