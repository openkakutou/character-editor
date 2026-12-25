import { describe, expect, it } from "vitest";
import { emptyCommandFile } from "../commands/command-logic.ts";
import { inputProblem } from "../commands/command-logic.ts";
import { type AttackPlan, BUTTONS, MOTIONS } from "./attack-plan.ts";
import {
  addAttackCommand,
  attackInput,
  attackWithKeys,
  buildAttack,
  commandNameFor,
  freeButton,
  knownAttacks,
  nextAttackNumber,
} from "./attack.ts";
import type { AttackKind } from "./places.ts";

const P1 = { group: 200, image: 0 };
const P2 = { group: 200, image: 1 };
const BODY = { left: -8, top: -60, right: 8, bottom: 0 };

const PLAN: AttackPlan = {
  kind: "punch",
  block: "any",
  name: "Punch",
  number: 200,
  pictures: [P1, P2],
  blow: 1,
  hitBox: { left: 8, top: -50, right: 30, bottom: -40 },
  bodyBox: () => [BODY],
  motion: "none",
  button: "x",
  strength: "light",
};

/** The animation and the state the command leads to. */
function made(plan: AttackPlan) {
  const { states, animations } = buildAttack(plan, []);
  return { state: states[0], animation: animations[0] };
}

/** The commands once each attack was made, in this order. */
function commandsOf(...plans: AttackPlan[]) {
  return plans.reduce(
    (file, plan) =>
      addAttackCommand(file, buildAttack(plan, file.commands), plan),
    emptyCommandFile(),
  );
}

describe("an attack made in one step", () => {
  it("strikes on the blow, and goes back the way it came", () => {
    const { animation, state } = made(PLAN);
    expect(animation.frames.map((f) => f.image)).toEqual([0, 1, 0]);
    expect(animation.frames.map((f) => f.clsn1.length)).toEqual([0, 1, 0]);
    expect(animation.frames.every((f) => f.clsn2.length === 1)).toBe(true);
    expect(state.controllers[0].triggers).toEqual(["AnimElem = 2"]);
  });

  it("plays the pictures after the blow instead, when there are some", () => {
    const { animation } = made({ ...PLAN, blow: 0 });
    // One moment without the hit box first: the blow is the first picture.
    expect(animation.frames.map((f) => f.image)).toEqual([0, 0, 1]);
    expect(animation.frames.map((f) => f.clsn1.length)).toEqual([0, 1, 0]);
  });

  it("makes an attack of a single picture", () => {
    const { animation, state } = made({
      ...PLAN,
      pictures: [P1],
      blow: 0,
    });
    expect(animation.frames).toHaveLength(3);
    expect(state.controllers[0].triggers).toEqual(["AnimElem = 2"]);
  });

  it("takes the control away, and gives it back at the end", () => {
    const { state } = made(PLAN);
    expect(state).toMatchObject({
      number: 200,
      anim: 200,
      moveType: "A",
      ctrl: false,
      written: { ctrl: "0" },
    });
    expect(state.controllers[1]).toEqual({
      type: "ChangeState",
      triggers: ["AnimTime = 0"],
      parameters: { value: "0", ctrl: "1" },
    });
  });

  it("hits harder, stops and slides longer with its strength", () => {
    const damage = (["light", "medium", "heavy"] as const).map((strength) => {
      const { parameters } = made({ ...PLAN, strength }).state.controllers[0];
      return [
        Number(parameters.damage),
        Number.parseInt(parameters.pausetime, 10),
        Number(parameters["ground.slidetime"]),
      ];
    });
    for (const column of [0, 1, 2]) {
      expect(damage[0][column]).toBeLessThan(damage[1][column]);
      expect(damage[1][column]).toBeLessThan(damage[2][column]);
    }
  });

  it("writes inputs Ikemen GO reads", () => {
    expect(attackInput("quarterForward", "a")).toBe("~D, DF, F, a");
    for (const motion of MOTIONS) {
      for (const button of BUTTONS) {
        expect(inputProblem(attackInput(motion, button))).toBeNull();
      }
    }
  });
});

