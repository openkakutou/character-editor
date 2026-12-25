import { beforeEach, describe, expect, it } from "vitest";
import { emptyCommandFile } from "../commands/command-logic.ts";
import { getAppHistory, isDirty } from "../history/app-history.ts";
import type { SoundEdit } from "../sounds/sound-edits.ts";
import type { SpriteEdit } from "../sprites/sprite-edits.ts";
import type { CharacterData, CommandFile, StateDef } from "../wasm/types.ts";
import {
  addSoundEdit,
  addSpriteEdit,
  applyDocumentChange,
  getCharacterDocument,
  replaceUnreadableFile,
  resetCharacterDocumentForTests,
  seedCommandFile,
  setCharacterDocument,
  setCommandFile,
  updateCharacterFields,
} from "./character-document.ts";

function minimalCharacter(): CharacterData {
  return {
    name: "Test",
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
  };
}

function bytes(text: string): Uint8Array {
  return new Uint8Array(new TextEncoder().encode(text));
}

beforeEach(() => {
  resetCharacterDocumentForTests();
});

describe("getCharacterDocument", () => {
  it("is null before any character has been loaded", () => {
    expect(getCharacterDocument()).toBeNull();
  });
});

describe("setCharacterDocument / getCharacterDocument", () => {
  it("returns the exact document just set, character and raw files alike", () => {
    const character = minimalCharacter();
    const files = {
      def: bytes("def"),
      air: bytes("air"),
      sff: bytes("sff"),
      cns: bytes("cns"),
    };

    setCharacterDocument({ character, files });

    expect(getCharacterDocument()).toEqual({
      character,
      files,
      spriteEdits: [],
      soundEdits: [],
      commandFile: emptyCommandFile(),
      unreadable: [],
    });
  });

  it("carries optional .cmd/.zss bytes through when they were supplied", () => {
    const character = minimalCharacter();
    const files = {
      def: bytes("def"),
      air: bytes("air"),
      sff: bytes("sff"),
      cns: bytes("cns"),
      cmd: bytes("cmd"),
      zss: bytes("zss"),
    };

    setCharacterDocument({ character, files });

    expect(getCharacterDocument()?.files.cmd).toEqual(bytes("cmd"));
    expect(getCharacterDocument()?.files.zss).toEqual(bytes("zss"));
  });

  it("replaces a previously loaded document rather than merging into it, so a re-load starts from a clean state", () => {
    setCharacterDocument({
      character: { ...minimalCharacter(), name: "First" },
      files: {
        def: bytes("d"),
        air: bytes("a"),
        sff: bytes("s"),
        cns: bytes("c"),
      },
    });

    setCharacterDocument({
      character: { ...minimalCharacter(), name: "Second" },
      files: {
        def: bytes("d2"),
        air: bytes("a2"),
        sff: bytes("s2"),
        cns: bytes("c2"),
      },
    });

    expect(getCharacterDocument()?.character.name).toBe("Second");
  });

  it("clears the document when set back to null", () => {
    setCharacterDocument({
      character: minimalCharacter(),
      files: {
        def: bytes("d"),
        air: bytes("a"),
        sff: bytes("s"),
        cns: bytes("c"),
      },
    });

    setCharacterDocument(null);

    expect(getCharacterDocument()).toBeNull();
  });

  it("clears the shared undo/redo history and marks the document clean, discarding a prior document's edits", () => {
    setCharacterDocument({
      character: minimalCharacter(),
      files: {
        def: bytes("d"),
        air: bytes("a"),
        sff: bytes("s"),
        cns: bytes("c"),
      },
    });
    updateCharacterFields({ name: "Edited" });
    expect(getAppHistory().canUndo).toBe(true);

    setCharacterDocument({
      character: minimalCharacter(),
      files: {
        def: bytes("d2"),
        air: bytes("a2"),
        sff: bytes("s2"),
        cns: bytes("c2"),
      },
    });

    expect(getAppHistory().canUndo).toBe(false);
    expect(isDirty()).toBe(false);
  });
});

