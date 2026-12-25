// One attack going on with another before it ends (backlog item 038): a line of
// state -1 of its own, `command = "kick" && stateno = 200 && movehit`, checked
// just before the line that starts the second one. Its own line and not one
// more trigger of the existing one: the library numbers the triggers of a
// changed line again, and the `triggerall` of an opened character would be lost.
import type { CommandFile, Controller, StateDef } from "../wasm/types.ts";
import {
  type AttackForm,
  type KnownAttack,
  isController,
  noneFlying,
} from "./attack.ts";

/** When it can go on: once it hit, or once it touched, blocked or not. */
export const CHAIN_MOMENTS = ["hit", "contact"] as const;
export type ChainMoment = (typeof CHAIN_MOMENTS)[number];

const MOMENT_TRIGGERS: Readonly<Record<ChainMoment, string>> = {
  hit: "movehit",
  contact: "movecontact",
};

export interface Chain {
  from: number;
  to: number;
  on: ChainMoment;
  /** Where its line is among those of the first state of the commands. */
  index: number;
}

// Only the lines written here: another way to say it is its author's.
const CHAIN_LINE =
  /^command = "[^"]*" && stateno = (\d+) && (movehit|movecontact)( && numprojid\(\d+\) = 0)?$/;

function readChain(controller: Controller, index: number): Chain | null {
  if (!isController(controller, "changestate")) return null;
  if (controller.triggers.length !== 1) return null;
  const match = CHAIN_LINE.exec(controller.triggers[0]);
  const to = Number(controller.parameters.value);
  if (match === null || !Number.isInteger(to)) return null;
  return {
    from: Number(match[1]),
    to,
    on: match[2] === MOMENT_TRIGGERS.hit ? "hit" : "contact",
    index,
  };
}

/** What the attack `from` can go on with, in the order the game checks them. */
export function readChains(file: CommandFile, from: number): Chain[] {
  const controllers = file.states[0]?.controllers ?? [];
  return controllers.flatMap((controller, index) => {
    const chain = readChain(controller, index);
    return chain === null || chain.from !== from ? [] : [chain];
  });
}

/** The commands with other lines in state -1. */
function withLines(file: CommandFile, controllers: Controller[]): CommandFile {
  const [first, ...rest] = file.states;
  const always: StateDef = { ...first, controllers };
  return { ...file, states: [always, ...rest] };
}

/** Lets `from` go on with `to`. Both have a command and `to` its line in state -1 (`chainTargets`). */
export function addChain(
  file: CommandFile,
  from: KnownAttack,
  to: KnownAttack,
  on: ChainMoment,
): CommandFile {
  const [command] = to.commands;
  const conditions = [
    `command = "${command.name}"`,
    `stateno = ${from.state.number}`,
    MOMENT_TRIGGERS[on],
  ];
  if (to.form === "projectile") conditions.push(noneFlying(to.state.number));
  const controllers = [...file.states[0].controllers];
  const target = String(to.state.number);
  const place = controllers.findIndex(
    (c) =>
      isController(c, "changestate") && c.parameters.value?.trim() === target,
  );
  controllers.splice(place, 0, {
    type: "ChangeState",
    triggers: [conditions.join(" && ")],
    parameters: { value: target },
  });
  return withLines(file, controllers);
}

export function setChainOn(
  file: CommandFile,
  chain: Chain,
  on: ChainMoment,
): CommandFile {
  const controllers = file.states[0].controllers.map((controller, index) => {
    if (index !== chain.index) return controller;
    const text = controller.triggers[0].replace(
      ` && ${MOMENT_TRIGGERS[chain.on]}`,
      ` && ${MOMENT_TRIGGERS[on]}`,
    );
    return { ...controller, triggers: [text] };
  });
  return withLines(file, controllers);
}

export function removeChain(file: CommandFile, chain: Chain): CommandFile {
  return withLines(
    file,
    file.states[0].controllers.filter((_, index) => index !== chain.index),
  );
}

// A throw and a projectile do not touch with the state that makes them; a throw
// does not take someone already hit; in the air a fighter has attacks of its own.
const GOES_ON_WITH: Readonly<Record<AttackForm, readonly AttackForm[]>> = {
  standing: ["standing", "crouching", "projectile"],
  crouching: ["standing", "crouching", "projectile"],
  air: ["air"],
  throw: [],
  projectile: [],
};

/** The attacks `from` could go on with and does not yet. */
export function chainTargets(
  attacks: readonly KnownAttack[],
  from: KnownAttack,
  file: CommandFile,
): KnownAttack[] {
  const forms = GOES_ON_WITH[from.form];
  const already = new Set(
    readChains(file, from.state.number).map((chain) => chain.to),
  );
  const reached = new Set(
    (file.states[0]?.controllers ?? [])
      .filter((c) => isController(c, "changestate"))
      .map((c) => c.parameters.value?.trim()),
  );
  return attacks.filter(
    ({ state, form, commands }) =>
      state.number !== from.state.number &&
      forms.includes(form) &&
      commands.length > 0 &&
      reached.has(String(state.number)) &&
      !already.has(state.number),
  );
}
