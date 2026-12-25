import { describe, expect, it } from "vitest";
import type { SpriteEdit } from "../sprites/sprite-edits.ts";
import type { SpriteGroup } from "../wasm/types.ts";
import {
  canRenumber,
  freeImage,
  renumber,
  renumberProblem,
} from "./picture-numbers.ts";
import { plainFrame } from "./places.ts";

const SHEET: SpriteGroup[] = [
  {
    index: 0,
    sprites: [
      {
        group: 0,
        image: 0,
        width: 1,
        height: 1,
        axisX: 0,
        axisY: 0,
        palette: 0,
      },
    ],
  },
];
const ADDED: SpriteEdit = {
  kind: "add",
  group: 9900,
  image: 3,
  pixels: new Uint8Array(4),
  width: 1,
  height: 1,
};
const from = { group: 9900, image: 3 };

describe("the numbers of a picture", () => {
  it("are the first free ones of a group", () => {
    expect(freeImage(SHEET, [ADDED], 0)).toEqual({ group: 0, image: 1 });
    expect(freeImage(SHEET, [ADDED], 20)).toEqual({ group: 20, image: 0 });
  });

  it("change for the picture and for every frame that shows it", () => {
    const animations = [
      { number: 1, loopStart: 0, frames: [plainFrame(from, 1)] },
      {
        number: 2,
        loopStart: 0,
        frames: [plainFrame({ group: 0, image: 0 }, 1)],
      },
    ];
    const next = renumber(
      { sheet: SHEET, spriteEdits: [ADDED], animations },
      from,
      { group: 20, image: 0 },
    );
    expect(next.spriteEdits[0]).toMatchObject({ group: 20, image: 0 });
    expect(next.animations[0].frames[0]).toMatchObject({ group: 20, image: 0 });
    expect(next.animations[1]).toBe(animations[1]);
    expect(animations[0].frames[0].group).toBe(9900);
  });

  it("cannot change for a sprite of the opened sheet", () => {
    expect(canRenumber(SHEET, [ADDED], { group: 0, image: 0 })).toBe(false);
    expect(canRenumber(SHEET, [ADDED], from)).toBe(true);
  });

  it("are refused when another picture has them, or when they are no numbers", () => {
    const pictures = { sheet: SHEET, spriteEdits: [ADDED] };
    const problem = (group: number, image: number) =>
      renumberProblem(pictures, from, { group, image });
    expect(problem(0, 0)).toBe("taken");
    expect(problem(-1, 0)).toBe("notANumber");
    expect(problem(Number.NaN, 0)).toBe("notANumber");
    expect(problem(70000, 0)).toBe("notANumber");
    expect(problem(9900, 3)).toBeNull();
    expect(problem(1, 0)).toBeNull();
    expect(
      renumberProblem(pictures, { group: 0, image: 0 }, { group: 5, image: 5 }),
    ).toBe("inTheSheet");
  });
});
