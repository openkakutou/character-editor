import { beforeAll, describe, expect, it } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import type { StateDef } from "../wasm/types.ts";
import { commentTitle, describeState, stateRowTitle } from "./state-naming.ts";

beforeAll(async () => {
  await initAppI18n();
});

function def(overrides: Partial<StateDef>): StateDef {
  return {
    number: 0,
    type: "S",
    moveType: "I",
    physics: "S",
    anim: 0,
    ctrl: true,
    powerAdd: 0,
    juggle: 0,
    faceP2: false,
    hitDefPersist: false,
    moveHitPersist: false,
    hitCountPersist: false,
    sprPriority: 0,
    controllers: [],
    ...overrides,
  };
}

describe("commentTitle", () => {
  it("takes the first comment line above a state that says something, not the rule lines or the difficulty note", () => {
    expect(
      commentTitle([
        ";---------------------------------------------------------------------------",
        "; Lose by Time Over",
        "; CNS difficulty: basic",
      ]),
    ).toBe("Lose by Time Over");
  });

  it("gives nothing when the comments say nothing, or when there are none", () => {
    expect(commentTitle([";-----", ";=====", ""])).toBeNull();
    expect(commentTitle([])).toBeNull();
  });

  it("takes the words out of a title set off by rules", () => {
    expect(commentTitle([";========== <DODGE> ============"])).toBe("<DODGE>");
    expect(commentTitle(["; ---Land---"])).toBe("Land");
  });

  it("reads a comment with no space after the semicolon and trims it", () => {
    expect(commentTitle([";Punch   "])).toBe("Punch");
  });
});

describe("stateRowTitle", () => {
  it("is the number and, after it, the comment above the state, else the name of the common state, else the number alone", () => {
    expect(stateRowTitle(def({ number: 170 }), "Lose by Time Over")).toBe(
      "State 170 — Lose by Time Over",
    );
    expect(stateRowTitle(def({ number: 0 }), null)).toBe("State 0 — Stand");
    expect(stateRowTitle(def({ number: 5050 }), null)).toBe(
      "State 5050 — Air hit, falling",
    );
    expect(stateRowTitle(def({ number: 4321 }), null)).toBe("State 4321");
  });
});

describe("describeState", () => {
  it("says nothing for a plain standing idle state", () => {
    expect(describeState(def({}))).toBe("");
    expect(
      describeState(def({ type: "S", moveType: "", physics: "" } as never)),
    ).toBe("");
  });

  it("says what the state is when it is not the plain default, in words", () => {
    expect(describeState(def({ type: "A", moveType: "A", physics: "A" }))).toBe(
      "in the air, attacking",
    );
    expect(describeState(def({ type: "C", moveType: "I", physics: "C" }))).toBe(
      "crouching",
    );
    expect(describeState(def({ type: "L", moveType: "H", physics: "N" }))).toBe(
      "lying down, being hit",
    );
  });
});
