import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { resetScriptCheckForTests } from "../scripts/script-check.ts";
import { resetWasmBridgeForTests } from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
import {
  type CharacterFileInputOptions,
  loadCharacterFromChosenDef,
  loadCharacterFromFolderFiles,
  readFileAsBytes,
  resolveDefCandidates,
  resolveReferencedFile,
  resolveZssFile,
  unsupportedSffVersion,
} from "./character-file-input.ts";
import type { GatheredFile } from "./folder-entries.ts";

// Real WASM assets (public/wasm/, gitignored) fetched via `npm run
// wasm:download` before tests run — injected as Node-backed stubs since
// there is no running dev server under jsdom. Mirrors
// src/wasm/bridge.test.ts's own setup.
const publicWasmDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "public",
  "wasm",
);
const testOptions: WasmBridgeOptions & CharacterFileInputOptions = {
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

const testdataDir = path.resolve(import.meta.dirname, "..", "wasm", "testdata");
function fixtureText(name: string): string {
  return readFileSync(path.join(testdataDir, name), "utf-8");
}
function fixtureBytes(name: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(testdataDir, name)));
}

function textBytes(text: string): Uint8Array {
  return new Uint8Array(new TextEncoder().encode(text));
}

function fileFromBytes(name: string, bytes: Uint8Array): File {
  return new File([bytes as BufferSource], name);
}

function gathered(
  relativePath: string,
  bytes: Uint8Array | string,
): GatheredFile {
  const name = relativePath.split("/").at(-1) ?? relativePath;
  const fileBytes = typeof bytes === "string" ? textBytes(bytes) : bytes;
  return { file: fileFromBytes(name, fileBytes), relativePath };
}

beforeEach(() => {
  resetScriptCheckForTests();
  resetWasmBridgeForTests();
});

describe("resolveDefCandidates", () => {
  it("returns no-files for an empty folder", () => {
    expect(resolveDefCandidates([])).toEqual({ status: "no-files" });
  });

  it("returns no-candidate when nothing in the folder ends with .def", () => {
    const files = [gathered("readme.txt", "notes"), gathered("ryu.sff", "sff")];
    expect(resolveDefCandidates(files)).toEqual({ status: "no-candidate" });
  });

  it("auto-selects the single .def file found, case-insensitively", () => {
    const def = gathered("chars/ryu/Ryu.DEF", "[Files]\n");
    const files = [gathered("chars/ryu/ryu.sff", "sff"), def];

    expect(resolveDefCandidates(files)).toEqual({
      status: "success",
      entry: def,
    });
  });

  it("asks for a choice when more than one .def file is found", () => {
    const defA = gathered("ryu/ryu.def", "a");
    const defB = gathered("ken/ken.def", "b");

    const result = resolveDefCandidates([defA, defB]);

    expect(result).toEqual({
      status: "needs-selection",
      candidates: [defA, defB],
    });
  });
});

describe("resolveReferencedFile", () => {
  it("reports no-reference for a blank/whitespace-only referenced path", () => {
    expect(resolveReferencedFile("  ", [])).toEqual({ status: "no-reference" });
  });

  it("resolves an exact-case basename match, ignoring the reference's own subfolder", () => {
    const sff = gathered("sprites/kfm.sff", "sff-bytes");
    const result = resolveReferencedFile("kfm.sff", [sff]);
    expect(result).toEqual({ status: "success", entry: sff });
  });

  it("falls back to a case-insensitive basename match when no exact-case match exists", () => {
    const sff = gathered("sprites/KFM.SFF", "sff-bytes");
    const result = resolveReferencedFile("kfm.sff", [sff]);
    expect(result).toEqual({ status: "success", entry: sff });
  });

  it("reports not-found, naming the referenced filename, when nothing in the folder matches", () => {
    const result = resolveReferencedFile("kfm.sff", [
      gathered("other.sff", "x"),
    ]);
    expect(result).toEqual({ status: "not-found", referencedName: "kfm.sff" });
  });

  it("reports ambiguous, listing every candidate, when more than one file shares the exact basename", () => {
    const a = gathered("a/kfm.sff", "1");
    const b = gathered("b/kfm.sff", "2");
    const result = resolveReferencedFile("kfm.sff", [a, b]);
    expect(result).toEqual({
      status: "ambiguous",
      referencedName: "kfm.sff",
      candidates: [a, b],
    });
  });
});

