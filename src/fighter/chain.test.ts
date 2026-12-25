import { describe, expect, it } from "vitest";
import { emptyCommandFile } from "../commands/command-logic.ts";
import type { CommandFile } from "../wasm/types.ts";
import type { AttackPlan } from "./attack-plan.ts";
import { addAttackCommand, buildAttack, knownAttacks } from "./attack.ts";
import {
  addChain,
  chainTargets,
  readChains,
  removeChain,
  setChainOn,
} from "./chain.ts";
import type { AttackKind } from "./places.ts";

const BODY = { left: -8, top: -60, right: 8, bottom: 0 };

function plan(
  kind: AttackKind,
  number: number,
  button: AttackPlan["button"],
): AttackPlan {
  return {
    kind,
    number,
    button,
    name: `${kind}`,
    block: "any",
    pictures: [{ group: number, image: 0 }],
    blow: 0,
    hitBox: { left: 8, top: -50, right: 30, bottom: -40 },
    bodyBox: () => [BODY],
    motion: "none",
    strength: "light",
    flight: { pictures: [{ group: 9, image: 0 }], drawnBox: () => BODY },
  };
}

const PLANS = [
  plan("punch", 200, "x"),
  plan("crouching", 400, "a"),
  plan("air", 600, "b"),
  plan("throw", 800, "z"),
  plan("projectile", 1000, "c"),
];
const STATES = PLANS.flatMap((p) => buildAttack(p, []).states);
const FILE: CommandFile = PLANS.reduce(
  (file, p) => addAttackCommand(file, buildAttack(p, file.commands), p),
  emptyCommandFile(),
);

function attack(number: number) {
  const found = knownAttacks(STATES, FILE).find(
    (a) => a.state.number === number,
  );
  if (found === undefined) throw new Error(`no ${number}`);
  return found;
}

describe("an attack that goes on with another", () => {
  it("asks for the other's keys, during the first and once it hit, before the other's own line", () => {
    const next = addChain(FILE, attack(200), attack(400), "hit");
    const { controllers } = next.states[0];
    const place = controllers.findIndex((c) =>
      c.triggers[0].includes("stateno"),
    );
    expect(controllers[place]).toEqual({
      type: "ChangeState",
      triggers: ['command = "crouching" && stateno = 200 && movehit'],
      parameters: { value: "400" },
    });
    expect(controllers[place + 1].parameters.value).toBe("400");
    expect(controllers).toHaveLength(6);
  });

  it("leaves the line of the other as it was: a line read from a file keeps its groups", () => {
    const next = addChain(FILE, attack(200), attack(400), "hit");
    for (const line of FILE.states[0].controllers) {
      expect(next.states[0].controllers).toContain(line);
    }
  });

  it("still throws one projectile at a time", () => {
    const next = addChain(FILE, attack(200), attack(1000), "contact");
    expect(next.states[0].controllers.map((c) => c.triggers[0])).toContain(
      'command = "projectile" && stateno = 200 && movecontact && numprojid(1000) = 0',
    );
  });

  it("is read back, changed in place and taken away", () => {
    let file = addChain(FILE, attack(200), attack(1000), "contact");
    file = addChain(file, attack(200), attack(400), "hit");
    const chains = () =>
      readChains(file, 200).map(({ to, on }) => [to, on] as const);
    expect(chains()).toEqual([
      [400, "hit"],
      [1000, "contact"],
    ]);
    expect(readChains(file, 400)).toEqual([]);
    file = setChainOn(file, readChains(file, 200)[0], "contact");
    expect(chains()[0]).toEqual([400, "contact"]);
    file = removeChain(file, readChains(file, 200)[1]);
    expect(chains()).toEqual([[400, "contact"]]);
    expect(file.states[0].controllers).toHaveLength(6);
  });

  it("is offered what can follow: from the ground on the ground, never a throw, nor what it has", () => {
    const all = knownAttacks(STATES, FILE);
    const numbers = (from: number, file: CommandFile = FILE) =>
      chainTargets(all, attack(from), file).map((a) => a.state.number);
    expect(numbers(200)).toEqual([400, 1000]);
    expect(numbers(400)).toEqual([200, 1000]);
    // Nothing else is made in the air; a throw and a projectile do not hit by themselves.
    expect(numbers(600)).toEqual([]);
    expect(numbers(800)).toEqual([]);
    expect(numbers(1000)).toEqual([]);
    const chained = addChain(FILE, attack(200), attack(400), "hit");
    expect(numbers(200, chained)).toEqual([1000]);
  });
});
