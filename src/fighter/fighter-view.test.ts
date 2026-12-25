import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ownWav } from "../../tests/support/own-sound.ts";
import {
  type DocumentChange,
  applyDocumentChange,
  getCharacterDocument,
  resetCharacterDocumentForTests,
  setCharacterDocument,
} from "../document/character-document.ts";
import { getAppHistory } from "../history/app-history.ts";
import type { ImageDecodeResult } from "../sprites/image-decode.ts";
import type { CharacterData } from "../wasm/types.ts";
import type { Picture } from "./boxes-from-pixels.ts";
import { type FighterView, createFighterView } from "./fighter-view.ts";
import { plainFrame } from "./places.ts";
import { PUNCHING, STANDING, drawn } from "./test-pictures.ts";

const EMPTY: CharacterData = {
  name: "Bolt",
  author: "",
  spriteFile: "bolt.sff",
  animationFile: "bolt.air",
  soundFile: "",
  model: "",
  commandFile: "bolt.cmd",
  constantsFile: "bolt.cns",
  stateFiles: [],
  palettes: [],
  animations: [],
  sprites: [],
  stateDefs: [],
};

let root: HTMLElement;
let view: FighterView;
let changes: DocumentChange[];
const openState = vi.fn();
const openAnimation = vi.fn();
const player = { play: vi.fn(), stop: vi.fn() };
const snd = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "public",
  "wasm",
  "snd",
);
const byName = new Map<string, Picture>();

function mount(character: Partial<CharacterData> = {}): void {
  const none = new Uint8Array(0);
  setCharacterDocument({
    character: { ...EMPTY, ...structuredClone(character) },
    files: { def: none, air: none, sff: none, cns: none },
  });
  view = createFighterView(root, {
    getDocument: getCharacterDocument,
    onChange: (change, label) => {
      changes.push(change);
      applyDocumentChange(change, { section: "fighter", label });
      view.update();
    },
    announce: vi.fn(),
    openAnimation,
    openState,
    drawPixels: vi.fn(),
    createPlayer: () => player,
    sndBridgeOptions: {
      fetchWasmExecSource: async () =>
        readFileSync(path.join(snd, "wasm_exec.js"), "utf-8"),
      fetchWasmBytes: async () =>
        new Uint8Array(readFileSync(path.join(snd, "snd.wasm"))),
    },
    resolvePixels: async (_sheet, refs) =>
      refs.map(() => ({ ok: true as const, ...STANDING })),
    decodeImage: async (file): Promise<ImageDecodeResult> => {
      const image = byName.get(file.name);
      if (image === undefined) return { ok: false, error: "not an image" };
      // Each file has pixels of its own.
      return { ok: true, image: { ...image, pixels: image.pixels.slice() } };
    },
  });
  view.update();
}

beforeEach(() => {
  resetCharacterDocumentForTests();
  root = document.createElement("div");
  document.body.replaceChildren(root);
  changes = [];
  openState.mockReset();
  openAnimation.mockReset();
  player.play.mockReset();
  byName.clear();
});

function need(selector: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (found === null) throw new Error(`no ${selector}`);
  return found;
}

function send(element: HTMLElement, name: string, detail: object): void {
  element.dispatchEvent(new CustomEvent(name, { detail }));
}

async function choose(
  pictures: [string, Picture][],
  where = '[data-field="fighter-files"]',
): Promise<void> {
  for (const [name, picture] of pictures) byName.set(name, picture);
  const files = pictures.map(([name]) => new File([], name));
  send(need(where), "wuik-files-selected", { files, rejected: [] });
  await vi.waitFor(() =>
    expect(need(".fighter-panel__status").textContent).not.toBe(
      "Reading pictures…",
    ),
  );
}

function place(index: number, use: string): void {
  send(need(`[data-focus="waiting:${index}"]`), "wuik-change", { value: use });
}

function images(number: number): string[] {
  const animation = getCharacterDocument()?.character.animations.find(
    (a) => a.number === number,
  );
  return (animation?.frames ?? []).map((f) => `${f.group},${f.image}`);
}

