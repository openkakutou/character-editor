import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { emptyCommandFile } from "../commands/command-logic.ts";
import type { CharacterDocument } from "../document/character-document.ts";
import type { SoundEdit } from "../sounds/sound-edits.ts";
import type { SpriteEdit } from "../sprites/sprite-edits.ts";
import { resetWasmBridgeForTests } from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
import type { SffSaveRun } from "../wasm/sff-save.ts";
import { decodeSndSound, resetSndBridgeForTests } from "../wasm/snd-bridge.ts";
import type { CharacterData, CommandFile } from "../wasm/types.ts";
import { exportCharacterFiles } from "./character-export.ts";

const testdataDir = path.resolve(import.meta.dirname, "..", "wasm", "testdata");
function fixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(testdataDir, name)));
}

function textBytes(text: string): Uint8Array {
  return new Uint8Array(new TextEncoder().encode(text));
}

function baseCharacter(overrides: Partial<CharacterData> = {}): CharacterData {
  return {
    name: "Test Character",
    author: "",
    spriteFile: "",
    animationFile: "",
    soundFile: "",
    model: "",
    commandFile: "",
    constantsFile: "",
    stateFiles: [],
    palettes: [],
    animations: [],
    sprites: [],
    stateDefs: [],
    ...overrides,
  };
}

function baseDocument(
  overrides: Partial<CharacterDocument> = {},
): CharacterDocument {
  return {
    character: baseCharacter(),
    files: {
      def: textBytes("[Info]\nname = Test\n"),
      air: textBytes(""),
      sff: textBytes(""),
      cns: textBytes(""),
    },
    spriteEdits: [],
    soundEdits: [],
    unreadable: [],
    commandFile: emptyCommandFile(),
    ...overrides,
  };
}

/** Canned saveX fakes: echo distinguishable bytes per call so assertions can tell them apart. */
function okSave(bytes: Uint8Array) {
  return vi.fn().mockResolvedValue({ ok: true, bytes });
}

