// A saved file on five real characters of the collection (read in place, never
// copied into this repository): one edit of each kind (the name, a frame, a
// state, a command) changes its own lines of its own file and nothing else,
// and undoing everything gives every file back byte for byte, through the real
// module. Skipped where the collection is not on the machine; its folder is
// KAKUTOU_CHARS_DIR, else ~/workspace/ikemen-quick-versus/chars.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  getCharacterDocument,
  seedCommandFile,
  setCharacterDocument,
  setCommandFile,
  updateCharacterFields,
} from "../document/character-document.ts";
import { getAppHistory } from "../history/app-history.ts";
import { loadCharacterFromChosenDef } from "../input/character-file-input.ts";
import type { GatheredFile } from "../input/folder-entries.ts";
import { loadCmd, resetWasmBridgeForTests } from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
import { exportCharacterFiles } from "./character-export.ts";

const collection =
  process.env.KAKUTOU_CHARS_DIR ??
  path.join(homedir(), "workspace", "ikemen-quick-versus", "chars");

const publicWasmDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "public",
  "wasm",
);
const bridgeOptions: WasmBridgeOptions = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(publicWasmDir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(publicWasmDir, "character.wasm"))),
};

interface RealCharacter {
  label: string;
  folder: string;
  def: string;
}

const CHARACTERS: RealCharacter[] = [
  { label: "Kung Fu Man", folder: "Misc/Kung Fu Man", def: "Kung Fu Man.def" },
  {
    label: "Takuma XIII",
    folder: "King of Fighters/Takuma (XIII)",
    def: "Takuma.def",
  },
  {
    label: "Goku (large, 153 MB sprite sheet)",
    folder: "Dragon Ball/Goku All Transformation",
    def: "Goku.def",
  },
  {
    label: "Akiha (with .zss files)",
    folder: "Melty Blood Type Lumina/Akiha_TL",
    def: "Akiha_TL.def",
  },
  {
    label: "Baldhead (Shift-JIS text)",
    folder: "Guilty Gear/baldhead",
    def: "baldhead.def",
  },
];

/** The files of a folder, as the folder input gathers them, each one read from disk only when the loader asks. */
function gather(folder: string): {
  files: GatheredFile[];
  paths: Map<File, string>;
} {
  const files: GatheredFile[] = [];
  const paths = new Map<File, string>();
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      const file = new File([], name);
      paths.set(file, full);
      files.push({
        file,
        relativePath: path.relative(path.dirname(folder), full),
      });
    }
  };
  walk(folder);
  return { files, paths };
}

/** The lines between the common start and the common end of two texts read byte for byte. */
function changedLines(
  before: Uint8Array,
  after: Uint8Array,
): { was: string[]; now: string[] } {
  const a = Buffer.from(before).toString("latin1").split("\n");
  const b = Buffer.from(after).toString("latin1").split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  return { was: a.slice(start, endA), now: b.slice(start, endB) };
}

beforeEach(() => {
  resetWasmBridgeForTests();
});

