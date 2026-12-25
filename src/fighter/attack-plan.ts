// What a maker chooses of an attack (backlog items 037 and 038), and the frames
// its pictures give. The three strengths are ordinary values of the genre, not
// those of a game's character.
import type { ClsnBox, Frame } from "../wasm/types.ts";
import { type AttackKind, type PictureRef, plainFrame } from "./places.ts";

export const BUTTONS = ["a", "b", "c", "x", "y", "z"] as const;
export type Button = (typeof BUTTONS)[number];

export const MOTIONS = [
  "none",
  "quarterForward",
  "quarterBack",
  "dragon",
  "forwardTwice",
] as const;
export type Motion = (typeof MOTIONS)[number];

export const STRENGTHS = ["light", "medium", "heavy"] as const;
export type Strength = (typeof STRENGTHS)[number];

/** How an opponent can block an attack: standing or crouching, only standing (it comes from above), only crouching (it is low). */
export const BLOCKS = ["any", "standing", "crouching"] as const;
export type Block = (typeof BLOCKS)[number];

/** The keys before the button, as a `.cmd` writes them. */
export const MOTION_KEYS: Readonly<Record<Motion, string>> = {
  none: "",
  quarterForward: "~D, DF, F, ",
  quarterBack: "~D, DB, B, ",
  dragon: "~F, D, DF, ",
  forwardTwice: "F, F, ",
};

export interface StrengthValues {
  damage: number;
  animType: string;
  /** Ticks both fighters stop on a hit. */
  pause: number;
  /** Ticks the one hit slides, and stays unable to act. */
  slide: number;
  hitTime: number;
  /** How fast the one hit is pushed, in pixels a tick. */
  push: string;
  spark: number;
  /** Ticks before the blow, of the blow, and of each picture after it. */
  before: number;
  blow: number;
  after: number;
}

export const STRENGTH_VALUES: Readonly<Record<Strength, StrengthValues>> = {
  light: {
    damage: 25,
    animType: "Light",
    pause: 8,
    slide: 6,
    hitTime: 12,
    push: "-4",
    spark: 0,
    before: 3,
    blow: 4,
    after: 4,
  },
  medium: {
    damage: 50,
    animType: "Medium",
    pause: 11,
    slide: 10,
    hitTime: 15,
    push: "-5.5",
    spark: 1,
    before: 5,
    blow: 5,
    after: 6,
  },
  heavy: {
    damage: 85,
    animType: "Hard",
    pause: 14,
    slide: 14,
    hitTime: 19,
    push: "-7",
    spark: 2,
    before: 7,
    blow: 6,
    after: 9,
  },
};

/** What a projectile is made of, beside the fighter who throws it. */
export interface Flight {
  pictures: readonly PictureRef[];
  /** Where the picture is drawn, counted from its axis: the whole of it hits. */
  drawnBox: (ref: PictureRef) => ClsnBox;
}

export interface AttackPlan {
  kind: AttackKind;
  name: string;
  number: number;
  pictures: readonly PictureRef[];
  /** Which of the pictures is the blow, from 0: it hits, grabs, or lets the projectile go. */
  blow: number;
  /** Where the blow reaches out: what hits or grabs, and the hand a projectile leaves. */
  hitBox: ClsnBox;
  bodyBox: (ref: PictureRef) => ClsnBox[];
  motion: Motion;
  button: Button;
  strength: Strength;
  block: Block;
  /** For a projectile only. */
  flight?: Flight;
}

/** One frame of the fighter with its body box. */
export function bodyFrame(
  plan: AttackPlan,
  ref: PictureRef,
  time: number,
): Frame {
  return {
    ...plainFrame(ref, time),
    clsn2: structuredClone(plan.bodyBox(ref)),
  };
}

/** The frames of an attack and which one strikes, from 1 as `AnimElem` counts. */
export function attackFrames(plan: AttackPlan): {
  frames: Frame[];
  element: number;
} {
  const values = STRENGTH_VALUES[plan.strength];
  const blowPicture = plan.pictures[plan.blow];
  const before = plan.pictures.slice(0, plan.blow);
  // A blow with no picture before it still takes a moment to come: the game
  // would strike on the tick the button is pressed.
  const windUp = before.length > 0 ? before : [blowPicture];
  const after = plan.pictures.slice(plan.blow + 1);
  // And with none after it, the fighter goes back the way it came.
  const wayBack = after.length > 0 ? after : [...windUp].reverse();
  const inTheAir = plan.kind === "air";
  // In the air the blow stays out while the fighter falls on its opponent.
  const blowTime = inTheAir ? values.blow * 2 : values.blow;
  const blow = bodyFrame(plan, blowPicture, blowTime);
  if (plan.kind !== "projectile") blow.clsn1 = [{ ...plan.hitBox }];
  const recovery = wayBack.map((ref) => bodyFrame(plan, ref, values.after));
  const last = recovery.at(-1);
  // The game ends an attack in the air when the fighter lands: until then the last picture stays.
  if (inTheAir && last !== undefined) last.time = -1;
  return {
    frames: [
      ...windUp.map((ref) => bodyFrame(plan, ref, values.before)),
      blow,
      ...recovery,
    ],
    element: windUp.length + 1,
  };
}
