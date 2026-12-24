import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import { parseGlbInfo } from "../model3d/glb-info.ts";
import { loadCharacter, saveAir } from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
import type { Animation, CharacterData, Frame } from "../wasm/types.ts";
import { renderAnimationEditor } from "./animation-editor.ts";

const mannequinDir = path.resolve(
  import.meta.dirname,
  "..",
  "model3d",
  "testdata",
  "mannequin",
);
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

function mannequinFile(name: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(mannequinDir, name)));
}

function mannequinClips(): string[] {
  const parsed = parseGlbInfo(mannequinFile("mannequin.glb"));
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.info.clips.map((clip) => clip.name);
}

function spriteFrame(overrides: Partial<Frame> = {}): Frame {
  return {
    group: 3,
    image: 4,
    x: 0,
    y: 0,
    time: 7,
    flip: "",
    blend: "",
    clsn1: [{ left: 1, top: 2, right: 3, bottom: 4 }],
    clsn2: [],
    ...overrides,
  };
}

function poseFrame(overrides: Partial<Frame> = {}): Frame {
  return spriteFrame({
    group: -1,
    image: -1,
    pose: { clip: "Fight_Idle_Loop", tick: 10 },
    ...overrides,
  });
}

function character(frames: Frame[]): CharacterData {
  const animations: Animation[] = [{ number: 0, frames, loopStart: 0 }];
  return {
    name: "Mannequin",
    author: "",
    spriteFile: "",
    animationFile: "mannequin.air",
    soundFile: "",
    model: "mannequin.glb",
    commandFile: "",
    constantsFile: "",
    stateFiles: [],
    palettes: [],
    animations,
    sprites: [],
    stateDefs: [],
  };
}

function render(
  frames: Frame[],
  extra: {
    model?: { clips: readonly string[] };
    modelIssue?: string;
  } = { model: { clips: mannequinClips() } },
) {
  const root = document.createElement("div");
  const onChange = vi.fn();
  renderAnimationEditor(root, character(frames), null, [], {
    onChange,
    ...extra,
  });
  click(
    root.querySelector(
      '.animation-editor__animation-toggle[data-animation="0"]',
    ),
  );
  return { root, onChange };
}

function click(el: Element | null): void {
  if (!el) throw new Error("cannot click a null element");
  el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

function rows(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(".animation-editor__frame"),
  );
}

function control<T extends HTMLElement>(scope: HTMLElement, name: string): T {
  const el = scope.querySelector<T>(`[data-field="${name}"]`);
  if (!el) throw new Error(`field ${name} not found`);
  return el;
}

function lastFrames(onChange: ReturnType<typeof vi.fn>): Frame[] {
  return onChange.mock.calls.at(-1)?.[0].animations[0].frames;
}

/** What a click on an option of a kit select does: its value changes and it says so. */
function choose(select: HTMLElement, value: string): void {
  select.setAttribute("value", value);
  select.dispatchEvent(
    new CustomEvent("wuik-change", { detail: { value }, bubbles: true }),
  );
}

function optionValues(select: HTMLElement): string[] {
  return Array.from(select.querySelectorAll("option")).map((o) => o.value);
}

function chooseClip(row: HTMLElement, clip: string): void {
  choose(control<HTMLElement>(row, "clip"), clip);
}

function setNumber(row: HTMLElement, name: string, value: string): void {
  const input = control<HTMLInputElement>(row, name);
  input.value = value;
  input.dispatchEvent(new Event("focusout"));
}

beforeAll(async () => {
  await initAppI18n();
});

