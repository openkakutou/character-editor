// The .zss state scripts of three real characters, through the real module:
// nothing edited gives every file back byte for byte, an edit of one block
// changes that block's lines of its own file only, and undoing gives the bytes
// back. Akiha is read from the collection in place (KAKUTOU_CHARS_DIR, else
// ~/workspace/ikemen-quick-versus/chars), the two Kung Fu Man scripts from
// the Ikemen GO engine folder beside it and from the `game` repository's
// reference characters; a character that is not on the machine is skipped.
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  getCharacterDocument,
  setCharacterDocument,
  updateCharacterFields,
} from "../document/character-document.ts";
import { getAppHistory } from "../history/app-history.ts";
import { loadCharacterFromChosenDef } from "../input/character-file-input.ts";
import { resetScriptCheckForTests } from "../scripts/script-check.ts";
import { resetWasmBridgeForTests } from "../wasm/bridge.ts";
import { exportCharacterFiles } from "./character-export.ts";
import { changedLines, gather } from "./real-test-helpers.ts";

const collection =
  process.env.KAKUTOU_CHARS_DIR ??
  path.join(homedir(), "workspace", "ikemen-quick-versus", "chars");
const publicDir = path.resolve(import.meta.dirname, "..", "..", "public");
const bridgeOptions = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(publicDir, "wasm", "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(
      readFileSync(path.join(publicDir, "wasm", "character.wasm")),
    ),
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
    label: "Akiha (Melty Blood, 7 .zss files)",
    folder: path.join(collection, "Melty Blood Type Lumina", "Akiha_TL"),
    def: "Akiha_TL.def",
  },
  {
    label: "Kung Fu Man of Ikemen GO (4 .zss files)",
    folder: path.join(
      collection,
      "..",
      ".engine",
      "Ikemen_GO",
      "chars",
      "kfmZ",
    ),
    def: "kfmZ.def",
  },
  {
    label: "Kung Fu Man reference of the game repository (4 .zss files)",
    folder: path.resolve(
      import.meta.dirname,
      "..",
      "..",
      "..",
      "game",
      "native",
      "testdata",
      "reference",
      "chars",
      "kfm_zss",
    ),
    def: "kfm_zss.def",
  },
];

beforeEach(() => {
  resetWasmBridgeForTests();
  resetScriptCheckForTests();
});

for (const real of CHARACTERS) {
  describe.skipIf(!existsSync(path.join(real.folder, real.def)))(
    real.label,
    () => {
      it(
        "gives its scripts back byte for byte, changes one block's lines for an edit of it, and gets the bytes back by undo",
        { timeout: 300_000 },
        async () => {
          const { files, paths } = gather(real.folder);
          const defEntry = files.find((f) => f.file.name === real.def);
          if (!defEntry) throw new Error("no def");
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
          const doc = () => {
            const current = getCharacterDocument();
            if (!current) throw new Error("no document");
            return current;
          };
          const scripts = loaded.files.scripts ?? [];
          expect(scripts.length).toBeGreaterThan(0);
          expect(
            doc().character.scripts?.every((s) => (s.error ?? "") === ""),
          ).toBe(true);
          const exportScripts = async () => {
            const result = await exportCharacterFiles(doc(), { bridgeOptions });
            if (!result.ok) throw new Error(JSON.stringify(result.reason));
            expect(result.leftOut).toEqual([]);
            return result.files.filter((f) => f.kind === "zss");
          };

          // Nothing edited.
          const untouched = await exportScripts();
          expect(untouched.map((f) => f.fileName)).toEqual(
            scripts.map((s) => s.fileName),
          );
          for (const file of untouched) {
            const original = scripts.find((s) => s.fileName === file.fileName);
            expect(file.unchanged, file.fileName).toBe(true);
            expect(
              Buffer.from(file.bytes).equals(
                Buffer.from(original?.bytes ?? []),
              ),
            ).toBe(true);
          }

          // One block of one file: a comment line added at the end of its text.
          const fileIndex = doc().character.scripts?.findIndex((s) =>
            s.script.blocks.some(
              (b) => b.kind === "Statedef" && b.body.trim() !== "",
            ),
          );
          if (fileIndex === undefined || fileIndex < 0)
            throw new Error("no block to edit");
          const edited = structuredClone(doc().character.scripts ?? []);
          const block = edited[fileIndex].script.blocks.find(
            (b) => b.kind === "Statedef" && b.body.trim() !== "",
          );
          if (!block) throw new Error("no block");
          block.body = `${block.body.replace(/\n*$/, "\n")}# edited here\n`;
          updateCharacterFields({ scripts: edited });
          const after = await exportScripts();
          const editedName = scripts[fileIndex].fileName;
          for (const file of after) {
            if (file.fileName !== editedName) {
              expect(
                file.unchanged,
                `${file.fileName} while editing ${editedName}`,
              ).toBe(true);
              continue;
            }
            expect(file.unchanged).toBe(false);
            const { was, now } = changedLines(
              scripts[fileIndex].bytes,
              file.bytes,
            );
            expect(now.some((line) => line.includes("# edited here"))).toBe(
              true,
            );
            // Its own block: the lines of that one block, never the whole file.
            expect(now.length).toBeLessThan(was.length + 3);
            expect(was.length).toBeLessThan(block.body.split("\n").length + 2);
          }

          // Undone: every script is the original again.
          expect(getAppHistory().undo()).toBe(true);
          for (const file of await exportScripts()) {
            const original = scripts.find((s) => s.fileName === file.fileName);
            expect(file.unchanged, `${file.fileName} after undo`).toBe(true);
            expect(
              Buffer.from(file.bytes).equals(
                Buffer.from(original?.bytes ?? []),
              ),
            ).toBe(true);
          }
        },
      );
    },
  );
}
