import { describe, expect, it } from "vitest";
import type { Controller, SoundGroup, StateDef } from "../wasm/types.ts";
import { buildParts } from "./attack-build.ts";
import type { AttackPlan } from "./attack-plan.ts";
import {
  nextSoundRef,
  readAttackSounds,
  setAttackSound,
} from "./attack-sounds.ts";
import type { AttackKind } from "./places.ts";

const BODY = { left: -8, top: -60, right: 8, bottom: 0 };

function statesOf(kind: AttackKind, number: number): StateDef[] {
  const plan: AttackPlan = {
    kind,
    number,
    name: "Move",
    block: "any",
    button: "x",
    pictures: [
      { group: 1, image: 0 },
      { group: 1, image: 1 },
    ],
    blow: 1,
    hitBox: { left: 8, top: -50, right: 30, bottom: -40 },
    bodyBox: () => [BODY],
    motion: "none",
    strength: "light",
    flight: { pictures: [{ group: 9, image: 0 }], drawnBox: () => BODY },
  };
  return buildParts(plan).states;
}

function lines(state: StateDef, type: string): Controller[] {
  return state.controllers.filter((c) => c.type === type);
}

const SWING = { group: 200, sample: 0 };
const HIT = { group: 200, sample: 1 };

describe("the sounds of an attack", () => {
  it("are none until they are given", () => {
    expect(readAttackSounds(statesOf("punch", 200), 200)).toEqual({
      swing: null,
      hit: null,
    });
  });

  it("are the swing on the blow, and the hit where it hits, from the character's own file", () => {
    let states = setAttackSound(statesOf("punch", 200), 200, "swing", SWING);
    states = setAttackSound(states, 200, "hit", HIT);
    expect(lines(states[0], "PlaySnd")).toEqual([
      {
        type: "PlaySnd",
        triggers: ["AnimElem = 2"],
        parameters: { value: "200, 0" },
      },
    ]);
    // Without the S the game reads a hit sound in its own common file.
    expect(lines(states[0], "HitDef")[0].parameters.hitsound).toBe("S200, 1");
    expect(readAttackSounds(states, 200)).toEqual({ swing: SWING, hit: HIT });
  });

  it("are heard by a projectile where it hits", () => {
    const states = setAttackSound(
      statesOf("projectile", 1000),
      1000,
      "hit",
      HIT,
    );
    expect(lines(states[0], "Projectile")[0].parameters.hitsound).toBe(
      "S200, 1",
    );
  });

  it("are heard by a throw when it lets go: its grab hits no one", () => {
    const states = setAttackSound(statesOf("throw", 800), 800, "hit", HIT);
    expect(lines(states[0], "HitDef")[0].parameters.hitsound).toBeUndefined();
    expect(lines(states[1], "PlaySnd")).toEqual([
      {
        type: "PlaySnd",
        triggers: ["AnimElem = 2"],
        parameters: { value: "200, 1" },
      },
    ]);
    expect(readAttackSounds(states, 800)).toEqual({ swing: null, hit: HIT });
  });

  it("change in place, and leave a sound of the game's common file alone", () => {
    const common: Controller = {
      type: "PlaySnd",
      triggers: ["Time = 1"],
      parameters: { value: "F5, 1" },
    };
    const [state] = statesOf("punch", 200);
    state.controllers.unshift(common);
    let states = setAttackSound([state], 200, "swing", SWING);
    states = setAttackSound(states, 200, "swing", HIT);
    expect(lines(states[0], "PlaySnd").map((c) => c.parameters.value)).toEqual([
      "200, 1",
      "F5, 1",
    ]);
  });

  it("are not repeated each tick by a hit that is written to last", () => {
    const [state] = statesOf("punch", 200);
    state.controllers[0].triggers = ["1", "AnimElem = 2"];
    const [changed] = setAttackSound([state], 200, "swing", SWING);
    expect(lines(changed, "PlaySnd")[0].triggers).toEqual(["Time = 0"]);
  });
});

describe("the number of a sound", () => {
  const sound = (sample: number) => ({
    group: 200,
    sample,
    sampleRate: 8000,
    channels: 1,
    bitsPerSample: 16,
    pcm: [1],
  });
  const groups: SoundGroup[] = [{ index: 200, sounds: [sound(0)] }];

  it("is the attack's, the swing first and the hit second", () => {
    const states = statesOf("punch", 200);
    expect(nextSoundRef(states, 200, "swing", [])).toEqual({
      ref: SWING,
      kind: "add",
    });
    expect(nextSoundRef(states, 200, "hit", [])).toEqual({
      ref: HIT,
      kind: "add",
    });
  });

  it("is the next free one when that sound is there already", () => {
    const states = statesOf("punch", 200);
    expect(nextSoundRef(states, 200, "swing", groups)).toEqual({
      ref: HIT,
      kind: "add",
    });
  });

  it("stays when the attack alone uses it, and is a new one when another state does", () => {
    const states = setAttackSound(statesOf("punch", 200), 200, "swing", SWING);
    expect(nextSoundRef(states, 200, "swing", groups)).toEqual({
      ref: SWING,
      kind: "replace",
    });
    const other: StateDef = {
      ...states[0],
      number: 210,
      controllers: lines(states[0], "PlaySnd"),
    };
    expect(nextSoundRef([...states, other], 200, "swing", groups)).toEqual({
      ref: HIT,
      kind: "add",
    });
  });
});