describe("the pictures", () => {
  it("come in at once, in their order, to be placed by what the maker says", async () => {
    mount();
    await choose([
      ["IMG_1.png", STANDING],
      ["IMG_2.png", PUNCHING],
    ]);
    const names = [...root.querySelectorAll(".fighter-picture__name")].map(
      (name) => name.textContent,
    );
    expect(names).toEqual(["IMG_1.png", "IMG_2.png"]);
    place(0, "stand");
    place(0, "walk");
    expect(images(0)).toEqual(["0,0"]);
    expect(images(20)).toEqual(["20,0"]);
    expect(changes).toHaveLength(3);
  });

  it("keep the focus on the next one to place", async () => {
    mount();
    await choose([
      ["IMG_1.png", STANDING],
      ["IMG_2.png", STANDING],
      ["IMG_3.png", STANDING],
    ]);
    place(0, "stand");
    const focused = document.activeElement as HTMLElement;
    expect(focused.dataset.focus).toBe("waiting:0");
    expect(focused.getAttribute("aria-label")).toContain("IMG_2.png");
  });

  it("wait for Enter when the arrows go through the list, and for the focus to leave", async () => {
    mount();
    await choose([
      ["IMG_1.png", STANDING],
      ["IMG_2.png", PUNCHING],
    ]);
    const pass = (value: string) => {
      const select = need('[data-focus="waiting:0"]');
      select.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));
      send(select, "wuik-change", { value });
      return select;
    };
    pass("stand");
    const select = pass("walk");
    expect(images(20)).toEqual([]);
    select.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", cancelable: true }),
    );
    expect(images(20)).toEqual(["20,0"]);
    pass("hit").dispatchEvent(new Event("focusout"));
    expect(images(5000)).toEqual(["5000,0"]);
  });

  it("are placed by the names of their files when those say it, and it is said", async () => {
    mount();
    await choose([
      ["stand1.png", STANDING],
      ["walk1.png", PUNCHING],
    ]);
    expect(images(20)).toEqual(["20,0"]);
    expect(root.querySelector('[data-focus="waiting:0"]')).toBeNull();
    expect(need(".fighter-panel__status").textContent).toContain(
      "2 were placed from the names of their files",
    );
  });

  it("go where they are added, whatever their name", async () => {
    mount();
    await choose(
      [["walk1.png", STANDING]],
      '[data-place="stand"] [data-action="fighter-add-pictures"]',
    );
    expect(images(0)).toEqual(["0,0"]);
  });

  it("can be dragged on a place, from another one too", async () => {
    mount();
    await choose([
      ["stand1.png", STANDING],
      ["walk1.png", PUNCHING],
    ]);
    need('[data-picture="20,0"]').dispatchEvent(new Event("dragstart"));
    need('[data-place="hit"]').dispatchEvent(new Event("drop"));
    expect(images(5000)).toEqual(["5000,0"]);
    expect(images(20)).toEqual(["0,0"]);
  });

  it("say what stands in for a place that has none", async () => {
    mount();
    await choose([["stand1.png", STANDING]]);
    expect(need('[data-place="fall"]').textContent).toContain(
      "Made from Standing 1: give it its own picture.",
    );
  });

  it("are refused by name when they cannot be read, the others come in", async () => {
    mount();
    byName.set("ok.png", STANDING);
    send(need('[data-field="fighter-files"]'), "wuik-files-selected", {
      files: [new File([], "broken.png"), new File([], "ok.png")],
    });
    await vi.waitFor(() =>
      expect(
        root.querySelectorAll(".fighter-waiting .fighter-picture"),
      ).toHaveLength(1),
    );
    expect(need(".inline-error").hidden).toBe(false);
  });

  it("warn about a background the game would draw", async () => {
    const opaque = drawn(["##", "##"]);
    mount();
    await choose([["IMG_1.png", opaque]]);
    expect(need(".fighter-panel__status").textContent).toContain(
      "no transparent part",
    );
  });

  it("have numbers a maker who knows them can change", async () => {
    mount();
    await choose([["stand1.png", STANDING]]);
    expect(need(".fighter-picture__numbers").textContent).toBe("0, 0");
    send(need('[data-field="fighter-edit-numbers"]'), "wuik-change", {
      checked: true,
    });
    const pair = need('[data-field="fighter-numbers"]');
    send(pair, "wuik-change", { first: "-1", second: "0" });
    expect(pair.getAttribute("error")).toContain("whole numbers");
    send(pair, "wuik-change", { first: "7", second: "3" });
    expect(images(0)).toEqual(["7,3"]);
  });

  it("can be shown earlier in their place", async () => {
    mount();
    await choose([
      ["stand1.png", STANDING],
      ["stand2.png", PUNCHING],
    ]);
    need('[data-action="fighter-earlier"]').click();
    expect(images(0)).toEqual(["0,1", "0,0"]);
  });
});

