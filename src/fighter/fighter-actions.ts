// What each action of the Fighter section changes in the character: pure, one
// document change per action, so each is one undo step (backlog item 037).
import type {
  CharacterDocument,
  DocumentChange,
} from "../document/character-document.ts";
import { EMPTY_SND } from "../sounds/empty-snd.ts";
import type { AddOrReplaceSoundEdit, SoundRef } from "../sounds/sound-edits.ts";
import type { DecodedImage } from "../sprites/image-decode.ts";
import {
  type AddOrReplaceSpriteEdit,
  type SpriteEdit,
  applySpriteEdit,
  mergeSpriteGroups,
} from "../sprites/sprite-edits.ts";
import type { Animation, ClsnBox, StateDef } from "../wasm/types.ts";
import type { AttackPlan } from "./attack-plan.ts";
import { type SoundRole, setAttackSound } from "./attack-sounds.ts";
import { type Attack, addAttackCommand, buildAttack } from "./attack.ts";
import { isOpaque } from "./background.ts";
import {
  type BoxKind,
  boxedAnimations,
  fillBodyBoxes,
  setPictureBoxes,
} from "./box-assignment.ts";
import { turnPictures } from "./facing.ts";
import {
  canRenumber,
  freeImage,
  renumber,
  spriteExists,
} from "./picture-numbers.ts";
import {
  type PictureRef,
  type PlaceId,
  TO_PLACE_GROUP,
  WAITING_GROUPS,
  WAITING_USES,
  type WaitingUse,
  isWaitingGroup,
  placeOf,
} from "./places.ts";
import { PORTRAITS, type PortraitId } from "./portrait.ts";
import {
  type Roster,
  changePlaces,
  inFileOrder,
  readRoster,
  refKey,
  sameRef,
} from "./roster.ts";

/** The parts of the document these actions read. */
export type FighterDocument = Pick<
  CharacterDocument,
  "character" | "spriteEdits" | "commandFile"
>;

/** What a maker says a picture is: a place, what it waits for, or nothing yet. */
export type PictureUse = PlaceId | WaitingUse | null;

export function isWaitingUse(use: string | null): use is WaitingUse {
  return WAITING_USES.includes(use as WaitingUse);
}

function existsIn(doc: FighterDocument): (ref: PictureRef) => boolean {
  return spriteExists(doc.character.sprites, doc.spriteEdits);
}

export function rosterOf(doc: FighterDocument): Roster {
  return readRoster(doc.character.animations, existsIn(doc));
}

function groupFor(use: PictureUse): number {
  if (use === null) return TO_PLACE_GROUP;
  if (isWaitingUse(use)) return WAITING_GROUPS[use];
  return placeOf(use).group;
}

/** What a waiting picture waits for, by its group. */
export function waitingUse(ref: PictureRef): WaitingUse | null {
  const use = WAITING_USES.find((u) => WAITING_GROUPS[u] === ref.group);
  return use ?? null;
}

/** The pictures no animation shows yet: those in a waiting group, and those brought in this session. */
export function waitingPictures(doc: FighterDocument): PictureRef[] {
  const shown = new Set(
    doc.character.animations.flatMap((a) => a.frames.map(refKey)),
  );
  const added = new Set(
    doc.spriteEdits.filter((e) => e.kind === "add").map(refKey),
  );
  return mergeSpriteGroups(doc.character.sprites, doc.spriteEdits)
    .flatMap((group) => group.sprites)
    .filter((sprite) => {
      if (shown.has(refKey(sprite))) return false;
      if (sprite.group === PORTRAITS.small.group) return false;
      return isWaitingGroup(sprite.group) || added.has(refKey(sprite));
    })
    .map(({ group, image }) => ({ group, image }));
}

export interface NewPicture {
  image: DecodedImage;
  use: PictureUse;
}

/** A sprite edit that adds a picture; a fighter's picture stands on its bottom middle. */
function addEdit(ref: PictureRef, image: DecodedImage): AddOrReplaceSpriteEdit {
  return {
    kind: "add",
    ...ref,
    pixels: image.pixels,
    width: image.width,
    height: image.height,
    axisX: Math.floor(image.width / 2),
    axisY: image.height,
  };
}

/** Brings pictures in, in their order, each where its maker said, or to be placed. */
export function addPictures(
  doc: FighterDocument,
  pictures: readonly NewPicture[],
): DocumentChange {
  const roster = rosterOf(doc);
  let spriteEdits: SpriteEdit[] = [...doc.spriteEdits];
  const placed = new Map<PlaceId, PictureRef[]>();
  for (const { image, use } of pictures) {
    const ref = freeImage(doc.character.sprites, spriteEdits, groupFor(use));
    spriteEdits = applySpriteEdit(spriteEdits, addEdit(ref, image));
    if (use === null || isWaitingUse(use)) continue;
    const own = placed.get(use) ?? [...(roster.get(use)?.own ?? [])];
    placed.set(use, [...own, ref]);
  }
  if (placed.size === 0) return { spriteEdits };
  const animations = changePlaces(
    doc.character.animations,
    spriteExists(doc.character.sprites, spriteEdits),
    { pictures: placed },
  );
  return { spriteEdits, character: { animations } };
}

