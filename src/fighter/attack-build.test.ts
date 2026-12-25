import { describe, expect, it } from "vitest";
import type { Controller, StateDef } from "../wasm/types.ts";
import { buildParts } from "./attack-build.ts";
import type { AttackPlan } from "./attack-plan.ts";
import type { AttackKind } from "./places.ts";

const REACH = { group: 9, image: 0 };
const GRAB = { group: 9, image: 1 };
const TOSS = { group: 9, image: 2 };
const BALL = { group: 8, image: 0 };
const BALL_2 = { group: 8, image: 1 };
const BODY = { left: -8, top: -60, right: 8, bottom: 0 };
const DRAWN = { left: -5, top: -10, right: 5, bottom: 0 };

function plan(kind: AttackKind, more: Partial<AttackPlan> = {}): AttackPlan {
  return {
    kind,
    name: "Move",
    number: 800,
    pictures: [REACH, GRAB, TOSS],
    blow: 1,
    hitBox: { left: 8, top: -50, right: 34, bottom: -40 },
    bodyBox: () => [BODY],
    motion: "none",
    button: "x",
    strength: "medium",
    block: "any",
    ...more,
  };
}

function controller(state: StateDef, type: string): Controller {
  const found = state.controllers.find((c) => c.type === type);
  if (found === undefined) throw new Error(`no ${type} in ${state.number}`);
  return found;
}

describe("a crouching attack", () => {
  const { states } = buildParts(plan("crouching", { block: "crouching" }));

  it("is made and ends crouching, with the control back", () => {
    expect(states[0]).toMatchObject({ type: "C", physics: "C", moveType: "A" });
    expect(controller(states[0], "ChangeState")).toEqual({
      type: "ChangeState",
      triggers: ["AnimTime = 0"],
      parameters: { value: "11", ctrl: "1" },
    });
  });

  it("is low: blocked crouching only", () => {
    expect(controller(states[0], "HitDef").parameters).toMatchObject({
      attr: "C, NA",
      guardflag: "L",
      "ground.type": "Low",
    });
  });
});

describe("an attack in the air", () => {
  const { states, animations } = buildParts(
    plan("air", { block: "standing", motion: "quarterForward" }),
  );

  it("is ended by the landing alone: the last picture stays, no line leaves the state", () => {
    expect(states[0]).toMatchObject({ type: "A", physics: "A" });
    expect(states[0].controllers.map((c) => c.type)).toEqual(["HitDef"]);
    expect(animations[0].frames.at(-1)?.time).toBe(-1);
  });

  it("comes from above: blocked standing or in the air, not crouching", () => {
    expect(controller(states[0], "HitDef").parameters).toMatchObject({
      attr: "A, SA",
      guardflag: "HA",
    });
  });
});

describe("a throw", () => {
  const { states, animations } = buildParts(plan("throw"));
  const [reach, thrower, held, thrown] = states;

  it("grabs someone on the ground who is not being hit, and cannot be blocked", () => {
    const { parameters } = controller(reach, "HitDef");
    expect(parameters).toMatchObject({
      attr: "S, NT",
      hitflag: "M-",
      priority: "1, Miss",
      p1stateno: "801",
      p2stateno: "802",
      fall: "1",
    });
    expect(parameters.guardflag).toBeUndefined();
  });

  it("misses back to standing, without the pictures that follow the grab", () => {
    expect(animations[0].frames.map((f) => f.image)).toEqual([0, 1, 0]);
    expect(controller(reach, "ChangeState").parameters.value).toBe("0");
  });

  it("holds the opponent until the last picture, then takes its life and lets it go on the same tick", () => {
    expect(thrower.number).toBe(801);
    expect(animations[1].number).toBe(801);
    expect(animations[1].frames.map((f) => f.image)).toEqual([1, 2]);
    expect(controller(thrower, "TargetBind")).toMatchObject({
      triggers: ["AnimElemTime(2) < 0"],
      parameters: { pos: "42, 0" },
    });
    expect(controller(thrower, "TargetLifeAdd")).toMatchObject({
      triggers: ["AnimElem = 2"],
      parameters: { value: "-90" },
    });
    expect(controller(thrower, "TargetState")).toMatchObject({
      triggers: ["AnimElem = 2"],
      parameters: { value: "803" },
    });
  });

  it("puts any opponent in its own animations, and gives it back to its own states", () => {
    for (const state of [held, thrown]) {
      expect(state).toMatchObject({ type: "A", moveType: "H", physics: "N" });
      // An `anim` line or a ChangeAnim2 would ask for the thrower's pictures.
      expect(state.written).not.toHaveProperty("anim");
      expect(state.controllers.map((c) => c.type)).toContain("ChangeAnim");
      expect(state.controllers.map((c) => c.type)).toContain("SelfState");
    }
    expect(controller(held, "SelfState")).toMatchObject({
      triggers: ["Time > 0 && !GetHitVar(isbound)"],
      parameters: { value: "5050" },
    });
    expect(controller(thrown, "SelfState").parameters.value).toBe("5100");
    expect(thrown.written?.velset).toBe("-3, -6.5");
  });

  it("is made of a single picture too", () => {
    const { animations: one } = buildParts(
      plan("throw", { pictures: [GRAB], blow: 0 }),
    );
    expect(one[0].frames.map((f) => f.clsn1.length)).toEqual([0, 1, 0]);
    expect(one[1].frames).toHaveLength(2);
  });
});

describe("a projectile", () => {
  const flight = { pictures: [BALL, BALL_2], drawnBox: () => DRAWN };
  const { states, animations } = buildParts(
    plan("projectile", { number: 1000, motion: "quarterForward", flight }),
  );
  const { parameters, triggers } = controller(states[0], "Projectile");

  it("leaves the hand on the blow, its middle at the height of the hand", () => {
    expect(triggers).toEqual(["AnimElem = 2"]);
    expect(parameters.offset).toBe("34, -40");
    expect(parameters.attr).toBe("S, SP");
  });

  it("has an animation and a box of its own, for what it hits and for what stops it", () => {
    expect(parameters.projanim).toBe("1001");
    expect(animations[1].number).toBe(1001);
    expect(animations[1].frames.map((f) => [f.clsn1, f.clsn2])).toEqual([
      [[DRAWN], [DRAWN]],
      [[DRAWN], [DRAWN]],
    ]);
  });

  it("fades where it ends, whatever ends it, and no longer touches", () => {
    for (const end of ["projhitanim", "projremanim", "projcancelanim"]) {
      expect(parameters[end]).toBe("1002");
    }
    const fading = animations[2];
    expect(fading.number).toBe(1002);
    expect(fading.frames.map((f) => f.blend)).toEqual(["AS170D86", "AS85D171"]);
    expect(fading.frames.every((f) => f.clsn1.length === 0)).toBe(true);
  });

  it("does not hit with the fighter's own arm", () => {
    expect(animations[0].frames.every((f) => f.clsn1.length === 0)).toBe(true);
  });
});
