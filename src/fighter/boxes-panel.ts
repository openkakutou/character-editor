// "3. Boxes": the body box each picture proposes from its own pixels, accepted
// for all in one click, and the hit box of a blow; both moved on the picture.
import { setClsnBoxBounds } from "../animations/animation-logic.ts";
import { t } from "../i18n/i18n.ts";
import { tCount } from "../i18n/plural.ts";
import { createListRow } from "../ui/list-row.ts";
import type { ClsnBox } from "../wasm/types.ts";
import {
  type BoxKind,
  type PictureBoxes,
  boxedAnimations,
  readPictureBoxes,
} from "./box-assignment.ts";
import { proposeBodyBox } from "./boxes-from-pixels.ts";
import { acceptBodyBoxes, changeBoxes } from "./fighter-actions.ts";
import {
  type FighterContext,
  type FighterPanel,
  type FighterReading,
  make,
  makeButton,
  makePanel,
} from "./fighter-context.ts";
import { numbersText } from "./fighter-text.ts";
import { type StageBox, createPictureStage } from "./picture-stage.ts";
import type { PictureRef } from "./places.ts";
import { refKey } from "./roster.ts";

export function createBoxesPanel(context: FighterContext): FighterPanel {
  const panel = makePanel("boxes");
  const bar = make("div", "fighter-boxes__bar");
  const status = make("p", "fighter-panel__status");
  status.setAttribute("role", "status");
  const split = make("div", "fighter-boxes");
  const list = make("div", "fighter-boxes__list");
  const side = make("div", "fighter-boxes__side");
  const stage = createPictureStage({ drawPixels: context.drawPixels });
  const legend = make("p", "fighter-boxes__legend");
  const fields = make("div", "fighter-boxes__fields");
  side.append(stage.element, legend, fields);
  split.append(list, side);
  panel.body.append(bar, status, split);
  /** The picture the maker chose in the list; until then the last blow is shown, else the first picture. */
  let selected: string | null = null;

  let shownKey = "";

  function entriesOf({ doc }: FighterReading): PictureBoxes[] {
    const { animations, stateDefs } = doc.character;
    return readPictureBoxes(boxedAnimations(animations, stateDefs));
  }

  function proposed(ref: PictureRef): ClsnBox | null {
    const picture = context.pictures.get(ref);
    return picture === null ? null : proposeBodyBox(picture);
  }

  async function acceptAll(): Promise<void> {
    const before = context.read();
    if (before === null) return;
    const lacking = entriesOf(before).filter(
      (entry) => entry.framesWithoutBody > 0,
    );
    await context.pictures.load(lacking.map((entry) => entry.ref));
    const reading = context.read();
    if (reading === null) return;
    const held = new Map(
      entriesOf(reading).map((entry) => [refKey(entry.ref), entry.clsn2]),
    );
    context.focusNext(`box-row:${shownKey}`);
    context.apply(
      acceptBodyBoxes(reading.doc, (ref) => {
        const already = held.get(refKey(ref)) ?? [];
        if (already.length > 0) return already;
        const box = proposed(ref);
        return box === null ? [] : [box];
      }),
      t("history.fighterBoxes", "hurt boxes"),
    );
    status.textContent = t(
      "fighter.boxes.accepted",
      "Every picture has its hurt box. Move one below if it does not fit.",
    );
  }

  function commit(
    entry: PictureBoxes,
    kind: BoxKind,
    index: number,
    box: ClsnBox,
  ): void {
    const reading = context.read();
    if (reading === null) return;
    const before = entry[kind];
    const after = [...before];
    after[index] = box;
    context.apply(
      changeBoxes(reading.doc, entry.ref, kind, { before, after }),
      t("history.fighterBox", "box of {{name}}", {
        name: context.nameOf(entry.ref),
      }),
    );
  }

  function kindLabel(kind: BoxKind): string {
    return kind === "clsn1"
      ? t("animations.hit", "Hit box")
      : t("animations.hurt", "Hurt box");
  }

  function stageBoxes(entry: PictureBoxes): StageBox[] {
    const boxes: StageBox[] = [];
    const add = (kind: BoxKind, box: ClsnBox, index: number, isNew: boolean) =>
      boxes.push({
        id: `${kind}:${index}`,
        kind,
        label: kindLabel(kind),
        box,
        proposed: isNew,
        onCommit: (next) => commit(entry, kind, index, next),
      });
    entry.clsn2.forEach((box, index) => add("clsn2", box, index, false));
    if (entry.clsn2.length === 0) {
      const box = proposed(entry.ref);
      if (box !== null) add("clsn2", box, 0, true);
    }
    entry.clsn1.forEach((box, index) => add("clsn1", box, index, false));
    return boxes;
  }

  /** The four numbers of a box, for the keyboard and for exact values. */
  function numbersOf(shown: StageBox): HTMLElement {
    const row = make("div", "fighter-boxes__numbers");
    const { box } = shown;
    const pair = (
      field: string,
      label: string,
      values: [number, number],
      captions: [string, string],
      apply: (first: number, second: number) => ClsnBox,
    ) => {
      const element = document.createElement("wuik-field-pair");
      element.dataset.field = field;
      element.dataset.focus = `${field}:${shown.id}`;
      element.setAttribute(
        "label",
        t("fighter.boxes.fieldOf", "{{box}}: {{field}}", {
          box: shown.label,
          field: label,
        }),
      );
      element.setAttribute("first", String(values[0]));
      element.setAttribute("second", String(values[1]));
      element.setAttribute("first-label", captions[0]);
      element.setAttribute("second-label", captions[1]);
      element.addEventListener("wuik-change", (event) => {
        const { first, second } = (
          event as CustomEvent<{ first: string; second: string }>
        ).detail;
        const numbers = [first, second].map(Number);
        const typed = [first, second].every((text) => text.trim() !== "");
        if (!typed || !numbers.every(Number.isFinite)) return;
        shown.onCommit(apply(numbers[0], numbers[1]));
      });
      return element;
    };
    const width = box.right - box.left;
    const height = box.bottom - box.top;
    row.append(
      pair(
        "fighter-box-position",
        t("fighter.boxes.position", "position"),
        [box.left, box.top],
        ["X", "Y"],
        (x, y) => setClsnBoxBounds(x, y, width, height),
      ),
      pair(
        "fighter-box-size",
        t("fighter.boxes.size", "size"),
        [width, height],
        [t("fighter.boxes.width", "W"), t("fighter.boxes.height", "H")],
        (w, h) => setClsnBoxBounds(box.left, box.top, w, h),
      ),
    );
    return row;
  }

  function renderBar(entries: readonly PictureBoxes[]): void {
    bar.replaceChildren();
    const frames = entries.reduce((sum, e) => sum + e.framesWithoutBody, 0);
    if (frames === 0) return;
    const accept = makeButton(
      "fighter-accept-boxes",
      "secondary",
      tCount("fighter.boxes.accept", frames, {
        one: "Accept the proposed hurt box ({{count}} frame)",
        other: "Accept the proposed hurt boxes ({{count}} frames)",
      }),
    );
    accept.dataset.focus = "accept-boxes";
    accept.addEventListener("click", () => void acceptAll());
    bar.append(accept);
  }

  function renderRows(entries: readonly PictureBoxes[]): void {
    const rows = entries.map((entry) => {
      const key = refKey(entry.ref);
      const row = createListRow({
        className: "fighter-boxes__row",
        text: context.nameOf(entry.ref),
        selected: key === shownKey,
      });
      row.dataset.focus = `box-row:${key}`;
      row.dataset.picture = key;
      const what = make("span", "", stateOf(entry));
      what.slot = "secondary";
      row.append(what);
      row.addEventListener("click", () => {
        selected = key;
        const reading = context.read();
        if (reading === null) return;
        render(reading);
        list.querySelector<HTMLElement>(`[data-picture="${key}"]`)?.focus();
      });
      return row;
    });
    list.replaceChildren(...rows);
  }

  function stateOf(entry: PictureBoxes): string {
    const parts = [numbersText(entry.ref)];
    parts.push(
      entry.clsn2.length === 0
        ? t("fighter.boxes.proposed", "hurt box proposed")
        : t("fighter.boxes.given", "hurt box given"),
    );
    if (entry.clsn1.length > 0) parts.push(t("fighter.boxes.hits", "hits"));
    return parts.join(" · ");
  }

  function render(reading: FighterReading): void {
    panel.setText(
      t("fighter.boxes.title", "3. Boxes"),
      t(
        "fighter.boxes.hint",
        "The hurt box is where the fighter can be hit, the hit box where an attack touches. Each is proposed from what is drawn: accept them all, then move those that do not fit. A box follows its picture everywhere it is shown.",
      ),
    );
    const entries = entriesOf(reading);
    split.hidden = entries.length === 0;
    renderBar(entries);
    if (entries.length === 0) {
      status.textContent = t(
        "fighter.boxes.none",
        "The boxes come once pictures are placed.",
      );
      stage.show(null, "", []);
      return;
    }
    if (status.textContent !== "" && bar.childElementCount > 0) {
      status.textContent = "";
    }
    shownKey = refKey(shownAmong(entries).ref);
    renderRows(entries);
    showBoxes(reading);
  }

  /** The picture on the stage: the one chosen, else the last that hits, else the first. */
  function shownAmong(entries: readonly PictureBoxes[]): PictureBoxes {
    const striking = entries.filter((entry) => entry.clsn1.length > 0).at(-1);
    return (
      entries.find((entry) => refKey(entry.ref) === selected) ??
      striking ??
      entries[0]
    );
  }

  /** The stage and the numbers of its boxes: what depends on the pixels. */
  function showBoxes(reading: FighterReading): void {
    const entries = entriesOf(reading);
    if (entries.length === 0) return;
    const shown = shownAmong(entries);
    const boxes = stageBoxes(shown);
    const name = context.nameOf(shown.ref);
    stage.show(context.pictures.get(shown.ref), name, boxes);
    legend.textContent = boxes.some((box) => box.proposed)
      ? t(
          "fighter.boxes.legendProposed",
          "{{name}}. Dashed: proposed, not in the character yet. Moving it accepts it.",
          { name },
        )
      : t(
          "fighter.boxes.legend",
          "{{name}}. Drag a box to move it, a corner to resize it.",
          { name },
        );
    fields.replaceChildren(...boxes.map(numbersOf));
  }

  return {
    element: panel.element,
    render,
    picturesCame: showBoxes,
    destroy: () => stage.destroy(),
  };
}
