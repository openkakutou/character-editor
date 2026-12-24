import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import { parseGlbInfo } from "../model3d/glb-info.ts";
import { PREVIEW_LAYOUT } from "../model3d/model-pose.ts";
import type {
  ModelFrameRequest,
  ModelSource,
  RenderModelFrame,
} from "../model3d/model-renderer.ts";
import type { CharacterData, Frame } from "../wasm/types.ts";
import type { PlaybackTimer } from "./animation-editor.ts";
import { renderAnimationEditor } from "./animation-editor.ts";

function mannequin(): ModelSource {
  const bytes = new Uint8Array(
    readFileSync(
      path.resolve(
        import.meta.dirname,
        "..",
        "model3d",
        "testdata",
        "mannequin",
        "mannequin.glb",
      ),
    ),
  );
  const parsed = parseGlbInfo(bytes);
  if (!parsed.ok) throw new Error(parsed.error);
  return { bytes, info: parsed.info };
}

type OnChange = (patch: Partial<CharacterData>) => void;

const source = mannequin();
const clips = source.info.clips.map((clip) => clip.name);

function spriteFrame(overrides: Partial<Frame> = {}): Frame {
  return {
    group: 0,
    image: 0,
    x: 0,
    y: 0,
    time: 7,
    flip: "",
    blend: "",
    clsn1: [{ left: 1, top: -60, right: 30, bottom: -40 }],
    clsn2: [],
    ...overrides,
  };
}

function poseFrame(overrides: Partial<Frame> = {}): Frame {
  return spriteFrame({
    group: -1,
    image: -1,
    pose: { clip: "Punch_Jab", tick: 90 },
    ...overrides,
  });
}

function character(frames: Frame[]): CharacterData {
  return {
    name: "Mannequin",
    author: "",
    spriteFile: "kfm.sff",
    animationFile: "mannequin.air",
    soundFile: "",
    model: "mannequin.glb",
    commandFile: "",
    constantsFile: "",
    stateFiles: [],
    palettes: [],
    animations: [{ number: 0, frames, loopStart: 0 }],
    sprites: [
      {
        index: 0,
        sprites: [
          {
            group: 0,
            image: 0,
            width: 4,
            height: 4,
            axisX: 0,
            axisY: 0,
            palette: 0,
          },
          {
            group: 0,
            image: 1,
            width: 4,
            height: 4,
            axisX: 0,
            axisY: 0,
            palette: 0,
          },
        ],
      },
    ],
    stateDefs: [],
  };
}

interface Call {
  canvas: HTMLCanvasElement;
  request: ModelFrameRequest;
  isCurrent: () => boolean;
  resolve: () => void;
  reject: (error: Error) => void;
}

function fakeRenderer(): { render: RenderModelFrame; calls: Call[] } {
  const calls: Call[] = [];
  const render: RenderModelFrame = (canvas, _model, request, isCurrent) =>
    new Promise<void>((resolve, reject) => {
      calls.push({ canvas, request, isCurrent, resolve, reject });
    });
  return { render, calls };
}

const fakeTimer: PlaybackTimer = {
  schedule: () => 1,
  cancel: () => undefined,
};

function setup(
  frames: Frame[],
  options: {
    withModel?: boolean;
    onChange?: OnChange;
    /** Let the playback stage draw through the fake renderer too. */
    playback?: boolean;
  } = {},
) {
  const { render: renderBox, calls } = fakeRenderer();
  // These tests are about the box editor's preview: the playback stage, which
  // also draws the first frame when an animation opens, never settles here.
  const render: RenderModelFrame = (canvas, model, request, isCurrent) => {
    const isStage = canvas.classList.contains(
      "animation-editor__playback-canvas",
    );
    if (isStage && options.playback !== true) {
      return new Promise<void>(() => undefined);
    }
    return renderBox(canvas, model, request, isCurrent);
  };
  const root = document.createElement("div");
  const onChange = options.onChange ?? vi.fn<OnChange>();
  const modelOptions =
    options.withModel === false
      ? {}
      : { model: { clips }, modelSource: source, renderModel: render };
  renderAnimationEditor(root, character(frames), new Uint8Array([1]), [], {
    onChange,
    playbackTimer: fakeTimer,
    resolveSpritePixels: async () => [
      { ok: true, pixels: new Uint8Array(64), width: 4, height: 4 },
    ],
    drawPixels: () => undefined,
    ...modelOptions,
  });
  click(
    root.querySelector(
      '.animation-editor__animation-toggle[data-animation="0"]',
    ),
  );
  return { root, calls, onChange };
}