describe.skipIf(!existsSync(collection))(
  "a saved file on real characters",
  () => {
    for (const real of CHARACTERS) {
      it(
        `${real.label}: each kind of edit changes its own lines only, and undoing all gives the files back byte for byte`,
        { timeout: 600_000 },
        async () => {
          const folder = path.join(collection, real.folder);
          const { files, paths } = gather(folder);
          const defEntry = files.find((f) => f.file.name === real.def);
          if (!defEntry) throw new Error(`${real.def} not in ${folder}`);
          const loaded = await loadCharacterFromChosenDef(defEntry, files, {
            ...bridgeOptions,
            readFileBytes: async (file) =>
              new Uint8Array(await readFile(paths.get(file) ?? "")),
          });
          if (loaded.status !== "success")
            throw new Error(`load: ${loaded.status}`);
          setCharacterDocument({
            character: loaded.character,
            files: loaded.files,
          });
          if (loaded.files.cmd) {
            const cmd = await loadCmd(loaded.files.cmd, bridgeOptions);
            if (!cmd.ok) throw new Error(cmd.error);
            seedCommandFile(cmd.commandFile);
          }
          const doc = () => {
            const current = getCharacterDocument();
            if (!current) throw new Error("no document");
            return current;
          };
          const originals = {
            def: loaded.files.def,
            air: loaded.files.air,
            cns: loaded.files.cns,
            cmd: loaded.files.cmd,
          };
          const exported = async () => {
            const result = await exportCharacterFiles(doc(), { bridgeOptions });
            if (!result.ok) throw new Error(JSON.stringify(result.reason));
            return result.files;
          };

          // Nothing edited: every file is the original, byte for byte.
          for (const file of await exported()) {
            expect(file.unchanged, `${file.kind} untouched`).toBe(true);
          }

          const edits: {
            kind: "def" | "air" | "cns" | "cmd";
            apply(): void;
          }[] = [
            {
              kind: "def",
              apply: () =>
                updateCharacterFields({
                  name: `${doc().character.name} edited`,
                }),
            },
            {
              kind: "air",
              apply: () => {
                const animations = structuredClone(doc().character.animations);
                const target = animations.find((a) => a.frames.length > 0);
                if (!target) throw new Error("no animation with a frame");
                target.frames[0].time += 3;
                updateCharacterFields({ animations });
              },
            },
          ];
          // The states of a character written in .zss files are not in its .cns: nothing to edit there.
          if (loaded.character.stateDefs.length > 0) {
            edits.push({
              kind: "cns",
              apply: () => {
                const stateDefs = structuredClone(doc().character.stateDefs);
                // A state with an animation when there is one; a character whose states are in .zss files has few.
                const target =
                  stateDefs.find((s) => s.anim > 0) ?? stateDefs[0];
                if (!target) throw new Error("no state");
                if (target.anim > 0) target.anim += 1;
                else target.sprPriority += 1;
                updateCharacterFields({ stateDefs });
              },
            });
          }
          if (loaded.files.cmd) {
            edits.push({
              kind: "cmd",
              apply: () => {
                const commandFile = structuredClone(doc().commandFile);
                commandFile.commands[0].input = `${commandFile.commands[0].input}, x`;
                setCommandFile(commandFile);
              },
            });
          }

          const changedPerKind: Record<string, number> = {};
          for (const edit of edits) {
            edit.apply();
            const after = await exported();
            for (const file of after) {
              if (file.kind === edit.kind) {
                expect(file.unchanged, `${edit.kind} edited`).toBe(false);
                const original = originals[edit.kind];
                if (!original) throw new Error("no original");
                const { was, now } = changedLines(original, file.bytes);
                changedPerKind[edit.kind] = now.length;
                // Its own line or lines: the one edited, never a rewritten block.
                expect(
                  now.length,
                  `${edit.kind}: ${JSON.stringify(now.slice(0, 3))}`,
                ).toBeLessThanOrEqual(1);
                expect(was.length).toBeLessThanOrEqual(1);
              } else {
                expect(
                  file.unchanged,
                  `${file.kind} while editing ${edit.kind}`,
                ).toBe(true);
              }
            }
            expect(getAppHistory().undo()).toBe(true);
            for (const file of await exported()) {
              expect(
                file.unchanged,
                `${file.kind} after undoing ${edit.kind}`,
              ).toBe(true);
            }
          }

          // Every edit at once, then every edit undone.
          for (const edit of edits) edit.apply();
          const together = await exported();
          expect(
            together
              .filter((f) => !f.unchanged)
              .map((f) => f.kind)
              .sort(),
          ).toEqual(edits.map((e) => e.kind).sort());
          while (getAppHistory().canUndo) getAppHistory().undo();
          for (const file of await exported()) {
            expect(
              file.unchanged,
              `${file.kind} after undoing everything`,
            ).toBe(true);
            const original =
              originals[file.kind as "def" | "air" | "cns" | "cmd"];
            if (original)
              expect(
                Buffer.from(file.bytes).equals(Buffer.from(original)),
              ).toBe(true);
          }
          expect(changedPerKind).toBeDefined();
        },
      );
    }
  },
);
