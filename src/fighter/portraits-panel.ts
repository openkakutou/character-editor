// "4. Portraits": the two pictures the game shows of a fighter outside the
// fight, cut out of one of its pictures or of a file, under a frame to drag.
import { t } from "../i18n/i18n.ts";
import type { Picture } from "./boxes-from-pixels.ts";
import { setPortraits } from "./fighter-actions.ts";
import {
  type FighterContext,
  type FighterPanel,
  type FighterReading,
  make,
  makeButton,
  makePanel,
  makeSelect,
} from "./fighter-context.ts";
import { portraitName } from "./fighter-text.ts";
import { type StageBox, createPictureStage } from "./picture-stage.ts";
import type { PictureRef } from "./places.ts";
import {
  type CropFrame,
  PORTRAITS,
  PORTRAIT_IDS,
  type PortraitId,
  cutPortrait,
  keepProportions,
  proposeCrop,
} from "./portrait.ts";
import { refKey } from "./roster.ts";

/** The option of the list for the picture of a file. */
const FROM_FILE = "file";

export function createPortraitsPanel(context: FighterContext): FighterPanel {
  const panel = makePanel("portraits");
  const source = make("div", "fighter-portraits__source");
  const split = make("div", "fighter-portraits");
  const stage = createPictureStage({ drawPixels: context.drawPixels });
  const results = make("div", "fighter-portraits__results");
  const status = make("p", "fighter-panel__status");
  status.setAttribute("role", "status");
  const fileButton = document.createElement("wuik-file-button");
  fileButton.setAttribute("accept", "image/*");
  fileButton.dataset.action = "fighter-portrait-file";
  const failure = context.createError("fighter-portrait", () =>
    fileButton.focus(),
  );
  split.append(stage.element, results);
  panel.body.append(source, failure.element, split, status);

  let fromFile: { picture: Picture; name: string } | null = null;
  let chosen: string | null = null;
  /** The frames moved by hand, for the picture they were moved on. */
  let moved: Partial<Record<PortraitId, CropFrame>> = {};
  let movedOn: Uint8Array | null = null;

  fileButton.addEventListener("wuik-files-selected", (event) => {
    const [file] = (event as CustomEvent<{ files: File[] }>).detail.files;
    if (file !== undefined) void useFile(file);
  });

  async function useFile(file: File): Promise<void> {
    const result = await context.decodeImage(file);
    if (!result.ok) {
      failure.show({ code: "import.image", params: {}, detail: result.error });
      return;
    }
    failure.clear();
    fromFile = {
      picture: { ...result.image, axisX: 0, axisY: 0 },
      name: file.name,
    };
    chosen = FROM_FILE;
    rerender();
  }

  function rerender(): void {
    const reading = context.read();
    if (reading !== null) render(reading);
  }

  /** The pictures a portrait can be cut out of: those of the places, standing first. */
  function sources({ roster }: FighterReading): PictureRef[] {
    return [...roster.values()].flatMap((place) => place.own);
  }

  function pictureOf(refs: readonly PictureRef[]): {
    key: string;
    picture: Picture | null;
  } | null {
    if (chosen === FROM_FILE && fromFile !== null) {
      return { key: FROM_FILE, picture: fromFile.picture };
    }
    const ref = refs.find((r) => refKey(r) === chosen) ?? refs[0];
    if (ref === undefined) return null;
    return { key: refKey(ref), picture: context.pictures.get(ref) };
  }

  function frameOf(id: PortraitId, picture: Picture): CropFrame {
    if (movedOn === picture.pixels) {
      const byHand = moved[id];
      if (byHand !== undefined) return byHand;
    }
    return proposeCrop(id, picture);
  }

  function moveFrame(id: PortraitId, picture: Picture, frame: CropFrame): void {
    if (movedOn !== picture.pixels) moved = {};
    movedOn = picture.pixels;
    moved[id] = frame;
    rerender();
  }

  /** The two frames on the stage; the small one last, over the large one it is in. */
  function stageFrames(picture: Picture): StageBox[] {
    const shift = (frame: CropFrame, dx: number, dy: number): CropFrame => ({
      left: frame.left + dx,
      top: frame.top + dy,
      right: frame.right + dx,
      bottom: frame.bottom + dy,
    });
    const order: PortraitId[] = ["large", "small"];
    return order.map((id) => ({
      id,
      kind: "portrait" as const,
      label: portraitName(id),
      // The stage counts from the axis, a cut from the corner of the picture.
      box: shift(frameOf(id, picture), -picture.axisX, -picture.axisY),
      proposed: false,
      labelBelow: id === "large",
      constrain: (box: CropFrame) => keepProportions(id, box),
      onCommit: (box: CropFrame) =>
        moveFrame(id, picture, shift(box, picture.axisX, picture.axisY)),
    }));
  }

  function give(ids: readonly PortraitId[], picture: Picture): void {
    const reading = context.read();
    if (reading === null) return;
    const portraits = ids.map((id) => ({
      id,
      ...cutPortrait(id, picture, frameOf(id, picture)),
    }));
    context.apply(
      setPortraits(reading.doc, portraits),
      t("history.fighterPortrait", "portrait"),
    );
    status.textContent = t(
      "fighter.portraits.given",
      "In the character: {{names}}.",
      { names: ids.map(portraitName).join(", ") },
    );
  }

  function preview(
    caption: string,
    id: PortraitId,
    cut: { pixels: Uint8Array; width: number; height: number } | null,
  ): HTMLElement {
    const figure = make("figure", `fighter-portrait fighter-portrait--${id}`);
    const canvas = document.createElement("canvas");
    canvas.className = "fighter-portrait__canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `${portraitName(id)}, ${caption}`);
    if (cut === null) {
      canvas.hidden = true;
      figure.append(
        make(
          "span",
          "fighter-portrait__none",
          t("fighter.portraits.none", "none yet"),
        ),
      );
    } else {
      context.drawPixels(canvas, cut.pixels, cut.width, cut.height);
    }
    figure.append(canvas, make("figcaption", "", caption));
    return figure;
  }

  function resultOf(
    reading: FighterReading,
    id: PortraitId,
    picture: Picture,
  ): HTMLElement {
    const spec = PORTRAITS[id];
    const block = make("div", "fighter-portraits__result");
    block.dataset.portrait = id;
    const now = heldPortrait(reading, id);
    const cut = cutPortrait(id, picture, frameOf(id, picture));
    const previews = make("div", "fighter-portraits__previews");
    previews.append(
      preview(t("fighter.portraits.now", "in the character"), id, now),
      preview(t("fighter.portraits.next", "under the frame"), id, cut),
    );
    const use = makeButton(
      "fighter-give-portrait",
      "secondary",
      t("fighter.portraits.giveOne", "Use this one"),
    );
    use.setAttribute(
      "aria-label",
      t("fighter.portraits.giveOneLabel", "Use this {{name}}", {
        name: portraitName(id).toLowerCase(),
      }),
    );
    use.dataset.focus = `give-portrait:${id}`;
    use.addEventListener("click", () => give([id], picture));
    block.append(
      make("h3", "fighter-portraits__name", portraitName(id)),
      make(
        "p",
        "fighter-portraits__spec",
        t(
          "fighter.portraits.spec",
          "{{width}} × {{height}} pixels, sprite {{group}}, {{image}}",
          {
            width: String(spec.width),
            height: String(spec.height),
            group: String(spec.group),
            image: String(spec.image),
          },
        ),
      ),
      previews,
      use,
    );
    return block;
  }

  function heldPortrait({ doc }: FighterReading, id: PortraitId) {
    const { group, image } = PORTRAITS[id];
    const inSheet = doc.character.sprites.some(
      (g) => g.index === group && g.sprites.some((s) => s.image === image),
    );
    const inEdits = doc.spriteEdits.some(
      (e) => e.kind !== "delete" && e.group === group && e.image === image,
    );
    if (!inSheet && !inEdits) return null;
    return context.pictures.get({ group, image });
  }

  function render(reading: FighterReading): void {
    panel.setText(
      t("fighter.portraits.title", "4. Portraits"),
      t(
        "fighter.portraits.hint",
        "The small one is shown beside the life bar and in the squares of the select screen, the large one beside them. Drag each frame, or a corner of it.",
      ),
    );
    fileButton.textContent = t(
      "fighter.portraits.file",
      "Use another picture file",
    );
    const refs = sources(reading);
    const from = pictureOf(refs);
    const options: [string, string][] = refs.map((ref) => [
      refKey(ref),
      context.nameOf(ref),
    ]);
    if (fromFile !== null) options.push([FROM_FILE, fromFile.name]);
    source.replaceChildren();
    if (options.length > 0) {
      const select = makeSelect(
        "fighter-portrait-source",
        t("fighter.portraits.source", "Cut them out of"),
        options,
        from?.key ?? "",
        (value) => {
          chosen = value;
          rerender();
        },
      );
      select.dataset.focus = "portrait-source";
      source.append(select);
    }
    source.append(fileButton);
    const picture = from?.picture ?? null;
    split.hidden = picture === null;
    if (picture === null) {
      stage.show(null, "", []);
      results.replaceChildren();
      return;
    }
    stage.show(
      picture,
      t("fighter.portraits.stage", "Picture the portraits are cut out of"),
      stageFrames(picture),
    );
    const both = makeButton(
      "fighter-give-portraits",
      "secondary",
      t("fighter.portraits.giveBoth", "Use both portraits"),
    );
    both.dataset.focus = "give-portraits";
    both.addEventListener("click", () => give(PORTRAIT_IDS, picture));
    results.replaceChildren(
      ...PORTRAIT_IDS.map((id) => resultOf(reading, id, picture)),
      both,
    );
  }

  return {
    element: panel.element,
    render,
    picturesCame: render,
    destroy() {
      stage.destroy();
      failure.destroy();
    },
  };
}