describe("updateCharacterFields", () => {
  it("merges a partial patch onto the currently loaded character, leaving other fields untouched", () => {
    setCharacterDocument({
      character: { ...minimalCharacter(), name: "Original", author: "Someone" },
      files: {
        def: bytes("d"),
        air: bytes("a"),
        sff: bytes("s"),
        cns: bytes("c"),
      },
    });

    updateCharacterFields({ name: "Renamed" });

    const doc = getCharacterDocument();
    expect(doc?.character.name).toBe("Renamed");
    expect(doc?.character.author).toBe("Someone");
  });

  it("leaves the raw file bytes untouched when updating character fields", () => {
    const files = {
      def: bytes("d"),
      air: bytes("a"),
      sff: bytes("s"),
      cns: bytes("c"),
    };
    setCharacterDocument({ character: minimalCharacter(), files });

    updateCharacterFields({ author: "New Author" });

    expect(getCharacterDocument()?.files).toEqual(files);
  });

  it("does nothing when no character is currently loaded, instead of throwing", () => {
    expect(() => updateCharacterFields({ name: "Nobody" })).not.toThrow();
    expect(getCharacterDocument()).toBeNull();
  });

  it("can replace an array field (e.g. stateFiles) wholesale via the patch", () => {
    setCharacterDocument({
      character: minimalCharacter(),
      files: {
        def: bytes("d"),
        air: bytes("a"),
        sff: bytes("s"),
        cns: bytes("c"),
      },
    });

    updateCharacterFields({ stateFiles: ["a.st", "b.st"] });

    expect(getCharacterDocument()?.character.stateFiles).toEqual([
      "a.st",
      "b.st",
    ]);
  });
});

describe("addSpriteEdit", () => {
  const files = {
    def: bytes("d"),
    air: bytes("a"),
    sff: bytes("s"),
    cns: bytes("c"),
  };

  it("starts empty for a freshly loaded document", () => {
    setCharacterDocument({ character: minimalCharacter(), files });

    expect(getCharacterDocument()?.spriteEdits).toEqual([]);
  });

  it("appends a pending sprite edit onto the document", () => {
    setCharacterDocument({ character: minimalCharacter(), files });
    const edit: SpriteEdit = {
      kind: "add",
      group: 0,
      image: 0,
      pixels: new Uint8Array(4),
      width: 1,
      height: 1,
    };

    addSpriteEdit(edit);

    expect(getCharacterDocument()?.spriteEdits).toEqual([edit]);
  });

  it("replaces an earlier pending edit for the same sprite rather than appending a duplicate", () => {
    setCharacterDocument({ character: minimalCharacter(), files });
    addSpriteEdit({
      kind: "add",
      group: 0,
      image: 0,
      pixels: new Uint8Array(4),
      width: 1,
      height: 1,
    });

    addSpriteEdit({ kind: "delete", group: 0, image: 0 });

    expect(getCharacterDocument()?.spriteEdits).toEqual([
      { kind: "delete", group: 0, image: 0 },
    ]);
  });

  it("does nothing when no character is currently loaded, instead of throwing", () => {
    expect(() =>
      addSpriteEdit({ kind: "delete", group: 0, image: 0 }),
    ).not.toThrow();
    expect(getCharacterDocument()).toBeNull();
  });

  it("resets to empty on a fresh load, discarding any prior document's pending edits", () => {
    setCharacterDocument({ character: minimalCharacter(), files });
    addSpriteEdit({ kind: "delete", group: 0, image: 0 });

    setCharacterDocument({ character: minimalCharacter(), files });

    expect(getCharacterDocument()?.spriteEdits).toEqual([]);
  });
});