describe("animation editor, 3D frames", () => {
  it("shows a clip choice with the model's clips in file order, the tick, and no sprite fields", () => {
    const { root } = render([poseFrame()]);
    const row = rows(root)[0];
    const select = control<HTMLElement>(row, "clip");
    const options = optionValues(select);
    expect(options).toEqual(mannequinClips());
    expect(options).toHaveLength(25);
    expect(select.getAttribute("value")).toBe("Fight_Idle_Loop");
    expect(control<HTMLInputElement>(row, "tick").value).toBe("10");
    expect(row.querySelector('[data-field="group"]')).toBeNull();
    expect(row.querySelector('[data-field="image"]')).toBeNull();
    expect(control<HTMLInputElement>(row, "time").value).toBe("7");
  });

  it("commits a clip and a tick change that the real saveAir writes as a Pose3D line", async () => {
    const loaded = await loadCharacter(
      mannequinFile("mannequin.def"),
      mannequinFile("mannequin.air"),
      new Uint8Array(),
      mannequinFile("mannequin.cns"),
      bridgeOptions,
    );
    if (!loaded.ok) throw new Error(loaded.error);
    const first = loaded.character.animations[0];
    expect(first.frames[0].pose).toEqual({ clip: "Fight_Idle_Loop", tick: 0 });

    const root = document.createElement("div");
    const onChange = vi.fn();
    renderAnimationEditor(root, loaded.character, null, [], {
      onChange,
      model: { clips: mannequinClips() },
    });
    click(
      root.querySelector(
        '.animation-editor__animation-toggle[data-animation="0"]',
      ),
    );
    const row = rows(root)[0];
    chooseClip(row, "Punch_Jab");
    setNumber(row, "tick", "12");

    const animations: Animation[] = onChange.mock.calls.at(-1)?.[0].animations;
    const saved = await saveAir(
      mannequinFile("mannequin.air"),
      animations,
      bridgeOptions,
    );
    if (!saved.ok) throw new Error(saved.error);
    const text = new TextDecoder().decode(saved.bytes);
    expect(text).toContain("Pose3D: Punch_Jab, 12, 10");
  }, 30000);

  it("keeps the previous tick when the input is negative or not an integer", () => {
    const { root, onChange } = render([poseFrame()]);
    const row = rows(root)[0];
    setNumber(row, "tick", "-3");
    expect(lastFrames(onChange)[0].pose).toEqual({
      clip: "Fight_Idle_Loop",
      tick: 10,
    });
    expect(control<HTMLInputElement>(row, "tick").value).toBe("10");
    setNumber(row, "tick", "2.5");
    expect(lastFrames(onChange)[0].pose?.tick).toBe(10);
    expect(control<HTMLInputElement>(row, "tick").value).toBe("10");
    setNumber(row, "tick", "");
    expect(control<HTMLInputElement>(row, "tick").value).toBe("10");
  });

  it("keeps a clip missing from the model and warns about it", () => {
    const { root, onChange } = render([
      poseFrame({ pose: { clip: "Moonwalk", tick: 0 } }),
    ]);
    const row = rows(root)[0];
    const warning = row.querySelector<HTMLElement>(
      ".animation-editor__sprite-warning",
    );
    expect(warning?.hidden).toBe(false);
    expect(warning?.textContent).toBe(
      "Clip Moonwalk does not exist in the model",
    );
    setNumber(row, "tick", "4");
    expect(lastFrames(onChange)[0].pose).toEqual({ clip: "Moonwalk", tick: 4 });
  });

  it("offers the clip as free text, with a warning, when the model is unavailable", () => {
    const { root, onChange } = render([poseFrame()], {
      modelIssue: "mannequin.glb: file not found in the folder",
    });
    const row = rows(root)[0];
    const clip = control<HTMLInputElement & HTMLElement>(row, "clip");
    expect(clip.tagName).toBe("WUIK-TEXT-INPUT");
    clip.value = "Walk_Loop";
    clip.dispatchEvent(new Event("focusout"));
    expect(lastFrames(onChange)[0].pose?.clip).toBe("Walk_Loop");
    expect(
      row.querySelector(".animation-editor__sprite-warning")?.textContent,
    ).toBe("The 3D model is unavailable, so the clip cannot be checked.");
  });

  it("shows the model problem, localized, when the model could not be loaded", () => {
    const { root } = render([poseFrame()], {
      modelIssue: "mannequin.glb: file not found in the folder",
    });
    expect(root.querySelector(".problem")?.textContent).toContain(
      "Couldn't load the 3D model",
    );
    expect(root.textContent).toContain(
      "mannequin.glb: file not found in the folder",
    );
  });

  it("shows no model problem when the model is fine", () => {
    const { root } = render([poseFrame()]);
    expect(root.querySelector(".problem")).toBeNull();
  });

  it("switches a sprite frame to 3D with the first clip, keeping duration and boxes", () => {
    const { root, onChange } = render([spriteFrame()]);
    const row = rows(root)[0];
    const kind = control<HTMLElement>(row, "kind");
    choose(kind, "pose");
    const [frame] = lastFrames(onChange);
    expect(frame.pose).toEqual({ clip: mannequinClips()[0], tick: 0 });
    expect([frame.group, frame.image]).toEqual([-1, -1]);
    expect(frame.time).toBe(7);
    expect(frame.clsn1).toHaveLength(1);
    expect(
      control<HTMLElement>(rows(root)[0], "clip").getAttribute("value"),
    ).toBe(mannequinClips()[0]);
  });

  it("switches a 3D frame back to a sprite 0,0, keeping duration and boxes", () => {
    const { root, onChange } = render([poseFrame()]);
    const kind = control<HTMLElement>(rows(root)[0], "kind");
    choose(kind, "sprite");
    const [frame] = lastFrames(onChange);
    expect(frame.pose).toBeUndefined();
    expect([frame.group, frame.image]).toEqual([0, 0]);
    expect(frame.time).toBe(7);
    expect(frame.clsn1).toHaveLength(1);
    expect(control<HTMLInputElement>(rows(root)[0], "group").value).toBe("0");
  });

  it("adds a 3D frame with the same clip at tick 0 after a 3D frame", () => {
    const { root, onChange } = render([poseFrame()]);
    click(root.querySelector('[data-action="add-frame"]'));
    const added = lastFrames(onChange)[1];
    expect(added.pose).toEqual({ clip: "Fight_Idle_Loop", tick: 0 });
    expect([added.group, added.image]).toEqual([-1, -1]);
  });

  it("adds a sprite frame after a sprite frame", () => {
    const { root, onChange } = render([spriteFrame()]);
    click(root.querySelector('[data-action="add-frame"]'));
    const added = lastFrames(onChange)[1];
    expect(added.pose).toBeUndefined();
    expect([added.group, added.image]).toEqual([0, 0]);
  });

  it("does not offer the 3D pose kind for a sprite frame when the model has no named clip", () => {
    const { root, onChange } = render([spriteFrame()], {
      model: { clips: [] },
    });
    const kind = control<HTMLElement>(rows(root)[0], "kind");
    const pose = Array.from(kind.querySelectorAll("option")).find(
      (o) => o.value === "pose",
    );
    expect(pose?.disabled).toBe(true);
    expect(kind.getAttribute("value")).toBe("sprite");
    onChange.mockClear();
    choose(kind, "pose");
    expect(onChange).not.toHaveBeenCalled();
    expect(kind.getAttribute("value")).toBe("sprite");
  });

  it("shows no kind switch and no clip control for a character without a model", () => {
    const { root } = render([spriteFrame()], {});
    const row = rows(root)[0];
    expect(row.querySelector('[data-field="kind"]')).toBeNull();
    expect(row.querySelector('[data-field="clip"]')).toBeNull();
    expect(root.querySelector(".problem")).toBeNull();
  });
});
