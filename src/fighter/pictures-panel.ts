// "1. Pictures": every picture at once, each said to be something in the
// maker's words; the app numbers them and makes the animations.
import { t } from "../i18n/i18n.ts";
import { tCount } from "../i18n/plural.ts";
import type { DecodedImage } from "../sprites/image-decode.ts";
import {
  type CutOptions,
  TOLERANCE,
  cutBackground,
  isOpaque,
} from "./background.ts";
import {
  type NewPicture,
  type PictureUse,
  addPictures,
  canWait,
  changeNumbers,
  isWaitingUse,
  makeMissing,
  movePicture,
  opaquePictures,
  remakePlace,
  replacePixels,
  showEarlier,
  turnAll,
  turnable,
  waitingPictures,
  waitingUse,
} from "./fighter-actions.ts";
import {
  type FighterContext,
  type FighterPanel,
  type FighterReading,
  fillThumbnail,
  make,
  makeButton,
  makePanel,
  makeThumbnail,
  onceChosen,
} from "./fighter-context.ts";
import { kindName, numbersText, placeName } from "./fighter-text.ts";
import { renumberProblem } from "./picture-numbers.ts";
import {
  PLACE_IDS,
  type PictureRef,
  type PlaceId,
  WAITING_USES,
  placeFromFileName,
} from "./places.ts";
import { type PlaceReading, missingAnimations, refKey } from "./roster.ts";

const ACCEPT = "image/*";
/** How many pictures show what cutting their background gives. */
const PREVIEWED = 6;

/** Where a picture sits: its place, or none for a waiting one. */
interface Seat {
  ref: PictureRef;
  from?: PlaceId;
}

