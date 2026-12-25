// A plain background cut out of a picture (backlog item 038): the colour the
// corners have, taken away from the edges inwards. A hole the drawing closes
// keeps its colour, for it may as well be a white eye as the gap between two
// legs: only the maker can say.
import type { DecodedImage } from "../sprites/image-decode.ts";

/** How far a colour may be from that of the corners, on each of red, green and blue (0 to 255). */
export const TOLERANCE = { min: 0, max: 120, usual: 30 } as const;

export interface CutOptions {
  tolerance: number;
  /** Whether the holes the drawing closes are cut too. */
  holes: boolean;
}

const OPAQUE = 128;

function isNear(pixels: Uint8Array, a: number, b: number, tolerance: number) {
  return (
    Math.abs(pixels[a] - pixels[b]) <= tolerance &&
    Math.abs(pixels[a + 1] - pixels[b + 1]) <= tolerance &&
    Math.abs(pixels[a + 2] - pixels[b + 2]) <= tolerance
  );
}

/** The corner whose colour the most corners have: the drawing may touch one of them. */
function backgroundCorner(image: DecodedImage, tolerance: number): number {
  const { pixels, width, height } = image;
  const lastRow = (height - 1) * width;
  const corners = [0, width - 1, lastRow, lastRow + width - 1].map(
    (index) => index * 4,
  );
  const alike = corners.map(
    (corner) =>
      corners.filter((other) => isNear(pixels, corner, other, tolerance))
        .length,
  );
  return corners[alike.indexOf(Math.max(...alike))];
}

/** Whether every pixel is drawn, so that the game would show a rectangle. */
export function isOpaque({ pixels }: { pixels: Uint8Array }): boolean {
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < OPAQUE) return false;
  }
  return pixels.length > 0;
}

/** The picture without its background; `null` when it has transparent parts already, or when nothing would be left of it. */
export function cutBackground(
  image: DecodedImage,
  { tolerance, holes }: CutOptions,
): DecodedImage | null {
  const { width, height } = image;
  if (!isOpaque(image)) return null;
  const corner = backgroundCorner(image, tolerance);
  const colour = image.pixels.slice(corner, corner + 4);
  // The colour goes after the last pixel: one array to compare in.
  const from = new Uint8Array(image.pixels.length + 4);
  from.set(image.pixels);
  from.set(colour, image.pixels.length);
  const isBackground = (index: number) =>
    isNear(from, index * 4, image.pixels.length, tolerance);

  const pixels = image.pixels.slice();
  const seen = new Uint8Array(width * height);
  const next: number[] = [];
  let cut = 0;
  const visit = (index: number) => {
    if (seen[index] === 1) return;
    seen[index] = 1;
    if (!isBackground(index)) return;
    pixels.fill(0, index * 4, index * 4 + 4);
    cut++;
    next.push(index);
  };
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  if (holes) {
    for (let index = 0; index < width * height; index++) visit(index);
  }
  for (let index = next.pop(); index !== undefined; index = next.pop()) {
    const x = index % width;
    if (x > 0) visit(index - 1);
    if (x < width - 1) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index < width * (height - 1)) visit(index + width);
  }
  if (cut === width * height) return null;
  return { pixels, width, height };
}
