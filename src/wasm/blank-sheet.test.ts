import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { defaultFetchBlankSffBytes } from "./blank-sheet.ts";
import { loadCharacter, resetWasmBridgeForTests } from "./bridge.ts";

const pub = path.resolve(import.meta.dirname, "..", "..", "public");
const options = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(pub, "wasm", "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(pub, "wasm", "character.wasm"))),
};

beforeEach(() => resetWasmBridgeForTests());

describe("defaultFetchBlankSffBytes", () => {
  it("is the library's empty sheet: it reads, and it holds no sprite", async () => {
    const bytes = await defaultFetchBlankSffBytes(options);
    expect(new TextDecoder().decode(bytes.subarray(0, 11))).toBe("ElecbyteSpr");
    const loaded = await loadCharacter(
      new Uint8Array(
        Buffer.from(
          "[Info]\nname = x\n[Files]\nsprite = x.sff\nanim = x.air\ncns = x.cns\n",
        ),
      ),
      new Uint8Array(0),
      bytes,
      new Uint8Array(0),
      options,
    );
    if (!loaded.ok) throw new Error(loaded.error);
    expect(loaded.character.sprites).toEqual([]);
  });
});