export interface Move {
  ref: PictureRef;
  /** The place it leaves; absent for a waiting picture. */
  from?: PlaceId;
  to: PictureUse;
}

/** Whether a picture can wait for an attack: it takes a number of its own then. */
export function canWait(doc: FighterDocument, ref: PictureRef): boolean {
  return canRenumber(doc.character.sprites, doc.spriteEdits, ref);
}

/** Says what a picture is. It takes the numbers of its new place, and the animations of both places follow. */
export function movePicture(
  doc: FighterDocument,
  { ref, from, to }: Move,
): { change: DocumentChange; ref: PictureRef } {
  const sheet = doc.character.sprites;
  let animations: Animation[] = doc.character.animations;
  let spriteEdits = doc.spriteEdits;
  if (from !== undefined) {
    const left = (rosterOf(doc).get(from)?.own ?? []).filter(
      (own) => !sameRef(own, ref),
    );
    animations = changePlaces(animations, existsIn(doc), {
      pictures: new Map([[from, left]]),
    });
  }
  let next = ref;
  const group = groupFor(to);
  if (group !== ref.group && canRenumber(sheet, spriteEdits, ref)) {
    next = freeImage(sheet, spriteEdits, group);
    const renumbered = renumber({ sheet, spriteEdits, animations }, ref, next);
    animations = renumbered.animations;
    spriteEdits = renumbered.spriteEdits;
  }
  if (to !== null && !isWaitingUse(to)) {
    const exists = spriteExists(sheet, spriteEdits);
    const own = readRoster(animations, exists).get(to)?.own ?? [];
    animations = changePlaces(animations, exists, {
      pictures: new Map([[to, [...own, next]]]),
    });
  }
  return { change: { spriteEdits, character: { animations } }, ref: next };
}

/** Shows a picture one step earlier in its place. */
export function showEarlier(
  doc: FighterDocument,
  place: PlaceId,
  ref: PictureRef,
): DocumentChange {
  const own = [...(rosterOf(doc).get(place)?.own ?? [])];
  const index = own.findIndex((other) => sameRef(other, ref));
  if (index <= 0) return {};
  own.splice(index, 1);
  own.splice(index - 1, 0, ref);
  const animations = changePlaces(doc.character.animations, existsIn(doc), {
    pictures: new Map([[place, own]]),
  });
  return { character: { animations } };
}

/** Makes every animation the game asks for that the character lacks. */
export function makeMissing(doc: FighterDocument): DocumentChange {
  const animations = changePlaces(doc.character.animations, existsIn(doc), {
    pictures: new Map(),
    makeMissing: true,
  });
  return { character: { animations } };
}

/** Makes the animations of a place again from its pictures, those changed by hand too. */
export function remakePlace(
  doc: FighterDocument,
  place: PlaceId,
): DocumentChange {
  const animations = changePlaces(doc.character.animations, existsIn(doc), {
    pictures: new Map(),
    remake: new Set([place]),
  });
  return { character: { animations } };
}

export function changeNumbers(
  doc: FighterDocument,
  from: PictureRef,
  to: PictureRef,
): DocumentChange {
  const { spriteEdits, animations } = renumber(
    {
      sheet: doc.character.sprites,
      spriteEdits: doc.spriteEdits,
      animations: doc.character.animations,
    },
    from,
    to,
  );
  return { spriteEdits, character: { animations } };
}

function boxedNumbers(doc: FighterDocument): Set<number> {
  const { animations, stateDefs } = doc.character;
  return new Set(boxedAnimations(animations, stateDefs).map((a) => a.number));
}

export function acceptBodyBoxes(
  doc: FighterDocument,
  bodyBox: (ref: PictureRef) => ClsnBox[],
): DocumentChange {
  const animations = fillBodyBoxes(
    doc.character.animations,
    boxedNumbers(doc),
    bodyBox,
  );
  return { character: { animations } };
}

export function changeBoxes(
  doc: FighterDocument,
  ref: PictureRef,
  kind: BoxKind,
  boxes: { before: readonly ClsnBox[]; after: readonly ClsnBox[] },
): DocumentChange {
  const animations = setPictureBoxes(
    doc.character.animations,
    boxedNumbers(doc),
    ref,
    kind,
    boxes.before,
    boxes.after,
  );
  return { character: { animations } };
}

