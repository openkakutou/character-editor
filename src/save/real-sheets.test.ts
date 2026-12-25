// A saved sprite sheet on five real characters of the collection (read in
// place, never copied into this repository), version 1 and version 2 sheets,
// through the real module: an imported, a replaced, a moved (axis) and a
// deleted sprite are saved; the sheet read again shows them, every other sprite
// pixel for pixel, with its own palette and with a palette file; every edit
// undone leaves nothing to write, and the library gives the original bytes back
// for no edit. Skipped where the collection is not on the machine
// (KAKUTOU_CHARS_DIR, else ~/workspace/ikemen-quick-versus/chars).
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addSpriteEdit,
  getCharacterDocument,
  setCharacterDocument,
} from "../document/character-document.ts";
import { getAppHistory } from "../history/app-history.ts";
import { loadCharacterFromChosenDef } from "../input/character-file-input.ts";
import {
  loadCharacter,
  resetWasmBridgeForTests,
  resolveSpritePixels,
  saveSff,
} from "../wasm/bridge.ts";
import { exportCharacterFiles } from "./character-export.ts";
import { gather } from "./real-test-helpers.ts";

const collection =
  process.env.KAKUTOU_CHARS_DIR ??
  path.join(homedir(), "workspace", "ikemen-quick-versus", "chars");
const pub = path.resolve(import.meta.dirname, "..", "..", "public");
const options = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(pub, "wasm", "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(pub, "wasm", "character.wasm"))),
  fetchBlankSffBytes: async () =>
    new Uint8Array(
      readFileSync(
        path.resolve(
          import.meta.dirname,
          "..",
          "wasm",
          "testdata",
          "v1-basic.sff",
        ),
      ),
    ),
};

const CHARACTERS = [
  {
    label: "Kung Fu Man (v1)",
    folder: "Misc/Kung Fu Man",
    def: "Kung Fu Man.def",
  },
  {
    label: "Hiryu (v1, palette files)",
    folder: "Capcom/Hiryu",
    def: "Hiryu.def",
  },
  {
    label: "Baldhead (v1)",
    folder: "Guilty Gear/baldhead",
    def: "baldhead.def",
  },
  { label: "Mega Man (v2)", folder: "Megaman/Megaman", def: "Megaman.def" },
  {
    label: "Takuma XIII (v2, 25 MB)",
    folder: "King of Fighters/Takuma (XIII)",
    def: "Takuma.def",
  },
];

const BATCH = 150;

/** Every sprite's pixels, read from a sheet in batches. */
async function readAll(
  sheet: Uint8Array,
  keys: readonly [number, number][],
  palette: Uint8Array | null,
) {
  const out = new Map<
    string,
    { w: number; h: number; pixels: Uint8Array } | string
  >();
  for (let from = 0; from < keys.length; from += BATCH) {
    const part = keys.slice(from, from + BATCH);
    const results = await resolveSpritePixels(sheet, part, palette, options);
    results.forEach((result, index) => {
      const [group, image] = part[index];
      out.set(
        `${group},${image}`,
        result.ok
          ? { w: result.width, h: result.height, pixels: result.pixels }
          : result.error,
      );
    });
  }
  return out;
}

/** Whether two pictures look the same: transparent pixels are all alike, the others equal. */
function samePicture(
  a: { w: number; h: number; pixels: Uint8Array },
  b: { w: number; h: number; pixels: Uint8Array },
): boolean {
  if (a.w !== b.w || a.h !== b.h) return false;
  for (let i = 0; i < a.pixels.length; i += 4) {
    const aAlpha = a.pixels[i + 3];
    if (aAlpha !== b.pixels[i + 3]) return false;
    if (aAlpha === 0) continue;
    if (
      a.pixels[i] !== b.pixels[i] ||
      a.pixels[i + 1] !== b.pixels[i + 1] ||
      a.pixels[i + 2] !== b.pixels[i + 2]
    ) {
      return false;
    }
  }
  return true;
}