export function createPicturesPanel(context: FighterContext): FighterPanel {
  const panel = makePanel("pictures");
  const zone = document.createElement("wuik-file-drop-zone") as HTMLElement & {
    reset?: () => void;
  };
  zone.setAttribute("multiple", "");
  zone.setAttribute("accept", ACCEPT);
  zone.dataset.field = "fighter-files";
  const prompt = make("span", "fighter-drop__prompt");
  zone.append(prompt);
  const failure = context.createError("fighter-pictures", () => zone.focus());
  const status = make("p", "fighter-panel__status");
  status.setAttribute("role", "status");
  const background = make("div", "fighter-background");
  const waiting = make("div", "fighter-waiting");
  const tools = make("div", "fighter-tools");
  const places = make("ul", "fighter-places");
  panel.body.append(
    zone,
    status,
    failure.element,
    background,
    waiting,
    tools,
    places,
  );

  let editNumbers = false;
  let dragged: Seat | null = null;
  let cutting: CutOptions = { tolerance: TOLERANCE.usual, holes: false };
  /** Each opaque picture without its background, for the options it was asked with. */
  const cuts = new WeakMap<
    Uint8Array,
    { options: CutOptions; cut: DecodedImage | null }
  >();

  /** Reads image files and brings them in, in their order: where `use` says, else where their names say. */
  async function bringIn(
    files: readonly File[],
    use: PictureUse | undefined,
  ): Promise<void> {
    if (files.length === 0) return;
    status.textContent = t("fighter.pictures.reading", "Reading pictures…");
    const results = await Promise.all(
      files.map(async (file) => ({
        file,
        result: await context.decodeImage(file),
      })),
    );
    const reading = context.read();
    if (reading === null) return;
    const refused: string[] = [];
    const pictures: NewPicture[] = [];
    let named = 0;
    let detail = "";
    for (const { file, result } of results) {
      if (!result.ok) {
        refused.push(file.name);
        detail = result.error;
        continue;
      }
      context.rememberFile(result.image.pixels, file.name);
      const guess = use === undefined ? placeFromFileName(file.name) : use;
      if (use === undefined && guess !== null) named++;
      pictures.push({ image: result.image, use: guess });
    }
    failure.clear();
    if (refused.length > 0) {
      failure.show({
        code: "import.image",
        params: {},
        detail: `${refused.join(", ")}: ${detail}`,
      });
    }
    status.textContent = broughtInText(pictures, named);
    if (pictures.length === 0) return;
    context.focusNext("waiting:0");
    context.apply(
      addPictures(reading.doc, pictures),
      t("history.fighterPictures", "pictures added"),
    );
    zone.reset?.();
  }

  function broughtInText(
    pictures: readonly NewPicture[],
    named: number,
  ): string {
    if (pictures.length === 0) return "";
    const parts = [
      tCount("fighter.pictures.added", pictures.length, {
        one: "{{count}} picture added.",
        other: "{{count}} pictures added.",
      }),
    ];
    if (named > 0) {
      parts.push(
        tCount("fighter.pictures.named", named, {
          one: "{{count}} was placed from the name of its file: check it.",
          other:
            "{{count}} were placed from the names of their files: check them.",
        }),
      );
    }
    const covered = pictures.filter(({ image }) => isOpaque(image));
    if (covered.length > 0) {
      parts.push(
        tCount("fighter.pictures.background", covered.length, {
          one: "{{count}} has no transparent part: the game would draw its background around the fighter.",
          other:
            "{{count}} have no transparent part: the game would draw their background around the fighter.",
        }),
      );
    }
    return parts.join(" ");
  }

  zone.addEventListener("wuik-files-selected", (event) => {
    const { files } = (event as CustomEvent<{ files: File[] }>).detail;
    void bringIn(files, undefined);
  });

  function sayWhatItIs(seat: Seat, to: PictureUse, focusKey?: string): void {
    const reading = context.read();
    if (reading === null || to === (seat.from ?? undefined)) return;
    const name = context.nameOf(seat.ref);
    const { change, ref } = movePicture(reading.doc, { ...seat, to });
    // From picture to picture: the next one to place has the focus, else the one just placed.
    const nextToPlace = focusKey === undefined ? [] : [focusKey, "waiting:0"];
    context.focusNext(...nextToPlace, `use:${refKey(ref)}`);
    context.apply(change, t("history.fighterPlace", "picture placed"));
    context.announce(
      t("fighter.pictures.movedAnnounce", "{{name}}: {{place}}", {
        name,
        place: useName(to),
      }),
    );
  }

  function useName(use: PictureUse): string {
    if (use === null) return t("fighter.pictures.toPlace", "to place");
    if (isWaitingUse(use)) return kindName(use);
    return placeName(use);
  }

  /** The choices of the list, made once for each drawing of the part: a character has hundreds of pictures, and each choice is a translation to look up. */
  let madeOptions = new Map<string, DocumentFragment>();

  function useOptions(toPlace: boolean, withAttacks: boolean): Node {
    const key = `${toPlace},${withAttacks}`;
    const made = madeOptions.get(key) ?? makeUseOptions(toPlace, withAttacks);
    madeOptions.set(key, made);
    return made.cloneNode(true);
  }

  function makeUseOptions(
    toPlace: boolean,
    withAttacks: boolean,
  ): DocumentFragment {
    const options = document.createDocumentFragment();
    const none = toPlace
      ? t("fighter.pictures.choose", "It is…")
      : t("fighter.pictures.putBack", "Put back to place");
    options.append(option("", none));
    const moves = document.createElement("optgroup");
    moves.label = t("fighter.pictures.places", "Moves");
    moves.append(...PLACE_IDS.map((id) => option(id, placeName(id))));
    options.append(moves);
    if (!withAttacks) return options;
    const attacks = document.createElement("optgroup");
    attacks.label = t("fighter.pictures.attacks", "Attacks");
    attacks.append(...WAITING_USES.map((use) => option(use, kindName(use))));
    options.append(attacks);
    return options;
  }

  /** The list that says what a picture is. */
  function useSelect(
    reading: FighterReading,
    seat: Seat,
    current: string,
    focusKey?: string,
  ): HTMLElement {
    const select = document.createElement("wuik-select");
    select.className = "fighter-picture__use";
    select.dataset.field = "fighter-use";
    select.dataset.focus = focusKey ?? `use:${refKey(seat.ref)}`;
    select.setAttribute(
      "aria-label",
      t(
        "fighter.pictures.useLabel",
        "What {{name}} is: with the arrows, Enter places it",
        { name: context.nameOf(seat.ref) },
      ),
    );
    select.append(useOptions(current === "", canWait(reading.doc, seat.ref)));
    select.setAttribute("value", current);
    onceChosen(select, (value) => {
      const to = value === "" ? null : (value as PlaceId);
      sayWhatItIs(seat, to, focusKey);
    });
    return select;
  }

  function option(value: string, text: string): HTMLOptionElement {
    const element = document.createElement("option");
    element.value = value;
    element.textContent = text;
    return element;
  }

  /** The two numbers of a picture: read, or changed by a maker who asked to. */
  function numbersOf(reading: FighterReading, ref: PictureRef): HTMLElement {
    if (!editNumbers || !canWait(reading.doc, ref)) {
      return make("span", "fighter-picture__numbers", numbersText(ref));
    }
    const pair = document.createElement("wuik-field-pair");
    pair.dataset.field = "fighter-numbers";
    pair.dataset.focus = `numbers:${refKey(ref)}`;
    pair.setAttribute(
      "label",
      t("fighter.pictures.numbersOf", "Numbers of {{name}}", {
        name: context.nameOf(ref),
      }),
    );
    pair.setAttribute("first", String(ref.group));
    pair.setAttribute("second", String(ref.image));
    pair.setAttribute("first-label", t("fighter.pictures.group", "Group"));
    pair.setAttribute("second-label", t("fighter.pictures.image", "Image"));
    pair.setAttribute("min", "0");
    pair.addEventListener("wuik-change", (event) => {
      const { first, second } = (
        event as CustomEvent<{ first: string; second: string }>
      ).detail;
      renameNumbers(ref, first, second, pair);
    });
    return pair;
  }

  function renameNumbers(
    ref: PictureRef,
    first: string,
    second: string,
    pair: HTMLElement,
  ): void {
    const reading = context.read();
    if (reading === null) return;
    const to = {
      group: first.trim() === "" ? Number.NaN : Number(first),
      image: second.trim() === "" ? Number.NaN : Number(second),
    };
    const pictures = {
      sheet: reading.doc.character.sprites,
      spriteEdits: reading.doc.spriteEdits,
    };
    const problem = renumberProblem(pictures, ref, to);
    if (problem === "taken") {
      pair.setAttribute(
        "error",
        t("fighter.pictures.taken", "Another picture has these numbers."),
      );
      return;
    }
    if (problem !== null) {
      pair.setAttribute(
        "error",
        t("fighter.pictures.notNumbers", "Two whole numbers, from 0 to 65535."),
      );
      return;
    }
    pair.removeAttribute("error");
    if (to.group === ref.group && to.image === ref.image) return;
    context.focusNext(`numbers:${refKey(to)}`);
    context.apply(
      changeNumbers(reading.doc, ref, to),
      t("history.fighterNumbers", "picture numbers"),
    );
  }

  function pictureCard(
    reading: FighterReading,
    seat: Seat,
    current: string,
    focusKey?: string,
  ): HTMLElement {
    const card = make("li", "fighter-picture");
    card.dataset.picture = refKey(seat.ref);
    card.draggable = true;
    card.addEventListener("dragstart", (event) => {
      dragged = seat;
      event.dataTransfer?.setData("text/plain", refKey(seat.ref));
    });
    card.addEventListener("dragend", () => {
      dragged = null;
    });
    card.append(
      context.thumbnail(seat.ref),
      make("span", "fighter-picture__name", context.nameOf(seat.ref)),
      numbersOf(reading, seat.ref),
      useSelect(reading, seat, current, focusKey),
    );
    return card;
  }

  function cutOf(image: DecodedImage): DecodedImage | null {
    const known = cuts.get(image.pixels);
    if (known?.options === cutting) return known.cut;
    const cut = cutBackground(image, cutting);
    cuts.set(image.pixels, { options: cutting, cut });
    return cut;
  }

  /** The pictures with a plain background, a few of them before and after, and the click that cuts it out of all. */
  function renderBackground({ doc }: FighterReading): void {
    background.replaceChildren();
    const opaque = opaquePictures(doc).filter((edit) => cutOf(edit) !== null);
    if (opaque.length === 0) return;
    const title = tCount("fighter.background.title", opaque.length, {
      one: "{{count}} picture has a plain background",
      other: "{{count}} pictures have a plain background",
    });
    const shown = opaque.slice(0, PREVIEWED);
    const previews = make("div", "fighter-background__previews");
    const drawPreviews = () =>
      previews.replaceChildren(...shown.map((edit) => previewOf(edit)));
    drawPreviews();

    const slider = document.createElement("wuik-slider");
    slider.dataset.field = "fighter-tolerance";
    slider.dataset.focus = "tolerance";
    slider.setAttribute("min", String(TOLERANCE.min));
    slider.setAttribute("max", String(TOLERANCE.max));
    slider.setAttribute("value", String(cutting.tolerance));
    const caption = t(
      "fighter.background.tolerance",
      "Take colours near that of the corners too",
    );
    slider.setAttribute("label", caption);
    const follow = (event: Event) => {
      const { value } = (event as CustomEvent<{ value: number }>).detail;
      cutting = { ...cutting, tolerance: Number(value) };
    };
    slider.addEventListener("wuik-input", (event) => {
      follow(event);
      drawPreviews();
    });
    const again = (focusKey: string) => {
      const now = context.read();
      if (now !== null) renderBackground(now);
      background
        .querySelector<HTMLElement>(`[data-focus="${focusKey}"]`)
        ?.focus();
    };
    slider.addEventListener("wuik-change", (event) => {
      follow(event);
      again("tolerance");
    });
    const range = make("div", "fighter-background__range");
    const shownCaption = make("span", "fighter-attack__caption", caption);
    // The slider says it itself to a screen reader.
    shownCaption.setAttribute("aria-hidden", "true");
    range.append(shownCaption, slider);

    const holes = document.createElement("wuik-checkbox");
    holes.dataset.field = "fighter-holes";
    holes.dataset.focus = "holes";
    holes.toggleAttribute("checked", cutting.holes);
    holes.setAttribute(
      "label",
      t("fighter.background.holes", "In closed gaps too, as between the legs"),
    );
    holes.addEventListener("wuik-change", (event) => {
      const { checked } = (event as CustomEvent<{ checked: boolean }>).detail;
      cutting = { ...cutting, holes: checked };
      again("holes");
    });

    const cutAll = makeButton(
      "fighter-cut-background",
      "secondary",
      tCount("fighter.background.cut", opaque.length, {
        one: "Cut it out of {{count}} picture",
        other: "Cut it out of the {{count}} pictures",
      }),
    );
    cutAll.dataset.focus = "cut-background";
    cutAll.addEventListener("click", cutBackgrounds);
    const row = make("div", "fighter-background__row");
    row.append(range, holes, cutAll);
    background.append(
      make("h3", "fighter-waiting__title", title),
      make(
        "p",
        "fighter-place__text",
        t(
          "fighter.background.hint",
          "The colour of the corners is cut out from the edges inwards. What it gives, before and after:",
        ),
      ),
      previews,
      row,
    );
  }

  function previewOf(image: DecodedImage & PictureRef): HTMLElement {
    const pair = make("figure", "fighter-background__preview");
    const before = makeThumbnail();
    const after = makeThumbnail();
    after.classList.add("fighter-thumb--cut");
    fillThumbnail(before, image, context.drawPixels);
    const cut = cutOf(image);
    if (cut !== null) fillThumbnail(after, cut, context.drawPixels);
    pair.append(before, after, make("figcaption", "", context.nameOf(image)));
    return pair;
  }

  function cutBackgrounds(): void {
    const reading = context.read();
    if (reading === null) return;
    const pixels = new Map<Uint8Array, Uint8Array>();
    for (const edit of opaquePictures(reading.doc)) {
      const cut = cutOf(edit);
      if (cut === null) continue;
      pixels.set(edit.pixels, cut.pixels);
      context.keepFileName(edit.pixels, cut.pixels);
    }
    status.textContent = tCount("fighter.background.done", pixels.size, {
      one: "The background of {{count}} picture is cut out. Undo puts it back.",
      other:
        "The background of {{count}} pictures is cut out. Undo puts it back.",
    });
    context.focusNext("waiting:0", "turn-pictures");
    context.apply(
      replacePixels(reading.doc, pixels),
      t("history.fighterBackground", "backgrounds cut out"),
    );
  }

  function turnPictures(): void {
    const reading = context.read();
    if (reading === null) return;
    const count = turnable(reading.doc);
    const change = turnAll(reading.doc);
    reading.doc.spriteEdits.forEach((edit, index) => {
      const next = change.spriteEdits?.[index];
      if (!("pixels" in edit) || next === undefined) return;
      if ("pixels" in next) context.keepFileName(edit.pixels, next.pixels);
    });
    status.textContent = tCount("fighter.pictures.turned", count, {
      one: "{{count}} picture looks the other way, its boxes with it.",
      other: "{{count}} pictures look the other way, their boxes with them.",
    });
    context.focusNext("turn-pictures");
    context.apply(change, t("history.fighterTurn", "pictures turned"));
  }

  function renderWaiting(reading: FighterReading): void {
    waiting.replaceChildren();
    const refs = waitingPictures(reading.doc);
    if (refs.length === 0) return;
    const toPlace = refs.filter((ref) => waitingUse(ref) === null);
    const title =
      toPlace.length > 0
        ? tCount("fighter.pictures.waiting", toPlace.length, {
            one: "{{count}} picture to place: say what it is, or drag it on a line below",
            other:
              "{{count}} pictures to place: say what each one is, or drag it on a line below",
          })
        : t(
            "fighter.pictures.allPlaced",
            "Every picture is placed. These wait for their attack to be made, in part 2.",
          );
    waiting.append(make("h3", "fighter-waiting__title", title));
    const list = make("ul", "fighter-pictures");
    // Those still to place first, then those waiting for an attack.
    const inOrder = [
      ...toPlace,
      ...refs.filter((ref) => waitingUse(ref) !== null),
    ];
    list.append(
      ...inOrder.map((ref, index) =>
        pictureCard(
          reading,
          { ref },
          waitingUse(ref) ?? "",
          // Placing one brings the next under the same keys.
          index < toPlace.length ? `waiting:${index}` : undefined,
        ),
      ),
    );
    waiting.append(list);
  }

  function renderTools(reading: FighterReading): void {
    tools.replaceChildren();
    const hasPictures = [...reading.roster.values()].some(
      (place) => place.own.length > 0,
    );
    places.hidden = !hasPictures && waitingPictures(reading.doc).length === 0;
    if (places.hidden) return;
    const missing = missingAnimations(reading.roster);
    if (missing.length > 0 && hasPictures) {
      const complete = makeButton(
        "fighter-make-missing",
        "secondary",
        tCount("fighter.pictures.makeMissing", missing.length, {
          one: "Make the {{count}} missing animation",
          other: "Make the {{count}} missing animations",
        }),
      );
      complete.title = missing.join(", ");
      complete.addEventListener("click", () => {
        const now = context.read();
        if (now === null) return;
        context.apply(
          makeMissing(now.doc),
          t("history.fighterAnimations", "animations made"),
        );
      });
      tools.append(complete);
    }
    const count = turnable(reading.doc);
    if (count > 0) {
      const turn = makeButton(
        "fighter-turn-pictures",
        "secondary",
        tCount("fighter.pictures.turn", count, {
          one: "It faces left: turn {{count}} picture",
          other: "They face left: turn the {{count}} pictures",
        }),
      );
      turn.dataset.focus = "turn-pictures";
      turn.addEventListener("click", turnPictures);
      tools.append(turn);
    }
    const numbers = document.createElement("wuik-switch");
    numbers.dataset.field = "fighter-edit-numbers";
    numbers.dataset.focus = "edit-numbers";
    numbers.toggleAttribute("checked", editNumbers);
    numbers.setAttribute(
      "label",
      t("fighter.pictures.editNumbers", "Change the numbers myself"),
    );
    numbers.addEventListener("wuik-change", (event) => {
      editNumbers = (event as CustomEvent<{ checked: boolean }>).detail.checked;
      const now = context.read();
      if (now === null) return;
      renderWaiting(now);
      renderPlaces(now);
    });
    tools.append(numbers);
  }

  /** What stands in for a place, and what to do about it. */
  function standInText(reading: PlaceReading): string {
    const [first] = reading.shown;
    if (reading.place.optional) {
      return t(
        "fighter.pictures.optional",
        "No picture: the game shows the walk. Add some if the fighter runs another way.",
      );
    }
    if (first === undefined || reading.from === undefined) {
      return t("fighter.pictures.none", "No picture yet.");
    }
    return t(
      "fighter.pictures.madeFrom",
      "Made from {{name}}: give it its own picture.",
      { name: context.nameOf(first) },
    );
  }

  function placeRow(reading: FighterReading, place: PlaceReading): HTMLElement {
    const id = place.place.id;
    const row = make("li", "fighter-place");
    row.dataset.place = id;
    row.classList.toggle("fighter-place--empty", place.own.length === 0);
    const head = make("div", "fighter-place__head");
    head.append(make("h3", "fighter-place__name", placeName(id)));
    const add = document.createElement("wuik-file-button");
    add.setAttribute("accept", ACCEPT);
    add.setAttribute("multiple", "");
    add.dataset.action = "fighter-add-pictures";
    // Eleven buttons read the same: each says which place it is of to a screen reader.
    add.append(
      t("fighter.pictures.add", "Add pictures"),
      make("span", "visually-hidden", ` (${placeName(id)})`),
    );
    add.addEventListener("wuik-files-selected", (event) => {
      const { files } = (event as CustomEvent<{ files: File[] }>).detail;
      void bringIn(files, id);
    });
    head.append(add);
    row.append(head);

    if (place.own.length === 0) {
      const standIn = make("div", "fighter-place__stand-in");
      const [first] = place.shown;
      if (first !== undefined && !place.place.optional) {
        standIn.append(context.thumbnail(first));
      }
      standIn.append(make("p", "fighter-place__text", standInText(place)));
      row.append(standIn);
    } else {
      const list = make("ul", "fighter-pictures");
      list.append(
        ...place.own.map((ref, index) =>
          placedPicture(reading, place, ref, index),
        ),
      );
      row.append(list);
    }
    row.append(animationsOf(place));
    acceptDrops(row, id);
    return row;
  }

  function placedPicture(
    reading: FighterReading,
    place: PlaceReading,
    ref: PictureRef,
    index: number,
  ): HTMLElement {
    const id = place.place.id;
    const card = pictureCard(reading, { ref, from: id }, id);
    const mainByHand = place.animations.some(
      (a) => a.number === place.place.main && a.status === "byHand",
    );
    if (index === 0 || mainByHand) return card;
    const earlier = makeButton("fighter-earlier", "ghost", "←");
    earlier.setAttribute("icon", "");
    earlier.dataset.focus = `earlier:${refKey(ref)}`;
    const label = t("fighter.pictures.earlier", "Show {{name}} earlier", {
      name: context.nameOf(ref),
    });
    earlier.setAttribute("aria-label", label);
    earlier.title = label;
    earlier.addEventListener("click", () => {
      const now = context.read();
      if (now === null) return;
      context.focusNext(`earlier:${refKey(ref)}`, `use:${refKey(ref)}`);
      context.apply(
        showEarlier(now.doc, id, ref),
        t("history.fighterOrder", "order of the pictures"),
      );
    });
    card.append(earlier);
    return card;
  }

  /** The numbers of the animations a place makes, each opening the Animations section on it. */
  function animationsOf(place: PlaceReading): HTMLElement {
    const line = make("div", "fighter-place__animations");
    const present = place.animations
      .filter((a) => a.status !== "missing")
      .sort((a, b) => a.number - b.number);
    if (present.length > 0) {
      line.append(
        make(
          "span",
          "fighter-place__caption",
          tCount("fighter.pictures.animations", present.length, {
            one: "Animation",
            other: "Animations",
          }),
        ),
      );
    }
    for (const { number } of present) {
      const tag = document.createElement("wuik-tag");
      tag.setAttribute("interactive", "");
      tag.dataset.action = "fighter-open-animation";
      tag.dataset.number = String(number);
      tag.textContent = String(number);
      tag.addEventListener("click", () => context.openAnimation(number));
      line.append(tag);
    }
    const byHand = place.animations.filter((a) => a.status === "byHand");
    if (byHand.length === 0) return line;
    line.append(
      make(
        "span",
        "fighter-place__by-hand",
        t(
          "fighter.pictures.byHand",
          "Changed by hand, left as they are: {{numbers}}.",
          { numbers: byHand.map((a) => a.number).join(", ") },
        ),
      ),
    );
    const again = makeButton(
      "fighter-remake",
      "ghost",
      t("fighter.pictures.remake", "Make them again from the pictures"),
    );
    again.addEventListener("click", () => {
      const now = context.read();
      if (now === null) return;
      context.apply(
        remakePlace(now.doc, place.place.id),
        t("history.fighterAnimations", "animations made"),
      );
    });
    line.append(again);
    return line;
  }

  function acceptDrops(row: HTMLElement, id: PlaceId): void {
    row.addEventListener("dragover", (event) => {
      event.preventDefault();
      row.classList.add("fighter-place--over");
    });
    row.addEventListener("dragleave", () =>
      row.classList.remove("fighter-place--over"),
    );
    row.addEventListener("drop", (event) => {
      event.preventDefault();
      row.classList.remove("fighter-place--over");
      const files = [...(event.dataTransfer?.files ?? [])];
      if (files.length > 0) {
        void bringIn(files, id);
        return;
      }
      const seat = dragged;
      dragged = null;
      if (seat !== null) sayWhatItIs(seat, id);
    });
  }

  function renderPlaces(reading: FighterReading): void {
    places.replaceChildren(
      ...[...reading.roster.values()].map((place) => placeRow(reading, place)),
    );
  }

  return {
    element: panel.element,
    render(reading) {
      madeOptions = new Map();
      panel.setText(
        t("fighter.pictures.title", "1. Pictures"),
        t(
          "fighter.pictures.hint",
          "Choose all the pictures of your fighter at once, transparent around it or on a plain background. Say what each one is; the app numbers them and makes the animations the game asks for.",
        ),
      );
      prompt.textContent = t(
        "fighter.pictures.drop",
        "Drop your pictures here, or click to choose them",
      );
      renderBackground(reading);
      renderWaiting(reading);
      renderTools(reading);
      renderPlaces(reading);
    },
    destroy: () => failure.destroy(),
  };
}