describe("a character that was opened", () => {
  const opened: Partial<CharacterData> = {
    animations: [
      {
        number: 0,
        loopStart: 0,
        frames: [plainFrame({ group: 0, image: 0 }, 33)],
      },
    ],
    sprites: [
      {
        index: 0,
        sprites: [
          {
            group: 0,
            image: 0,
            width: 12,
            height: 10,
            axisX: 6,
            axisY: 10,
            palette: 0,
          },
        ],
      },
    ],
  };

  it("says what was changed by hand, and offers the missing animations", () => {
    mount(opened);
    expect(need('[data-place="stand"]').textContent).toContain(
      "Changed by hand, left as they are: 0.",
    );
    need('[data-action="fighter-make-missing"]').click();
    expect(images(5110)).toEqual(["0,0"]);
    expect(getCharacterDocument()?.character.animations[0].frames[0].time).toBe(
      33,
    );
    expect(
      root.querySelector('[data-action="fighter-make-missing"]'),
    ).toBeNull();
  });
});

describe("an attack", () => {
  async function withPictures(): Promise<void> {
    mount();
    await choose([
      ["stand1.png", STANDING],
      ["punch1.png", STANDING],
      ["punch2.png", PUNCHING],
    ]);
  }

  it("asks for its pictures first", () => {
    mount();
    expect(need('[data-panel="attacks"]').textContent).toContain(
      "add its pictures in part 1",
    );
  });

  it("is made whole in one click and one undo step, its blow proposed", async () => {
    await withPictures();
    expect(
      need('[data-field="fighter-attack-blow"]').getAttribute("value"),
    ).toBe("9901,1");
    const steps = changes.length;
    need('[data-action="fighter-make-attack"]').click();
    expect(changes).toHaveLength(steps + 1);
    const doc = getCharacterDocument();
    expect(images(200)).toEqual(["200,0", "200,1", "200,0"]);
    expect(doc?.character.stateDefs[0].number).toBe(200);
    expect(doc?.commandFile.commands[0]).toMatchObject({
      name: "punch",
      input: "x",
    });
    getAppHistory().undo();
    expect(getCharacterDocument()?.character.stateDefs).toEqual([]);
  });

  it("takes the name, keys, strength and number that were chosen", async () => {
    await withPictures();
    send(need('[data-field="fighter-attack-name"]'), "wuik-input", {
      value: "Bolt fist",
    });
    send(need('[data-field="fighter-attack-button"]'), "wuik-change", {
      value: "a",
    });
    send(need('[data-field="fighter-attack-motion"]'), "wuik-change", {
      value: "quarterForward",
    });
    send(need('[data-field="fighter-attack-strength"]'), "wuik-change", {
      value: "heavy",
    });
    send(need('[data-field="fighter-attack-number"]'), "wuik-change", {
      value: "3000",
    });
    need('[data-action="fighter-make-attack"]').click();
    const doc = getCharacterDocument();
    expect(doc?.commandFile.commands[0]).toMatchObject({
      name: "bolt-fist",
      input: "~D, DF, F, a",
    });
    expect(doc?.character.stateDefs[0]).toMatchObject({ number: 3000 });
    expect(doc?.character.stateDefs[0].controllers[0].parameters.damage).toBe(
      "85",
    );
  });

  it("is refused with no picture ticked, or with a number that is taken", async () => {
    await withPictures();
    send(need('[data-field="fighter-attack-number"]'), "wuik-change", {
      value: "20",
    });
    const steps = changes.length;
    need('[data-action="fighter-make-attack"]').click();
    expect(need('[data-panel="attacks"]').textContent).toContain(
      "Number 20 is already",
    );
    for (const key of ["9901,0", "9901,1"]) {
      send(
        need(`wuik-checkbox[data-part="fighter"][data-picture="${key}"]`),
        "wuik-change",
        {
          checked: false,
        },
      );
    }
    need('[data-action="fighter-make-attack"]').click();
    expect(need('[data-panel="attacks"]').textContent).toContain(
      "Tick at least",
    );
    expect(changes).toHaveLength(steps);
  });

  it("opens its state for one who wants to go further", async () => {
    await withPictures();
    need('[data-action="fighter-make-attack"]').click();
    expect(document.activeElement).toBe(need('[data-focus="open-state:200"]'));
    need('[data-action="fighter-open-state"]').click();
    expect(openState).toHaveBeenCalledWith(200);
  });
});

