import { describe, expect, it } from "vitest";
import type { SpriteEdit } from "../sprites/sprite-edits.ts";
import type { SpriteGroup } from "../wasm/types.ts";
import { movedSprites, toSffEdits } from "./sff-edits.ts";

function sheet(): SpriteGroup[] {
  const sprite = (group: number, image: number) => ({
    group,
    image,
    width: 2,
    height: 2,
    axisX: 1,
    axisY: 2,
    palette: 0,
  });
  return [
    { index: 0, sprites: [sprite(0, 0), sprite(0, 1)] },
    { index: 5, sprites: [sprite(5, 0)] },
  ];
}

const rgba = (n: number) => new Uint8Array(n).fill(7);

describe("toSffEdits", () => {
  it("names an import of a number the sheet lacks `add` and a picture over one it holds `replace`", () => {
    const edits: SpriteEdit[] = [
      {
        kind: "add",
        group: 9,
        image: 0,
        pixels: rgba(16),
        width: 2,
        height: 2,
      },
      {
        kind: "replace",
        group: 0,
        image: 1,
        pixels: rgba(4),
        width: 1,
        height: 1,
        axisX: -3,
        axisY: 70,
      },
    ];
    const { json, buffers } = toSffEdits(sheet(), edits, new Map());
    expect(JSON.parse(json)).toEqual([
      {
        kind: "add",
        group: 9,
        image: 0,
        width: 2,
        height: 2,
        colors: "rgba",
        pixels: 0,
      },
      {
        kind: "replace",
        group: 0,
        image: 1,
        width: 1,
        height: 1,
        colors: "rgba",
        pixels: 1,
        axisX: -3,
        axisY: 70,
      },
    ]);
    expect(buffers.map((b) => b.length)).toEqual([16, 4]);
  });

  it("sends a delete of a sprite the sheet holds, and drops the delete of one that was only added in the session", () => {
    const edits: SpriteEdit[] = [
      { kind: "delete", group: 5, image: 0 },
      { kind: "delete", group: 8, image: 8 },
    ];
    const { json, buffers } = toSffEdits(sheet(), edits, new Map());
    expect(JSON.parse(json)).toEqual([{ kind: "delete", group: 5, image: 0 }]);
    expect(buffers).toEqual([]);
  });

  it("writes a moved axis as a replace with the picture the sprite has, so that nothing else of it changes", () => {
    const picture = { pixels: rgba(16), width: 2, height: 2 };
    const moved: SpriteEdit[] = [
      { kind: "move", group: 0, image: 0, axisX: 10, axisY: 20 },
    ];
    const { json } = toSffEdits(sheet(), moved, new Map([["0,0", picture]]));
    expect(JSON.parse(json)).toEqual([
      {
        kind: "replace",
        group: 0,
        image: 0,
        width: 2,
        height: 2,
        colors: "rgba",
        pixels: 0,
        axisX: 10,
        axisY: 20,
      },
    ]);
  });

  it("lists the sprites whose picture is needed to move them", () => {
    const edits: SpriteEdit[] = [
      { kind: "move", group: 0, image: 0, axisX: 1, axisY: 1 },
      { kind: "move", group: 77, image: 0, axisX: 1, axisY: 1 },
      { kind: "delete", group: 5, image: 0 },
    ];
    expect(movedSprites(sheet(), edits)).toEqual([[0, 0]]);
  });

  it("gives an empty list for no edit", () => {
    expect(toSffEdits(sheet(), [], new Map())).toEqual({
      json: "[]",
      buffers: [],
    });
  });
});
