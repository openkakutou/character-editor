// The .cmd files of real characters of the collection (read in place, never
// copied into this repository), through the real module: one edit of each kind
// a command has (its timing, its input, its name, the state it leads to, the
// order the game checks its states in) changes its own lines of the file and
// nothing else, and the edit undone gives the file back byte for byte. Skipped
// where the collection is not on the machine (KAKUTOU_CHARS_DIR, else
// ~/workspace/ikemen-quick-versus/chars).
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  linkedChanges,
  moveLinkedChange,
  renameLinkedCommand,
  setLinkedChangeTarget,
} from "../commands/command-logic.ts";
import { loadCmd, resetWasmBridgeForTests, saveCmd } from "../wasm/bridge.ts";
import type { CommandFile } from "../wasm/types.ts";

const collection =
  process.env.KAKUTOU_CHARS_DIR ??
  path.join(homedir(), "workspace", "ikemen-quick-versus", "chars");
const pub = path.resolve(import.meta.dirname, "..", "..", "public", "wasm");
const options = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(pub, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(pub, "character.wasm"))),
};

const CMDS = [
  { label: "Kung Fu Man", file: "Misc/Kung Fu Man/DivineKFM.cmd" },
  {
    label: "Takuma XIII",
    file: "King of Fighters/Takuma (XIII)/TakumaXIII.cmd",
  },
  { label: "Baldhead (Shift-JIS)", file: "Guilty Gear/baldhead/baldhead.cmd" },
  {
    label: "Goku (large)",
    file: "Dragon Ball/Goku All Transformation/Songoku_US.cmd",
  },
  {
    label: "Akiha (with .zss)",
    file: "Melty Blood Type Lumina/Akiha_TL/Akiha.cmd",
  },
];

/** How many lines `after` has that `before` has not, and the reverse, counting repeats: a moved line counts for nothing. */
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

for (const real of CMDS) {
  describe.skipIf(!existsSync(path.join(collection, real.file)))(
    real.label,
    () => {
      it(
        "an edit of a command changes its own lines of the .cmd, and undone gives the file back",
        { timeout: 120_000 },
        async () => {
          const original = new Uint8Array(
            readFileSync(path.join(collection, real.file)),
          );
          const loaded = await loadCmd(original, options);
          if (!loaded.ok) throw new Error(loaded.error);
          const base: CommandFile = loaded.commandFile;
          const save = async (file: CommandFile) => {
            const result = await saveCmd(original, file, options);
            if (!result.ok) throw new Error(result.error);
            return result.bytes;
          };

          // Nothing edited: the file as it was.
          expect(
            Buffer.from(await save(base)).equals(Buffer.from(original)),
          ).toBe(true);

          // A command with a window of its own, and one with a buffer of its own.
          const timedIndex = base.commands.findIndex((c) => c.time > 0);
          const bufferedIndex = base.commands.findIndex(
            (c) => c.bufferTime > 0,
          );
          const index = base.commands.findIndex((c) => c.input.trim() !== "");
          expect(index).toBeGreaterThanOrEqual(0);
          if (timedIndex >= 0) {
            const timing = structuredClone(base);
            timing.commands[timedIndex].time += 2;
            expect(lineDifference(original, await save(timing))).toEqual({
              added: 1,
              removed: 1,
            });
          }
          if (bufferedIndex >= 0) {
            const buffer = structuredClone(base);
            buffer.commands[bufferedIndex].bufferTime += 1;
            expect(lineDifference(original, await save(buffer))).toEqual({
              added: 1,
              removed: 1,
            });
          }

          const input = structuredClone(base);
          input.commands[index].input = `${input.commands[index].input}, x`;
          expect(lineDifference(original, await save(input))).toEqual({
            added: 1,
            removed: 1,
          });

          // Undone: the unedited model gives the original bytes again.
          expect(
            Buffer.from(await save(structuredClone(base))).equals(
              Buffer.from(original),
            ),
          ).toBe(true);

          // A rename takes the ChangeState triggers of that command with it: its own lines, one more for each.
          const linked = base.commands
            .map((c) => ({
              name: c.name,
              links: linkedChanges(base.states, c.name).length,
            }))
            .find((c) => c.links > 0);
          if (linked !== undefined) {
            const copies = base.commands.filter(
              (c) => c.name === linked.name,
            ).length;
            const renamed = structuredClone(base);
            for (const c of renamed.commands) {
              if (c.name === linked.name) c.name = `${c.name}_renamed`;
            }
            renamed.states = renameLinkedCommand(
              renamed.states,
              linked.name,
              `${linked.name}_renamed`,
            );
            const diff = lineDifference(original, await save(renamed));
            expect(diff.removed).toBe(copies + linked.links);
            expect(diff.added).toBe(copies + linked.links);
          }

          // The state a command leads to, and the order of two of them.
          const twoStates = base.commands
            .map((c) => linkedChanges(base.states, c.name))
            .find((links) => links.length >= 1);
          if (twoStates !== undefined) {
            const first = twoStates[0];
            const retargeted = structuredClone(base);
            retargeted.states = setLinkedChangeTarget(
              retargeted.states,
              first,
              "9999",
            );
            expect(lineDifference(original, await save(retargeted))).toEqual({
              added: 1,
              removed: 1,
            });
          }
          const movable = base.commands
            .flatMap((c) => linkedChanges(base.states, c.name))
            .find((link) => link.position > 1);
          if (movable !== undefined) {
            const reordered = structuredClone(base);
            reordered.states = moveLinkedChange(
              reordered.states,
              movable,
              -1,
            ) as CommandFile["states"];
            const bytes = await save(reordered);
            // Only the two controllers that swapped places are written again
            // (measured: 7 lines out and 7 in on Kung Fu Man, 29 and 25 on
            // Takuma XIII, 9 and 7 on Baldhead, 6 and 5 on Goku): a few lines
            // of each, the length of the file within a few lines of before.
            const diff = lineDifference(original, bytes);
            expect(diff.added).toBeLessThanOrEqual(40);
            expect(diff.removed).toBeLessThanOrEqual(40);
            expect(Math.abs(diff.added - diff.removed)).toBeLessThanOrEqual(4);
            const lengths = [bytes, original].map(
              (file) => Buffer.from(file).toString("latin1").split("\n").length,
            );
            expect(Math.abs(lengths[0] - lengths[1])).toBeLessThanOrEqual(4);
            expect(Buffer.from(bytes).equals(Buffer.from(original))).toBe(
              false,
            );
          }
        },
      );
    },
  );
}
