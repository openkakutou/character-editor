// An attack made in one step (backlog items 037 and 038): its number, its
// command, and the line of state -1 that leads to it. Its states and
// animations are made in attack-build.ts.
import { addLinkedChange } from "../commands/command-logic.ts";
import type {
  Animation,
  Command,
  CommandFile,
  Controller,
  StateDef,
} from "../wasm/types.ts";
import {
  type AttackParts,
  NUMBERS_TAKEN,
  buildParts,
  grabRange,
} from "./attack-build.ts";
import {
  type AttackPlan,
  BUTTONS,
  type Button,
  MOTION_KEYS,
  type Motion,
} from "./attack-plan.ts";
import { type AttackKind, plainLetters } from "./places.ts";

/** The first number of each kind, then every ten: 200, 210... as characters usually have them. */
const FIRST_NUMBER: Readonly<Record<AttackKind, number>> = {
  punch: 200,
  kick: 230,
  crouching: 400,
  air: 600,
  throw: 800,
  special: 1000,
  projectile: 1000,
};
const NUMBER_STEP = 10;

/** Whether an attack of this kind can have this number: it takes a few after it too, and no state nor animation may have one of them. */
export function attackNumberIsFree(
  kind: AttackKind,
  number: number,
  animations: readonly Animation[],
  states: readonly StateDef[],
): boolean {
  const last = number + NUMBERS_TAKEN[kind] - 1;
  const isTaken = (other: { number: number }) =>
    other.number >= number && other.number <= last;
  return !animations.some(isTaken) && !states.some(isTaken);
}

/** The next free number for an attack of this kind. */
export function nextAttackNumber(
  kind: AttackKind,
  animations: readonly Animation[],
  states: readonly StateDef[],
): number {
  let number = FIRST_NUMBER[kind];
  while (!attackNumberIsFree(kind, number, animations, states)) {
    number += NUMBER_STEP;
  }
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

export interface Attack extends AttackParts {
  command: Command;
}

export function buildAttack(
  plan: AttackPlan,
  commands: readonly Command[],
): Attack {
  return {
    ...buildParts(plan),
    command: {
      name: commandNameFor(plan.name, commands),
      input: attackInput(plan.motion, plan.button),
      time: 0,
      bufferTime: 0,
    },
  };
}

/** What the game checks beside the command: where the fighter must be, and free to act. */
function conditionsOf(plan: AttackPlan): string {
  switch (plan.kind) {
    case "crouching":
      return "statetype = C && ctrl";
    case "air":
      return "statetype = A && ctrl";
    case "throw":
      // Standing, never in the air, and only on someone near who stands or
      // crouches and is not being hit: the button does its other attack else.
      return [
        "statetype = S && ctrl",
        "p2statetype != A && p2statetype != L && p2movetype != H",
        `p2bodydist x < ${grabRange(plan)}`,
      ].join(" && ");
    case "projectile":
      return `statetype != A && ctrl && ${noneFlying(plan.number)}`;
    default:
      return "statetype != A && ctrl";
  }
}

/** One projectile of an attack at a time. */
export function noneFlying(number: number): string {
  return `numprojid(${number}) = 0`;
}

/**
 * The commands with the attack's own and its line in state -1. The first line
 * that holds wins: an attack with a motion is checked before the others (its
 * button alone is the command of another attack), and a crouching attack or a
 * throw before those of a button alone, which would take the button first.
 */
export function addAttackCommand(
  file: CommandFile,
  attack: Attack,
  plan: AttackPlan,
): CommandFile {
  const narrow = plan.kind === "crouching" || plan.kind === "throw";
  const buttonsAlone = file.commands.filter((command) =>
    BUTTONS.includes(command.input.trim() as Button),
  );
  const names = new Set(buttonsAlone.map((command) => command.name));
  return {
    ...file,
    commands: [...file.commands, attack.command],
    states: addLinkedChange(
      file.states,
      attack.command.name,
      attack.states[0].number,
      {
        conditions: conditionsOf(plan),
        first: plan.motion !== "none",
        before: narrow
          ? (change) => commandsIn(change).some((name) => names.has(name))
          : undefined,
      },
    ),
  };
}

const COMMAND_IN_TRIGGER = /command\s*=\s*"([^"]*)"/g;

/** The commands a line of state -1 asks for. */
function commandsIn(change: Controller): string[] {
  return change.triggers.flatMap((text) =>
    [...text.matchAll(COMMAND_IN_TRIGGER)].map((match) => match[1]),
  );
}

