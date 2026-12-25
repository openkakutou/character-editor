// Pure, DOM-free logic for the command editor (backlog item 008): building
// a blank `CommandFile`, validating one command row, and reading/writing
// the command-to-state link a `Command` needs to actually do anything in a
// real MUGEN/Ikemen GO character. See
// .vibe/decisions/008-command-editor-state-link-and-validation-scope.md for
// why the link is represented as a `ChangeState` controller keyed by the
// command's own name (the same mechanism `character/cmd`'s own doc comments
// describe: "the command-to-state link... flows through cns.Controller's
// existing unevaluated Triggers strings, e.g. `command = "holdback"`"),
// and why an invalid row (blank/duplicate name, blank input, or a target
// state number absent from the character's own StateDefs) is excluded from
// the committed model entirely rather than partially saved.
import { t } from "../i18n/i18n.ts";
import type { CommandFile, Controller, StateDef } from "../wasm/types.ts";
import { parseInput } from "./command-input.ts";

/** A brand new `.cmd` file with nothing in it yet — the starting point when no `.cmd` was supplied, or one failed to parse. */
export function emptyCommandFile(): CommandFile {
  return {
    remap: {},
    defaults: { time: 0, bufferTime: 0 },
    commands: [],
    states: [],
  };
}

/** Per-field validation result for one command row. `targetState` is the parsed number (or `null` for "no link"); meaningless when `targetStateError` is set. */
export interface CommandRowValidation {
  nameError: string | null;
  inputError: string | null;
  targetStateError: string | null;
  targetState: number | null;
}

const WHOLE_NUMBER_PATTERN = /^-?\d+$/;

/**
 * Validates one command row's Name/Input/Target-state fields independently
 * — each field gets its own error message so a user can tell which one
 * failed without re-reading the whole row. `availableStateNumbers` is the
 * character's own StateDef numbers a target state must reference. Two
 * commands may share a name: either input triggers `command = "name"`
 * (the character's own kfm.cmd does so for its super moves).
 */
export function validateCommandRow(
  name: string,
  input: string,
  targetStateText: string,
  availableStateNumbers: readonly number[],
): CommandRowValidation {
  const trimmedName = name.trim();
  let nameError: string | null = null;
  if (trimmedName === "") {
    nameError = t("commands.nameEmpty", "Name cannot be empty.");
  }

  const inputError =
    input.trim() === ""
      ? t("commands.inputEmpty", "Input sequence cannot be empty.")
      : null;

  const trimmedTarget = targetStateText.trim();
  let targetStateError: string | null = null;
  let targetState: number | null = null;
  if (trimmedTarget !== "") {
    if (!WHOLE_NUMBER_PATTERN.test(trimmedTarget)) {
      targetStateError = t(
        "commands.targetStateNotWholeNumber",
        "Target state must be a whole number.",
      );
    } else {
      const parsed = Number(trimmedTarget);
      if (!availableStateNumbers.includes(parsed)) {
        targetStateError = t(
          "commands.targetStateNotFound",
          "No state {{state}} exists.",
          { state: String(parsed) },
        );
      } else {
        targetState = parsed;
      }
    }
  }

  return { nameError, inputError, targetStateError, targetState };
}

const CHANGE_STATE_TYPE = "ChangeState";

function commandTrigger(commandName: string): string {
  return `command = "${commandName}"`;
}

const AND = " && ";

/** Whether `text` is the command's own trigger, alone or followed by conditions joined with `&&`. */
function mentionsCommand(text: string, trigger: string): boolean {
  return text === trigger || text.startsWith(trigger + AND);
}

/** What `text` asks besides the command: the conditions after `&&`, or nothing. */
function conditionsOf(text: string, trigger: string): string[] {
  if (text === trigger) return [];
  return [text.slice(trigger.length + AND.length)];
}

function isLinkedController(controller: Controller, trigger: string): boolean {
  return (
    controller.type === CHANGE_STATE_TYPE &&
    controller.triggers.some((text) => mentionsCommand(text, trigger))
  );
}

/**
 * Finds the state number a command currently changes to, by looking for a
 * `ChangeState` controller triggered by `command = "<commandName>"` across
 * every StateDef in `states` (in practice just the `[Statedef -1]` block).
 * Returns `null` when no such controller exists, or its `value` parameter
 * isn't a plain number.
 */
export function findLinkedStateNumber(
  states: readonly StateDef[],
  commandName: string,
): number | null {
  const trigger = commandTrigger(commandName);
  for (const def of states) {
    for (const controller of def.controllers) {
      if (isLinkedController(controller, trigger)) {
        const value = Number(controller.parameters.value);
        return Number.isFinite(value) ? value : null;
      }
    }
  }
  return null;
}