describe("setCommandFile", () => {
  const files = {
    def: bytes("d"),
    air: bytes("a"),
    sff: bytes("s"),
    cns: bytes("c"),
  };

  it("starts at an empty CommandFile for a freshly loaded document", () => {
    setCharacterDocument({ character: minimalCharacter(), files });

    expect(getCharacterDocument()?.commandFile).toEqual(emptyCommandFile());
  });

  it("replaces the document's commandFile wholesale", () => {
    setCharacterDocument({ character: minimalCharacter(), files });
    const commandFile: CommandFile = {
      remap: {},
      defaults: { time: 15, bufferTime: 1 },
      commands: [{ name: "a", input: "a", time: 0, bufferTime: 0 }],
      states: [],
    };

    setCommandFile(commandFile);

    expect(getCharacterDocument()?.commandFile).toEqual(commandFile);
  });

  it("does nothing when no character is currently loaded, instead of throwing", () => {
    expect(() =>
      setCommandFile({
        remap: {},
        defaults: { time: 0, bufferTime: 0 },
        commands: [],
        states: [],
      }),
    ).not.toThrow();
    expect(getCharacterDocument()).toBeNull();
  });

  it("resets to empty on a fresh load, discarding any prior document's commandFile", () => {
    setCharacterDocument({ character: minimalCharacter(), files });
    setCommandFile({
      remap: {},
      defaults: { time: 15, bufferTime: 1 },
      commands: [{ name: "a", input: "a", time: 0, bufferTime: 0 }],
      states: [],
    });

    setCharacterDocument({ character: minimalCharacter(), files });

    expect(getCharacterDocument()?.commandFile).toEqual(emptyCommandFile());
  });
});

describe("seedCommandFile (backlog item 010)", () => {
  const files = {
    def: bytes("d"),
    air: bytes("a"),
    sff: bytes("s"),
    cns: bytes("c"),
  };

  it("replaces the document's commandFile without recording an undo/redo entry", () => {
    setCharacterDocument({ character: minimalCharacter(), files });
    const commandFile: CommandFile = {
      remap: {},
      defaults: { time: 15, bufferTime: 1 },
      commands: [{ name: "a", input: "a", time: 0, bufferTime: 0 }],
      states: [],
    };

    seedCommandFile(commandFile);

    expect(getCharacterDocument()?.commandFile).toEqual(commandFile);
    expect(getAppHistory().canUndo).toBe(false);
    expect(isDirty()).toBe(false);
  });

  it("does nothing when no character is currently loaded, instead of throwing", () => {
    expect(() =>
      seedCommandFile({
        remap: {},
        defaults: { time: 0, bufferTime: 0 },
        commands: [],
        states: [],
      }),
    ).not.toThrow();
    expect(getCharacterDocument()).toBeNull();
  });
});

function minimalStateDef(number: number, controllerType: string): StateDef {
  return {
    number,
    type: "S",
    moveType: "I",
    physics: "S",
    anim: number,
    ctrl: true,
    powerAdd: 0,
    juggle: 0,
    faceP2: false,
    hitDefPersist: false,
    moveHitPersist: false,
    hitCountPersist: false,
    sprPriority: 0,
    controllers: [{ type: controllerType, triggers: [], parameters: {} }],
  };
}