function click(el: Element | null): void {
  if (!el) throw new Error("cannot click a null element");
  el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

function need<T extends Element>(el: T | null, what: string): T {
  if (!el) throw new Error(`${what} not found`);
  return el;
}

function openBoxEditor(root: HTMLElement): HTMLElement {
  click(root.querySelector('[data-action="toggle-clsn"]'));
  return need(
    root.querySelector<HTMLElement>(".animation-editor__clsn-editor"),
    "box editor",
  );
}

function choose(scope: HTMLElement, field: string, value: string): void {
  const select = need(
    scope.querySelector<HTMLElement>(`[data-field="${field}"]`),
    field,
  );
  select.setAttribute("value", value);
  select.dispatchEvent(
    new CustomEvent("wuik-change", { detail: { value }, bubbles: true }),
  );
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeAll(async () => {
  await initAppI18n();
});

describe("animation editor, box editor preview of a 3D frame", () => {
  it("draws the frame's clip at its tick, facing right, palette 1, then shows the canvas", async () => {
    const { root, calls } = setup([poseFrame()]);
    const editor = openBoxEditor(root);
    expect(calls).toHaveLength(1);
    expect(calls[0].request).toEqual({
      clip: "Punch_Jab",
      tick: 90,
      facing: 1,
      paletteSlot: 1,
    });
    const canvas = need(
      editor.querySelector<HTMLCanvasElement>(".animation-editor__canvas"),
      "canvas",
    );
    expect(calls[0].canvas).toBe(canvas);
    expect(canvas.hidden).toBe(true);
    calls[0].resolve();
    await settle();
    expect(canvas.hidden).toBe(false);
  });

  it("puts the Clsn boxes' origin on the character axis of the 3D canvas", () => {
    const { root } = setup([poseFrame()]);
    const layer = need(
      openBoxEditor(root).querySelector<HTMLElement>(
        ".animation-editor__boxes-layer",
      ),
      "boxes layer",
    );
    expect(layer.style.left).toBe(`${PREVIEW_LAYOUT.axisX}px`);
    expect(layer.style.top).toBe(`${PREVIEW_LAYOUT.axisY}px`);
  });

  it("puts a sprite frame's boxes layer on the sprite's axis, and never calls the 3D renderer", () => {
    const { root, calls } = setup([spriteFrame()]);
    const editor = openBoxEditor(root);
    const layer = need(
      editor.querySelector<HTMLElement>(".animation-editor__boxes-layer"),
      "boxes layer",
    );
    // The sprite is 4x4 with its axis at its corner: the box keeps 4 pixels of
    // room around the axis for its mark, so the axis lies 4 right and 4 down.
    expect(layer.style.left).toBe("4px");
    expect(layer.style.top).toBe("4px");
    expect(calls).toHaveLength(0);
    expect(editor.querySelector('[data-field="preview-facing"]')).toBeNull();
  });

  it("offers palette slots 1 and 2 for the mannequin and redraws with the chosen slot", () => {
    const { root, calls } = setup([poseFrame()]);
    const editor = openBoxEditor(root);
    const palette = need(
      editor.querySelector<HTMLElement>('[data-field="preview-palette"]'),
      "palette",
    );
    expect(
      Array.from(palette.querySelectorAll("option")).map((o) => o.value),
    ).toEqual(["1", "2"]);
    choose(editor, "preview-palette", "2");
    expect(calls.at(-1)?.request.paletteSlot).toBe(2);
    expect(calls.at(-1)?.request.facing).toBe(1);
  });

  it("redraws with facing -1 and shows the boxes mirrored about the axis, read only, without touching stored values", () => {
    const onChange = vi.fn<OnChange>();
    const { root, calls } = setup([poseFrame()], { onChange });
    const editor = openBoxEditor(root);
    onChange.mockClear();
    choose(editor, "preview-facing", "-1");
    expect(calls.at(-1)?.request.facing).toBe(-1);
    const box = need(
      editor.querySelector<HTMLElement>(".animation-editor__box"),
      "box",
    );
    expect(box.style.left).toBe("-30px");
    expect(box.style.width).toBe("29px");
    expect(box.style.top).toBe("-60px");
    expect(box.tabIndex).toBe(-1);
    expect(editor.querySelector('[data-field="x"]')).toBeNull();
    expect(
      editor
        .querySelector('[data-action="add-clsn1"]')
        ?.hasAttribute("disabled"),
    ).toBe(true);
    expect(
      editor.querySelector(".animation-editor__facing-note")?.textContent,
    ).toBe(
      "Boxes are mirrored for display. Switch to facing right to edit them.",
    );
    expect(onChange).not.toHaveBeenCalled();

    choose(editor, "preview-facing", "1");
    const back = need(
      editor.querySelector<HTMLElement>(".animation-editor__box"),
      "box",
    );
    expect(back.style.left).toBe("1px");
    expect(editor.querySelector('[data-field="x"]')).not.toBeNull();
  });

  it("shows the failure placeholder when the renderer rejects, and keeps the editor working", async () => {
    const { root, calls } = setup([poseFrame()]);
    const editor = openBoxEditor(root);
    calls[0].reject(new Error("WebGL is unavailable"));
    await settle();
    const failure = need(
      editor.querySelector<HTMLElement>(".preview-failure"),
      "failure",
    );
    expect(failure.hidden).toBe(false);
    expect(failure.textContent).toContain("WebGL is unavailable");
    expect(editor.querySelector('[data-field="x"]')).not.toBeNull();
  });

  it("ignores a failure that arrives after a newer request", async () => {
    const { root, calls } = setup([poseFrame()]);
    const editor = openBoxEditor(root);
    choose(editor, "preview-palette", "2");
    expect(calls[0].isCurrent()).toBe(false);
    expect(calls[1].isCurrent()).toBe(true);
    calls[1].resolve();
    await settle();
    calls[0].reject(new Error("old failure"));
    await settle();
    expect(
      need(editor.querySelector<HTMLElement>(".preview-failure"), "failure")
        .hidden,
    ).toBe(true);
  });

  it("redraws the open box editor when the frame's clip or tick changes, not when a blur changes nothing", () => {
    const { root, calls } = setup([poseFrame()]);
    openBoxEditor(root);
    expect(calls).toHaveLength(1);
    const row = need(
      root.querySelector<HTMLElement>(".animation-editor__frame"),
      "row",
    );
    const tick = need(
      row.querySelector<HTMLInputElement>('[data-field="tick"]'),
      "tick",
    );
    tick.dispatchEvent(new Event("focusout"));
    expect(calls).toHaveLength(1);
    tick.value = "12";
    tick.dispatchEvent(new Event("focusout"));
    expect(calls).toHaveLength(2);
    expect(calls[1].request.tick).toBe(12);
    choose(row, "clip", "Walk_Loop");
    expect(calls).toHaveLength(3);
    expect(calls[2].request).toMatchObject({ clip: "Walk_Loop", tick: 12 });
  });

  it("redraws the open box editor when a sprite frame's group or image changes", () => {
    const resolve = vi.fn(async () => [
      { ok: true as const, pixels: new Uint8Array(64), width: 4, height: 4 },
    ]);
    const root = document.createElement("div");
    renderAnimationEditor(
      root,
      character([spriteFrame()]),
      new Uint8Array([1]),
      [],
      {
        onChange: vi.fn<OnChange>(),
        playbackTimer: fakeTimer,
        resolveSpritePixels: resolve,
        drawPixels: () => undefined,
      },
    );
    click(
      root.querySelector(
        '.animation-editor__animation-toggle[data-animation="0"]',
      ),
    );
    openBoxEditor(root);
    const before = resolve.mock.calls.length;
    const image = need(
      root.querySelector<HTMLInputElement>(
        '.animation-editor__frame [data-field="image"]',
      ),
      "image",
    );
    image.value = "0";
    image.dispatchEvent(new Event("focusout"));
    expect(resolve.mock.calls.length).toBe(before);
    image.value = "1";
    image.dispatchEvent(new Event("focusout"));
    expect(resolve.mock.calls.length).toBe(before + 1);
  });

  it("tells that the model is unavailable instead of drawing when there is no model", () => {
    const { root, calls } = setup([poseFrame()], { withModel: false });
    const editor = openBoxEditor(root);
    expect(calls).toHaveLength(0);
    expect(editor.textContent).toContain(
      "The 3D model is unavailable, so this frame cannot be drawn.",
    );
    expect(editor.querySelector('[data-field="preview-palette"]')).toBeNull();
  });
});

describe("animation editor, playback preview with 3D frames", () => {
  function playback(root: HTMLElement): HTMLElement {
    return need(
      root.querySelector<HTMLElement>(".animation-editor__playback"),
      "playback",
    );
  }

  it("draws a 3D frame with the renderer when stepping onto it, and keeps the sprite path for sprite frames", async () => {
    const { root, calls } = setup([spriteFrame(), poseFrame()], {
      playback: true,
    });
    click(playback(root).querySelector('[data-action="step"]'));
    expect(calls).toHaveLength(1);
    expect(calls[0].request).toEqual({
      clip: "Punch_Jab",
      tick: 90,
      facing: 1,
      paletteSlot: 1,
    });
    calls[0].resolve();
    await settle();
    const canvas = need(
      playback(root).querySelector<HTMLCanvasElement>("canvas"),
      "canvas",
    );
    expect(canvas.hidden).toBe(false);
  });

  function facingLabel(root: HTMLElement): HTMLElement {
    const select = need(
      playback(root).querySelector<HTMLElement>(
        '[data-field="preview-facing"]',
      ),
      "facing",
    );
    return select;
  }

  it("offers facing only for an action that has a 3D frame", () => {
    const mixed = setup([spriteFrame(), poseFrame()], { playback: true });
    expect(facingLabel(mixed.root).hidden).toBe(false);
    const spritesOnly = setup([spriteFrame()]);
    expect(facingLabel(spritesOnly.root).hidden).toBe(true);
  });

  it("uses the facing and palette chosen in the playback controls", () => {
    const { root, calls } = setup([spriteFrame(), poseFrame()], {
      playback: true,
    });
    choose(playback(root), "preview-palette", "2");
    choose(playback(root), "preview-facing", "-1");
    expect(calls).toHaveLength(0);
    click(playback(root).querySelector('[data-action="step"]'));
    expect(calls).toHaveLength(1);
    expect(calls[0].request.paletteSlot).toBe(2);
    expect(calls[0].request.facing).toBe(-1);
    choose(playback(root), "preview-palette", "1");
    expect(calls).toHaveLength(2);
    expect(calls[1].request.paletteSlot).toBe(1);
  });

  it("shows the failure placeholder when the renderer rejects", async () => {
    const { root, calls } = setup([spriteFrame(), poseFrame()], {
      playback: true,
    });
    click(playback(root).querySelector('[data-action="step"]'));
    calls[0].reject(new Error("Clip Punch_Jab does not exist in the model"));
    await settle();
    const failure = need(
      playback(root).querySelector<HTMLElement>(".preview-failure"),
      "failure",
    );
    expect(failure.hidden).toBe(false);
    expect(failure.textContent).toContain("does not exist in the model");
  });

  it("shows no model controls and never calls the renderer for a sprite-only character", () => {
    const { root, calls } = setup([spriteFrame(), spriteFrame()], {
      withModel: false,
    });
    click(playback(root).querySelector('[data-action="step"]'));
    expect(calls).toHaveLength(0);
    expect(root.querySelector('[data-field="preview-palette"]')).toBeNull();
    expect(root.querySelector('[data-field="preview-facing"]')).toBeNull();
  });
});