/**
 * Points every `ChangeState` controller triggered by `command = "<from>"` at
 * `command = "<to>"` instead, leaving its other triggers and parameters as
 * they were. Never mutates `states`.
 */
export function renameLinkedCommand(
  states: readonly StateDef[],
  from: string,
  to: string,
): StateDef[] {
  const fromTrigger = commandTrigger(from);
  const toTrigger = commandTrigger(to);
  return states.map((def) => ({
    ...def,
    controllers: def.controllers.map((controller) =>
      isLinkedController(controller, fromTrigger)
        ? {
            ...controller,
            triggers: controller.triggers.map((trigger) =>
              mentionsCommand(trigger, fromTrigger)
                ? toTrigger + trigger.slice(fromTrigger.length)
                : trigger,
            ),
          }
        : controller,
    ),
  }));
}

export interface LinkedChangePlace {
  /** What the game checks besides the command. */
  conditions?: string;
  /** Checked before the other lines instead of after them. */
  first?: boolean;
  /** Checked before the first `ChangeState` this says yes to, when there is one. */
  before?: (change: Controller) => boolean;
}

/**
 * Adds a `ChangeState` to `targetState` triggered by `command = "<name>"`, last
 * in the always-run state -1 (the one a `.cmd` holds), which a new `.cmd`
 * does not have yet: it is made then. The game checks it after the others,
 * unless `first` puts it before them, or `before` before one of them. Never
 * mutates `states`.
 */
export function addLinkedChange(
  states: readonly StateDef[],
  commandName: string,
  targetState: number,
  {
    conditions = "ctrl",
    first: checkedFirst = false,
    before,
  }: LinkedChangePlace = {},
): StateDef[] {
  // A command only acts while the player has control: without `ctrl` the line
  // would fire in a hit, in a throw, in the middle of another move, every tick
  // the button is held. Joined with `&&` in one trigger: a second trigger line
  // would be another numbered group, which the game ORs.
  const controller: Controller = {
    type: CHANGE_STATE_TYPE,
    triggers: [`${commandTrigger(commandName)}${AND}${conditions}`],
    parameters: { value: String(targetState) },
  };
  if (states.length === 0) {
    return [
      {
        number: -1,
        type: "U",
        moveType: "I",
        physics: "U",
        anim: 0,
        ctrl: false,
        powerAdd: 0,
        juggle: 0,
        faceP2: false,
        hitDefPersist: false,
        moveHitPersist: false,
        hitCountPersist: false,
        sprPriority: 0,
        controllers: [controller],
      },
    ];
  }
  const [first, ...rest] = states;
  const controllers = [...first.controllers];
  const found = controllers.findIndex(
    (c) => c.type === CHANGE_STATE_TYPE && before?.(c) === true,
  );
  let place = found === -1 ? controllers.length : found;
  if (checkedFirst) place = 0;
  controllers.splice(place, 0, controller);
  return [{ ...first, controllers }, ...rest];
}

/**
 * Creates, updates, or removes the `ChangeState` controller linking
 * `commandName` to `targetState` (`null` removes the link). Never mutates
 * `states`. Every other controller — including ones this editor didn't
 * create, e.g. a hand-authored `VarSet` — is left exactly as it was.
 */
export function setLinkedState(
  states: readonly StateDef[],
  commandName: string,
  targetState: number | null,
): StateDef[] {
  const trigger = commandTrigger(commandName);
  const hasLink = states.some((def) =>
    def.controllers.some((c) => isLinkedController(c, trigger)),
  );

  if (targetState === null) {
    if (!hasLink) return states as StateDef[];
    return states.map((def) => ({
      ...def,
      controllers: def.controllers.filter(
        (c) => !isLinkedController(c, trigger),
      ),
    }));
  }

  if (hasLink) {
    // A command may lead to several states (one per condition): the field this
    // serves is the first of them, the others are edited one by one.
    let done = false;
    return states.map((def) => ({
      ...def,
      controllers: def.controllers.map((c) => {
        if (done || !isLinkedController(c, trigger)) return c;
        done = true;
        return {
          ...c,
          parameters: { ...c.parameters, value: String(targetState) },
        };
      }),
    }));
  }

  const newController: Controller = {
    type: CHANGE_STATE_TYPE,
    triggers: [trigger],
    parameters: { value: String(targetState) },
  };

  if (states.length === 0) {
    return [
      {
        number: -1,
        type: "U",
        moveType: "I",
        physics: "U",
        anim: 0,
        ctrl: false,
        powerAdd: 0,
        juggle: 0,
        faceP2: false,
        hitDefPersist: false,
        moveHitPersist: false,
        hitCountPersist: false,
        sprPriority: 0,
        controllers: [newController],
      },
    ];
  }

  const [first, ...rest] = states;
  return [
    { ...first, controllers: [...first.controllers, newController] },
    ...rest,
  ];
}

