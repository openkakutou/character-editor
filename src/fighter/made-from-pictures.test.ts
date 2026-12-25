// A fighter made with the actions of the section, saved by the app and opened
// again, through the real library: what the file holds is what was made.
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  type CharacterDocument,
  type DocumentChange,
  applyDocumentChange,
  getCharacterDocument,
  resetCharacterDocumentForTests,
  seedCommandFile,
  setCharacterDocument,
} from "../document/character-document.ts";
import { getAppHistory } from "../history/app-history.ts";
import { exportCharacterFiles } from "../save/character-export.ts";
import {
  type WasmBridgeOptions,
  loadCharacter,
  loadCmd,
  resetWasmBridgeForTests,
} from "../wasm/bridge.ts";
import { createCharacterFromWizard } from "../wizard/new-character-wizard.ts";
import { knownAttacks } from "./attack.ts";
import { proposeBodyBox, proposeHitBox } from "./boxes-from-pixels.ts";
import {
  acceptBodyBoxes,
  addPictures,
  makeAttack,
  movePicture,
  rosterOf,
  setPortraits,
  waitingPictures,
} from "./fighter-actions.ts";
import { cutPortrait, proposeCrop } from "./portrait.ts";
import { missingAnimations } from "./roster.ts";
import { PUNCHING, STANDING, drawn } from "./test-pictures.ts";

const wasm = path.resolve(import.meta.dirname, "..", "..", "public", "wasm");
const bridgeOptions: WasmBridgeOptions = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(wasm, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(wasm, "character.wasm"))),
};
const META = { section: "fighter" as const, label: "test" };

function doc(): CharacterDocument {
  const current = getCharacterDocument();
  if (current === null) throw new Error("no character");
  return current;
}

function apply(change: DocumentChange): void {
  applyDocumentChange(change, META);
}

beforeEach(async () => {
  resetWasmBridgeForTests();
  resetCharacterDocumentForTests();
  const created = await createCharacterFromWizard(
    "Bolt",
    "blank",
    bridgeOptions,
  );
  if (created.status !== "success") throw new Error("not created");
  setCharacterDocument(created);
  const commands = await loadCmd(
    created.files.cmd ?? new Uint8Array(),
    bridgeOptions,
  );
  if (!commands.ok) throw new Error(commands.error);
  seedCommandFile(commands.commandFile);
});

function makePunch(): void {
  const pictures = waitingPictures(doc());
  const hit = proposeHitBox(PUNCHING, STANDING);
  if (hit === null) throw new Error("no hit box");
  const { change } = makeAttack(doc(), {
    name: "Punch",
    number: 200,
    pictures,
    blow: 0,
    hitBox: hit.box,
    bodyBox: () => [hit.box],
    motion: "none",
    button: "x",
    strength: "light",
  });
  apply(change);
}

describe("a fighter made from its pictures", () => {
  it("is saved whole and read again as it was made", async () => {
    apply(
      addPictures(doc(), [
        { image: STANDING, use: "stand" },
        { image: PUNCHING, use: "punch" },
      ]),
    );
    const body = proposeBodyBox(STANDING);
    if (body === null) throw new Error("no body box");
    makePunch();
    apply(acceptBodyBoxes(doc(), () => [body]));
    // A photograph: more colours than a palette holds.
    const photograph = drawn(new Array(140).fill("#".repeat(120)));
    photograph.pixels.forEach((_, index) => {
      if (index % 4 !== 3) photograph.pixels[index] = (index * 7919) % 256;
    });
    apply(
      setPortraits(doc(), [
        {
          id: "small",
          ...cutPortrait("small", STANDING, proposeCrop("small", STANDING)),
        },
        {
          id: "large",
          pixels: photograph.pixels,
          width: 120,
          height: 140,
        },
      ]),
    );

    const saved = await exportCharacterFiles(doc(), { bridgeOptions });
    if (!saved.ok) throw new Error(saved.reason.message);
    const file = (kind: string): Uint8Array => {
      const found = saved.files.find((f) => f.kind === kind);
      if (found === undefined) throw new Error(`no ${kind}`);
      return found.bytes;
    };
    const again = await loadCharacter(
      file("def"),
      file("air"),
      file("sff"),
      file("cns"),
      bridgeOptions,
    );
    if (!again.ok) throw new Error(again.error);
    const commands = await loadCmd(file("cmd"), bridgeOptions);
    if (!commands.ok) throw new Error(commands.error);

    const { character } = again;
    const reopened = {
      character,
      spriteEdits: [],
      commandFile: commands.commandFile,
    };
    const roster = rosterOf(reopened);
    expect(missingAnimations(roster)).toEqual([]);
    expect(roster.get("stand")?.own).toEqual([{ group: 0, image: 0 }]);
    expect(roster.get("walk")?.from).toBe("stand");
    expect(
      character.animations.every((a) => a.frames.every((f) => f.clsn2[0])),
    ).toBe(true);
    expect(character.sprites.map((g) => [g.index, g.sprites.length])).toEqual([
      [0, 1],
      [200, 1],
      [9000, 2],
    ]);
    const [attack] = knownAttacks(character.stateDefs, commands.commandFile);
    expect(attack.commands.map((c) => [c.name, c.input])).toEqual([
      ["punch", "x"],
    ]);
    expect(attack.state).toMatchObject({ number: 200, anim: 200, ctrl: false });

    // Nothing is named that is not written.
    const names = saved.files.map((f) => f.fileName);
    const named = [
      ...new TextDecoder().decode(file("def")).matchAll(/=\s*(\S+\.\w+)\s*$/gm),
    ].map((match) => match[1]);
    expect(named.length).toBeGreaterThan(0);
    const lacking = named.filter((name) => !names.includes(name));
    // The common states come with the game.
    expect(lacking).toEqual(["common1.cns"]);
  });

  it("takes one undo step an action, an attack too", () => {
    apply(addPictures(doc(), [{ image: STANDING, use: "stand" }]));
    apply(addPictures(doc(), [{ image: PUNCHING, use: "punch" }]));
    const { character, spriteEdits, commandFile } = doc();
    makePunch();
    const after = structuredClone(doc().commandFile);
    expect(doc().character.stateDefs).toHaveLength(1);
    getAppHistory().undo();
    expect(doc().character).toEqual(character);
    expect(doc().spriteEdits).toBe(spriteEdits);
    expect(doc().commandFile).toBe(commandFile);
    getAppHistory().redo();
    expect(doc().commandFile).toEqual(after);
    expect(doc().character.stateDefs).toHaveLength(1);
  });

  it("numbers a picture by its place, and gives it back when it leaves", () => {
    apply(
      addPictures(doc(), [
        { image: STANDING, use: "stand" },
        { image: PUNCHING, use: null },
      ]),
    );
    const [waiting] = waitingPictures(doc());
    expect(waiting).toEqual({ group: 9900, image: 0 });
    const placed = movePicture(doc(), { ref: waiting, to: "walk" });
    apply(placed.change);
    expect(placed.ref).toEqual({ group: 20, image: 0 });
    expect(rosterOf(doc()).get("walk")?.own).toEqual([placed.ref]);
    expect(waitingPictures(doc())).toEqual([]);

    const back = movePicture(doc(), {
      ref: placed.ref,
      from: "walk",
      to: null,
    });
    apply(back.change);
    expect(waitingPictures(doc())).toEqual([waiting]);
    expect(rosterOf(doc()).get("walk")?.from).toBe("stand");
  });
});