describe("undo/redo integration (backlog item 010)", () => {
  const files = {
    def: bytes("d"),
    air: bytes("a"),
    sff: bytes("s"),
    cns: bytes("c"),
  };

  describe("updateCharacterFields", () => {
    it("marks the document dirty and records an undoable/redoable entry", () => {
      setCharacterDocument({
        character: { ...minimalCharacter(), name: "Original" },
        files,
      });
      expect(isDirty()).toBe(false);

      updateCharacterFields({ name: "Renamed" });

      expect(isDirty()).toBe(true);
      expect(getAppHistory().canUndo).toBe(true);

      getAppHistory().undo();
      expect(getCharacterDocument()?.character.name).toBe("Original");

      getAppHistory().redo();
      expect(getCharacterDocument()?.character.name).toBe("Renamed");
    });

    it("coalesces rapid successive patches to the same field into a single undo step", () => {
      setCharacterDocument({
        character: { ...minimalCharacter(), name: "" },
        files,
      });

      updateCharacterFields({ name: "R" });
      updateCharacterFields({ name: "Ry" });
      updateCharacterFields({ name: "Ryu" });

      // One undo reverts the whole coalesced burst back to the pre-typing
      // value, not just the last keystroke.
      getAppHistory().undo();
      expect(getCharacterDocument()?.character.name).toBe("");
      expect(getAppHistory().canUndo).toBe(false);
    });

    it("undo restores the true prior value even when the caller mutated a nested object in place before committing the patch (state-editor.ts's own pattern)", () => {
      const originalStateDef = minimalStateDef(0, "VelSet");
      setCharacterDocument({
        character: { ...minimalCharacter(), stateDefs: [originalStateDef] },
        files,
      });

      // Mirrors state-editor.ts's `def.controllers = rows.map(...)` -- it
      // mutates the StateDef object *in place*, then calls onChange with the
      // very same top-level array reference, *before* updateCharacterFields
      // ever runs.
      const liveStateDefs = getCharacterDocument()?.character
        .stateDefs as StateDef[];
      const liveDef = liveStateDefs[0] as StateDef;
      liveDef.controllers = [
        { type: "ChangeState", triggers: [], parameters: { value: "10" } },
      ];

      updateCharacterFields({ stateDefs: liveStateDefs });
      expect(
        getCharacterDocument()?.character.stateDefs[0]?.controllers,
      ).toEqual([
        { type: "ChangeState", triggers: [], parameters: { value: "10" } },
      ]);

      getAppHistory().undo();

      expect(
        getCharacterDocument()?.character.stateDefs[0]?.controllers,
      ).toEqual([{ type: "VelSet", triggers: [], parameters: {} }]);
    });

    it("does not record any history when no character is currently loaded", () => {
      updateCharacterFields({ name: "Nobody" });

      expect(getAppHistory().canUndo).toBe(false);
      expect(isDirty()).toBe(false);
    });
  });

  describe("addSpriteEdit", () => {
    it("marks the document dirty and records an undoable/redoable entry", () => {
      setCharacterDocument({ character: minimalCharacter(), files });
      const edit: SpriteEdit = {
        kind: "add",
        group: 0,
        image: 0,
        pixels: new Uint8Array(4),
        width: 1,
        height: 1,
      };

      addSpriteEdit(edit);

      expect(isDirty()).toBe(true);
      getAppHistory().undo();
      expect(getCharacterDocument()?.spriteEdits).toEqual([]);

      getAppHistory().redo();
      expect(getCharacterDocument()?.spriteEdits).toEqual([edit]);
    });
  });

  describe("setCommandFile", () => {
    it("marks the document dirty and records an undoable/redoable entry", () => {
      setCharacterDocument({ character: minimalCharacter(), files });
      const commandFile: CommandFile = {
        remap: {},
        defaults: { time: 15, bufferTime: 1 },
        commands: [{ name: "a", input: "a", time: 0, bufferTime: 0 }],
        states: [],
      };

      setCommandFile(commandFile);

      expect(isDirty()).toBe(true);
      getAppHistory().undo();
      expect(getCharacterDocument()?.commandFile).toEqual(emptyCommandFile());

      getAppHistory().redo();
      expect(getCharacterDocument()?.commandFile).toEqual(commandFile);
    });
  });

  it("undo past the last recorded change, or redo past the most recent undo, is a safe no-op", () => {
    setCharacterDocument({
      character: { ...minimalCharacter(), name: "Only" },
      files,
    });
    updateCharacterFields({ name: "Changed" });

    getAppHistory().undo();
    expect(() => getAppHistory().undo()).not.toThrow();
    expect(getCharacterDocument()?.character.name).toBe("Only");

    getAppHistory().redo();
    expect(() => getAppHistory().redo()).not.toThrow();
    expect(getCharacterDocument()?.character.name).toBe("Changed");
  });
});