function flipped(picture: { w: number; h: number; pixels: Uint8Array }) {
  const pixels = new Uint8Array(picture.pixels.length);
  for (let y = 0; y < picture.h; y++) {
    const from = (picture.h - 1 - y) * picture.w * 4;
    pixels.set(
      picture.pixels.subarray(from, from + picture.w * 4),
      y * picture.w * 4,
    );
  }
  return { w: picture.w, h: picture.h, pixels };
}

/** A new picture: a few bright colours on a transparent ground. */
function newPicture() {
  const w = 16;
  const h = 16;
  const pixels = new Uint8Array(w * h * 4);
  const colours = [
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
    [255, 255, 0],
    [0, 255, 255],
    [255, 0, 255],
  ];
  for (let y = 2; y < 14; y++) {
    for (let x = 2; x < 14; x++) {
      const [r, g, b] = colours[(x + y) % colours.length];
      pixels.set([r, g, b, 255], (y * w + x) * 4);
    }
  }
  return { w, h, pixels };
}

beforeEach(() => resetWasmBridgeForTests());

for (const real of CHARACTERS) {
  describe.skipIf(!existsSync(path.join(collection, real.folder, real.def)))(
    real.label,
    () => {
      it(
        "saves an imported, a replaced, a moved and a deleted sprite, the others unchanged, and undone leaves the sheet as it was",
        { timeout: 900_000 },
        async () => {
          const folder = path.join(collection, real.folder);
          const { files, paths } = gather(folder);
          const defEntry = files.find((f) => f.file.name === real.def);
          if (!defEntry) throw new Error("no def");
          const loaded = await loadCharacterFromChosenDef(defEntry, files, {
            ...options,
            readFileBytes: async (file) =>
              new Uint8Array(await readFile(paths.get(file) ?? "")),
          });
          if (loaded.status !== "success")
            throw new Error(`load: ${loaded.status}`);
          setCharacterDocument({
            character: loaded.character,
            files: loaded.files,
          });
          const original = loaded.files.sff;
          const sprites = loaded.character.sprites.flatMap((g) => g.sprites);
          const keys = sprites.map(
            (s) => [s.group, s.image] as [number, number],
          );
          // Sprites a palette file recolours or a player chooses are left alone: the picks are ordinary ones.
          const ordinary = sprites.filter(
            (s) => s.group > 1 && s.group < 5000 && s.width > 2 && s.height > 2,
          );
          expect(ordinary.length).toBeGreaterThan(4);
          const [forReplace, forDelete, forMove] = [
            ordinary[1],
            ordinary[2],
            ordinary[3],
          ];

          const before = await readAll(original, keys, null);
          const replaced = before.get(
            `${forReplace.group},${forReplace.image}`,
          );
          if (typeof replaced === "string" || replaced === undefined)
            throw new Error("cannot read the sprite");
          const flip = flipped(replaced);
          const picture = newPicture();

          addSpriteEdit({
            kind: "add",
            group: 7777,
            image: 0,
            pixels: picture.pixels,
            width: picture.w,
            height: picture.h,
            axisX: 8,
            axisY: 15,
          });
          addSpriteEdit({
            kind: "replace",
            group: forReplace.group,
            image: forReplace.image,
            pixels: flip.pixels,
            width: flip.w,
            height: flip.h,
          });
          addSpriteEdit({
            kind: "delete",
            group: forDelete.group,
            image: forDelete.image,
          });
          addSpriteEdit({
            kind: "move",
            group: forMove.group,
            image: forMove.image,
            axisX: forMove.axisX + 5,
            axisY: forMove.axisY - 3,
          });

          const doc = getCharacterDocument();
          if (!doc) throw new Error("no document");
          const result = await exportCharacterFiles(doc, {
            bridgeOptions: options,
          });
          if (!result.ok) throw new Error(JSON.stringify(result.reason));
          const sheet = result.files.find((f) => f.kind === "sff");
          expect(sheet, "the sheet is written").toBeDefined();
          const saved = sheet?.bytes ?? new Uint8Array();

          // Reopened: the sprites' list.
          const reopened = await loadCharacter(
            loaded.files.def,
            loaded.files.air,
            saved,
            loaded.files.cns,
            options,
          );
          if (!reopened.ok) throw new Error(reopened.error);
          const after = new Map(
            reopened.character.sprites
              .flatMap((g) => g.sprites)
              .map((s) => [`${s.group},${s.image}`, s]),
          );
          expect(after.get("7777,0")).toMatchObject({
            width: 16,
            height: 16,
            axisX: 8,
            axisY: 15,
          });
          expect(after.has(`${forDelete.group},${forDelete.image}`)).toBe(
            false,
          );
          expect(after.get(`${forMove.group},${forMove.image}`)).toMatchObject({
            width: forMove.width,
            height: forMove.height,
            axisX: forMove.axisX + 5,
            axisY: forMove.axisY - 3,
          });
          // A key that a sheet holds twice is one sprite for the reader that looks it up.
          expect(after.size).toBe(
            new Set(keys.map(([g, i]) => `${g},${i}`)).size,
          );

          // Reopened: the pictures. The edited ones, then every other sprite as it was.
          const edited = new Set([
            `${forReplace.group},${forReplace.image}`,
            `${forDelete.group},${forDelete.image}`,
            `${forMove.group},${forMove.image}`,
          ]);
          const remaining = [...keys, [7777, 0] as [number, number]].filter(
            ([g, i]) => `${g},${i}` !== `${forDelete.group},${forDelete.image}`,
          );
          const now = await readAll(saved, remaining, null);
          const added = now.get("7777,0");
          expect(
            typeof added !== "string" &&
              added !== undefined &&
              samePicture(added, picture),
          ).toBe(true);
          const turned = now.get(`${forReplace.group},${forReplace.image}`);
          expect(
            typeof turned !== "string" &&
              turned !== undefined &&
              samePicture(turned, flip),
          ).toBe(true);
          let compared = 0;
          for (const [group, image] of keys) {
            const key = `${group},${image}`;
            if (edited.has(key)) continue;
            const was = before.get(key);
            const is = now.get(key);
            if (typeof was === "string") {
              expect(is, key).toBe(was);
              continue;
            }
            expect(
              typeof is !== "string" &&
                is !== undefined &&
                was !== undefined &&
                samePicture(was, is),
              `sprite ${key}`,
            ).toBe(true);
            compared++;
          }
          expect(compared).toBeGreaterThan(sprites.length - 5);
          // The moved sprite's picture is the one it had.
          const movedBefore = before.get(`${forMove.group},${forMove.image}`);
          const movedNow = now.get(`${forMove.group},${forMove.image}`);
          expect(
            typeof movedNow !== "string" &&
              typeof movedBefore !== "string" &&
              movedNow !== undefined &&
              movedBefore !== undefined &&
              samePicture(movedBefore, movedNow),
          ).toBe(true);

          // With a palette file of the character: the sprites it recolours follow it in the saved sheet too.
          const palette = loaded.files.defaultPalette?.bytes ?? null;
          if (palette !== null) {
            const sample = keys.filter(
              (_, index) =>
                index % 5 === 0 &&
                !edited.has(`${keys[index][0]},${keys[index][1]}`),
            );
            const wasRecoloured = await readAll(original, sample, palette);
            const isRecoloured = await readAll(saved, sample, palette);
            for (const [group, image] of sample) {
              const was = wasRecoloured.get(`${group},${image}`);
              const is = isRecoloured.get(`${group},${image}`);
              if (typeof was === "string") continue;
              expect(
                typeof is !== "string" &&
                  is !== undefined &&
                  was !== undefined &&
                  samePicture(was, is),
                `recoloured ${group},${image}`,
              ).toBe(true);
            }
          }

          // Every edit undone: nothing left to write, and no edit gives the sheet back byte for byte.
          while (getAppHistory().canUndo) getAppHistory().undo();
          expect(getCharacterDocument()?.spriteEdits).toEqual([]);
          const undone = await exportCharacterFiles(
            getCharacterDocument() ?? doc,
            { bridgeOptions: options },
          );
          if (!undone.ok) throw new Error(JSON.stringify(undone.reason));
          expect(undone.files.map((f) => f.kind)).not.toContain("sff");
          const none = await saveSff(original, "[]", [], options);
          expect(
            none.ok && Buffer.from(none.bytes).equals(Buffer.from(original)),
          ).toBe(true);
        },
      );
    },
  );
}
