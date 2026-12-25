// A picture on a zoomable stage with frames over it to drag (backlog item
// 037): the boxes of a picture, or the frames of the two portraits. The drawing
// and the geometry of a box are those of the Animations screen (same classes,
// same pure functions); a frame here is a value the caller owns, given back
// whole when a drag or a key is done.
import {
  type ClsnResizeHandle,
  moveClsnBox,
  resizeClsnBox,
} from "../animations/animation-logic.ts";
import { t } from "../i18n/i18n.ts";
import { dragScale } from "../ui/drag-scale.ts";
import { createViewportFit } from "../ui/viewport-fit.ts";
import type { ClsnBox } from "../wasm/types.ts";
import type { Picture } from "./boxes-from-pixels.ts";

export interface StageBox {
  /** Says which box it is from one drawing to the next. */
  id: string;
  kind: "clsn1" | "clsn2" | "portrait";
  label: string;
  /** Counted from the picture's axis. */
  box: ClsnBox;
  /** Not in the character yet: drawn dashed. */
  proposed: boolean;
  /** Brings a resized box back to what it may be (a portrait keeps its proportions). */
  constrain?: (box: ClsnBox) => ClsnBox;
  /** Writes its name under it: two frames whose tops are close. */
  labelBelow?: boolean;
  onCommit: (box: ClsnBox) => void;
}

export interface PictureStageOptions {
  drawPixels: (
    canvas: HTMLCanvasElement,
    pixels: Uint8Array,
    width: number,
    height: number,
  ) => void;
}

export interface PictureStage {
  readonly element: HTMLElement;
  /** Draws `picture` with `boxes` over it; the zoom is kept while the picture is the same. */
  show(
    picture: Picture | null,
    label: string,
    boxes: readonly StageBox[],
  ): void;
  destroy(): void;
}

const HANDLES: readonly ClsnResizeHandle[] = ["nw", "ne", "sw", "se"];
const HANDLE_PLACE: Readonly<
  Record<ClsnResizeHandle, { left: string; top: string }>
> = {
  nw: { left: "0%", top: "0%" },
  ne: { left: "100%", top: "0%" },
  sw: { left: "0%", top: "100%" },
  se: { left: "100%", top: "100%" },
};
/** Room for a box that leaves the picture, in the picture's own pixels. */
const MARGIN = 12;
const ROOM_ABOVE = 10;