describe("replaceUnreadableFile (flow 002)", () => {
  const unreadable = [
    { kind: "sff" as const, fileName: "kfm.sff", detail: "denied" },
    { kind: "snd" as const, fileName: "kfm.snd", detail: "denied" },
  ];
  const meta = { section: "sprites" as const, label: "Replace kfm.sff" };

  function loadPartial(): void {
    setCharacterDocument({
      character: minimalCharacter(),
      files: {
        def: bytes("d"),
        air: bytes("a"),
        sff: bytes("stand-in"),
        cns: bytes("c"),
      },
      unreadable,
    });
  }

  it("starts with the unreadable files the load reported, or none", () => {
    loadPartial();
    expect(getCharacterDocument()?.unreadable).toEqual(unreadable);
    setCharacterDocument({
      character: minimalCharacter(),
      files: {
        def: bytes("d"),
        air: bytes("a"),
        sff: bytes("s"),
        cns: bytes("c"),
      },
    });
    expect(getCharacterDocument()?.unreadable).toEqual([]);
  });

  it("installs the bytes, merges the patch and takes the file off the list", () => {
    loadPartial();
    replaceUnreadableFile(
      "sff",
      bytes("real"),
      { sprites: [{ group: 0, sprites: [] } as never] },
      meta,
    );
    const doc = getCharacterDocument();
    expect(doc?.files.sff).toEqual(bytes("real"));
    expect(doc?.unreadable.map((file) => file.kind)).toEqual(["snd"]);
    expect(doc?.character.sprites).toHaveLength(1);
    expect(doc?.character.name).toBe("Test");
  });

  it("is one undoable entry that puts the stand-in and the row back, and redo replays it", () => {
    loadPartial();
    replaceUnreadableFile("sff", bytes("real"), {}, meta);
    expect(getAppHistory().undoMeta).toEqual(meta);
    expect(isDirty()).toBe(true);

    getAppHistory().undo();
    let doc = getCharacterDocument();
    expect(doc?.files.sff).toEqual(bytes("stand-in"));
    expect(doc?.unreadable).toEqual(unreadable);
    expect(isDirty()).toBe(false);

    getAppHistory().redo();
    doc = getCharacterDocument();
    expect(doc?.files.sff).toEqual(bytes("real"));
    expect(doc?.unreadable.map((file) => file.kind)).toEqual(["snd"]);
  });

  it("clears the sound issue once the sound file is replaced", () => {
    loadPartial();
    setCharacterDocument({
      character: minimalCharacter(),
      files: {
        def: bytes("d"),
        air: bytes("a"),
        sff: bytes("s"),
        cns: bytes("c"),
        sndIssue: "kfm.snd: denied",
      },
      unreadable,
    });
    replaceUnreadableFile("snd", bytes("sound"), {}, meta);
    expect(getCharacterDocument()?.files.sndIssue).toBeUndefined();
    expect(getCharacterDocument()?.files.snd).toEqual(bytes("sound"));
  });

  it("does nothing for a file that was not unreadable, or without a document", () => {
    replaceUnreadableFile("sff", bytes("x"), {}, meta);
    expect(getAppHistory().canUndo).toBe(false);
    loadPartial();
    replaceUnreadableFile("cmd", bytes("x"), {}, meta);
    expect(getAppHistory().canUndo).toBe(false);
    expect(getCharacterDocument()?.unreadable).toEqual(unreadable);
  });
});

describe("addSoundEdit", () => {
  const files = {
    def: bytes("d"),
    air: bytes("a"),
    sff: bytes("s"),
    cns: bytes("c"),
    snd: bytes("n"),
  };
  const sound = {
    group: 1,
    sample: 1,
    sampleRate: 8000,
    channels: 1,
    bitsPerSample: 16,
    pcm: [1],
  };
  const add: SoundEdit = {
    kind: "add",
    group: 1,
    sample: 1,
    wav: bytes("w"),
    sound,
  };
  const replace: SoundEdit = { ...add, kind: "replace" };

  it("starts empty for a freshly loaded document, dropping the previous document's edits", () => {
    setCharacterDocument({ character: minimalCharacter(), files });
    addSoundEdit(add);
    setCharacterDocument({ character: minimalCharacter(), files });

    expect(getCharacterDocument()?.soundEdits).toEqual([]);
  });

  it("keeps every edit in the order it was made, an add followed by a replace of the same sound included", () => {
    setCharacterDocument({ character: minimalCharacter(), files });

    addSoundEdit(add);
    addSoundEdit(replace);

    expect(getCharacterDocument()?.soundEdits).toEqual([add, replace]);
  });

  it("is one undo step per edit, and marks the document modified", () => {
    setCharacterDocument({ character: minimalCharacter(), files });
    expect(isDirty()).toBe(false);

    addSoundEdit(add);
    addSoundEdit(replace);
    expect(isDirty()).toBe(true);

    getAppHistory().undo();
    expect(getCharacterDocument()?.soundEdits).toEqual([add]);
    getAppHistory().undo();
    expect(getCharacterDocument()?.soundEdits).toEqual([]);
    getAppHistory().redo();
    expect(getCharacterDocument()?.soundEdits).toEqual([add]);
  });

  it("does nothing when no character is loaded", () => {
    resetCharacterDocumentForTests();

    addSoundEdit(add);

    expect(getCharacterDocument()).toBeNull();
  });
});

