import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ownWav } from "../../tests/support/own-sound.ts";
import { applySndEdits, decodeSndSound } from "../wasm/snd-bridge.ts";
import { EMPTY_SND } from "./empty-snd.ts";

const dir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "public",
  "wasm",
  "snd",
);
const options = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(dir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(dir, "snd.wasm"))),
};

describe("a sound file with nothing in it", () => {
  it("is one the snd library adds sounds to, and reads them back from", async () => {
    const wav = ownWav([1, -2, 3]);
    const edited = await applySndEdits(
      EMPTY_SND,
      [
        { kind: "add", group: 200, sample: 0, wav },
        { kind: "add", group: 200, sample: 1, wav: ownWav([7]) },
      ],
      options,
    );
    if (!edited.ok) throw new Error(edited.error);
    const first = await decodeSndSound(edited.bytes, 200, 0, options);
    const second = await decodeSndSound(edited.bytes, 200, 1, options);
    expect(first).toMatchObject({ ok: true, sound: { pcm: [1, -2, 3] } });
    expect(second).toMatchObject({ ok: true, sound: { pcm: [7] } });
  });
});