/** Makes an attack; its pictures take the attack's number as their group. */
export function makeAttack(
  doc: FighterDocument,
  plan: AttackPlan,
): { change: DocumentChange; attack: Attack } {
  const sheet = doc.character.sprites;
  let spriteEdits = doc.spriteEdits;
  let animations: Animation[] = doc.character.animations;
  const formerRef = new Map<string, PictureRef>();
  const settle = (ref: PictureRef): PictureRef => {
    if (!isWaitingGroup(ref.group)) return ref;
    if (!canRenumber(sheet, spriteEdits, ref)) return ref;
    const next = freeImage(sheet, spriteEdits, plan.number);
    const renumbered = renumber({ sheet, spriteEdits, animations }, ref, next);
    spriteEdits = renumbered.spriteEdits;
    animations = renumbered.animations;
    formerRef.set(refKey(next), ref);
    return next;
  };
  /** What the plan says of a picture, by the numbers it had. */
  const asBefore = (ref: PictureRef) => formerRef.get(refKey(ref)) ?? ref;
  const { flight } = plan;
  const settled: AttackPlan = {
    ...plan,
    pictures: plan.pictures.map(settle),
    bodyBox: (ref) => plan.bodyBox(asBefore(ref)),
  };
  if (flight !== undefined) {
    settled.flight = {
      pictures: flight.pictures.map(settle),
      drawnBox: (ref) => flight.drawnBox(asBefore(ref)),
    };
  }
  const attack = buildAttack(settled, doc.commandFile.commands);
  const next = new Map(animations.map((a) => [a.number, a]));
  for (const made of attack.animations) next.set(made.number, made);
  const stateDefs: StateDef[] = [...doc.character.stateDefs, ...attack.states];
  return {
    attack,
    change: {
      spriteEdits,
      character: { animations: inFileOrder(animations, next), stateDefs },
      commandFile: addAttackCommand(doc.commandFile, attack, settled),
    },
  };
}

/** The pictures brought in this session whose pixels can be changed. */
function pictureEdits(doc: FighterDocument): AddOrReplaceSpriteEdit[] {
  return doc.spriteEdits.filter((edit) => {
    if (edit.kind !== "add" && edit.kind !== "replace") return false;
    return edit.group !== PORTRAITS.small.group;
  }) as AddOrReplaceSpriteEdit[];
}

/** The pictures the game would draw as a rectangle; a portrait is one by nature. */
export function opaquePictures(doc: FighterDocument): AddOrReplaceSpriteEdit[] {
  return pictureEdits(doc).filter(isOpaque);
}

/** Puts other pixels in pictures of the session, by the pixels they had. */
export function replacePixels(
  doc: FighterDocument,
  pixels: ReadonlyMap<Uint8Array, Uint8Array>,
): DocumentChange {
  const spriteEdits = doc.spriteEdits.map((edit) => {
    if (edit.kind !== "add" && edit.kind !== "replace") return edit;
    const next = pixels.get(edit.pixels);
    return next === undefined ? edit : { ...edit, pixels: next };
  });
  return { spriteEdits };
}

/** How many pictures `turnAll` turns. */
export function turnable(doc: FighterDocument): number {
  return pictureEdits(doc).length;
}

/** Turns every picture of the session to face the other way, with its boxes. */
export function turnAll(doc: FighterDocument): DocumentChange {
  const { spriteEdits, animations } = turnPictures(
    doc.spriteEdits,
    doc.character.animations,
  );
  return { spriteEdits, character: { animations } };
}

/** The name of the `.snd` of a character that has none: that of its `.def`. */
function soundFileName(doc: CharacterDocument): string {
  const base = (doc.files.defFileName ?? "").replace(/\.def$/i, "");
  return base === "" ? "character.snd" : `${base}.snd`;
}

/** Gives an attack one of its sounds: the sound goes in the character's file, made if it had none, and the attack plays it. */
export function giveSound(
  doc: CharacterDocument,
  number: number,
  role: SoundRole,
  edit: AddOrReplaceSoundEdit,
): DocumentChange {
  const ref: SoundRef = { group: edit.group, sample: edit.sample };
  const stateDefs = setAttackSound(doc.character.stateDefs, number, role, ref);
  const change: DocumentChange = {
    soundEdits: [...doc.soundEdits, edit],
    character: { stateDefs },
  };
  if (doc.files.snd !== undefined) return change;
  return {
    ...change,
    snd: EMPTY_SND,
    character: { stateDefs, soundFile: soundFileName(doc) },
  };
}

export type CutPortrait = {
  id: PortraitId;
  pixels: Uint8Array;
  width: number;
  height: number;
};

/** Puts portraits in the sheet, over those it had. Their corner is their axis: the game places them by it. */
export function setPortraits(
  doc: FighterDocument,
  portraits: readonly CutPortrait[],
): DocumentChange {
  const exists = existsIn(doc);
  let spriteEdits: SpriteEdit[] = [...doc.spriteEdits];
  for (const { id, pixels, width, height } of portraits) {
    const { group, image } = PORTRAITS[id];
    const edit: SpriteEdit = {
      kind: exists({ group, image }) ? "replace" : "add",
      group,
      image,
      pixels,
      width,
      height,
      axisX: 0,
      axisY: 0,
    };
    spriteEdits = applySpriteEdit(spriteEdits, edit);
  }
  return { spriteEdits };
}
