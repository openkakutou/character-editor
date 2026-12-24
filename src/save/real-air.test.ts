// The noise item 032 listed: does one edited frame rewrite its whole animation,
// and does a box edit make one `Clsn2` list per frame out of a `Clsn2Default`?
// Measured on the `.air` files of real characters (read in place, never copied
// into this repository), through the real module: an edit of the time of one
// frame, and of one box, changes lines of that frame only. Skipped where the
// collection is not on the machine.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  loadCharacter,
  resetWasmBridgeForTests,
  saveAir,
} from "../wasm/bridge.ts";

const collection =
  process.env.KAKUTOU_CHARS_DIR ??
  path.join(homedir(), "workspace", "ikemen-quick-versus", "chars");
const pub = path.resolve(import.meta.dirname, "..", "..", "public");
const options = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(pub, "wasm", "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(pub, "wasm", "character.wasm"))),
};
const testdata = path.resolve(import.meta.dirname, "..", "wasm", "testdata");

const AIRS = [
  { label: "Kung Fu Man", file: "Misc/Kung Fu Man/DivineKFM.air" },
  {
    label: "Takuma XIII",
    file: "King of Fighters/Takuma (XIII)/TakumaXIII.air",
  },
  { label: "Baldhead (Shift-JIS)", file: "Guilty Gear/baldhead/baldhead.air" },
];

function lineDifference(before: Uint8Array, after: Uint8Array) {
  const count = new Map<string, number>();
  for (const line of Buffer.from(before).toString("latin1").split("\n")) {
    count.set(line, (count.get(line) ?? 0) + 1);
  }
  let added = 0;
  for (const line of Buffer.from(after).toString("latin1").split("\n")) {
    const left = count.get(line) ?? 0;
    if (left > 0) count.set(line, left - 1);
    else added++;
  }
  let removed = 0;
  for (const left of count.values()) removed += left;
  return { added, removed };
}

beforeEach(() => resetWasmBridgeForTests());

for (const real of AIRS) {
  describe.skipIf(!existsSync(path.join(collection, real.file)))(
    real.label,
    () => {
      it(
        "an edit of one frame, or of one of its boxes, changes the lines of that frame and not those of its whole animation",
        { timeout: 120_000 },
        async () => {
          const air = new Uint8Array(
            readFileSync(path.join(collection, real.file)),
          );
          const loaded = await loadCharacter(
            new Uint8Array(
              new TextEncoder().encode(
                "[Info]\nname = x\n[Files]\nsprite = x.sff\nanim = x.air\ncns = x.cns\n",
              ),
            ),
            air,
            new Uint8Array(readFileSync(path.join(testdata, "v1-basic.sff"))),
            new Uint8Array(0),
            options,
          );
          if (!loaded.ok) throw new Error(loaded.error);
          const base = loaded.character.animations;
          const save = async (animations: typeof base) => {
            const result = await saveAir(air, animations, options);
            if (!result.ok) throw new Error(result.error);
            return result.bytes;
          };
          expect(Buffer.from(await save(base)).equals(Buffer.from(air))).toBe(
            true,
          );

          // The time of one frame of a long animation.
          const long = base.findIndex(
            (a) => a.frames.length >= 6 && a.frames.every((f) => f.time > 0),
          );
          expect(long).toBeGreaterThanOrEqual(0);
          const timed = structuredClone(base);
          timed[long].frames[2].time += 1;
          expect(lineDifference(air, await save(timed))).toEqual({
            added: 1,
            removed: 1,
          });

          // One box of one frame of an animation that has boxes.
          const boxed = base.findIndex(
            (a) =>
              a.frames.length >= 3 && a.frames.some((f) => f.clsn2.length > 0),
          );
          expect(boxed).toBeGreaterThanOrEqual(0);
          const frame = base[boxed].frames.findIndex((f) => f.clsn2.length > 0);
          const moved = structuredClone(base);
          moved[boxed].frames[frame].clsn2[0].left -= 1;
          const diff = lineDifference(air, await save(moved));
          // Measured: the frame gets a block of its own (its count line and its boxes), the other frames keep reading the default.
          expect(diff.removed).toBeLessThanOrEqual(2);
          expect(diff.added).toBeLessThanOrEqual(
            2 + moved[boxed].frames[frame].clsn2.length + 1,
          );
          expect(diff.added).toBeLessThan(base[boxed].frames.length);
        },
      );
    },
  );
}