export type AttackForm =
  | "standing"
  | "crouching"
  | "air"
  | "throw"
  | "projectile";

export function isController(controller: Controller, type: string): boolean {
  return controller.type.trim().toLowerCase() === type;
}

/** Where an attack is made from, or what it is, read from its state. */
export function formOf(state: StateDef): AttackForm {
  const throws = state.controllers.some(
    (c) => isController(c, "hitdef") && c.parameters.p2stateno !== undefined,
  );
  if (throws) return "throw";
  if (state.controllers.some((c) => isController(c, "projectile"))) {
    return "projectile";
  }
  if (state.type === "A") return "air";
  if (state.type === "C") return "crouching";
  return "standing";
}

/** Where the attack a maker is about to make is made from. */
export function formOfKind(kind: AttackKind): AttackForm {
  switch (kind) {
    case "punch":
    case "kick":
    case "special":
      return "standing";
    default:
      return kind;
  }
}

/** Whether the same keys can be for both: standing and crouching, near and far, on the ground and in the air are told apart by the game. */
function shareTheirKeys(a: AttackForm, b: AttackForm): boolean {
  const place = (form: AttackForm) =>
    form === "projectile" ? "standing" : form;
  return place(a) !== place(b);
}

/** The attack that already has these keys from there: a second one would never play. */
export function attackWithKeys(
  attacks: readonly KnownAttack[],
  form: AttackForm,
  input: string,
): KnownAttack | undefined {
  return attacks.find(
    (attack) =>
      !shareTheirKeys(attack.form, form) &&
      attack.commands.some((command) => command.input === input),
  );
}

const PUNCHES: readonly Button[] = ["x", "y", "z", "a", "b", "c"];
const KICKS: readonly Button[] = ["a", "b", "c", "x", "y", "z"];

/** The first button no attack from there has yet with this motion; for a throw, none a standing attack has either: near, the throw would take it. */
export function freeButton(
  attacks: readonly KnownAttack[],
  kind: AttackKind,
  motion: Motion,
): Button {
  const order = kind === "kick" ? KICKS : PUNCHES;
  const form = formOfKind(kind);
  const forms: AttackForm[] = form === "throw" ? [form, "standing"] : [form];
  const free = order.find((button) => {
    const input = attackInput(motion, button);
    return forms.every((f) => attackWithKeys(attacks, f, input) === undefined);
  });
  return free ?? order[0];
}

export interface KnownAttack {
  state: StateDef;
  form: AttackForm;
  /** The commands of state -1 that lead to it. */
  commands: Command[];
}

/** The states an attack goes to by itself when it grabs: they are part of it, not attacks. */
function followUps(states: readonly StateDef[]): Set<string> {
  const numbers = states.flatMap((state) =>
    state.controllers
      .filter((c) => isController(c, "hitdef"))
      .map((c) => c.parameters.p1stateno?.trim() ?? ""),
  );
  return new Set(numbers);
}

/** The attacks a character has: its attacking states, and the commands that lead to each. */
export function knownAttacks(
  states: readonly StateDef[],
  file: CommandFile,
): KnownAttack[] {
  const namesByState = new Map<string, Set<string>>();
  for (const change of file.states.flatMap((def) => def.controllers)) {
    if (!isController(change, "changestate")) continue;
    const target = change.parameters.value?.trim() ?? "";
    const names = namesByState.get(target) ?? new Set<string>();
    for (const name of commandsIn(change)) names.add(name);
    namesByState.set(target, names);
  }
  const partOfAnother = followUps(states);
  return states
    .filter((state) => state.moveType === "A")
    .map((state) => {
      const names = namesByState.get(String(state.number));
      return {
        state,
        form: formOf(state),
        commands: file.commands.filter((command) => names?.has(command.name)),
      };
    })
    .filter(
      ({ state, commands }) =>
        commands.length > 0 || !partOfAnother.has(String(state.number)),
    );
}

/** The animations an attack shows: its own, that of the throw once it grabbed, that of what it throws. */
export function attackAnimations(
  { state }: KnownAttack,
  states: readonly StateDef[],
): number[] {
  const throwers = followUps([state]);
  const others = states
    .filter((other) => throwers.has(String(other.number)))
    .map((other) => other.anim);
  return [state.anim, ...others, ...flyingAnimations([state])];
}

/** The animations of what these states throw. */
export function flyingAnimations(states: readonly StateDef[]): number[] {
  return states
    .flatMap((state) => state.controllers)
    .filter((c) => isController(c, "projectile"))
    .map((c) => Number(c.parameters.projanim))
    .filter(Number.isInteger);
}
