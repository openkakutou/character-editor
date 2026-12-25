import type { Page } from "@playwright/test";

/** A picture file as a file input takes it. */
export interface PoseFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** The poses of the small fighter drawn here, each with how it differs from the first. */
const POSES = [
  { name: "a", arm: 10, legs: 22, drop: 0 },
  { name: "b", arm: 10, legs: 10, drop: 12 },
  { name: "c", arm: 26, legs: 22, drop: 0 },
] as const;

/**
 * Three pictures of our own (72 by 80, flat colours), drawn in the page:
 * standing, crouching, and a punch whose arm reaches out. Their names say
 * nothing of what they are. On `paper`, they have a plain background of that
 * colour and look left.
 */
export async function drawPoses(
  page: Page,
  paper?: string,
): Promise<PoseFile[]> {
  const urls = await page.evaluate(
    ({ poses, paper }) => {
      return poses.map((pose) => {
        const canvas = document.createElement("canvas");
        canvas.width = 72;
        canvas.height = 80;
        const g = canvas.getContext("2d");
        if (g === null) throw new Error("no 2d context");
        const rect = (
          colour: string,
          x: number,
          y: number,
          w: number,
          h: number,
        ) => {
          g.fillStyle = colour;
          g.fillRect(x, y + pose.drop, w, h);
        };
        rect("#1b4f72", 28, 54, 8, pose.legs);
        rect("#1b4f72", 38, 54, 8, pose.legs);
        rect("#2e86c1", 28, 28, 18, 26);
        rect("#f0b27a", 30, 14, 14, 14);
        rect("#4a235a", 30, 10, 14, 6);
        rect("#2e86c1", 44, 32, pose.arm, 7);
        if (paper === undefined) return canvas.toDataURL("image/png");
        const sheet = document.createElement("canvas");
        sheet.width = canvas.width;
        sheet.height = canvas.height;
        const onPaper = sheet.getContext("2d");
        if (onPaper === null) throw new Error("no 2d context");
        onPaper.fillStyle = paper;
        onPaper.fillRect(0, 0, sheet.width, sheet.height);
        onPaper.translate(sheet.width, 0);
        onPaper.scale(-1, 1);
        onPaper.drawImage(canvas, 0, 0);
        return sheet.toDataURL("image/png");
      });
    },
    { poses: POSES, paper },
  );
  return urls.map((url, index) => ({
    name: `${POSES[index].name}.png`,
    mimeType: "image/png",
    buffer: Buffer.from(url.split(",")[1], "base64"),
  }));
}