describe("the kinds of attacks", () => {
  /** Makes the attack the waiting pictures are for, as it is proposed. */
  function makeProposed(): void {
    need('[data-action="fighter-make-attack"]').click();
  }

  function statusOfAttacks(): string {
    return (
      need('[data-panel="attacks"] .fighter-panel__status').textContent ?? ""
    );
  }

  function field(name: string): string | null {
    return need(`[data-field="fighter-attack-${name}"]`).getAttribute("value");
  }

  it("follow what the pictures were said to be, with the usual way to block them", async () => {
    mount();
    await choose([
      ["stand1.png", STANDING],
      ["crouch_kick.png", PUNCHING],
      ["jump_kick.png", PUNCHING],
    ]);
    expect([field("kind"), field("block")]).toEqual(["crouching", "crouching"]);
    makeProposed();
    expect(statusOfAttacks()).toContain("while crouching");
    expect([field("kind"), field("block")]).toEqual(["air", "standing"]);
    makeProposed();
    const states = getCharacterDocument()?.character.stateDefs ?? [];
    expect(states.map((s) => [s.number, s.type])).toEqual([
      [400, "C"],
      [600, "A"],
    ]);
  });

  it("make a throw of four states in one step, on a button no blow has", async () => {
    mount();
    await choose([
      ["stand1.png", STANDING],
      ["punch1.png", PUNCHING],
      ["throw1.png", PUNCHING],
      ["throw2.png", STANDING],
    ]);
    makeProposed();
    expect(field("kind")).toBe("throw");
    expect(field("button")).toBe("y");
    expect(
      root.querySelector('[data-field="fighter-attack-block"]'),
    ).toBeNull();
    // The one that grabs is not the last, whatever reaches the furthest.
    expect(field("blow")).toBe("9906,0");
    const steps = changes.length;
    makeProposed();
    expect(changes).toHaveLength(steps + 1);
    const states = getCharacterDocument()?.character.stateDefs ?? [];
    expect(states.map((s) => s.number)).toEqual([200, 800, 801, 802, 803]);
    expect(images(801)).toEqual(["800,0", "800,1"]);
    expect(statusOfAttacks()).toContain("near an opponent");
    // One attack in the list, its toss named after it.
    const rows = [...root.querySelectorAll(".fighter-attacks__row")];
    expect(rows.map((row) => (row as HTMLElement).dataset.attack)).toEqual([
      "200",
      "800",
    ]);
    expect(need('.fighter-boxes [data-picture="800,1"]').textContent).toContain(
      "throw, picture 2",
    );
  });

  it("say what a throw's keys play further away", async () => {
    mount();
    await choose([
      ["stand1.png", STANDING],
      ["punch1.png", PUNCHING],
      ["throw1.png", PUNCHING],
    ]);
    makeProposed();
    send(need('[data-field="fighter-attack-button"]'), "wuik-change", {
      value: "x",
    });
    makeProposed();
    expect(statusOfAttacks()).toContain("the same keys play punch");
  });

  it("make a projectile of the fighter's picture and of what flies", async () => {
    mount();
    await choose([
      ["stand1.png", STANDING],
      ["cast.png", PUNCHING],
    ]);
    expect(field("motion")).toBe("quarterForward");
    makeProposed();
    expect(statusOfAttacks()).toContain("Tick the picture that flies");
    await choose([["ball.png", STANDING]]);
    makeProposed();
    expect(images(1000)).toEqual(["1000,0", "1000,0", "1000,0"]);
    expect(images(1001)).toEqual(["1000,1"]);
    // What flies has its box shown and moved like any other.
    expect(
      need('.fighter-boxes [data-picture="1000,1"]').textContent,
    ).toContain("hits");
    expect(
      need('.fighter-boxes [data-picture="1000,1"]').textContent,
    ).toContain("projectile, picture 2");
  });

  it("refuse keys that already play an attack from the same place", async () => {
    mount();
    await choose([
      ["stand1.png", STANDING],
      ["punch1.png", PUNCHING],
      ["kick1.png", PUNCHING],
    ]);
    makeProposed();
    send(need('[data-field="fighter-attack-button"]'), "wuik-change", {
      value: "x",
    });
    const steps = changes.length;
    makeProposed();
    expect(statusOfAttacks()).toContain("x already plays punch");
    expect(changes).toHaveLength(steps);
  });
});