describe("exportCharacterFiles", () => {
  describe("the sprite sheet", () => {
    const edits: SpriteEdit[] = [
      { kind: "delete", group: 5, image: 0 },
      {
        kind: "add",
        group: 1,
        image: 2,
        pixels: new Uint8Array(4),
        width: 1,
        height: 1,
        axisX: 3,
        axisY: 4,
      },
    ];
    const withSheet = () =>
      baseDocument({
        character: baseCharacter({
          spriteFile: "sprites/x.sff",
          sprites: [
            {
              index: 5,
              sprites: [
                {
                  group: 5,
                  image: 0,
                  width: 1,
                  height: 1,
                  axisX: 0,
                  axisY: 0,
                  palette: 0,
                },
              ],
            },
          ],
        }),
        files: { ...baseDocument().files, sff: textBytes("ORIGINAL-SHEET") },
        spriteEdits: edits,
      });
    const others = () => ({
      saveDef: okSave(textBytes("def")),
      saveAir: okSave(textBytes("air")),
      saveCns: okSave(textBytes("cns")),
      saveCmd: okSave(textBytes("cmd")),
    });

    it("writes the sheet under its own name, from the original bytes sent once and the edits in the library's words", async () => {
      const saveSheet = vi.fn(async (_run: SffSaveRun) => ({
        ok: true as const,
        bytes: textBytes("NEW-SHEET"),
      }));
      const result = await exportCharacterFiles(withSheet(), {
        ...others(),
        saveSheet,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error("expected ok");
      const sheet = result.files.find((f) => f.kind === "sff");
      expect(sheet?.fileName).toBe("x.sff");
      expect(sheet?.unchanged).toBe(false);
      expect(new TextDecoder().decode(sheet?.bytes)).toBe("NEW-SHEET");
      expect(saveSheet).toHaveBeenCalledTimes(1);
      const run = saveSheet.mock.calls[0][0];
      expect(new TextDecoder().decode(run.original)).toBe("ORIGINAL-SHEET");
      expect(JSON.parse(run.editsJSON)).toEqual([
        { kind: "delete", group: 5, image: 0 },
        {
          kind: "add",
          group: 1,
          image: 2,
          width: 1,
          height: 1,
          colors: "rgba",
          pixels: 0,
          axisX: 3,
          axisY: 4,
        },
      ]);
      expect(run.buffers).toHaveLength(1);
    });

    it("writes no sheet when no sprite was edited", async () => {
      const saveSheet = vi.fn();
      const doc = withSheet();
      doc.spriteEdits = [];
      const result = await exportCharacterFiles(doc, {
        ...others(),
        saveSheet,
      });
      if (!result.ok) throw new Error("expected ok");
      expect(result.files.map((f) => f.kind)).not.toContain("sff");
      expect(saveSheet).not.toHaveBeenCalled();
    });

    it("writes the sheet of a character made here even when no sprite was added, so that its folder holds the file its .def names", async () => {
      const saveSheet = vi.fn(async (_run: SffSaveRun) => ({
        ok: true as const,
        bytes: textBytes("EMPTY-SHEET"),
      }));
      const doc = withSheet();
      doc.spriteEdits = [];
      doc.files.sffIsNew = true;
      const result = await exportCharacterFiles(doc, {
        ...others(),
        saveSheet,
      });
      if (!result.ok) throw new Error("expected ok");
      const sheet = result.files.find((f) => f.kind === "sff");
      expect(sheet?.fileName).toBe("x.sff");
      expect(saveSheet).toHaveBeenCalledTimes(1);
    });

    it("blocks the save with the library's refusal worded for a creator", async () => {
      const result = await exportCharacterFiles(withSheet(), {
        ...others(),
        saveSheet: async () => ({
          ok: false,
          error:
            "sprite (group 1, image 2): the image has 400 colours, a v1 sheet holds 255 and a transparent one (Ikemen GO does not read true colour in a v1 sheet): reduce its colours first",
        }),
      });
      expect(result).toEqual({
        ok: false,
        reason: {
          kind: "serialize-error",
          fileKind: "sff",
          fileName: "x.sff",
          message:
            "Sprite 1, 2: the image has 400 colours and this sprite sheet holds 255 and a transparent one. Reduce its colours (an indexed PNG of at most 255 colours), then import it again.",
        },
      });
    });

    it("does not write a stand-in for a sheet that could not be read", async () => {
      const saveSheet = vi.fn();
      const doc = withSheet();
      doc.unreadable = [
        { kind: "sff", fileName: "x.sff", detail: "unreadable" },
      ];
      const result = await exportCharacterFiles(doc, {
        ...others(),
        saveSheet,
      });
      if (!result.ok) throw new Error("expected ok");
      expect(result.files.map((f) => f.kind)).not.toContain("sff");
      expect(saveSheet).not.toHaveBeenCalled();
    });

    it("writes a sheet the folder lacked, from the stand-in, when the .def names it, and not when it names none", async () => {
      const missing = [
        {
          kind: "sff" as const,
          fileName: "x.sff",
          detail: "x.sff: file not found in the folder",
          missing: true as const,
        },
      ];
      const saveSheet = vi.fn(async (_run: SffSaveRun) => ({
        ok: true as const,
        bytes: textBytes("NEW-SHEET"),
      }));
      const named = withSheet();
      named.unreadable = missing;
      const result = await exportCharacterFiles(named, {
        ...others(),
        saveSheet,
      });
      if (!result.ok) throw new Error("expected ok");
      expect(result.files.find((f) => f.kind === "sff")?.fileName).toBe(
        "x.sff",
      );

      const unnamed = withSheet();
      unnamed.character.spriteFile = "";
      unnamed.unreadable = [{ ...missing[0], fileName: "sprite" }];
      saveSheet.mockClear();
      const second = await exportCharacterFiles(unnamed, {
        ...others(),
        saveSheet,
      });
      if (!second.ok) throw new Error("expected ok");
      expect(second.files.map((f) => f.kind)).not.toContain("sff");
      expect(saveSheet).not.toHaveBeenCalled();
    });

    it("tells the progress when the writing starts and ends", async () => {
      const told: (number | null)[] = [];
      await exportCharacterFiles(withSheet(), {
        ...others(),
        saveSheet: async () => ({ ok: true, bytes: textBytes("N") }),
        onSheet: (bytes) => told.push(bytes),
      });
      expect(told).toEqual([14, null]);
    });

    it("reads a moved sprite's picture from the original sheet to write it again under its new axis", async () => {
      const doc = withSheet();
      doc.spriteEdits = [
        { kind: "move", group: 5, image: 0, axisX: 9, axisY: 8 },
      ];
      const resolveSpritePixels = vi.fn(async () => [
        {
          ok: true as const,
          pixels: new Uint8Array([1, 2, 3, 255]),
          width: 1,
          height: 1,
        },
      ]);
      const saveSheet = vi.fn(async (_run: SffSaveRun) => ({
        ok: true as const,
        bytes: textBytes("N"),
      }));
      await exportCharacterFiles(doc, {
        ...others(),
        saveSheet,
        resolveSpritePixels,
      });
      expect(resolveSpritePixels).toHaveBeenCalledWith(
        doc.files.sff,
        [[5, 0]],
        null,
        undefined,
      );
      const run = saveSheet.mock.calls[0][0];
      expect(JSON.parse(run.editsJSON)).toEqual([
        {
          kind: "replace",
          group: 5,
          image: 0,
          width: 1,
          height: 1,
          colors: "rgba",
          pixels: 0,
          axisX: 9,
          axisY: 8,
        },
      ]);
    });
  });

  it("leaves out a .air or .cns the folder did not have, and writes no stand-in for it", async () => {
    const doc = baseDocument({
      unreadable: [
        {
          kind: "air",
          fileName: "kfm.air",
          detail: "kfm.air: file not found in the folder",
          missing: true,
        },
        {
          kind: "cns",
          fileName: "cns",
          detail: "the .def has no cns line",
          missing: true,
        },
      ],
    });
    const saveAir = okSave(textBytes("air"));
    const saveCns = okSave(textBytes("cns"));

    const result = await exportCharacterFiles(doc, {
      saveDef: okSave(doc.files.def),
      saveAir,
      saveCns,
      saveCmd: okSave(textBytes("cmd")),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected an ok result");
    expect(result.files.map((f) => f.kind)).toEqual(["def"]);
    expect(saveAir).not.toHaveBeenCalled();
    expect(saveCns).not.toHaveBeenCalled();
  });

  it("returns def/air/cns marked unchanged when their saved bytes match the original, and omits cmd/zss when neither was ever supplied", async () => {
    const doc = baseDocument();
    const result = await exportCharacterFiles(doc, {
      saveDef: okSave(doc.files.def),
      saveAir: okSave(doc.files.air),
      saveCns: okSave(doc.files.cns),
      saveCmd: okSave(textBytes("cmd")),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected an ok result");
    expect(result.files.map((f) => f.kind)).toEqual(["def", "air", "cns"]);
    expect(result.files.every((f) => f.unchanged)).toBe(true);
  });

  it("marks a file modified when its saved bytes differ from the original", async () => {
    const doc = baseDocument();
    const result = await exportCharacterFiles(doc, {
      saveDef: okSave(textBytes("edited def")),
      saveAir: okSave(doc.files.air),
      saveCns: okSave(doc.files.cns),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected an ok result");
    const def = result.files.find((f) => f.kind === "def");
    expect(def?.unchanged).toBe(false);
  });

  it("includes .cmd (marked modified) when the original had one, even if the new bytes differ", async () => {
    const doc = baseDocument({
      files: {
        def: textBytes("def"),
        air: textBytes("air"),
        sff: textBytes(""),
        cns: textBytes("cns"),
        cmd: textBytes("original cmd"),
      },
    });
    const saveCmd = okSave(textBytes("different cmd"));

    const result = await exportCharacterFiles(doc, {
      saveDef: okSave(doc.files.def),
      saveAir: okSave(doc.files.air),
      saveCns: okSave(doc.files.cns),
      saveCmd,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected an ok result");
    expect(saveCmd).toHaveBeenCalledWith(
      textBytes("original cmd"),
      doc.commandFile,
      undefined,
    );
    const cmd = result.files.find((f) => f.kind === "cmd");
    expect(cmd?.unchanged).toBe(false);
  });

  it("passes the .cmd through byte for byte when its commands were not edited, never re-encoding it", async () => {
    const loaded: CommandFile = {
      remap: {},
      defaults: { time: 15, bufferTime: 1 },
      commands: [
        { name: "QCF_a", input: "~D, DF, F, a", time: 0, bufferTime: 0 },
      ],
      states: [],
    };
    const original = new Uint8Array([0x6e, 0x61, 0x6d, 0x65, 0x94, 0xf9]);
    const doc = baseDocument({
      files: {
        def: textBytes("def"),
        air: textBytes("air"),
        sff: textBytes(""),
        cns: textBytes("cns"),
        cmd: original,
      },
      commandFile: structuredClone(loaded),
      loadedCommandFile: loaded,
    });
    const saveCmd = okSave(textBytes("re-encoded cmd"));

    const result = await exportCharacterFiles(doc, {
      saveDef: okSave(doc.files.def),
      saveAir: okSave(doc.files.air),
      saveCns: okSave(doc.files.cns),
      saveCmd,
    });

    if (!result.ok) throw new Error("expected an ok result");
    const cmd = result.files.find((f) => f.kind === "cmd");
    expect(cmd?.bytes).toEqual(original);
    expect(cmd?.unchanged).toBe(true);
    expect(saveCmd).not.toHaveBeenCalled();
  });

  it("serializes the .cmd again once a command was edited", async () => {
    const loaded: CommandFile = {
      remap: {},
      defaults: { time: 15, bufferTime: 1 },
      commands: [
        { name: "QCF_a", input: "~D, DF, F, a", time: 0, bufferTime: 0 },
      ],
      states: [],
    };
    const edited: CommandFile = {
      ...loaded,
      commands: [{ ...loaded.commands[0], time: 9 }],
    };
    const doc = baseDocument({
      files: {
        def: textBytes("def"),
        air: textBytes("air"),
        sff: textBytes(""),
        cns: textBytes("cns"),
        cmd: textBytes("original cmd"),
      },
      commandFile: edited,
      loadedCommandFile: loaded,
    });
    const saveCmd = okSave(textBytes("new cmd"));

    const result = await exportCharacterFiles(doc, {
      saveDef: okSave(doc.files.def),
      saveAir: okSave(doc.files.air),
      saveCns: okSave(doc.files.cns),
      saveCmd,
    });

    if (!result.ok) throw new Error("expected an ok result");
    expect(saveCmd).toHaveBeenCalledTimes(1);
    expect(result.files.find((f) => f.kind === "cmd")?.bytes).toEqual(
      textBytes("new cmd"),
    );
  });

  it("excludes .cmd when there was no original file and no commands were added", async () => {
    const doc = baseDocument();
    const saveCmd = okSave(textBytes("cmd"));

    const result = await exportCharacterFiles(doc, {
      saveDef: okSave(doc.files.def),
      saveAir: okSave(doc.files.air),
      saveCns: okSave(doc.files.cns),
      saveCmd,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected an ok result");
    expect(result.files.some((f) => f.kind === "cmd")).toBe(false);
    expect(saveCmd).not.toHaveBeenCalled();
  });

  it("includes a brand new .cmd (from an empty original) when the user added a command despite no original file", async () => {
    const commandFile: CommandFile = {
      ...emptyCommandFile(),
      commands: [{ name: "a", input: "a", time: 0, bufferTime: 0 }],
    };
    const doc = baseDocument({ commandFile });
    const saveCmd = okSave(textBytes("new cmd"));

    const result = await exportCharacterFiles(doc, {
      saveDef: okSave(doc.files.def),
      saveAir: okSave(doc.files.air),
      saveCns: okSave(doc.files.cns),
      saveCmd,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected an ok result");
    expect(saveCmd).toHaveBeenCalledWith(
      new Uint8Array(0),
      commandFile,
      undefined,
    );
    const cmd = result.files.find((f) => f.kind === "cmd");
    expect(cmd?.unchanged).toBe(false);
  });

  it("passes .zss through byte-for-byte unchanged when one was supplied, and omits it when none was", async () => {
    const zssBytes = textBytes("zss content");
    const withZss = baseDocument({
      files: { ...baseDocument().files, zss: zssBytes },
    });

    const withResult = await exportCharacterFiles(withZss, {
      saveDef: okSave(withZss.files.def),
      saveAir: okSave(withZss.files.air),
      saveCns: okSave(withZss.files.cns),
    });
    expect(withResult.ok).toBe(true);
    if (!withResult.ok) throw new Error("expected an ok result");
    const zss = withResult.files.find((f) => f.kind === "zss");
    expect(zss?.bytes).toEqual(zssBytes);
    expect(zss?.unchanged).toBe(true);

    const withoutZss = baseDocument();
    const withoutResult = await exportCharacterFiles(withoutZss, {
      saveDef: okSave(withoutZss.files.def),
      saveAir: okSave(withoutZss.files.air),
      saveCns: okSave(withoutZss.files.cns),
    });
    expect(withoutResult.ok).toBe(true);
    if (!withoutResult.ok) throw new Error("expected an ok result");
    expect(withoutResult.files.some((f) => f.kind === "zss")).toBe(false);
  });

  it("uses the character's referenced file names for air/cns/cmd, falling back to generic names when blank", async () => {
    const namedDoc = baseDocument({
      character: baseCharacter({
        animationFile: "kfm.air",
        constantsFile: "sub/kfm.cns",
        commandFile: "kfm.cmd",
      }),
      files: {
        def: textBytes("def"),
        air: textBytes("air"),
        sff: textBytes(""),
        cns: textBytes("cns"),
        cmd: textBytes("cmd"),
      },
    });
    const named = await exportCharacterFiles(namedDoc, {
      saveDef: okSave(namedDoc.files.def),
      saveAir: okSave(namedDoc.files.air),
      saveCns: okSave(namedDoc.files.cns),
      saveCmd: okSave(namedDoc.files.cmd as Uint8Array),
    });
    if (!named.ok) throw new Error("expected an ok result");
    expect(named.files.find((f) => f.kind === "air")?.fileName).toBe("kfm.air");
    // A referenced path with a directory prefix is reduced to its basename.
    expect(named.files.find((f) => f.kind === "cns")?.fileName).toBe("kfm.cns");
    expect(named.files.find((f) => f.kind === "cmd")?.fileName).toBe("kfm.cmd");

    const blankDoc = baseDocument();
    const blank = await exportCharacterFiles(blankDoc, {
      saveDef: okSave(blankDoc.files.def),
      saveAir: okSave(blankDoc.files.air),
      saveCns: okSave(blankDoc.files.cns),
    });
    if (!blank.ok) throw new Error("expected an ok result");
    expect(blank.files.find((f) => f.kind === "def")?.fileName).toBe(
      "character.def",
    );
    expect(blank.files.find((f) => f.kind === "air")?.fileName).toBe(
      "character.air",
    );
    expect(blank.files.find((f) => f.kind === "cns")?.fileName).toBe(
      "character.cns",
    );
  });

  it("names the exported definition after the .def file that was loaded", async () => {
    const doc = baseDocument({
      files: {
        def: textBytes("def"),
        air: textBytes("air"),
        sff: textBytes(""),
        cns: textBytes("cns"),
        defFileName: "Kung Fu Man.def",
      },
    });

    const result = await exportCharacterFiles(doc, {
      saveDef: okSave(doc.files.def),
      saveAir: okSave(doc.files.air),
      saveCns: okSave(doc.files.cns),
    });

    if (!result.ok) throw new Error("expected an ok result");
    expect(result.files.find((f) => f.kind === "def")?.fileName).toBe(
      "Kung Fu Man.def",
    );
  });

  it("blocks export and names the failing file when a save call itself errors, without attempting later files", async () => {
    const doc = baseDocument();
    const saveCns = vi
      .fn()
      .mockResolvedValue({ ok: false, error: "juggle: value out of range" });
    const saveCmd = okSave(textBytes("cmd"));

    const result = await exportCharacterFiles(doc, {
      saveDef: okSave(doc.files.def),
      saveAir: okSave(doc.files.air),
      saveCns,
      saveCmd,
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected a blocked result");
    expect(result.reason).toEqual({
      kind: "serialize-error",
      fileKind: "cns",
      fileName: "character.cns",
      message: "juggle: value out of range",
    });
    expect(saveCmd).not.toHaveBeenCalled();
  });
});

describe("exportCharacterFiles (real WASM integration)", () => {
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

  const defBytes = textBytes(
    [
      "[Info]",
      "name = Export Test",
      "[Files]",
      "cns = export-test.cns",
      "",
    ].join("\n"),
  );
  const airBytes = fixture("sample.air");
  const cnsBytes = fixture("sample.cns");
  const sffBytes = fixture("v1-basic.sff");

  it("round-trips an untouched character byte-for-byte across every file, using the real WASM save path", async () => {
    resetWasmBridgeForTests();
    const doc = baseDocument({
      character: baseCharacter({
        name: "Export Test",
        constantsFile: "export-test.cns",
        animations: [],
        stateDefs: [],
      }),
      files: { def: defBytes, air: airBytes, sff: sffBytes, cns: cnsBytes },
    });

    // Load through the real bridge first so `character` matches exactly what
    // parsing `defBytes`/`airBytes`/`cnsBytes` itself produces -- otherwise a
    // hand-built fixture could disagree with the parser in some field this
    // test doesn't otherwise exercise, an unrelated flake this integration
    // test isn't meant to catch.
    const { loadCharacter } = await import("../wasm/bridge.ts");
    const loaded = await loadCharacter(
      defBytes,
      airBytes,
      sffBytes,
      cnsBytes,
      bridgeOptions,
    );
    if (!loaded.ok) throw new Error(`expected ok load: ${loaded.error}`);
    doc.character = loaded.character;

    const result = await exportCharacterFiles(doc, { bridgeOptions });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected an ok result");
    expect(result.files.every((f) => f.unchanged)).toBe(true);
    expect(result.files.find((f) => f.kind === "def")?.bytes).toEqual(defBytes);
    expect(result.files.find((f) => f.kind === "air")?.bytes).toEqual(airBytes);
    expect(result.files.find((f) => f.kind === "cns")?.bytes).toEqual(cnsBytes);
  });

  it("reflects a real edit (added StateDef) as a modified .cns file, still valid MUGEN/Ikemen data on reload", async () => {
    resetWasmBridgeForTests();
    const { loadCharacter } = await import("../wasm/bridge.ts");
    const loaded = await loadCharacter(
      defBytes,
      airBytes,
      sffBytes,
      cnsBytes,
      bridgeOptions,
    );
    if (!loaded.ok) throw new Error(`expected ok load: ${loaded.error}`);

    const doc = baseDocument({
      character: {
        ...loaded.character,
        stateDefs: [
          ...loaded.character.stateDefs,
          {
            number: 12345,
            type: "S",
            moveType: "I",
            physics: "S",
            anim: 0,
            ctrl: false,
            powerAdd: 0,
            juggle: 0,
            faceP2: false,
            hitDefPersist: false,
            moveHitPersist: false,
            hitCountPersist: false,
            sprPriority: 0,
            controllers: [],
          },
        ],
      },
      files: { def: defBytes, air: airBytes, sff: sffBytes, cns: cnsBytes },
    });

    const result = await exportCharacterFiles(doc, { bridgeOptions });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected an ok result");
    const cns = result.files.find((f) => f.kind === "cns");
    expect(cns?.unchanged).toBe(false);
    expect(new TextDecoder().decode(cns?.bytes)).toContain("Statedef 12345");
  });
});

describe("exportCharacterFiles: an empty animation the file cannot keep (real WASM, character v0.36.1)", () => {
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
  const defBytes = textBytes(
    ["[Info]", "name = Empty Test", "[Files]", "cns = e.cns", ""].join("\n"),
  );
  // Action 1 is empty and not the last: Ikemen GO (src/anim.go:1341-1354) gives it the frames of action 2.
  const airText = [
    "[Begin Action 1]",
    "",
    "[Begin Action 2]",
    "0,0, 0,0, 7",
    "0,1, 0,0, 9",
    "",
    "[Begin Action 3]",
    "",
  ].join("\n");
  const airBytes = textBytes(airText);
  const sffBytes = fixture("v1-basic.sff");
  const cnsBytes = fixture("sample.cns");

  async function load(air: Uint8Array) {
    const { loadCharacter } = await import("../wasm/bridge.ts");
    const loaded = await loadCharacter(
      defBytes,
      air,
      sffBytes,
      cnsBytes,
      bridgeOptions,
    );
    if (!loaded.ok) throw new Error(`expected ok load: ${loaded.error}`);
    return loaded.character;
  }

  it("is read as the next animation's frames, and the last one stays empty", async () => {
    resetWasmBridgeForTests();
    const character = await load(airBytes);
    expect(
      character.animations.map((a) => [a.number, a.frames.map((f) => f.time)]),
    ).toEqual([
      [1, [7, 9]],
      [2, [7, 9]],
      [3, []],
    ]);
  });

  it("is refused by the library when asked to stay empty", async () => {
    resetWasmBridgeForTests();
    const { saveAir } = await import("../wasm/bridge.ts");
    const character = await load(airBytes);
    const asked = character.animations.map((a) =>
      a.number === 1 ? { ...a, frames: [] } : a,
    );
    const result = await saveAir(airBytes, asked, bridgeOptions);
    expect(result).toEqual({
      ok: false,
      error:
        "character: the saved animation file does not read back as asked: [0].frames has 2 elements, 0 asked",
    });
  });

  it("is saved as the frames it will play, which read back the same", async () => {
    resetWasmBridgeForTests();
    // Action 1 has a frame in the file; the user takes it out, leaving it empty before action 2.
    const withFrame = textBytes(
      airText.replace("[Begin Action 1]\n", "[Begin Action 1]\n0,2, 0,0, 5\n"),
    );
    const character = await load(withFrame);
    expect(character.animations[0].frames.map((f) => f.time)).toEqual([5]);
    const doc = baseDocument({
      character: {
        ...character,
        constantsFile: "e.cns",
        animations: character.animations.map((a) =>
          a.number === 1 ? { ...a, frames: [] } : a,
        ),
      },
      files: { def: defBytes, air: withFrame, sff: sffBytes, cns: cnsBytes },
    });

    const result = await exportCharacterFiles(doc, { bridgeOptions });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected an ok result");
    const air = result.files.find((f) => f.kind === "air");
    expect(air?.unchanged).toBe(false);
    expect(new TextDecoder().decode(air?.bytes)).toMatch(
      /\[Begin Action 1\]\n0,0, 0,0, 7\n0,1, 0,0, 9\n/,
    );
    const reloaded = await load(air?.bytes ?? new Uint8Array());
    expect(
      reloaded.animations.map((a) => [a.number, a.frames.map((f) => f.time)]),
    ).toEqual([
      [1, [7, 9]],
      [2, [7, 9]],
      [3, []],
    ]);
  });
});

describe("exportCharacterFiles: the .zss state scripts (real WASM)", () => {
  const publicWasmDir = path.resolve(
    import.meta.dirname,
    "..",
    "..",
    "public",
    "wasm",
  );
  const bridgeOptions = {
    fetchWasmExecSource: async () =>
      readFileSync(path.join(publicWasmDir, "wasm_exec.js"), "utf-8"),
    fetchWasmBytes: async () =>
      new Uint8Array(readFileSync(path.join(publicWasmDir, "character.wasm"))),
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
  const defBytes = textBytes(
    "[Info]\nname = Z\n[Files]\nst = moves.zss\ncns = z.cns\nsprite = z.sff\nanim = z.air\n",
  );
  const zssText = [
    "# banner",
    "[StateDef 200; type: S;]",
    "# punch",
    "changeState{value: 11}",
    "",
    "[StateDef 210; type: C;]",
    "changeState{value: 12}",
    "",
  ].join("\n");
  const zssBytes = textBytes(zssText);

  async function documentWithScript() {
    resetWasmBridgeForTests();
    const { loadCharacter } = await import("../wasm/bridge.ts");
    const loaded = await loadCharacter(
      defBytes,
      fixture("sample.air"),
      fixture("v1-basic.sff"),
      fixture("sample.cns"),
      { ...bridgeOptions, stateFiles: { "moves.zss": zssBytes } },
    );
    if (!loaded.ok) throw new Error(loaded.error);
    return baseDocument({
      character: loaded.character,
      files: {
        def: defBytes,
        air: fixture("sample.air"),
        sff: fixture("v1-basic.sff"),
        cns: fixture("sample.cns"),
        scripts: [{ key: "moves.zss", fileName: "moves.zss", bytes: zssBytes }],
      },
    });
  }

  it("gives an untouched script back byte for byte", async () => {
    const doc = await documentWithScript();
    const result = await exportCharacterFiles(doc, { bridgeOptions });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok");
    const zss = result.files.find((f) => f.kind === "zss");
    expect(zss?.fileName).toBe("moves.zss");
    expect(zss?.unchanged).toBe(true);
    expect(Buffer.from(zss?.bytes ?? []).equals(Buffer.from(zssBytes))).toBe(
      true,
    );
    expect(result.leftOut).toEqual([]);
  });

  it("writes an edit of one block as that block's lines only", async () => {
    const doc = await documentWithScript();
    const block = doc.character.scripts?.[0].script.blocks[1];
    if (!block) throw new Error("no block");
    block.body = "changeState{value: 13}\n";
    const result = await exportCharacterFiles(doc, { bridgeOptions });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok");
    const zss = result.files.find((f) => f.kind === "zss");
    expect(zss?.unchanged).toBe(false);
    expect(new TextDecoder().decode(zss?.bytes)).toBe(
      zssText.replace("changeState{value: 12}", "changeState{value: 13}"),
    );
  });

  it("leaves a script whose text does not read out, naming the line, and still writes the other files", async () => {
    const doc = await documentWithScript();
    const block = doc.character.scripts?.[0].script.blocks[1];
    if (!block) throw new Error("no block");
    block.body = "changeState{value: 13}\n[oops\n";
    const result = await exportCharacterFiles(doc, { bridgeOptions });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok");
    expect(result.files.map((f) => f.kind).sort()).toEqual([
      "air",
      "cns",
      "def",
    ]);
    expect(result.leftOut).toEqual([
      {
        fileName: "moves.zss",
        message:
          'State 210 (type: C, physics: ?), line 2: unterminated block header "[oops"',
      },
    ]);
  });
});

describe("exportCharacterFiles: the .snd file", () => {
  const sndBytes = textBytes("original snd");
  const sound = {
    group: 1,
    sample: 1,
    sampleRate: 8000,
    channels: 1,
    bitsPerSample: 16,
    pcm: [1],
  };
  const addEdit: SoundEdit = {
    kind: "add",
    group: 1,
    sample: 1,
    wav: textBytes("wav"),
    sound,
  };

  function saves(doc: CharacterDocument) {
    return {
      saveDef: okSave(doc.files.def),
      saveAir: okSave(doc.files.air),
      saveCns: okSave(doc.files.cns),
    };
  }

  it("passes the .snd through byte for byte, without calling the snd module, when no sound was edited", async () => {
    const doc = baseDocument({
      character: baseCharacter({ soundFile: "sounds/kfm.snd" }),
      files: { ...baseDocument().files, snd: sndBytes },
    });
    const buildSnd = vi.fn();

    const result = await exportCharacterFiles(doc, { ...saves(doc), buildSnd });

    if (!result.ok) throw new Error("expected an ok result");
    const snd = result.files.find((f) => f.kind === "snd");
    expect(snd).toEqual({
      kind: "snd",
      fileName: "kfm.snd",
      bytes: sndBytes,
      unchanged: true,
    });
    expect(buildSnd).not.toHaveBeenCalled();
  });

  it("writes the .snd the snd module builds from the pending edits, marked modified", async () => {
    const edited = textBytes("edited snd");
    const doc = baseDocument({
      files: { ...baseDocument().files, snd: sndBytes },
      soundEdits: [addEdit],
    });
    const buildSnd = okSave(edited);

    const result = await exportCharacterFiles(doc, { ...saves(doc), buildSnd });

    if (!result.ok) throw new Error("expected an ok result");
    expect(buildSnd).toHaveBeenCalledWith(sndBytes, [addEdit], undefined);
    expect(result.files.find((f) => f.kind === "snd")).toMatchObject({
      fileName: "character.snd",
      bytes: edited,
      unchanged: false,
    });
  });

  it("marks the .snd unchanged when the edits net out to the original bytes", async () => {
    const doc = baseDocument({
      files: { ...baseDocument().files, snd: sndBytes },
      soundEdits: [addEdit],
    });

    const result = await exportCharacterFiles(doc, {
      ...saves(doc),
      buildSnd: okSave(sndBytes),
    });

    if (!result.ok) throw new Error("expected an ok result");
    expect(result.files.find((f) => f.kind === "snd")?.unchanged).toBe(true);
  });

  it("writes a real .snd through the default snd module when nothing is injected", async () => {
    const realSnd = fixture("sample.snd");
    const wav = new Uint8Array(46);
    const view = new DataView(wav.buffer);
    wav.set([0x52, 0x49, 0x46, 0x46], 0);
    view.setUint32(4, 38, true);
    wav.set([0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20], 8);
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 8000, true);
    view.setUint32(28, 16000, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    wav.set([0x64, 0x61, 0x74, 0x61], 36);
    view.setUint32(40, 2, true);
    view.setInt16(44, 7, true);
    const doc = baseDocument({
      files: { ...baseDocument().files, snd: realSnd },
      soundEdits: [{ ...addEdit, group: 90, sample: 1, wav }],
    });
    const sndDir = path.resolve(
      import.meta.dirname,
      "..",
      "..",
      "public",
      "wasm",
      "snd",
    );

    resetSndBridgeForTests();
    const result = await exportCharacterFiles(doc, {
      ...saves(doc),
      sndBridgeOptions: {
        fetchWasmExecSource: async () =>
          readFileSync(path.join(sndDir, "wasm_exec.js"), "utf-8"),
        fetchWasmBytes: async () =>
          new Uint8Array(readFileSync(path.join(sndDir, "snd.wasm"))),
      },
    });

    if (!result.ok) throw new Error("expected an ok result");
    const snd = result.files.find((f) => f.kind === "snd");
    expect(snd?.unchanged).toBe(false);
    expect(snd?.bytes.length).toBeGreaterThan(realSnd.length);
    const decoded = await decodeSndSound(
      snd?.bytes ?? new Uint8Array(),
      90,
      1,
      {
        fetchWasmExecSource: async () =>
          readFileSync(path.join(sndDir, "wasm_exec.js"), "utf-8"),
        fetchWasmBytes: async () =>
          new Uint8Array(readFileSync(path.join(sndDir, "snd.wasm"))),
      },
    );
    expect(decoded).toMatchObject({ ok: true, sound: { pcm: [7] } });
  });

  it("blocks the whole export with the module's message when the .snd cannot be written", async () => {
    const doc = baseDocument({
      files: { ...baseDocument().files, snd: sndBytes },
      soundEdits: [addEdit],
    });
    const buildSnd = vi.fn().mockResolvedValue({ ok: false, error: "boom" });

    const result = await exportCharacterFiles(doc, { ...saves(doc), buildSnd });

    expect(result).toEqual({
      ok: false,
      reason: {
        kind: "serialize-error",
        fileKind: "snd",
        fileName: "character.snd",
        message: "boom",
      },
    });
  });

  it("exports no .snd for a character that has none, even with sound edits recorded", async () => {
    const doc = baseDocument({ soundEdits: [addEdit] });
    const buildSnd = vi.fn();

    const result = await exportCharacterFiles(doc, { ...saves(doc), buildSnd });

    if (!result.ok) throw new Error("expected an ok result");
    expect(result.files.some((f) => f.kind === "snd")).toBe(false);
    expect(buildSnd).not.toHaveBeenCalled();
  });
});
