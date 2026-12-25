import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { loadCharacter, resetWasmBridgeForTests } from "../wasm/bridge.ts";
import { readStateText, readStateTitles } from "./state-text.ts";

const pub = path.resolve(import.meta.dirname, "..", "..", "public");
const options = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(pub, "wasm", "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(pub, "wasm", "character.wasm"))),
};
const testdata = path.resolve(import.meta.dirname, "..", "wasm", "testdata");
const text = (s: string) => new Uint8Array(Buffer.from(s));

const cns = [
  "; the constants",
  "[Data]",
  "life = 1000",
  "",
  "; the first state",
  "[Statedef 0]",
  "type = S",
  "",
  "[State 0, a]",
  "type = Null",
  "trigger1 = 1",
  "",
  "[Statedef 200]",
  "type = A",
  "",
].join("\r\n");

async function load() {
  const result = await loadCharacter(
    text(
      "[Info]\nname = x\n[Files]\nsprite = x.sff\nanim = x.air\ncns = x.cns\n",
    ),
    new Uint8Array(readFileSync(path.join(testdata, "sample.air"))),
    new Uint8Array(readFileSync(path.join(testdata, "v1-basic.sff"))),
    text(cns),
    options,
  );
  if (!result.ok) throw new Error(result.error);
  return result.character;
}

beforeEach(() => resetWasmBridgeForTests());

describe("readStateText", () => {
  it("gives the text of one state as its file has it, lines of its comments above included", async () => {
    const character = await load();
    expect(
      await readStateText(text(cns), character.stateDefs, 0, options),
    ).toBe(
      [
        "; the first state",
        "[Statedef 0]",
        "type = S",
        "",
        "[State 0, a]",
        "type = Null",
        "trigger1 = 1",
      ].join("\n"),
    );
  });

  it("shows an edit not yet saved, as the file will have it", async () => {
    const character = await load();
    character.stateDefs[1].type = "C";
    const shown = await readStateText(
      text(cns),
      character.stateDefs,
      1,
      options,
    );
    expect(shown).toContain("[Statedef 200]");
    expect(shown).toContain("type = C");
  });

  it("gives nothing for a state the file does not hold", async () => {
    const character = await load();
    expect(
      await readStateText(text(cns), character.stateDefs, 9, options),
    ).toBeNull();
  });
});

describe("readStateTitles", () => {
  it("gives the comment above each state that says something, by state number", async () => {
    const withRule = text(
      [
        ";----------------------------------------",
        "; Stand",
        "[Statedef 0]",
        "type = S",
        "",
        "[Statedef 200]",
        "type = A",
        "",
      ].join("\n"),
    );
    const titles = await readStateTitles(withRule, options);
    expect([...titles]).toEqual([[0, "Stand"]]);
  });
});