describe("the attack chosen in the list", () => {
  async function punchAndLowKick(): Promise<void> {
    mount();
    await choose([
      ["stand1.png", STANDING],
      ["punch1.png", PUNCHING],
      ["crouch_kick.png", PUNCHING],
    ]);
    need('[data-action="fighter-make-attack"]').click();
    need('[data-action="fighter-make-attack"]').click();
  }

  function stateOf(number: number) {
    const states = getCharacterDocument()?.character.stateDefs ?? [];
    const found = states.find((state) => state.number === number);
    if (found === undefined) throw new Error(`no state ${number}`);
    return found;
  }

  it("is the last one made, until another is", async () => {
    await punchAndLowKick();
    expect(need(".fighter-attacks__name").textContent).toBe("crouching-attack");
    need('[data-attack="200"]').click();
    expect(need(".fighter-attacks__name").textContent).toBe("punch");
    expect(document.activeElement).toBe(need('[data-focus="attack-row:200"]'));
  });

  it("goes on with another when it hits, chosen by its name, in one undo step", async () => {
    await punchAndLowKick();
    need('[data-attack="200"]').click();
    const lines = () =>
      (getCharacterDocument()?.commandFile.states[0].controllers ?? []).map(
        (c) => c.triggers[0],
      );
    const steps = changes.length;
    send(need('[data-field="fighter-chain-add"]'), "wuik-change", {
      value: "400",
    });
    expect(changes).toHaveLength(steps + 1);
    expect(lines()).toContain(
      'command = "crouching-attack" && stateno = 200 && movehit',
    );
    expect(need('[data-chain="400"]').textContent).toContain(
      "crouching-attack",
    );
    send(need('[data-field="fighter-chain-on"]'), "wuik-change", {
      value: "contact",
    });
    expect(lines()).toContain(
      'command = "crouching-attack" && stateno = 200 && movecontact',
    );
    need('[data-action="fighter-remove-chain"]').click();
    expect(lines()).toHaveLength(2);
    getAppHistory().undo();
    expect(lines()).toHaveLength(3);
  });

  async function giveSound(role: string, name: string): Promise<void> {
    const file = new File([ownWav([1, 2, 3]).buffer as ArrayBuffer], name);
    send(need(`[data-focus="sound:${role}"]`), "wuik-files-selected", {
      files: [file],
    });
    // The first one starts the sound library.
    await vi.waitFor(
      () => expect(need('[data-panel="attacks"]').textContent).toContain(name),
      { timeout: 20_000 },
    );
  }

  it("is given its sounds; the first makes the character's sound file", async () => {
    await punchAndLowKick();
    need('[data-attack="200"]').click();
    const steps = changes.length;
    await giveSound("swing", "whoosh.wav");
    await giveSound("hit", "thud.wav");
    expect(changes).toHaveLength(steps + 2);
    const doc = getCharacterDocument();
    expect(doc?.character.soundFile).toBe("character.snd");
    expect(doc?.files.snd).toBeDefined();
    expect(doc?.soundEdits.map((e) => [e.kind, e.group, e.sample])).toEqual([
      ["add", 200, 0],
      ["add", 200, 1],
    ]);
    expect(stateOf(200).controllers[0]).toMatchObject({
      type: "PlaySnd",
      parameters: { value: "200, 0" },
    });
    expect(stateOf(200).controllers[1].parameters.hitsound).toBe("S200, 1");

    need('[data-sound="hit"] [data-action="fighter-listen"]').click();
    expect(player.play).toHaveBeenCalledWith(
      expect.objectContaining({ group: 200, sample: 1, pcm: [1, 2, 3] }),
      expect.any(Function),
    );
    expect(need('[data-sound="hit"]').textContent).toContain("Stop");

    getAppHistory().undo();
    getAppHistory().undo();
    expect(getCharacterDocument()?.files.snd).toBeUndefined();
    expect(getCharacterDocument()?.character.soundFile).toBe("");
  });

  it("says why a sound is refused, and changes nothing", async () => {
    await punchAndLowKick();
    const steps = changes.length;
    send(need('[data-focus="sound:swing"]'), "wuik-files-selected", {
      files: [new File(["not a sound"], "song.mp3")],
    });
    await vi.waitFor(
      () =>
        expect(need('[data-panel="attacks"] .inline-error').hidden).toBe(false),
      { timeout: 20_000 },
    );
    expect(changes).toHaveLength(steps);
  });
});

