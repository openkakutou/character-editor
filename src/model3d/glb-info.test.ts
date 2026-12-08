import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { paletteVariantIndex, parseGlbInfo } from "./glb-info.ts";

function mannequinGlb(): Uint8Array {
  return new Uint8Array(
    readFileSync(
      path.resolve(
        import.meta.dirname,
        "testdata",
        "mannequin",
        "mannequin.glb",
      ),
    ),
  );
}

/** Builds a minimal glb whose first chunk is the given JSON document. */
function glbFromJson(json: unknown, version = 2): Uint8Array {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padded = Math.ceil(text.length / 4) * 4;
  const bytes = new Uint8Array(20 + padded);
  bytes.fill(0x20, 20);
  bytes.set(text, 20);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, version, true);
  view.setUint32(8, bytes.length, true);
  view.setUint32(12, padded, true);
  view.setUint32(16, 0x4e4f534a, true);
  return bytes;
}

const validExtension = {
  version: 1,
  scale: 96,
  groundOrigin: [0, 0.5, 0],
  rootBone: "Hips",
};

function glbWithExtension(extension: unknown): Uint8Array {
  return glbFromJson({
    asset: { version: "2.0" },
    extensions: { OPENKAKUTOU_character: extension },
  });
}

describe("parseGlbInfo", () => {
  it("reads the clips, variants and character extension of the real mannequin", () => {
    const result = parseGlbInfo(mannequinGlb());
    if (!result.ok) throw new Error(result.error);

    expect(result.info.clips).toHaveLength(25);
    expect(result.info.clips[0]).toEqual({
      name: "Crouch_Down",
      duration: 0.3333333333333333,
    });
    expect(result.info.clips[14]).toEqual({ name: "Idle_Loop", duration: 2.5 });
    expect(result.info.clips[24].name).toBe("Walk_Loop");
    expect(result.info.variants).toEqual(["pal1", "pal2"]);
    expect(result.info.character).toEqual({
      scale: 93,
      groundOrigin: [0, 0, 0],
      rootBone: "root",
    });
  });

  it("reports no variants when the model has no KHR_materials_variants", () => {
    const result = parseGlbInfo(glbWithExtension(validExtension));
    if (!result.ok) throw new Error(result.error);

    expect(result.info.variants).toEqual([]);
    expect(result.info.clips).toEqual([]);
    expect(result.info.character.groundOrigin).toEqual([0, 0.5, 0]);
  });

  it("takes a clip's duration from the largest input accessor max of its samplers", () => {
    const result = parseGlbInfo(
      glbFromJson({
        asset: { version: "2.0" },
        extensions: { OPENKAKUTOU_character: validExtension },
        accessors: [{ max: [1.5] }, { max: [2.25] }],
        animations: [
          { name: "A", samplers: [{ input: 0 }, { input: 1 }] },
          { name: "B", samplers: [{ input: 0 }] },
        ],
      }),
    );
    if (!result.ok) throw new Error(result.error);

    expect(result.info.clips).toEqual([
      { name: "A", duration: 2.25 },
      { name: "B", duration: 1.5 },
    ]);
  });

  it("leaves out an animation without a name: no clip can be referenced by it", () => {
    const result = parseGlbInfo(
      glbFromJson({
        asset: { version: "2.0" },
        extensions: { OPENKAKUTOU_character: validExtension },
        accessors: [{ max: [1.5] }],
        animations: [
          { samplers: [{ input: 0 }] },
          { name: "Named", samplers: [{ input: 0 }] },
          { name: "", samplers: [{ input: 0 }] },
        ],
      }),
    );
    if (!result.ok) throw new Error(result.error);

    expect(result.info.clips).toEqual([{ name: "Named", duration: 1.5 }]);
  });

  it("rejects bytes that are not a glb", () => {
    const result = parseGlbInfo(
      new TextEncoder().encode("this is plain text, not a glb"),
    );
    expect(result).toEqual({ ok: false, error: "not a glb file" });
  });

  it("rejects an unsupported glb version", () => {
    const result = parseGlbInfo(glbFromJson({}, 1));
    expect(result).toEqual({ ok: false, error: "unsupported glb version 1" });
  });

  it("rejects a file cut before the end of its JSON chunk", () => {
    const whole = mannequinGlb();
    const result = parseGlbInfo(whole.slice(0, 200));
    expect(result).toEqual({ ok: false, error: "truncated glb file" });
  });

  it("rejects a file shorter than the glb header", () => {
    const result = parseGlbInfo(mannequinGlb().slice(0, 15));
    expect(result).toEqual({ ok: false, error: "truncated glb file" });
  });

  it("rejects a glb whose JSON chunk is not valid JSON", () => {
    const bytes = glbFromJson({});
    bytes[20] = 0x7b;
    bytes[21] = 0x7b;
    const result = parseGlbInfo(bytes);
    expect(result).toEqual({ ok: false, error: "invalid glb JSON chunk" });
  });

  it("rejects a glb whose first chunk is not JSON", () => {
    const bytes = glbFromJson({});
    new DataView(bytes.buffer).setUint32(16, 0x004e4942, true); // "BIN\0"
    const result = parseGlbInfo(bytes);
    expect(result).toEqual({ ok: false, error: "first glb chunk is not JSON" });
  });

  it("rejects a glb whose JSON root is not an object", () => {
    const result = parseGlbInfo(glbFromJson([1, 2]));
    expect(result).toEqual({ ok: false, error: "invalid glb JSON chunk" });
  });

  it("rejects a glb without the OPENKAKUTOU_character extension", () => {
    const result = parseGlbInfo(glbFromJson({ asset: { version: "2.0" } }));
    expect(result).toEqual({
      ok: false,
      error: "missing OPENKAKUTOU_character extension",
    });
  });

  it.each([
    ["version 2", { ...validExtension, version: 2 }],
    ["zero scale", { ...validExtension, scale: 0 }],
    ["negative scale", { ...validExtension, scale: -3 }],
    ["string scale", { ...validExtension, scale: "96" }],
    ["two-number groundOrigin", { ...validExtension, groundOrigin: [0, 0] }],
    [
      "non-numeric groundOrigin",
      { ...validExtension, groundOrigin: [0, "1", 0] },
    ],
    ["numeric rootBone", { ...validExtension, rootBone: 5 }],
  ])(
    "rejects an invalid OPENKAKUTOU_character extension: %s",
    (_, extension) => {
      const result = parseGlbInfo(glbWithExtension(extension));
      expect(result).toEqual({
        ok: false,
        error: "invalid OPENKAKUTOU_character extension",
      });
    },
  );
});

describe("paletteVariantIndex", () => {
  it("returns the index of the variant named palN", () => {
    expect(paletteVariantIndex(["pal1", "pal2"], 2)).toBe(1);
  });

  it("compares the variant name case-insensitively", () => {
    expect(paletteVariantIndex(["Other", "PAL3"], 3)).toBe(1);
  });

  it("returns null when no variant matches the slot", () => {
    expect(paletteVariantIndex(["pal1", "pal2"], 3)).toBeNull();
    expect(paletteVariantIndex([], 1)).toBeNull();
  });

  it("does not match a variant whose name only starts with palN", () => {
    expect(paletteVariantIndex(["pal10"], 1)).toBeNull();
  });
});