export function createPictureStage(options: PictureStageOptions): PictureStage {
  const element = document.createElement("div");
  element.className = "fighter-stage";
  const viewport = document.createElement("wuik-viewport");
  viewport.className = "fighter-stage__viewport";
  const surface = document.createElement("div");
  surface.className = "fighter-stage__surface";
  const canvas = document.createElement("canvas");
  canvas.className = "fighter-stage__canvas";
  canvas.setAttribute("role", "img");
  const layer = document.createElement("div");
  layer.className = "fighter-stage__layer";
  surface.append(canvas, layer);
  viewport.append(surface);
  const live = document.createElement("p");
  live.className = "visually-hidden";
  live.setAttribute("aria-live", "polite");
  element.append(viewport, live);
  viewport.addEventListener("wuik-viewport-change", (event) => {
    const { scale } = (event as CustomEvent<{ scale: number }>).detail;
    surface.style.setProperty("--stage-scale", String(scale));
  });
  const fit = createViewportFit(viewport);

  let drawnPixels: Uint8Array | null = null;
  /** The box whose arrow keys resize it instead of moving it. */
  let resizing: string | null = null;

  function describe(el: HTMLElement, shown: StageBox, box: ClsnBox): void {
    el.style.left = `${box.left}px`;
    el.style.top = `${box.top}px`;
    el.style.width = `${box.right - box.left}px`;
    el.style.height = `${box.bottom - box.top}px`;
    el.setAttribute(
      "aria-label",
      t(
        "fighter.stage.boxLabel",
        "{{name}}: left {{left}}, top {{top}}, width {{width}}, height {{height}}. Arrows move it, R changes to resizing.",
        {
          name: shown.label,
          left: String(box.left),
          top: String(box.top),
          width: String(box.right - box.left),
          height: String(box.bottom - box.top),
        },
      ),
    );
  }

  function constrained(shown: StageBox, box: ClsnBox): ClsnBox {
    return shown.constrain === undefined ? box : shown.constrain(box);
  }

  /** Follows the pointer from `down` to its release: `change` gives the box for a move, in the picture's own pixels. */
  function drag(
    down: PointerEvent,
    el: HTMLElement,
    shown: StageBox,
    change: (dx: number, dy: number) => ClsnBox,
  ): void {
    down.preventDefault();
    down.stopPropagation();
    el.focus();
    const scale = dragScale(el);
    let current = shown.box;
    const onMove = (event: PointerEvent) => {
      current = change(
        (event.clientX - down.clientX) / scale,
        (event.clientY - down.clientY) / scale,
      );
      describe(el, shown, current);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (current !== shown.box) shown.onCommit(current);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function onKey(event: KeyboardEvent, shown: StageBox): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "r" || event.key === "R") {
      event.preventDefault();
      resizing = resizing === shown.id ? null : shown.id;
      live.textContent =
        resizing === null
          ? t("fighter.stage.moving", "The arrows move it.")
          : t("fighter.stage.resizing", "The arrows resize it.");
      return;
    }
    const step = event.shiftKey ? 10 : 1;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (move === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    const next =
      resizing === shown.id
        ? constrained(shown, resizeClsnBox(shown.box, "se", ...move))
        : moveClsnBox(shown.box, ...move);
    shown.onCommit(next);
  }

  function boxElement(shown: StageBox): HTMLElement {
    const el = document.createElement("div");
    el.className = `animation-editor__box animation-editor__box--${shown.kind}`;
    el.classList.toggle("fighter-stage__box--proposed", shown.proposed);
    el.dataset.box = shown.id;
    if (shown.labelBelow) el.dataset.badgePlacement = "below";
    el.tabIndex = 0;
    el.setAttribute("role", "group");
    describe(el, shown, shown.box);
    const badge = document.createElement("span");
    badge.className = "animation-editor__box-badge";
    badge.textContent = shown.label;
    el.append(badge);
    for (const handle of HANDLES) {
      const grip = document.createElement("div");
      grip.className = `animation-editor__box-handle animation-editor__box-handle--${handle} fighter-stage__handle`;
      Object.assign(grip.style, HANDLE_PLACE[handle]);
      grip.addEventListener("pointerdown", (down) =>
        drag(down, el, shown, (dx, dy) =>
          constrained(shown, resizeClsnBox(shown.box, handle, dx, dy)),
        ),
      );
      el.append(grip);
    }
    el.addEventListener("pointerdown", (down) =>
      drag(down, el, shown, (dx, dy) => moveClsnBox(shown.box, dx, dy)),
    );
    el.addEventListener("keydown", (event) => onKey(event, shown));
    return el;
  }

  return {
    element,
    show(picture, label, boxes) {
      const focused = (document.activeElement as HTMLElement | null)?.dataset
        ?.box;
      const hadFocus = layer.contains(document.activeElement);
      layer.replaceChildren();
      canvas.hidden = picture === null;
      canvas.setAttribute("aria-label", label);
      if (picture === null) {
        drawnPixels = null;
        return;
      }
      layer.style.left = `${MARGIN + picture.axisX}px`;
      layer.style.top = `${MARGIN + ROOM_ABOVE + picture.axisY}px`;
      canvas.style.margin = `${MARGIN + ROOM_ABOVE}px ${MARGIN}px ${MARGIN}px`;
      layer.append(...boxes.map(boxElement));
      if (picture.pixels !== drawnPixels) {
        drawnPixels = picture.pixels;
        options.drawPixels(
          canvas,
          picture.pixels,
          picture.width,
          picture.height,
        );
        fit.fit();
      }
      if (!hadFocus) return;
      layer.querySelector<HTMLElement>(`[data-box="${focused}"]`)?.focus();
    },
    destroy: () => fit.destroy(),
  };
}