describe("resolveZssFile", () => {
  it("reports none when the folder has no .zss file", () => {
    expect(resolveZssFile([gathered("ryu.def", "d")])).toEqual({
      status: "none",
    });
  });

  it("resolves the single .zss file found, since a .def never references one by name", () => {
    const zss = gathered("ryu.zss", "z");
    expect(resolveZssFile([gathered("ryu.def", "d"), zss])).toEqual({
      status: "success",
      entry: zss,
    });
  });

  it("reports ambiguous, listing both, when the folder has more than one .zss file", () => {
    const a = gathered("a.zss", "1");
    const b = gathered("b.zss", "2");
    expect(resolveZssFile([a, b])).toEqual({
      status: "ambiguous",
      candidates: [a, b],
    });
  });
});

describe("loadCharacterFromChosenDef / loadCharacterFromFolderFiles", () => {
  function defText(extra = ""): string {
    return `[Info]\nname = File Input Test Character\n\n[Files]\nsprite = ryu.sff\nanim = ryu.air\ncns = ryu.cns\n${extra}`;
  }

  function completeFolder(extra: GatheredFile[] = []): GatheredFile[] {
    return [
      gathered("ryu/ryu.def", defText()),
      gathered("ryu/ryu.air", fixtureBytes("sample.air")),
      gathered("ryu/ryu.sff", fixtureBytes("v1-basic.sff")),
      gathered("ryu/ryu.cns", fixtureBytes("sample.cns")),
      ...extra,
    ];
  }

  describe("optional 3D model (.glb)", () => {
    const mannequinDir = path.resolve(
      import.meta.dirname,
      "..",
      "model3d",
      "testdata",
      "mannequin",
    );
    function mannequinBytes(name: string): Uint8Array {
      return new Uint8Array(readFileSync(path.join(mannequinDir, name)));
    }
    // Not toEqual: diffing a multi-megabyte typed array under jsdom takes seconds.
    function expectMannequinModel(model: Uint8Array | undefined): void {
      if (model === undefined) throw new Error("expected model bytes");
      const expected = mannequinBytes("mannequin.glb");
      expect(Buffer.from(model).equals(Buffer.from(expected))).toBe(true);
    }
    const blankSff = async () => fixtureBytes("v1-basic.sff");

    function mannequinFolder(options: { glbName?: string | null } = {}) {
      const glbName =
        options.glbName === undefined ? "mannequin.glb" : options.glbName;
      return [
        gathered("m/mannequin.def", mannequinBytes("mannequin.def")),
        gathered("m/mannequin.air", mannequinBytes("mannequin.air")),
        gathered("m/mannequin.cns", mannequinBytes("mannequin.cns")),
        gathered("m/mannequin.cmd", mannequinBytes("mannequin.cmd")),
        ...(glbName === null
          ? []
          : [gathered(`m/${glbName}`, mannequinBytes("mannequin.glb"))]),
      ];
    }

    it("opens the mannequin, which has no sprite file, with its model bytes", async () => {
      const result = await loadCharacterFromFolderFiles(mannequinFolder(), {
        ...testOptions,
        fetchBlankSffBytes: blankSff,
      });

      if (result.status !== "success") throw new Error(result.status);
      expect(result.character.model).toBe("mannequin.glb");
      expectMannequinModel(result.files.model);
      expect(result.files.modelIssue).toBeUndefined();
      expect(result.character.animations[0].frames[0].pose?.clip).toBe(
        "Fight_Idle_Loop",
      );
    });

    it("finds the model file whatever the case of its name", async () => {
      const result = await loadCharacterFromFolderFiles(
        mannequinFolder({ glbName: "MANNEQUIN.GLB" }),
        { ...testOptions, fetchBlankSffBytes: blankSff },
      );

      if (result.status !== "success") throw new Error(result.status);
      expectMannequinModel(result.files.model);
    });

    it("opens the character, reporting the file name, when the model is missing", async () => {
      const result = await loadCharacterFromFolderFiles(
        mannequinFolder({ glbName: null }),
        { ...testOptions, fetchBlankSffBytes: blankSff },
      );

      if (result.status !== "success") throw new Error(result.status);
      expect(result.files.model).toBeUndefined();
      expect(result.files.modelIssue).toContain("mannequin.glb");
    });

    it("reports an ambiguous model name without picking one", async () => {
      const folder = [
        ...mannequinFolder({ glbName: "Mannequin.glb" }),
        gathered("m/MANNEQUIN.GLB", mannequinBytes("mannequin.glb")),
      ];
      const result = await loadCharacterFromFolderFiles(folder, {
        ...testOptions,
        fetchBlankSffBytes: blankSff,
      });

      if (result.status !== "success") throw new Error(result.status);
      expect(result.files.model).toBeUndefined();
      expect(result.files.modelIssue).toContain("2 files share this name");
    });

    it("reports a model the browser cannot read and still opens the character", async () => {
      const result = await loadCharacterFromFolderFiles(mannequinFolder(), {
        ...testOptions,
        fetchBlankSffBytes: blankSff,
        readFileBytes: async (file) => {
          if (file.name === "mannequin.glb") throw new Error("disk error");
          return readFileAsBytes(file);
        },
      });

      if (result.status !== "success") throw new Error(result.status);
      expect(result.files.model).toBeUndefined();
      expect(result.files.modelIssue).toBe("mannequin.glb: disk error");
    });

    function mannequinFolderWithSpriteKey(spriteBytes: Uint8Array | null) {
      const def = new TextDecoder()
        .decode(mannequinBytes("mannequin.def"))
        .replace("[Files]", "[Files]\nsprite = body.sff");
      return [
        gathered("m/mannequin.def", def),
        ...mannequinFolder().slice(1),
        ...(spriteBytes === null ? [] : [gathered("m/body.sff", spriteBytes)]),
      ];
    }

    it("opens, with the blank sheet and the sprite file said to be missing, when the sprite file a .def names next to its model key is not there", async () => {
      const result = await loadCharacterFromFolderFiles(
        mannequinFolderWithSpriteKey(null),
        { ...testOptions, fetchBlankSffBytes: blankSff },
      );

      if (result.status !== "success") throw new Error(result.status);
      expect(result.unreadable).toEqual([
        {
          kind: "sff",
          fileName: "body.sff",
          detail: "body.sff: file not found in the folder",
          missing: true,
        },
      ]);
    });

    it("uses the sprite file a .def names next to its model key, not the blank sheet", async () => {
      const sprites = fixtureBytes("v1-basic.sff");
      const result = await loadCharacterFromFolderFiles(
        mannequinFolderWithSpriteKey(sprites),
        {
          ...testOptions,
          fetchBlankSffBytes: async () => {
            throw new Error("the blank sheet must not be fetched");
          },
        },
      );

      if (result.status !== "success") throw new Error(result.status);
      expect(Buffer.from(result.files.sff).equals(Buffer.from(sprites))).toBe(
        true,
      );
    });

    it("opens with the blank sheet, saying the .def has no sprite line, when the .def has no model either", async () => {
      const folder = [
        gathered("ryu/ryu.def", "[Files]\nanim = ryu.air\ncns = ryu.cns\n"),
        gathered("ryu/ryu.air", fixtureBytes("sample.air")),
        gathered("ryu/ryu.cns", fixtureBytes("sample.cns")),
      ];
      const result = await loadCharacterFromFolderFiles(folder, testOptions);

      if (result.status !== "success") throw new Error(result.status);
      expect(result.unreadable).toEqual([
        {
          kind: "sff",
          fileName: "sprite",
          detail: "the .def has no sprite line",
          missing: true,
        },
      ]);
    });

    it("loads a character without a model key with no model and no issue", async () => {
      const result = await loadCharacterFromFolderFiles(
        completeFolder(),
        testOptions,
      );

      if (result.status !== "success") throw new Error(result.status);
      expect(result.files.model).toBeUndefined();
      expect(result.files.modelIssue).toBeUndefined();
    });
  });

  describe("optional sound file (.snd)", () => {
    const sndRef = "sound = ryu.snd\n";
    function folderWithSnd(bytes: Uint8Array | null, ref = sndRef) {
      return [
        gathered("ryu/ryu.def", defText(ref)),
        gathered("ryu/ryu.air", fixtureBytes("sample.air")),
        gathered("ryu/ryu.sff", fixtureBytes("v1-basic.sff")),
        gathered("ryu/ryu.cns", fixtureBytes("sample.cns")),
        ...(bytes ? [gathered("ryu/ryu.snd", bytes)] : []),
      ];
    }

    it("decodes the referenced .snd and keeps its raw bytes", async () => {
      const result = await loadCharacterFromFolderFiles(
        folderWithSnd(fixtureBytes("sample.snd")),
        testOptions,
      );
      if (result.status !== "success") throw new Error("expected success");
      expect(result.character.sounds?.map((g) => g.index)).toEqual([0, 5]);
      expect(result.character.sounds?.[0].sounds).toHaveLength(2);
      expect(result.files.snd).toBeDefined();
      expect(result.files.sndIssue).toBeUndefined();
    });

    it("loads with no sounds and no issue when the .def references no .snd", async () => {
      const result = await loadCharacterFromFolderFiles(
        folderWithSnd(null, ""),
        testOptions,
      );
      if (result.status !== "success") throw new Error("expected success");
      expect(result.character.sounds ?? []).toEqual([]);
      expect(result.files.snd).toBeUndefined();
      expect(result.files.sndIssue).toBeUndefined();
    });

    it("still loads the character, reporting the file name, when the referenced .snd is missing", async () => {
      const result = await loadCharacterFromFolderFiles(
        folderWithSnd(null),
        testOptions,
      );
      if (result.status !== "success") throw new Error("expected success");
      expect(result.character.animations).toHaveLength(2);
      expect(result.files.sndIssue).toContain("ryu.snd");
    });

    it("keeps the good sounds and flags the broken one when a single sound cannot be decoded", async () => {
      const result = await loadCharacterFromFolderFiles(
        folderWithSnd(fixtureBytes("partial.snd")),
        testOptions,
      );
      if (result.status !== "success") throw new Error("expected success");
      const group0 = result.character.sounds?.[0].sounds ?? [];
      expect(group0[0].error).toBeUndefined();
      expect(group0[1].error).toContain("sample 1");
      expect(result.files.sndIssue).toBeUndefined();
    });

    it("still loads the character, with the reason, when the whole .snd is invalid", async () => {
      const result = await loadCharacterFromFolderFiles(
        folderWithSnd(textBytes("definitely not a sound file")),
        testOptions,
      );
      if (result.status !== "success") throw new Error("expected success");
      expect(result.character.animations).toHaveLength(2);
      expect(result.files.sndIssue).toContain("ryu.snd");
    });
  });

  it("loads the character when exactly one .def is found and every required reference resolves", async () => {
    const result = await loadCharacterFromFolderFiles(
      completeFolder(),
      testOptions,
    );

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.character.name).toBe("File Input Test Character");
    expect(result.character.animations).toHaveLength(2);
    expect(result.files.cmd).toBeUndefined();
    expect(result.files.zss).toBeUndefined();
  });

  it("resolves a referenced file that sits in a different subfolder than the .def itself", async () => {
    const files = [
      gathered("pack/ryu.def", defText()),
      gathered("pack/sprites/ryu.sff", fixtureBytes("v1-basic.sff")),
      gathered("pack/anims/ryu.air", fixtureBytes("sample.air")),
      gathered("pack/logic/ryu.cns", fixtureBytes("sample.cns")),
    ];

    const result = await loadCharacterFromFolderFiles(files, testOptions);

    expect(result.status).toBe("success");
  });

  it("also resolves and reads the optional .cmd file when the .def references one", async () => {
    const files = completeFolder([
      gathered("ryu/ryu.cmd", fixtureText("sample.cmd")),
    ]);
    const withCmdRef = [
      gathered("ryu/ryu.def", defText("cmd = ryu.cmd\n")),
      ...files.slice(1),
    ];

    const result = await loadCharacterFromFolderFiles(withCmdRef, testOptions);

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.files.cmd).toEqual(textBytes(fixtureText("sample.cmd")));
  });

  it("resolves a single .zss file by extension and includes its bytes, without blocking on ambiguity rules meant for referenced kinds", async () => {
    const files = completeFolder([gathered("ryu/ryu.zss", "zss contents")]);

    const result = await loadCharacterFromFolderFiles(files, testOptions);

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.files.zss).toEqual(textBytes("zss contents"));
  });

  it("still succeeds, flagging the count, when more than one .zss file is found (optional kind, never blocking)", async () => {
    const files = completeFolder([
      gathered("ryu/ryu.zss", "1"),
      gathered("ryu/ryu-alt.zss", "2"),
    ]);

    const result = await loadCharacterFromFolderFiles(files, testOptions);

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.zssAmbiguousCount).toBe(2);
    expect(result.files.zss).toBeUndefined();
  });

  it("prompts for a choice, without reading anything, when the folder has two .def files", async () => {
    const defA = gathered("ryu/ryu.def", defText());
    const defB = gathered("ken/ken.def", defText());

    const result = await loadCharacterFromFolderFiles(
      [defA, defB],
      testOptions,
    );

    expect(result).toEqual({
      status: "needs-selection",
      candidates: [defA, defB],
    });
  });

  it("reports no-candidate when the folder has no .def file at all", async () => {
    const result = await loadCharacterFromFolderFiles(
      [gathered("ryu.sff", "x")],
      testOptions,
    );
    expect(result).toEqual({ status: "no-candidate" });
  });

  it("opens a character whose .sff is missing from the folder, with a sheet that holds no sprite, and says the file is missing", async () => {
    const files = [
      gathered("ryu/ryu.def", defText()),
      gathered("ryu/ryu.air", fixtureBytes("sample.air")),
      // .sff deliberately missing
      gathered("ryu/ryu.cns", fixtureBytes("sample.cns")),
    ];

    const result = await loadCharacterFromFolderFiles(files, testOptions);

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.unreadable).toEqual([
      {
        kind: "sff",
        fileName: "ryu.sff",
        detail: "ryu.sff: file not found in the folder",
        missing: true,
      },
    ]);
  });

  it("opens a character whose .air is missing from the folder, with no animation, and says the file is missing", async () => {
    const files = [
      gathered("ryu/ryu.def", defText()),
      gathered("ryu/ryu.sff", fixtureBytes("v1-basic.sff")),
      gathered("ryu/ryu.cns", fixtureBytes("sample.cns")),
    ];

    const result = await loadCharacterFromFolderFiles(files, testOptions);

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.unreadable).toEqual([
      {
        kind: "air",
        fileName: "ryu.air",
        detail: "ryu.air: file not found in the folder",
        missing: true,
      },
    ]);
    expect(result.files.air).toEqual(new Uint8Array(0));
    expect(result.character.animations).toEqual([]);
    expect(result.character.stateDefs.length).toBeGreaterThan(0);
  });

  it("opens a character whose .cns is missing from the folder, with no state, and says the file is missing", async () => {
    const files = [
      gathered("ryu/ryu.def", defText()),
      gathered("ryu/ryu.air", fixtureBytes("sample.air")),
      gathered("ryu/ryu.sff", fixtureBytes("v1-basic.sff")),
    ];

    const result = await loadCharacterFromFolderFiles(files, testOptions);

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.unreadable).toEqual([
      {
        kind: "cns",
        fileName: "ryu.cns",
        detail: "ryu.cns: file not found in the folder",
        missing: true,
      },
    ]);
    expect(result.character.stateDefs).toEqual([]);
    expect(result.character.animations.length).toBeGreaterThan(0);
  });

  it("opens a character whose .def names no .air at all, as Ikemen GO does, and says so", async () => {
    const def = defText().replace("anim = ryu.air\n", "");
    const files = [
      gathered("ryu/ryu.def", def),
      gathered("ryu/ryu.sff", fixtureBytes("v1-basic.sff")),
      gathered("ryu/ryu.cns", fixtureBytes("sample.cns")),
    ];

    const result = await loadCharacterFromFolderFiles(files, testOptions);

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.unreadable).toEqual([
      {
        kind: "air",
        fileName: "anim",
        detail: "the .def has no anim line",
        missing: true,
      },
    ]);
  });

  it("reads palette 1 of the .def, not the first of pal.defaults, for the sprites to be drawn with", async () => {
    const def = defText(
      "pal.defaults = 3,2\npal3 = three.act\npal1 = Colors/one.act\npal2 = two.act\n",
    );
    const files = [
      gathered("ryu/ryu.def", def),
      gathered("ryu/ryu.air", fixtureBytes("sample.air")),
      gathered("ryu/ryu.sff", fixtureBytes("v1-basic.sff")),
      gathered("ryu/ryu.cns", fixtureBytes("sample.cns")),
      gathered("ryu/Colors/one.act", "ONE"),
      gathered("ryu/three.act", "THREE"),
    ];

    const result = await loadCharacterFromFolderFiles(files, testOptions);

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.files.defaultPalette?.fileName).toBe("one.act");
    expect(new TextDecoder().decode(result.files.defaultPalette?.bytes)).toBe(
      "ONE",
    );
  });

  it("draws with the sprites' own palette when the folder lacks the palette file the .def names", async () => {
    const files = [
      gathered("ryu/ryu.def", defText("pal1 = missing.act\n")),
      gathered("ryu/ryu.air", fixtureBytes("sample.air")),
      gathered("ryu/ryu.sff", fixtureBytes("v1-basic.sff")),
      gathered("ryu/ryu.cns", fixtureBytes("sample.cns")),
    ];
    const result = await loadCharacterFromFolderFiles(files, testOptions);
    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.files.defaultPalette).toBeUndefined();
  });

  it("reads the .zss state scripts the .def declares, under the name the library gives them", async () => {
    const def = defText(
      "st = moves.zss\nst2 = other.cns\nstcommon = common1.cns\n",
    );
    const files = [
      gathered("ryu/ryu.def", def),
      gathered("ryu/ryu.air", fixtureBytes("sample.air")),
      gathered("ryu/ryu.sff", fixtureBytes("v1-basic.sff")),
      gathered("ryu/ryu.cns", fixtureBytes("sample.cns")),
      gathered(
        "ryu/sub/moves.zss",
        "[Statedef 5; type: S;]\nchangeState{value: 0}\n",
      ),
      // A .cns state file the folder has: not a script.
      gathered("ryu/other.cns", "[Statedef 7]\n"),
      // Not found as common1.cns: Ikemen GO then tries common1.cns.zss.
      gathered("ryu/common1.cns.zss", "[Function F()]\nreturn\n"),
      gathered("ryu/unused.zss", "[Statedef 9]\n"),
    ];

    const result = await loadCharacterFromFolderFiles(files, testOptions);

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.files.scripts?.map((s) => [s.key, s.fileName])).toEqual([
      ["moves.zss", "moves.zss"],
      ["common1.cns.zss", "common1.cns.zss"],
    ]);
    expect(
      result.character.scripts?.map((s) => [s.file, s.script.blocks.length]),
    ).toEqual([
      ["moves.zss", 1],
      ["common1.cns.zss", 1],
    ]);
  });

  it("reads no script, without probing the engine, when the folder has no .zss file", async () => {
    const result = await loadCharacterFromFolderFiles(
      completeFolder(),
      testOptions,
    );
    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.files.scripts).toBeUndefined();
    expect(result.character.scripts).toEqual([]);
  });

  it("reports reference-ambiguous, naming the reference and listing candidates, when two files share the referenced basename", async () => {
    const sffA = gathered("a/ryu.sff", fixtureBytes("v1-basic.sff"));
    const sffB = gathered("b/ryu.sff", fixtureBytes("v1-basic.sff"));
    const files = [
      gathered("ryu/ryu.def", defText()),
      gathered("ryu/ryu.air", fixtureBytes("sample.air")),
      sffA,
      sffB,
      gathered("ryu/ryu.cns", fixtureBytes("sample.cns")),
    ];

    const result = await loadCharacterFromFolderFiles(files, testOptions);

    expect(result).toEqual({
      status: "reference-ambiguous",
      kind: "sff",
      referencedName: "ryu.sff",
      candidates: [sffA, sffB],
    });
  });

  it("reports reference-not-found for the referenced .cmd file when the .def names one but it's missing", async () => {
    const files = [
      gathered("ryu/ryu.def", defText("cmd = ryu.cmd\n")),
      gathered("ryu/ryu.air", fixtureBytes("sample.air")),
      gathered("ryu/ryu.sff", fixtureBytes("v1-basic.sff")),
      gathered("ryu/ryu.cns", fixtureBytes("sample.cns")),
    ];

    const result = await loadCharacterFromFolderFiles(files, testOptions);

    expect(result).toEqual({
      status: "reference-not-found",
      kind: "cmd",
      referencedName: "ryu.cmd",
    });
  });

  it("returns a read-error naming the offending file when a resolved required file cannot be read", async () => {
    const options: CharacterFileInputOptions = {
      ...testOptions,
      // No stand-in sheet either: nothing to open the character with.
      fetchBlankSffBytes: async () => {
        throw new Error("no blank sheet");
      },
      readFileBytes: async (file) => {
        if (file.name === "ryu.sff")
          throw new Error("simulated unreadable file");
        return readFileAsBytes(file);
      },
    };

    const result = await loadCharacterFromFolderFiles(
      completeFolder(),
      options,
    );

    expect(result.status).toBe("read-error");
    if (result.status !== "read-error") throw new Error("expected read-error");
    expect(result.error.kind).toBe("sff");
    expect(result.error.fileName).toBe("ryu.sff");
    expect(result.error.message).toContain("simulated unreadable file");
  });

  it("returns a bridge-error with the module's message when the resolved files' contents are malformed", async () => {
    const files = [
      gathered("ryu/ryu.def", defText()),
      gathered("ryu/ryu.air", fixtureBytes("sample.air")),
      gathered("ryu/ryu.sff", "not a valid sff file"),
      gathered("ryu/ryu.cns", fixtureBytes("sample.cns")),
    ];

    const result = await loadCharacterFromFolderFiles(files, testOptions);

    expect(result.status).toBe("bridge-error");
    if (result.status !== "bridge-error")
      throw new Error("expected bridge-error");
    expect(result.message).toContain("sprite");
  });

  it("loadCharacterFromChosenDef loads directly from an already-chosen .def entry, for the multi-def picker flow", async () => {
    const folder = completeFolder();
    const chosen = folder[0];

    const result = await loadCharacterFromChosenDef(
      chosen,
      folder,
      testOptions,
    );

    expect(result.status).toBe("success");
  });

  it("remembers the name of the chosen .def file, so saving can give it back", async () => {
    const folder = completeFolder();
    const chosen = folder[0];

    const result = await loadCharacterFromChosenDef(
      chosen,
      folder,
      testOptions,
    );

    if (result.status !== "success") throw new Error("expected success");
    expect(result.files.defFileName).toBe(chosen.file.name);
  });

  describe("robust loading (flow 002)", () => {
    it("reports each named step in order, with the file count", async () => {
      const steps: string[] = [];
      await loadCharacterFromFolderFiles(completeFolder(), {
        ...testOptions,
        onProgress: (progress) =>
          steps.push(
            progress.step === "files" && progress.total !== undefined
              ? `files ${progress.done}/${progress.total}`
              : progress.step,
          ),
      });
      expect(steps[0]).toBe("definition");
      expect(steps).toContain("files 0/3");
      expect(steps).toContain("files 3/3");
      expect(steps.slice(-2)).toEqual(["engine", "open"]);
    });

    it("returns cancelled, and never reaches the engine, when aborted during a read", async () => {
      const controller = new AbortController();
      let engineReached = false;
      const result = await loadCharacterFromFolderFiles(completeFolder(), {
        ...testOptions,
        signal: controller.signal,
        readFileBytes: async (file) => {
          controller.abort();
          return readFileAsBytes(file);
        },
        onProgress: (progress) => {
          if (progress.step === "engine") engineReached = true;
        },
      });
      expect(result.status).toBe("cancelled");
      expect(engineReached).toBe(false);
    });

    it("returns cancelled when aborted while the engine parses", async () => {
      const controller = new AbortController();
      const result = await loadCharacterFromFolderFiles(completeFolder(), {
        ...testOptions,
        signal: controller.signal,
        onProgress: (progress) => {
          if (progress.step === "engine") controller.abort();
        },
      });
      expect(result.status).toBe("cancelled");
    });

    it("opens with a stand-in sprite sheet and lists the unreadable one", async () => {
      const result = await loadCharacterFromFolderFiles(completeFolder(), {
        ...testOptions,
        readFileBytes: async (file) => {
          if (file.name.endsWith(".sff")) throw new Error("NotReadableError");
          return readFileAsBytes(file);
        },
        fetchBlankSffBytes: async () => fixtureBytes("v1-basic.sff"),
      });
      expect(result.status).toBe("success");
      if (result.status !== "success") throw new Error("expected success");
      expect(result.unreadable).toEqual([
        { kind: "sff", fileName: "ryu.sff", detail: "NotReadableError" },
      ]);
    });

    it("still fails with a read error when the stand-in sprite sheet cannot be fetched either", async () => {
      const result = await loadCharacterFromFolderFiles(completeFolder(), {
        ...testOptions,
        readFileBytes: async (file) => {
          if (file.name.endsWith(".sff")) throw new Error("NotReadableError");
          return readFileAsBytes(file);
        },
        fetchBlankSffBytes: async () => {
          throw new Error("offline");
        },
      });
      expect(result.status).toBe("read-error");
    });

    it("fails with a read error when an animation or constants file is unreadable", async () => {
      for (const extension of [".air", ".cns"]) {
        const result = await loadCharacterFromFolderFiles(completeFolder(), {
          ...testOptions,
          readFileBytes: async (file) => {
            if (file.name.endsWith(extension)) throw new Error("denied");
            return readFileAsBytes(file);
          },
        });
        expect(result.status, extension).toBe("read-error");
      }
    });

    it("opens without an unreadable optional .cmd and lists it", async () => {
      const folder = [
        gathered("ryu/ryu.def", `${defText()}cmd = ryu.cmd\n`),
        ...completeFolder().slice(1),
        gathered("ryu/ryu.cmd", fixtureBytes("sample.cmd")),
      ];
      const result = await loadCharacterFromFolderFiles(folder, {
        ...testOptions,
        readFileBytes: async (file) => {
          if (file.name.endsWith(".cmd")) throw new Error("denied");
          return readFileAsBytes(file);
        },
      });
      expect(result.status).toBe("success");
      if (result.status !== "success") throw new Error("expected success");
      expect(result.unreadable?.map((file) => file.kind)).toEqual(["cmd"]);
      expect(result.files.cmd).toBeUndefined();
    });

    it("rejects a sprite sheet whose major version the editor cannot open", async () => {
      const newer = new Uint8Array(fixtureBytes("v1-basic.sff"));
      newer[15] = 3;
      const result = await loadCharacterFromFolderFiles(
        completeFolder().map((entry) =>
          entry.file.name.endsWith(".sff")
            ? gathered("ryu/ryu.sff", newer)
            : entry,
        ),
        testOptions,
      );
      expect(result).toEqual({
        status: "unsupported-version",
        fileName: "ryu.sff",
        version: "3.0.1.0",
        supported: "1 – 2",
      });
    });
  });

  describe("unsupportedSffVersion", () => {
    it("accepts versions 1 and 2, and files that are not a sprite sheet", () => {
      const v1 = fixtureBytes("v1-basic.sff");
      expect(unsupportedSffVersion(v1)).toBeUndefined();
      const v2 = new Uint8Array(v1);
      v2[15] = 2;
      expect(unsupportedSffVersion(v2)).toBeUndefined();
      expect(
        unsupportedSffVersion(textBytes("not a sheet at all")),
      ).toBeUndefined();
      expect(unsupportedSffVersion(new Uint8Array(4))).toBeUndefined();
    });

    it("names the version of a header with another major version", () => {
      const newer = new Uint8Array(fixtureBytes("v1-basic.sff"));
      newer[15] = 0;
      expect(unsupportedSffVersion(newer)).toBe("0.0.1.0");
    });
  });
});