describe("applyDocumentChange", () => {
  const files = {
    def: bytes("def"),
    air: bytes("air"),
    sff: bytes("sff"),
    cns: bytes("cns"),
  };
  const meta = { section: "fighter" as const, label: "attack" };
  const animation = { number: 200, frames: [], loopStart: 0 };
  const picture: SpriteEdit = {
    kind: "add",
    group: 200,
    image: 0,
    pixels: bytes("px"),
    width: 1,
    height: 1,
  };

  it("changes sprites, character and commands in one undo step", () => {
    setCharacterDocument({ character: minimalCharacter(), files });
    const commandFile = {
      ...emptyCommandFile(),
      commands: [{ name: "punch", input: "x", time: 0, bufferTime: 0 }],
    };

    applyDocumentChange(
      {
        spriteEdits: [picture],
        character: { animations: [animation] },
        commandFile,
      },
      meta,
    );

    const changed = getCharacterDocument();
    expect(changed?.spriteEdits).toEqual([picture]);
    expect(changed?.character.animations).toEqual([animation]);
    expect(changed?.commandFile).toEqual(commandFile);

    getAppHistory().undo();
    const back = getCharacterDocument();
    expect(back?.spriteEdits).toEqual([]);
    expect(back?.character).toEqual(minimalCharacter());
    expect(back?.commandFile).toEqual(emptyCommandFile());
    expect(getAppHistory().canUndo).toBe(false);
  });

  it("gives a character its first sound file with a sound in it, and takes both back", () => {
    setCharacterDocument({ character: minimalCharacter(), files });
    const sound: SoundEdit = {
      kind: "add",
      group: 200,
      sample: 0,
      wav: bytes("wav"),
      sound: {
        group: 200,
        sample: 0,
        sampleRate: 8000,
        channels: 1,
        bitsPerSample: 16,
        pcm: [1],
      },
    };
    applyDocumentChange(
      {
        soundEdits: [sound],
        snd: bytes("snd"),
        character: { soundFile: "bolt.snd" },
      },
      meta,
    );
    const changed = getCharacterDocument();
    expect(changed?.soundEdits).toEqual([sound]);
    expect(changed?.files).toEqual({ ...files, snd: bytes("snd") });
    expect(changed?.character.soundFile).toBe("bolt.snd");

    getAppHistory().undo();
    const back = getCharacterDocument();
    expect(back?.soundEdits).toEqual([]);
    expect(back?.files).toEqual(files);
    expect(back?.character.soundFile).toBe("");
    getAppHistory().redo();
    expect(getCharacterDocument()?.files.snd).toEqual(bytes("snd"));
  });

  it("keeps its undo and redo whole when an editor then changes the character in place", () => {
    setCharacterDocument({ character: minimalCharacter(), files });
    applyDocumentChange({ character: { animations: [animation] } }, meta);
    const live = getCharacterDocument()?.character.animations ?? [];
    live[0].number = 7;
    updateCharacterFields({ animations: live });
    expect(getCharacterDocument()?.character.animations[0].number).toBe(7);

    getAppHistory().undo();
    expect(getCharacterDocument()?.character.animations[0].number).toBe(200);
    getAppHistory().undo();
    expect(getCharacterDocument()?.character.animations).toEqual([]);
    getAppHistory().redo();
    expect(getCharacterDocument()?.character.animations[0].number).toBe(200);
  });

  it("does nothing when no character is loaded", () => {
    applyDocumentChange({ spriteEdits: [picture] }, meta);
    expect(getCharacterDocument()).toBeNull();
    expect(getAppHistory().canUndo).toBe(false);
  });
});