describe("the command of an attack", () => {
  it("is named after it, without what a .cmd cannot quote, and like no other", () => {
    expect(commandNameFor('Coup "d\'éclair"', [])).toBe("coup-d-eclair");
    expect(commandNameFor("拳", [])).toBe("attack");
    const taken = buildAttack(PLAN, []).command;
    expect(commandNameFor("Punch", [taken])).toBe("punch-2");
  });

  it("leads to the state from the ground, with control", () => {
    const file = commandsOf(PLAN);
    expect(file.commands).toHaveLength(1);
    expect(file.states[0].controllers[0]).toEqual({
      type: "ChangeState",
      triggers: ['command = "punch" && statetype != A && ctrl'],
      parameters: { value: "200" },
    });
  });

  it("is checked before the others when it has a motion: its button alone is another attack", () => {
    const plan: AttackPlan = {
      ...PLAN,
      name: "Bolt",
      number: 1000,
      motion: "quarterForward",
    };
    expect(
      commandsOf(PLAN, plan).states[0].controllers.map(
        (c) => c.parameters.value,
      ),
    ).toEqual(["1000", "200"]);
  });

  it("is found again from the state it leads to", () => {
    const { states, command } = buildAttack(PLAN, []);
    expect(knownAttacks(states, commandsOf(PLAN))).toEqual([
      { state: states[0], form: "standing", commands: [command] },
    ]);
  });

  it("lets a crouching attack have the button of a standing one, whichever is made first, and a special move theirs", () => {
    const low: AttackPlan = {
      ...PLAN,
      kind: "crouching",
      name: "Low",
      number: 400,
    };
    const special: AttackPlan = {
      ...PLAN,
      kind: "special",
      name: "Bolt",
      number: 1000,
      motion: "dragon",
    };
    const targets = (...plans: AttackPlan[]) =>
      commandsOf(...plans).states[0].controllers.map((c) => c.parameters.value);
    expect(targets(PLAN, special, low)).toEqual(["1000", "400", "200"]);
    expect(targets(low, PLAN, special)).toEqual(["1000", "400", "200"]);
  });

  it.each<[AttackKind, string]>([
    ["crouching", "statetype = C && ctrl"],
    ["air", "statetype = A && ctrl"],
    ["projectile", "statetype != A && ctrl && numprojid(200) = 0"],
    [
      "throw",
      "statetype = S && ctrl && p2statetype != A && p2statetype != L && p2movetype != H && p2bodydist x < 30 - const(size.ground.front)",
    ],
  ])("asks for what its kind needs: %s", (kind, conditions) => {
    const [line] = commandsOf({ ...PLAN, kind }).states[0].controllers;
    expect(line.triggers).toEqual([`command = "punch" && ${conditions}`]);
  });
});

describe("the button of an attack", () => {
  const attacks = (...plans: AttackPlan[]) =>
    knownAttacks(
      plans.flatMap((plan) => buildAttack(plan, []).states),
      commandsOf(...plans),
    );

  it("cannot be that of another attack made from the same place", () => {
    const known = attacks(PLAN);
    expect(attackWithKeys(known, "standing", "x")?.state.number).toBe(200);
    expect(attackWithKeys(known, "projectile", "x")).toBeDefined();
    expect(attackWithKeys(known, "crouching", "x")).toBeUndefined();
    expect(attackWithKeys(known, "standing", "~D, DF, F, x")).toBeUndefined();
  });

  it("is proposed free, and for a throw free of a standing attack too", () => {
    const known = attacks(PLAN);
    expect(freeButton([], "punch", "none")).toBe("x");
    expect(freeButton(known, "punch", "none")).toBe("y");
    expect(freeButton(known, "crouching", "none")).toBe("x");
    expect(freeButton(known, "throw", "none")).toBe("y");
    expect(freeButton(known, "kick", "none")).toBe("a");
  });
});

describe("the attacks of a character", () => {
  it("are one for a throw, which has two attacking states", () => {
    const plan: AttackPlan = { ...PLAN, kind: "throw", number: 800 };
    const { states } = buildAttack(plan, []);
    expect(states.map((state) => state.number)).toEqual([800, 801, 802, 803]);
    const known = knownAttacks(states, commandsOf(plan));
    expect(known.map((a) => [a.state.number, a.form])).toEqual([
      [800, "throw"],
    ]);
  });
});

describe("the number of an attack", () => {
  it("is the first free one of its kind", () => {
    const { animation, state } = made(PLAN);
    expect(nextAttackNumber("punch", [], [])).toBe(200);
    expect(nextAttackNumber("punch", [animation], [])).toBe(210);
    expect(nextAttackNumber("punch", [], [state])).toBe(210);
    expect(nextAttackNumber("special", [animation], [])).toBe(1000);
    // A throw is four states: none of them may be there.
    expect(nextAttackNumber("throw", [], [{ ...state, number: 803 }])).toBe(
      810,
    );
  });
});
