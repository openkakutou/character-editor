import { describe, expect, it } from "vitest";
import { emptyCommandFile } from "../commands/command-logic.ts";
import { inputProblem } from "../commands/command-logic.ts";
import {
  type AttackPlan,
  BUTTONS,
  MOTIONS,
  addAttackCommand,
  attackInput,
  buildAttack,
  commandNameFor,
  knownAttacks,
  nextAttackNumber,
} from "./attack.ts";

const P1 = { group: 200, image: 0 };
const P2 = { group: 200, image: 1 };
const BODY = { left: -8, top: -60, right: 8, bottom: 0 };

const PLAN: AttackPlan = {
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

describe("an attack made in one step", () => {
  it("strikes on the blow, and goes back the way it came", () => {
    const { animation, state } = buildAttack(PLAN, []);
    expect(animation.frames.map((f) => f.image)).toEqual([0, 1, 0]);
    expect(animation.frames.map((f) => f.clsn1.length)).toEqual([0, 1, 0]);
    expect(animation.frames.every((f) => f.clsn2.length === 1)).toBe(true);
    expect(state.controllers[0].triggers).toEqual(["AnimElem = 2"]);
  });

  it("plays the pictures after the blow instead, when there are some", () => {
    const { animation } = buildAttack({ ...PLAN, blow: 0 }, []);
    // One moment without the hit box first: the blow is the first picture.
    expect(animation.frames.map((f) => f.image)).toEqual([0, 0, 1]);
    expect(animation.frames.map((f) => f.clsn1.length)).toEqual([0, 1, 0]);
  });

  it("makes an attack of a single picture", () => {
    const { animation, state } = buildAttack(
      { ...PLAN, pictures: [P1], blow: 0 },
      [],
    );
    expect(animation.frames).toHaveLength(3);
    expect(state.controllers[0].triggers).toEqual(["AnimElem = 2"]);
  });

  it("takes the control away, and gives it back at the end", () => {
    const { state } = buildAttack(PLAN, []);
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
      const { parameters } = buildAttack({ ...PLAN, strength }, []).state
        .controllers[0];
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
    const file = addAttackCommand(
      emptyCommandFile(),
      buildAttack(PLAN, []),
      "none",
    );
    expect(file.commands).toHaveLength(1);
    expect(file.states[0].controllers[0]).toEqual({
      type: "ChangeState",
      triggers: ['command = "punch" && statetype != A && ctrl'],
      parameters: { value: "200" },
    });
  });

  it("is checked before the others when it has a motion: its button alone is another attack", () => {
    const punch = addAttackCommand(
      emptyCommandFile(),
      buildAttack(PLAN, []),
      "none",
    );
    const plan: AttackPlan = {
      ...PLAN,
      name: "Bolt",
      number: 1000,
      motion: "quarterForward",
    };
    const both = addAttackCommand(
      punch,
      buildAttack(plan, punch.commands),
      plan.motion,
    );
    expect(both.states[0].controllers.map((c) => c.parameters.value)).toEqual([
      "1000",
      "200",
    ]);
  });

  it("is found again from the state it leads to", () => {
    const attack = buildAttack(PLAN, []);
    const file = addAttackCommand(emptyCommandFile(), attack, "none");
    expect(knownAttacks([attack.state], file)).toEqual([
      { state: attack.state, commands: [attack.command] },
    ]);
  });
});

describe("the number of an attack", () => {
  it("is the first free one of its kind", () => {
    const { animation, state } = buildAttack(PLAN, []);
    expect(nextAttackNumber("punch", [], [])).toBe(200);
    expect(nextAttackNumber("punch", [animation], [])).toBe(210);
    expect(nextAttackNumber("punch", [], [state])).toBe(210);
    expect(nextAttackNumber("special", [animation], [])).toBe(1000);
  });
});