describe("pictures that are not ready to be drawn", () => {
  const boxed = (rows: string[]): Picture => {
    const picture = drawn(rows);
    for (let i = 0; i < picture.pixels.length; i += 4) {
      if (picture.pixels[i + 3] === 0) picture.pixels.set([9, 9, 9, 255], i);
    }
    return picture;
  };

  it("lose their plain background in one click and one undo step, seen before", async () => {
    mount();
    await choose([
      ["IMG_1.png", boxed(["......", "..##..", "..##.."])],
      ["IMG_2.png", STANDING],
    ]);
    expect(need(".fighter-background").textContent).toContain(
      "1 picture has a plain background",
    );
    expect(root.querySelectorAll(".fighter-thumb--cut")).toHaveLength(1);
    const steps = changes.length;
    need('[data-action="fighter-cut-background"]').click();
    expect(changes).toHaveLength(steps + 1);
    const [edit] = getCharacterDocument()?.spriteEdits ?? [];
    if (edit?.kind !== "add") throw new Error("no picture");
    expect(edit.pixels[3]).toBe(0);
    expect(need(".fighter-background").childElementCount).toBe(0);
    // It is still called by its file.
    expect(need(".fighter-picture__name").textContent).toBe("IMG_1.png");
    getAppHistory().undo();
    view.update();
    expect(need(".fighter-background").childElementCount).toBeGreaterThan(0);
  });

  it("are cut as far as the tolerance chosen", async () => {
    const shaded = boxed(["......", "..##..", "..##.."]);
    shaded.pixels.set([69, 9, 9, 255], 0);
    mount();
    await choose([["IMG_1.png", shaded]]);
    send(need('[data-field="fighter-tolerance"]'), "wuik-change", {
      value: 100,
    });
    need('[data-action="fighter-cut-background"]').click();
    const [edit] = getCharacterDocument()?.spriteEdits ?? [];
    if (edit?.kind !== "add") throw new Error("no picture");
    expect(edit.pixels[3]).toBe(0);
  });

  it("are cut in closed gaps too when asked", async () => {
    mount();
    await choose([
      ["IMG_1.png", boxed(["......", ".###..", ".#.#..", ".###.."])],
    ]);
    send(need('[data-field="fighter-holes"]'), "wuik-change", {
      checked: true,
    });
    need('[data-action="fighter-cut-background"]').click();
    const [edit] = getCharacterDocument()?.spriteEdits ?? [];
    if (edit?.kind !== "add") throw new Error("no picture");
    expect(edit.pixels[(2 * 6 + 2) * 4 + 3]).toBe(0);
  });

  it("are all turned at once when they look left, in one undo step", async () => {
    mount();
    await choose([
      ["stand1.png", STANDING],
      ["punch1.png", PUNCHING],
    ]);
    const steps = changes.length;
    need('[data-action="fighter-turn-pictures"]').click();
    expect(changes).toHaveLength(steps + 1);
    const edits = getCharacterDocument()?.spriteEdits ?? [];
    expect(edits.map((e) => (e.kind === "add" ? e.axisX : null))).toEqual([
      6, 6,
    ]);
    expect(need('[data-panel="pictures"]').textContent).toContain(
      "2 pictures look the other way",
    );
    expect(need(".fighter-waiting").textContent).toContain("punch1.png");
  });
});

