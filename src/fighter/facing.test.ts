import { describe, expect, it } from "vitest";
import type { SpriteEdit } from "../sprites/sprite-edits.ts";
import type { Animation, ClsnBox } from "../wasm/types.ts";
import { turnPictures } from "./facing.ts";
import { plainFrame } from "./places.ts";
import { PUNCHING, drawn } from "./test-pictures.ts";

const REF = { group: 200, image: 0 };
const OF_THE_SHEET = { group: 0, image: 0 };
const BODY: ClsnBox = { left: -2, top: -10, right: 1, bottom: 0 };

function edit(): SpriteEdit {
  return { kind: "add", ...REF, ...PUNCHING };
}

function animation(clsn1: ClsnBox[]): Animation {
  return {
    number: 200,
    loopStart: 0,
    frames: [
      { ...plainFrame(REF, 4), clsn1, clsn2: [BODY] },
      { ...plainFrame(OF_THE_SHEET, 4), clsn2: [BODY] },
    ],
  };
}

describe("pictures that look left", () => {
  it("are turned about their axis, and twice gives them back", () => {
    const { spriteEdits } = turnPictures([edit()], []);
    const mirrored = drawn(
      [
        ".....###....",
        ".....###....",
        ".....###....",
        "########....",
        "########....",
        ".....###....",
        ".....###....",
        ".....###....",
        ".....###....",
        "....####....",
      ],
      [6, 10],
    );
    expect(spriteEdits[0]).toMatchObject({ ...REF, kind: "add", ...mirrored });
    expect(turnPictures(spriteEdits, []).spriteEdits[0]).toEqual(edit());
  });

  it("take their boxes with them, wherever they are shown; the opened sheet's are left", () => {
    const { animations } = turnPictures([edit()], [animation([])]);
    const [turned, left] = animations[0].frames;
    expect(turned.clsn2).toEqual([{ left: -1, top: -10, right: 2, bottom: 0 }]);
    expect(left.clsn2).toEqual([BODY]);
  });

  it("keep a hit box in front: the one drawn behind turns, the one already in front stays", () => {
    const front = { left: 2, top: -7, right: 6, bottom: -5 };
    const behind = { left: -6, top: -7, right: -2, bottom: -5 };
    const hitBoxes = (box: ClsnBox) =>
      turnPictures([edit()], [animation([box])]).animations[0].frames[0].clsn1;
    expect(hitBoxes(behind)).toEqual([front]);
    expect(hitBoxes(front)).toEqual([front]);
  });

  it("leaves a deleted or moved sprite as it is", () => {
    const others: SpriteEdit[] = [
      { kind: "delete", ...REF },
      { kind: "move", ...OF_THE_SHEET, axisX: 1, axisY: 2 },
    ];
    expect(turnPictures(others, []).spriteEdits).toEqual(others);
  });
});
