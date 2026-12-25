import { describe, expect, it } from "vitest";
import { cutBackground, isOpaque } from "./background.ts";

type Colour = [number, number, number];
const WHITE: Colour = [255, 255, 255];
const NEARLY: Colour = [240, 244, 250];
const RED: Colour = [200, 30, 30];

/** An opaque picture drawn as text: `.` white, `,` nearly white, `#` red. */
function opaque(rows: readonly string[]) {
  const colours: Record<string, Colour> = { ".": WHITE, ",": NEARLY, "#": RED };
  const width = rows[0].length;
  const pixels = new Uint8Array(width * rows.length * 4);
  rows.forEach((row, y) => {
    [...row].forEach((mark, x) => {
      pixels.set([...colours[mark], 255], (y * width + x) * 4);
    });
  });
  return { pixels, width, height: rows.length };
}

/** What is left of it: `#` where a pixel is drawn. */
function left(picture: { pixels: Uint8Array; width: number } | null): string[] {
  if (picture === null) return [];
  const rows: string[] = [];
  for (let i = 0; i < picture.pixels.length; i += 4 * picture.width) {
    const row = Array.from({ length: picture.width }, (_, x) =>
      picture.pixels[i + x * 4 + 3] === 0 ? "." : "#",
    );
    rows.push(row.join(""));
  }
  return rows;
}

const edges = (tolerance: number) => ({ tolerance, holes: false });

describe("the background of a picture", () => {
  it("is cut from the edges inwards, and what the drawing encloses stays", () => {
    const picture = opaque([
      "........", //
      "..####..",
      "..#..#..",
      "..####..",
      "...##...",
    ]);
    expect(left(cutBackground(picture, edges(10)))).toEqual([
      "........",
      "..####..",
      "..####..",
      "..####..",
      "...##...",
    ]);
  });

  it("is cut in the closed holes too when asked: the gap between two legs", () => {
    const picture = opaque(["......", ".####.", ".#..#.", ".####."]);
    expect(
      left(cutBackground(picture, { tolerance: 10, holes: true })),
    ).toEqual(["......", ".####.", ".#..#.", ".####."]);
  });

  it("takes the colours near that of the corners, as far as the tolerance says", () => {
    const picture = opaque(["......", ".,##,.", ".,##,."]);
    expect(left(cutBackground(picture, edges(5)))).toEqual([
      "......",
      ".####.",
      ".####.",
    ]);
    expect(left(cutBackground(picture, edges(20)))).toEqual([
      "......",
      "..##..",
      "..##..",
    ]);
  });

  it("follows the colour most corners have, when the drawing touches one", () => {
    const picture = opaque(["#.....", "##....", "......"]);
    expect(left(cutBackground(picture, edges(10)))).toEqual([
      "#.....",
      "##....",
      "......",
    ]);
  });

  it("does not change the picture it is given", () => {
    const picture = opaque(["...", ".#.", "..."]);
    const before = picture.pixels.slice();
    const cut = cutBackground(picture, edges(10));
    expect(cut?.pixels).not.toBe(picture.pixels);
    expect(picture.pixels).toEqual(before);
  });

  it("is nothing when cutting would leave nothing, or when the picture has transparent parts", () => {
    expect(cutBackground(opaque(["...", "..."]), edges(10))).toBeNull();
    const drawn = opaque(["...", ".#."]);
    drawn.pixels[3] = 0;
    expect(cutBackground(drawn, edges(10))).toBeNull();
    expect(
      cutBackground(
        { pixels: new Uint8Array(0), width: 0, height: 0 },
        edges(10),
      ),
    ).toBeNull();
  });
});

describe("an opaque picture", () => {
  it("is one with no transparent pixel, which the game draws as a rectangle", () => {
    const picture = opaque(["..", "##"]);
    expect(isOpaque(picture)).toBe(true);
    picture.pixels[7] = 0;
    expect(isOpaque(picture)).toBe(false);
    expect(isOpaque({ pixels: new Uint8Array(0) })).toBe(false);
  });
});