describe("the boxes", () => {
  it("are proposed, then given to every frame in one click", async () => {
    mount();
    await choose([["stand1.png", STANDING]]);
    expect(need('[data-box="clsn2:0"]').className).toContain("proposed");
    need('[data-action="fighter-accept-boxes"]').click();
    await vi.waitFor(() =>
      expect(
        root.querySelector('[data-action="fighter-accept-boxes"]'),
      ).toBeNull(),
    );
    const animations = getCharacterDocument()?.character.animations ?? [];
    expect(animations.length).toBeGreaterThan(40);
    for (const animation of animations) {
      for (const frame of animation.frames) {
        expect(frame.clsn2).toEqual([
          { left: -2, top: -10, right: 1, bottom: 0 },
        ]);
      }
    }
  });

  it("move by drag and by arrows, everywhere their picture is shown", async () => {
    mount();
    await choose([["stand1.png", STANDING]]);
    const steps = changes.length;
    need('[data-box="clsn2:0"]').dispatchEvent(
      new MouseEvent("pointerdown", { clientX: 0, clientY: 0 }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 5, clientY: 1 }),
    );
    window.dispatchEvent(new MouseEvent("pointerup"));
    expect(changes).toHaveLength(steps + 1);
    const boxOf = (number: number) =>
      getCharacterDocument()?.character.animations.find(
        (a) => a.number === number,
      )?.frames[0].clsn2[0];
    expect(boxOf(0)).toEqual({ left: 3, top: -9, right: 6, bottom: 1 });
    expect(boxOf(5110)).toEqual(boxOf(0));
    need('[data-box="clsn2:0"]').dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft" }),
    );
    expect(boxOf(0)?.left).toBe(2);
  });

  it("take exact numbers, and leave an empty one alone", async () => {
    mount();
    await choose([["stand1.png", STANDING]]);
    const steps = changes.length;
    const size = need('[data-field="fighter-box-size"]');
    send(size, "wuik-change", { first: "", second: "5" });
    expect(changes).toHaveLength(steps);
    send(size, "wuik-change", { first: "9", second: "5" });
    expect(
      getCharacterDocument()?.character.animations[0].frames[0].clsn2[0],
    ).toEqual({ left: -2, top: -10, right: 7, bottom: -5 });
  });
});

describe("the portraits", () => {
  it("are cut out of the standing picture in one click, one undo step", async () => {
    mount();
    await choose([["stand1.png", STANDING]]);
    const steps = changes.length;
    need('[data-action="fighter-give-portraits"]').click();
    expect(changes).toHaveLength(steps + 1);
    const portraits = (getCharacterDocument()?.spriteEdits ?? []).filter(
      (edit) => edit.group === 9000,
    );
    expect(portraits).toMatchObject([
      { image: 0, width: 25, height: 25, axisX: 0, axisY: 0 },
      { image: 1, width: 120, height: 140, axisX: 0, axisY: 0 },
    ]);
  });

  it("can come from a file, one of the two at a time", async () => {
    mount();
    byName.set("face.png", PUNCHING);
    send(need('[data-action="fighter-portrait-file"]'), "wuik-files-selected", {
      files: [new File([], "face.png")],
    });
    await vi.waitFor(() =>
      expect(
        root.querySelector('[data-action="fighter-give-portrait"]'),
      ).not.toBeNull(),
    );
    need(
      '[data-portrait="large"] [data-action="fighter-give-portrait"]',
    ).click();
    expect(
      getCharacterDocument()?.spriteEdits.map((e) => [e.group, e.image]),
    ).toEqual([[9000, 1]]);
  });

  it("keep their proportions when a frame is resized", async () => {
    mount();
    await choose([["stand1.png", STANDING]]);
    const corner = need('[data-box="small"] .animation-editor__box-handle--se');
    corner.dispatchEvent(
      new MouseEvent("pointerdown", { clientX: 0, clientY: 0 }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 6, clientY: 0 }),
    );
    window.dispatchEvent(new MouseEvent("pointerup"));
    const { width, height } = need('[data-box="small"]').style;
    expect(width).toBe(height);
    expect(Number.parseInt(width, 10)).toBe(14);
  });
});
