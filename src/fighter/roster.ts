// The animations of a fighter read as places ("Walking: these two pictures")
// and written back when a picture is placed (backlog item 037). Nothing is kept
// beside the character: which pictures a place has, and which animations the
// app made, are read from the animations themselves, so a character opened
// again, an Undo or a change made in the Animations screen all show as they
// are. An animation that is not what its place's pictures give was changed by
// hand, and is never rewritten without being asked.
import type { Animation, ClsnBox, Frame } from "../wasm/types.ts";
import {
  type AnimationRecipe,
  PLACES,
  type PictureRef,
  type Place,
  type PlaceId,
  RECIPES,
  framesOf,
  placeOf,
} from "./places.ts";

export function sameRef(a: PictureRef, b: PictureRef): boolean {
  return a.group === b.group && a.image === b.image;
}

export function refKey(ref: PictureRef): string {
  return `${ref.group},${ref.image}`;
}

function refOf(frame: PictureRef): PictureRef {
  return { group: frame.group, image: frame.image };
}

export type AnimationStatus = "made" | "byHand" | "missing";

export interface PlaceReading {
  place: Place;
  /** The pictures given to this place, in order. */
  own: PictureRef[];
  /** The pictures its animations show: its own, else those of the place standing in for it. */
  shown: PictureRef[];
  /** The place whose pictures stand in for it; absent when it has its own or nothing stands in. */
  from?: PlaceId;
  animations: { number: number; status: AnimationStatus }[];
}

export type Roster = ReadonlyMap<PlaceId, PlaceReading>;

type Exists = (ref: PictureRef) => boolean;

function taken(
  pictures: readonly PictureRef[],
  take: "all" | "first" | "last",
): PictureRef[] {
  if (take === "first") return pictures.slice(0, 1);
  if (take === "last") return pictures.slice(-1);
  return [...pictures];
}

/** Whether the two show the same pictures for the same time; boxes are not compared, they are the maker's. */
function showsTheSame(animation: Animation, frames: readonly Frame[]): boolean {
  if (animation.loopStart !== 0) return false;
  if (animation.frames.length !== frames.length) return false;
  return animation.frames.every((frame, index) => {
    const other = frames[index];
    return (
      sameRef(frame, other) &&
      frame.time === other.time &&
      frame.x === 0 &&
      frame.y === 0 &&
      frame.flip === "" &&
      frame.blend === "" &&
      frame.pose === undefined
    );
  });
}

/** An animation with nothing to see: no frame, or only pictures the character does not have. */
function isBlank(animation: Animation, exists: Exists): boolean {
  return animation.frames.every(
    (frame) => frame.pose === undefined && !exists(frame),
  );
}

function distinctPictures(animation: Animation, exists: Exists): PictureRef[] {
  const found: PictureRef[] = [];
  for (const frame of animation.frames) {
    if (!exists(frame)) continue;
    if (found.some((ref) => sameRef(ref, frame))) continue;
    found.push(refOf(frame));
  }
  return found;
}

function recipesOf(place: PlaceId): AnimationRecipe[] {
  return RECIPES.filter((recipe) => recipe.place === place);
}

function mainRecipe(place: Place): AnimationRecipe {
  const recipe = RECIPES.find((r) => r.number === place.main);
  if (recipe === undefined) throw new Error(`no recipe for ${place.main}`);
  return recipe;
}

type OwnPictures = ReadonlyMap<PlaceId, readonly PictureRef[]>;

/** What `place` shows given the pictures of every place, following who stands in for whom. */
function resolve(
  place: Place,
  own: OwnPictures,
): { shown: PictureRef[]; from?: PlaceId } {
  const pictures = own.get(place.id) ?? [];
  if (pictures.length > 0) return { shown: [...pictures] };
  if (place.fallback === undefined) return { shown: [] };
  const other = placeOf(place.fallback.place);
  const inherited = resolve(other, own);
  const shown = taken(inherited.shown, place.fallback.take);
  if (shown.length === 0) return { shown };
  return { shown, from: inherited.from ?? other.id };
}

/** Reads the places from the animations. `exists` says whether the character has a sprite. */
export function readRoster(
  animations: readonly Animation[],
  exists: Exists,
): Roster {
  const byNumber = new Map(animations.map((a) => [a.number, a]));
  const own = new Map<PlaceId, PictureRef[]>();
  const roster = new Map<PlaceId, PlaceReading>();
  for (const place of PLACES) {
    const main = byNumber.get(place.main);
    if (main !== undefined && !isBlank(main, exists)) {
      const standIn = framesOf(mainRecipe(place), resolve(place, own).shown);
      if (!showsTheSame(main, standIn)) {
        own.set(place.id, distinctPictures(main, exists));
      }
    }
    const { shown, from } = resolve(place, own);
    roster.set(place.id, {
      place,
      own: own.get(place.id) ?? [],
      shown,
      from,
      animations: recipesOf(place.id).map((recipe) => {
        const animation = byNumber.get(recipe.number);
        if (animation === undefined || isBlank(animation, exists)) {
          return { number: recipe.number, status: "missing" as const };
        }
        const made = showsTheSame(animation, framesOf(recipe, shown));
        return {
          number: recipe.number,
          status: made ? ("made" as const) : ("byHand" as const),
        };
      }),
    });
  }
  return roster;
}

