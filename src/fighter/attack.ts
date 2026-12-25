// An attack made in one step (backlog item 037): its animation, its state with
// the HitDef that strikes and the ChangeState that ends it, its command and the
// line of state -1 that leads to it. The three strengths are ordinary values
// of the genre, not those of a game's character.
import { addLinkedChange } from "../commands/command-logic.ts";
import type {
  Animation,
  ClsnBox,
  Command,
  CommandFile,
  Controller,
  Frame,
  StateDef,
} from "../wasm/types.ts";
import {
  type AttackKind,
  type PictureRef,
  plainFrame,
  plainLetters,
} from "./places.ts";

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

/** The keys before the button, as a `.cmd` writes them. */
const MOTION_KEYS: Readonly<Record<Motion, string>> = {
  none: "",
  quarterForward: "~D, DF, F, ",
  quarterBack: "~D, DB, B, ",
  dragon: "~F, D, DF, ",
  forwardTwice: "F, F, ",
};

interface StrengthValues {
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

/** The first number of each kind, then every ten: 200, 210... as characters usually have them. */
const FIRST_NUMBER: Readonly<Record<AttackKind, number>> = {
  punch: 200,
  kick: 230,
  special: 1000,
};
const NUMBER_STEP = 10;

/** The next number no state and no animation uses, for an attack of this kind. */
export function nextAttackNumber(
  kind: AttackKind,
  animations: readonly Animation[],
  states: readonly StateDef[],
): number {
  const used = new Set([
    ...animations.map((a) => a.number),
    ...states.map((s) => s.number),
  ]);
  let number = FIRST_NUMBER[kind];
  while (used.has(number)) number += NUMBER_STEP;
  return number;
}

/** The name of the command: what the `.cmd` can write between quotes, and no other command has. */
export function commandNameFor(
  name: string,
  commands: readonly Command[],
): string {
  const plain = plainLetters(name)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const base = plain === "" ? "attack" : plain;
  const taken = new Set(commands.map((command) => command.name));
  let candidate = base;
  for (let n = 2; taken.has(candidate); n++) candidate = `${base}-${n}`;
  return candidate;
}

export function attackInput(motion: Motion, button: Button): string {
  return MOTION_KEYS[motion] + button;
}

export interface AttackPlan {
  name: string;
  number: number;
  pictures: readonly PictureRef[];
  /** Which of the pictures is the blow, from 0. */
  blow: number;
  hitBox: ClsnBox;
  bodyBox: (ref: PictureRef) => ClsnBox[];
  motion: Motion;
  button: Button;
  strength: Strength;
}

/** The frames of an attack and which one strikes, from 1 as `AnimElem` counts. */
export function attackFrames(plan: AttackPlan): {
  frames: Frame[];
  element: number;
} {
  const values = STRENGTH_VALUES[plan.strength];
  const frame = (ref: PictureRef, time: number): Frame => ({
    ...plainFrame(ref, time),
    clsn2: structuredClone(plan.bodyBox(ref)),
  });
  const blowPicture = plan.pictures[plan.blow];
  const before = plan.pictures.slice(0, plan.blow);
  // A blow with no picture before it still takes a moment to come: the game
  // would strike on the tick the button is pressed.
  const windUp = before.length > 0 ? before : [blowPicture];
  const after = plan.pictures.slice(plan.blow + 1);
  // And with none after it, the fighter goes back the way it came.
  const wayBack = after.length > 0 ? after : [...windUp].reverse();
  const blow = {
    ...frame(blowPicture, values.blow),
    clsn1: [{ ...plan.hitBox }],
  };
  return {
    frames: [
      ...windUp.map((ref) => frame(ref, values.before)),
      blow,
      ...wayBack.map((ref) => frame(ref, values.after)),
    ],
    element: windUp.length + 1,
  };
}

function hitDef(plan: AttackPlan, element: number): Controller {
  const values = STRENGTH_VALUES[plan.strength];
  const height = Math.round((plan.hitBox.top + plan.hitBox.bottom) / 2);
  const attribute = plan.motion === "none" ? "NA" : "SA";
  return {
    type: "HitDef",
    triggers: [`AnimElem = ${element}`],
    parameters: {
      attr: `S, ${attribute}`,
      damage: String(values.damage),
      animtype: values.animType,
      guardflag: "MA",
      hitflag: "MAF",
      pausetime: `${values.pause}, ${values.pause}`,
      sparkno: String(values.spark),
      sparkxy: `-10, ${height}`,
      "ground.type": "High",
      "ground.slidetime": String(values.slide),
      "ground.hittime": String(values.hitTime),
      "ground.velocity": values.push,
      "air.velocity": `${values.push}, -4`,
    },
  };
}

export interface Attack {
  animation: Animation;
  state: StateDef;
  command: Command;
}

export function buildAttack(
  plan: AttackPlan,
  commands: readonly Command[],
): Attack {
  const { frames, element } = attackFrames(plan);
  return {
    animation: { number: plan.number, loopStart: 0, frames },
    state: {
      number: plan.number,
      type: "S",
      moveType: "A",
      physics: "S",
      anim: plan.number,
      ctrl: false,
      powerAdd: 0,
      juggle: 0,
      faceP2: false,
      hitDefPersist: false,
      moveHitPersist: false,
      hitCountPersist: false,
      sprPriority: 2,
      // Without a `ctrl = 0` line the player keeps control and cuts the attack.
      written: { ctrl: "0" },
      controllers: [
        hitDef(plan, element),
        {
          type: "ChangeState",
          triggers: ["AnimTime = 0"],
          parameters: { value: "0", ctrl: "1" },
        },
      ],
    },
    command: {
      name: commandNameFor(plan.name, commands),
      input: attackInput(plan.motion, plan.button),
      time: 0,
      bufferTime: 0,
    },
  };
}

/**
 * The commands with the attack's own and its line in state -1. An attack with
 * a motion is checked before the others: its button alone is the command of
 * another attack, and the first line that holds wins.
 */
export function addAttackCommand(
  file: CommandFile,
  attack: Attack,
  motion: Motion,
): CommandFile {
  return {
    ...file,
    commands: [...file.commands, attack.command],
    states: addLinkedChange(
      file.states,
      attack.command.name,
      attack.state.number,
      { conditions: "statetype != A && ctrl", first: motion !== "none" },
    ),
  };
}

export interface KnownAttack {
  state: StateDef;
  /** The commands of state -1 that lead to it. */
  commands: Command[];
}

const COMMAND_IN_TRIGGER = /command\s*=\s*"([^"]*)"/g;

/** The attacks a character has: its attacking states, and the commands that lead to each. */
export function knownAttacks(
  states: readonly StateDef[],
  file: CommandFile,
): KnownAttack[] {
  const changes = file.states.flatMap((def) =>
    def.controllers.filter((c) => c.type === "ChangeState"),
  );
  return states
    .filter((state) => state.moveType === "A")
    .map((state) => {
      const names = new Set(
        changes
          .filter((c) => c.parameters.value?.trim() === String(state.number))
          .flatMap((c) => c.triggers)
          .flatMap((text) =>
            [...text.matchAll(COMMAND_IN_TRIGGER)].map((match) => match[1]),
          ),
      );
      return {
        state,
        commands: file.commands.filter((command) => names.has(command.name)),
      };
    });
}
