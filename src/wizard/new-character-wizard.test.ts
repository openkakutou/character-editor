import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { resetWasmBridgeForTests } from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
import {
  buildCharacterInfo,
  createCharacterFromWizard,
} from "./new-character-wizard.ts";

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

const blankSffBytes = new Uint8Array(
  readFileSync(
    path.resolve(import.meta.dirname, "..", "wasm", "testdata", "v1-basic.sff"),
  ),
);
const fetchBlankSffBytes = async (): Promise<Uint8Array> => blankSffBytes;

beforeEach(() => {
  resetWasmBridgeForTests();
});

describe("buildCharacterInfo", () => {
  it("derives file-path fields from the character's name", () => {
    const info = buildCharacterInfo("My New Fighter");
    expect(info.name).toBe("My New Fighter");
    expect(info.spriteFile).toBe("my-new-fighter.sff");
    expect(info.animationFile).toBe("my-new-fighter.air");
    expect(info.constantsFile).toBe("my-new-fighter.cns");
    expect(info.commandFile).toBe("my-new-fighter.cmd");
  });

  it("starts with no author or palettes, and its own .cns as its state file (the game reads the states of a .cns only when the .def lists it as st)", () => {
    const info = buildCharacterInfo("Anyone");
    expect(info.author).toBe("");
    expect(info.stateFiles).toEqual(["anyone.cns"]);
    expect(info.palettes).toEqual([]);
  });

  it("falls back to a generic slug when the name has no alphanumeric characters", () => {
    const info = buildCharacterInfo("!!!");
    expect(info.spriteFile).toBe("character.sff");
  });
});

describe("createCharacterFromWizard", () => {
  it("creates a valid, loadable blank character with no animations or states", async () => {
    const result = await createCharacterFromWizard("Blank Fighter", "blank", {
      ...bridgeOptions,
      fetchBlankSffBytes,
    });

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.character.name).toBe("Blank Fighter");
    expect(result.character.animations).toEqual([]);
    expect(result.character.stateDefs).toEqual([]);
    expect(result.files.def).toBeInstanceOf(Uint8Array);
    expect(result.files.air).toBeInstanceOf(Uint8Array);
    expect(result.files.sff).toBeInstanceOf(Uint8Array);
    expect(result.files.cns).toBeInstanceOf(Uint8Array);
    expect(result.files.cmd).toBeInstanceOf(Uint8Array);
  });

  it("creates a valid, loadable basic-template character with one animation and no state of its own", async () => {
    const result = await createCharacterFromWizard("Basic Fighter", "basic", {
      ...bridgeOptions,
      fetchBlankSffBytes,
    });

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.character.name).toBe("Basic Fighter");
    expect(result.character.animations).toHaveLength(1);
    expect(result.character.stateDefs).toEqual([]);
  });

  it("returns a bridge-error instead of creating a character when the name is blank", async () => {
    const result = await createCharacterFromWizard("   ", "blank", {
      ...bridgeOptions,
      fetchBlankSffBytes,
    });

    expect(result.status).toBe("bridge-error");
  });

  it("returns a bridge-error, not a thrown exception, when the blank sprite sheet can't be fetched", async () => {
    const result = await createCharacterFromWizard("Someone", "blank", {
      ...bridgeOptions,
      fetchBlankSffBytes: async () => {
        throw new Error("network down");
      },
    });

    expect(result.status).toBe("bridge-error");
    if (result.status !== "bridge-error") throw new Error("expected error");
    expect(result.message).toContain("network down");
  });

  it("returns a bridge-error, not a thrown exception, when the underlying WASM bridge fails to load", async () => {
    const result = await createCharacterFromWizard("Someone", "blank", {
      fetchWasmExecSource: async () => {
        throw new Error("wasm unavailable");
      },
      fetchBlankSffBytes,
    });

    expect(result.status).toBe("bridge-error");
  });
});

describe("createCharacterFromWizard: a character that can be played", () => {
  it("names its .def after the character, writes its own sprite sheet even if no sprite is added, and starts on the library's empty sheet", async () => {
    const result = await createCharacterFromWizard("Bolt", "basic", {
      ...bridgeOptions,
    });
    if (result.status !== "success") throw new Error(JSON.stringify(result));
    expect(result.files.defFileName).toBe("bolt.def");
    expect(result.files.sffIsNew).toBe(true);
    expect(result.character.sprites).toEqual([]);
  });

  it("gives the .cns the constants a fighter needs to move (walk and jump speeds, gravity, size), and no state of its own", async () => {
    const result = await createCharacterFromWizard("Bolt", "basic", {
      ...bridgeOptions,
    });
    if (result.status !== "success") throw new Error(result.status);
    const cns = new TextDecoder().decode(result.files.cns);
    for (const section of ["[Data]", "[Size]", "[Velocity]", "[Movement]"]) {
      expect(cns).toContain(section);
    }
    expect(cns).toMatch(/walk\.fwd\s*=\s*[1-9]/);
    expect(cns).toMatch(/yaccel\s*=\s*\.?\d/);
    // No [Statedef 0]: it would replace the common Stand whole.
    expect(cns).not.toContain("[Statedef");
    expect(result.character.stateDefs).toEqual([]);
  });

  it("starts with a .cmd that defines the commands the common states ask for, and a state -1 that starts the run and the hop back", async () => {
    const result = await createCharacterFromWizard("Bolt", "basic", {
      ...bridgeOptions,
    });
    if (result.status !== "success") throw new Error(result.status);
    const cmd = result.files.cmd;
    if (cmd === undefined) throw new Error("no .cmd");
    const { loadCmd } = await import("../wasm/bridge.ts");
    const loaded = await loadCmd(cmd, bridgeOptions);
    if (!loaded.ok) throw new Error(loaded.error);
    const byName = new Map(loaded.commandFile.commands.map((c) => [c.name, c]));
    expect(byName.get("holdfwd")?.input).toBe("/$F");
    expect(byName.get("holdback")?.input).toBe("/$B");
    expect(byName.get("holdup")?.input).toBe("/$U");
    expect(byName.get("holddown")?.input).toBe("/$D");
    expect(byName.get("holdfwd")?.time).toBe(1);
    for (const name of ["x", "y", "z", "a", "b", "c", "start", "FF", "BB"]) {
      expect(byName.has(name)).toBe(true);
    }
    expect(
      loaded.commandFile.states
        .flatMap((s) => s.controllers)
        .map((c) => [c.type, c.parameters.value, ...c.triggers]),
    ).toEqual([
      ["ChangeState", "100", 'command = "FF" && statetype = S && ctrl'],
      ["ChangeState", "105", 'command = "BB" && statetype = S && ctrl'],
    ]);
  });
});

describe("createCharacterFromWizard: the .def", () => {
  it("names the common states, without which the walk and the jump do not run in the game", async () => {
    const result = await createCharacterFromWizard("Bolt", "basic", {
      ...bridgeOptions,
    });
    if (result.status !== "success") throw new Error(result.status);
    expect(new TextDecoder().decode(result.files.def)).toMatch(
      /^stcommon\s*=\s*common1\.cns$/m,
    );
    expect(result.character.stateCommonFile).toBe("common1.cns");
    expect(new TextDecoder().decode(result.files.def)).toMatch(
      /^st\s*=\s*bolt\.cns$/m,
    );
  });
});