/** Where a `ChangeState` of a command sits: which controller of which state. */
export interface LinkRef {
  defIndex: number;
  controllerIndex: number;
}

/** One `ChangeState` a command leads to, with what the game checks around it. */
export interface LinkedChange extends LinkRef {
  /** The `value` as written (a number, or an expression). */
  target: string;
  /** The controller's other trigger lines: the conditions beside `command = "name"`. */
  conditions: string[];
  /** Its place among the `ChangeState` controllers of its state, from 1: the game checks them in this order. */
  position: number;
  total: number;
}

/**
 * Every `ChangeState` triggered by `command = "<name>"`, in file order. The
 * order is the priority: the game runs the controllers of a state from the
 * first, and a `ChangeState` that applies to the character stops the rest
 * (Ikemen GO `bytecode.go` 5749-5771 @ 54d4148a: `stop := crun.id == c.id`,
 * unless `continue` is set), so when several commands hold at once the first
 * one listed wins. The order of the `[Command]` blocks of the file does not
 * decide it: commands of one name are only alternatives (`input.go`
 * `CommandList.Add`).
 */
export function linkedChanges(
  states: readonly StateDef[],
  commandName: string,
): LinkedChange[] {
  const trigger = commandTrigger(commandName);
  const found: LinkedChange[] = [];
  states.forEach((def, defIndex) => {
    const changeIndexes = def.controllers
      .map((c, index) => (c.type === CHANGE_STATE_TYPE ? index : -1))
      .filter((index) => index >= 0);
    changeIndexes.forEach((controllerIndex, place) => {
      const controller = def.controllers[controllerIndex];
      const own = controller.triggers.find((text) =>
        mentionsCommand(text, trigger),
      );
      if (own === undefined) return;
      found.push({
        defIndex,
        controllerIndex,
        target: controller.parameters.value ?? "",
        conditions: [
          ...controller.triggers.filter((text) => text !== own),
          ...conditionsOf(own, trigger),
        ],
        position: place + 1,
        total: changeIndexes.length,
      });
    });
  });
  return found;
}

function replaceController(
  states: readonly StateDef[],
  ref: LinkRef,
  replace: (controllers: Controller[]) => Controller[],
): StateDef[] {
  return states.map((def, defIndex) =>
    defIndex === ref.defIndex
      ? { ...def, controllers: replace(def.controllers) }
      : def,
  );
}

/** The new `value` of one linked `ChangeState`. Never mutates `states`. */
export function setLinkedChangeTarget(
  states: readonly StateDef[],
  ref: LinkRef,
  target: string,
): StateDef[] {
  return replaceController(states, ref, (controllers) =>
    controllers.map((c, index) =>
      index === ref.controllerIndex
        ? { ...c, parameters: { ...c.parameters, value: target } }
        : c,
    ),
  );
}

/** Takes one linked `ChangeState` out. Never mutates `states`. */
export function removeLinkedChange(
  states: readonly StateDef[],
  ref: LinkRef,
): StateDef[] {
  return replaceController(states, ref, (controllers) =>
    controllers.filter((_, index) => index !== ref.controllerIndex),
  );
}

/**
 * Makes a `ChangeState` checked earlier (`-1`) or later (`1`): it takes the
 * place of the neighbouring `ChangeState` of its state and that one takes
 * its place; the controllers between them, which change no state, stay put.
 * Returns `states` itself when there is no such neighbour. Never mutates it.
 */
export function moveLinkedChange(
  states: readonly StateDef[],
  ref: LinkRef,
  direction: -1 | 1,
): readonly StateDef[] {
  const controllers = states[ref.defIndex]?.controllers ?? [];
  let neighbour = ref.controllerIndex + direction;
  while (
    neighbour >= 0 &&
    neighbour < controllers.length &&
    controllers[neighbour].type !== CHANGE_STATE_TYPE
  ) {
    neighbour += direction;
  }
  if (neighbour < 0 || neighbour >= controllers.length) return states;
  return replaceController(states, ref, (list) => {
    const next = [...list];
    [next[ref.controllerIndex], next[neighbour]] = [
      next[neighbour],
      next[ref.controllerIndex],
    ];
    return next;
  });
}

/** Why Ikemen GO would not read this input (its own message), or `null` when it does. */
export function inputProblem(input: string): string | null {
  return parseInput(input).error ?? null;
}
