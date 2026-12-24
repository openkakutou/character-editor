// The `.zss` surface of the `character` module (pinned in deploy-pages.yml),
// run on the real module: what `load` gives for the scripts a `.def` declares
// and what `saveZss` writes back. Expected values are read off the module once.
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { loadCharacter, resetWasmBridgeForTests, saveZss } from "./bridge.ts";

const publicWasmDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "public",
  "wasm",
);
const options = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(publicWasmDir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(publicWasmDir, "character.wasm"))),
};
const testdata = path.resolve(import.meta.dirname, "testdata");
const fixture = (name: string) =>
  new Uint8Array(readFileSync(path.join(testdata, name)));
const text = (value: string) => new Uint8Array(new TextEncoder().encode(value));

const zssText = [
  "# banner",
  "",
  "[Function Twice(x)]",
  "ret := $x * 2",
  "",
  "[StateDef 200; type: S; physics: S; anim: 200;]",
  "# punch",
  "if time = 0 {",
  "\tplaySnd{value: s5, 0}",
  "}",
  "",
  "[StateDef 210; type: C;]",
  "changeState{value: 11}",
  "",
].join("\n");

const def = text(
  "[Info]\nname = Z\n[Files]\nst = moves.zss\ncns = z.cns\nsprite = z.sff\nanim = z.air\n",
);

beforeEach(() => resetWasmBridgeForTests());

async function load(zss: Uint8Array) {
  const result = await loadCharacter(
    def,
    fixture("sample.air"),
    fixture("v1-basic.sff"),
    fixture("sample.cns"),
    { ...options, stateFiles: { "moves.zss": zss } },
  );
  if (!result.ok) throw new Error(result.error);
  return result.character;
}

describe("the .zss scripts of a loaded character", () => {
  it("gives each declared script with its blocks, headers and raw bodies", async () => {
    const character = await load(text(zssText));
    expect(character.scripts).toHaveLength(1);
    const file = character.scripts?.[0];
    expect(file?.file).toBe("moves.zss");
    expect(file?.error ?? "").toBe("");
    expect(file?.script.preamble).toBe("# banner\n\n");
    const blocks = file?.script.blocks ?? [];
    expect(blocks.map((b) => [b.kind, b.number, b.name ?? ""])).toEqual([
      ["Function", 0, "Twice"],
      ["Statedef", 200, ""],
      ["Statedef", 210, ""],
    ]);
    expect(blocks[0].params).toEqual(["x"]);
    expect(blocks[1].headerParams).toEqual({
      type: "S",
      physics: "S",
      anim: "200",
    });
    expect(blocks[1].body).toBe(
      "# punch\nif time = 0 {\n\tplaySnd{value: s5, 0}\n}\n\n",
    );
  });

  it("reports a script that does not parse in its own entry, still opening the character", async () => {
    const character = await load(text("[Statedef\nplaySnd{}\n"));
    expect(character.scripts?.[0].error).toContain("zss: line 1");
  });
});

describe("saveZss", () => {
  it("gives the file back byte for byte when no block changed", async () => {
    const original = text(zssText);
    const character = await load(original);
    const result = await saveZss(
      original,
      character.scripts?.[0].script ?? { blocks: [] },
      options,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Buffer.from(result.bytes).equals(Buffer.from(original))).toBe(true);
  });

  it("rewrites the lines of the block that changed and no other", async () => {
    const original = text(zssText);
    const character = await load(original);
    const script = structuredClone(character.scripts?.[0].script);
    if (!script) throw new Error("no script");
    script.blocks[2].body = "changeState{value: 12}\n";
    const result = await saveZss(original, script, options);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(new TextDecoder().decode(result.bytes)).toBe(
      zssText.replace("changeState{value: 11}", "changeState{value: 12}"),
    );
  });

  it("writes a body with a stray block line, which then fails to read, naming the line", async () => {
    const original = text(zssText);
    const character = await load(original);
    const script = structuredClone(character.scripts?.[0].script);
    if (!script) throw new Error("no script");
    script.blocks[2].body = "changeState{value: 12}\n[oops\n";
    const result = await saveZss(original, script, options);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const again = await load(result.bytes);
    expect(again.scripts?.[0].error).toBe(
      'character: parsing state script file "moves.zss": zss: line 14: unterminated block header "[oops"',
    );
  });
});