/** The boxes a frame of `ref` starts with: those it had in this animation, else the body boxes it has in any other. */
function boxesFor(
  ref: PictureRef,
  previous: Animation | undefined,
  animations: readonly Animation[],
): { clsn1: ClsnBox[]; clsn2: ClsnBox[] } {
  const before = previous?.frames.find((frame) => sameRef(frame, ref));
  if (before !== undefined) {
    return structuredClone({ clsn1: before.clsn1, clsn2: before.clsn2 });
  }
  for (const animation of animations) {
    const other = animation.frames.find(
      (frame) => sameRef(frame, ref) && frame.clsn2.length > 0,
    );
    if (other !== undefined) {
      return { clsn1: [], clsn2: structuredClone(other.clsn2) };
    }
  }
  return { clsn1: [], clsn2: [] };
}

export interface PlaceChange {
  /** The new pictures of these places, in order; the others keep theirs. */
  pictures: ReadonlyMap<PlaceId, readonly PictureRef[]>;
  /** Places whose animations are made again even when they were changed by hand. */
  remake?: ReadonlySet<PlaceId>;
  /** Makes every animation that is missing; without it they are made only while none was changed by hand (a fighter made here). */
  makeMissing?: boolean;
}

/** A changed-by-hand animation follows its place as little as it can: a new picture is added at its end, one taken away goes with its frames. */
function amendByHand(
  animation: Animation,
  isMain: boolean,
  before: readonly PictureRef[],
  after: readonly PictureRef[],
  animations: readonly Animation[],
): Animation {
  const gone = before.filter((ref) => !after.some((o) => sameRef(o, ref)));
  const added = after.filter((ref) => !before.some((o) => sameRef(o, ref)));
  let frames = animation.frames.filter(
    (frame) => !gone.some((ref) => sameRef(ref, frame)),
  );
  if (isMain) {
    const time = Math.max(1, animation.frames.at(-1)?.time ?? 1);
    const more = added.map((ref) => ({
      ...framesOf({ number: 0, place: "stand", use: "all", time }, [ref])[0],
      ...boxesFor(ref, animation, animations),
    }));
    frames = [...frames, ...more];
  }
  // An animation of no frame would play the next one of the file.
  if (frames.length === 0) return animation;
  const loopStart = Math.min(
    animation.loopStart,
    Math.max(0, frames.length - 1),
  );
  return { ...animation, frames, loopStart };
}

/** The animations after `change`. Never mutates `animations`; the numbers no place uses are left as they are. */
export function changePlaces(
  animations: readonly Animation[],
  exists: Exists,
  change: PlaceChange,
): Animation[] {
  const before = readRoster(animations, exists);
  const own = new Map<PlaceId, readonly PictureRef[]>(
    PLACES.map((place) => [place.id, before.get(place.id)?.own ?? []]),
  );
  for (const [place, pictures] of change.pictures) own.set(place, pictures);

  const readings = [...before.values()];
  const anyByHand = readings.some((reading) =>
    reading.animations.some((a) => a.status === "byHand"),
  );
  const makeMissing = change.makeMissing ?? !anyByHand;

  const next = new Map(animations.map((a) => [a.number, a]));
  for (const reading of readings) {
    const { place } = reading;
    const asked = change.pictures.has(place.id);
    const remake = change.remake?.has(place.id) ?? false;
    const after = resolve(place, own).shown;
    const nothingOfItsOwn =
      place.optional === true && (own.get(place.id)?.length ?? 0) === 0;
    for (const { number, status } of reading.animations) {
      const previous = next.get(number);
      if (status === "byHand" && !remake) {
        if (asked && previous !== undefined) {
          const amended = amendByHand(
            previous,
            number === place.main,
            reading.own,
            own.get(place.id) ?? [],
            animations,
          );
          next.set(number, amended);
        }
        continue;
      }
      if (status === "missing" && !makeMissing && !asked && !remake) continue;
      const recipe = recipesOf(place.id).find((r) => r.number === number);
      if (recipe === undefined) continue;
      const frames = nothingOfItsOwn ? [] : framesOf(recipe, after);
      if (frames.length === 0) {
        // Nothing to make it from any more: what the app made goes away.
        if (status === "made") next.delete(number);
        continue;
      }
      next.set(number, {
        number,
        loopStart: 0,
        frames: frames.map((frame) => ({
          ...frame,
          ...boxesFor(frame, previous, animations),
        })),
      });
    }
  }
  return inFileOrder(animations, next);
}

/** The animations of `next` in the order they had, the new ones at their place by number in a list that was sorted, else at its end. */
export function inFileOrder(
  before: readonly Animation[],
  next: ReadonlyMap<number, Animation>,
): Animation[] {
  const kept = before.flatMap((a) => next.get(a.number) ?? []);
  const known = new Set(before.map((a) => a.number));
  const added = [...next.values()].filter((a) => !known.has(a.number));
  const sorted = before.every(
    (a, index) => index === 0 || before[index - 1].number <= a.number,
  );
  const all = [...kept, ...added];
  if (!sorted) return all;
  return all.sort((a, b) => a.number - b.number);
}

/** The animations the game asks for and the character lacks. */
export function missingAnimations(roster: Roster): number[] {
  const missing: number[] = [];
  for (const reading of roster.values()) {
    const nothingOfItsOwn =
      reading.place.optional === true && reading.own.length === 0;
    if (nothingOfItsOwn) continue;
    for (const animation of reading.animations) {
      if (animation.status === "missing") missing.push(animation.number);
    }
  }
  return missing.sort((a, b) => a - b);
}
