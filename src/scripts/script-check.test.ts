import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { resetWasmBridgeForTests } from "../wasm/bridge.ts";
import {
  checkBlockBody,
  checkScriptText,
  readScriptError,
  resetScriptCheckForTests,
} from "./script-check.ts";

const publicDir = path.resolve(import.meta.dirname, "..", "..", "public");
const options = {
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
const text = (value: string) => new Uint8Array(new TextEncoder().encode(value));

beforeEach(() => {
  resetWasmBridgeForTests();
  resetScriptCheckForTests();
});

describe("readScriptError", () => {
  it("drops the library's prefixes and keeps the line", () => {
    expect(
      readScriptError(
        'character: parsing state script file "probe.zss": zss: line 3: malformed block header "[x"',
      ),
    ).toEqual({ line: 3, message: 'malformed block header "[x"' });
  });

  it("reads the refusal of saveZss, which reads its own text again", () => {
    expect(
      readScriptError(
        'character: the saved state script file cannot be read again: zss: line 8: unterminated block header "[oops"',
      ),
    ).toEqual({ line: 8, message: 'unterminated block header "[oops"' });
  });

  it("keeps a message that names no line", () => {
    expect(readScriptError("zss: reading script source: boom")).toEqual({
      line: null,
      message: "reading script source: boom",
    });
  });
});

describe("checkScriptText", () => {
  it("accepts a script of well-formed blocks", async () => {
    expect(
      await checkScriptText(
        text("[Statedef 5; type: S;]\nchangeState{value: 0}\n"),
        options,
      ),
    ).toBeNull();
  });

  it("names the line of a header that is never closed", async () => {
    expect(
      await checkScriptText(text("[Statedef 5; type: S;]\n[oops\n"), options),
    ).toEqual({ line: 2, message: 'unterminated block header "[oops"' });
  });
});

describe("checkBlockBody", () => {
  it("counts the line from the start of the body", async () => {
    expect(
      await checkBlockBody("if time = 0 {\n}\n[Funky thing]\n", options),
    ).toEqual({ line: 3, message: 'malformed block header "[Funky thing]"' });
  });

  it("accepts a body with comments, strings and braces", async () => {
    expect(
      await checkBlockBody(
        '# note\nplaySnd{value: s5, 0; name: "a]b"}\n',
        options,
      ),
    ).toBeNull();
  });
});
