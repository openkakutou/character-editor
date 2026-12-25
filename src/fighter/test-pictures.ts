// Pictures for the tests, drawn as text: `#` is a drawn pixel, any other
// character is transparent.
import type { Picture } from "./boxes-from-pixels.ts";

export function drawn(
  rows: readonly string[],
  axis?: [number, number],
): Picture {
  const height = rows.length;
  const width = rows[0].length;
  const pixels = new Uint8Array(width * height * 4);
  rows.forEach((row, y) => {
    [...row].forEach((mark, x) => {
      if (mark !== "#") return;
      pixels.set([200, 100, 50, 255], (y * width + x) * 4);
    });
  });
  const [axisX, axisY] = axis ?? [Math.floor(width / 2), height];
  return { pixels, width, height, axisX, axisY };
}

/** A small fighter standing, 12 x 10: body in columns 4 to 6, a short arm to column 7. */
export const STANDING = drawn([
  "....###.....",
  "....###.....",
  "....###.....",
  "....####....",
  "....###.....",
  "....###.....",
  "....###.....",
  "....###.....",
  "....###.....",
  "....###.....",
]);

/** The same, its arm stretched to the last column. */
export const PUNCHING = drawn([
  "....###.....",
  "....###.....",
  "....###.....",
  "....########",
  "....########",
  "....###.....",
  "....###.....",
  "....###.....",
  "....###.....",
  "....####....",
]);
