// A box belongs to a picture (backlog item 037): wherever the picture shows, in
// any animation this screen looks after, the box is the same, so it is accepted
// and moved once. A frame whose box was changed on its own in the Animations
// screen keeps it.
import type { Animation, ClsnBox, Frame, StateDef } from "../wasm/types.ts";
import { flyingAnimations } from "./attack.ts";
import type { PictureRef } from "./places.ts";
import { RECIPES } from "./places.ts";
import { refKey, sameRef } from "./roster.ts";

const ROSTER_NUMBERS = new Set(RECIPES.map((recipe) => recipe.number));

/** The numbers of the animations whose boxes this screen shows: the places' and the attacks'. */
export function boxedAnimations(
  animations: readonly Animation[],
  states: readonly StateDef[],
): Animation[] {
  const attacks = new Set([
    ...states.filter((s) => s.moveType === "A").map((s) => s.anim),
    ...flyingAnimations(states),
  ]);
  return animations.filter(
    (a) => ROSTER_NUMBERS.has(a.number) || attacks.has(a.number),
  );
}

export type BoxKind = "clsn1" | "clsn2";

export interface PictureBoxes {
  ref: PictureRef;
  /** The boxes of the first frame that has some, for each kind. */
  clsn1: ClsnBox[];
  clsn2: ClsnBox[];
  /** How many frames show the picture with no body box. */
  framesWithoutBody: number;
}

/** Every picture the animations show, in the order they are met, with its boxes. */
export function readPictureBoxes(
  animations: readonly Animation[],
): PictureBoxes[] {
  const found = new Map<string, PictureBoxes>();
  for (const animation of animations) {
    for (const frame of animation.frames) {
      if (frame.pose !== undefined || frame.group < 0) continue;
      const key = refKey(frame);
      const entry = found.get(key) ?? {
        ref: { group: frame.group, image: frame.image },
        clsn1: [],
        clsn2: [],
        framesWithoutBody: 0,
      };
      if (entry.clsn1.length === 0) entry.clsn1 = frame.clsn1;
      if (entry.clsn2.length === 0) entry.clsn2 = frame.clsn2;
      if (frame.clsn2.length === 0) entry.framesWithoutBody++;
      found.set(key, entry);
    }
  }
  return [...found.values()];
}

function mapFrames(
  animations: readonly Animation[],
  numbers: ReadonlySet<number>,
  change: (frame: Frame) => Frame,
): Animation[] {
  return animations.map((animation) =>
    numbers.has(animation.number)
      ? { ...animation, frames: animation.frames.map(change) }
      : animation,
  );
}

/** Gives the body box of its picture to every frame that has none. */
export function fillBodyBoxes(
  animations: readonly Animation[],
  numbers: ReadonlySet<number>,
  bodyBox: (ref: PictureRef) => ClsnBox[],
): Animation[] {
  return mapFrames(animations, numbers, (frame) =>
    frame.clsn2.length > 0 || frame.pose !== undefined
      ? frame
      : { ...frame, clsn2: structuredClone(bodyBox(frame)) },
  );
}

/** Replaces the boxes of a picture, wherever it shows with the boxes it had (or, for a body, with none). */
export function setPictureBoxes(
  animations: readonly Animation[],
  numbers: ReadonlySet<number>,
  ref: PictureRef,
  kind: BoxKind,
  before: readonly ClsnBox[],
  after: readonly ClsnBox[],
): Animation[] {
  const had = JSON.stringify(before);
  return mapFrames(animations, numbers, (frame) => {
    if (!sameRef(frame, ref) || frame.pose !== undefined) return frame;
    const same = JSON.stringify(frame[kind]) === had;
    const empty = kind === "clsn2" && frame.clsn2.length === 0;
    if (!same && !empty) return frame;
    return { ...frame, [kind]: structuredClone([...after]) };
  });
}
