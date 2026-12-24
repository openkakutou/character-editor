import { describe, expect, it } from "vitest";
import {
  MOTION_ALIASES,
  numpadOf,
  parseInput,
  renderInput,
} from "./command-input.ts";

describe("parseInput", () => {
  it("reads a motion as one step a key: ~D, DF, F, x", () => {
    const parsed = parseInput("~D, DF, F, x");
    expect(parsed.error).toBeUndefined();
    expect(parsed.steps.map((step) => step.keys.map((key) => key.key))).toEqual(
      [["D"], ["DF"], ["F"], ["x"]],
    );
    expect(parsed.steps[0]?.keys[0]?.release).toBe(true);
    expect(parsed.steps[1]?.keys[0]?.release).toBe(false);
  });

  it("reads keys joined by + as several keys of one step", () => {
    const parsed = parseInput("x+y");
    expect(parsed.steps).toHaveLength(1);
    expect(parsed.steps[0]?.keys.map((key) => key.key)).toEqual(["x", "y"]);
    expect(parsed.steps[0]?.either).toBe(false);
  });

  it("reads keys joined by | as one step where either will do", () => {
    const parsed = parseInput("a|b");
    expect(parsed.steps[0]?.either).toBe(true);
    expect(parsed.steps[0]?.keys.map((key) => key.key)).toEqual(["a", "b"]);
  });

  it("reads the prefixes of a key: / hold, $ any direction holding it, * raw direction", () => {
    const hold = parseInput("/$F").steps[0]?.keys[0];
    expect(hold).toMatchObject({ key: "F", hold: true, any: true });
    const raw = parseInput("*U").steps[0]?.keys[0];
    expect(raw).toMatchObject({ key: "U", raw: true, any: false });
  });

  it("reads a number after ~ or / as the ticks the key is held (charge)", () => {
    const charge = parseInput("~30D, U, a").steps[0]?.keys[0];
    expect(charge).toMatchObject({ key: "D", release: true, charge: 30 });
    const hold = parseInput("/20B").steps[0]?.keys[0];
    expect(hold).toMatchObject({ key: "B", hold: true, charge: 20 });
  });

  it("reads > in front of a step as: nothing pressed in between", () => {
    const parsed = parseInput("D, >F");
    expect(parsed.steps[0]?.strict).toBe(false);
    expect(parsed.steps[1]?.strict).toBe(true);
  });

  it("reads the neutral key and every button letter Ikemen GO knows", () => {
    const parsed = parseInput("N, a, b, c, x, y, z, s, d, w, m");
    expect(parsed.error).toBeUndefined();
    expect(parsed.steps.map((step) => step.keys[0]?.key).join("")).toBe(
      "Nabcxyzsdwm",
    );
  });

  it("reads diagonals as one key, and UB UF DB DF only", () => {
    const parsed = parseInput("UB, UF, DB, DF, B, F");
    expect(parsed.steps.map((step) => step.keys[0]?.key)).toEqual([
      "UB",
      "UF",
      "DB",
      "DF",
      "B",
      "F",
    ]);
  });

  it("reads an empty input as no step and no error: such a command is raised by the engine or the computer", () => {
    expect(parseInput("")).toEqual({ steps: [] });
    expect(parseInput("   ")).toEqual({ steps: [] });
  });

  it("flags + and | in one step, as Ikemen GO refuses it", () => {
    expect(parseInput("a+b|c").error).toMatch(/\+/);
  });

  it("flags a symbol that is no key, keeping the steps it could read", () => {
    const parsed = parseInput("D, Q, a");
    expect(parsed.error).toMatch(/Q/);
    expect(parsed.steps.map((step) => step.keys.length)).toEqual([1, 0, 1]);
  });
});

describe("numpadOf", () => {
  it("writes the directions of a motion as numpad digits, buttons left out", () => {
    expect(numpadOf(parseInput("~D, DF, F, x"))).toBe("236");
    expect(numpadOf(parseInput("~F, DF, D, DB, B, y"))).toBe("63214");
    expect(numpadOf(parseInput("U, UF, UB, N, DB, L, R"))).toBe("8975146");
  });

  it("is empty for buttons alone", () => {
    expect(numpadOf(parseInput("x+y"))).toBe("");
  });
});

describe("MOTION_ALIASES", () => {
  it("names the usual motions by their numpad digits", () => {
    expect(MOTION_ALIASES.qcf).toBe("236");
    expect(MOTION_ALIASES.qcb).toBe("214");
    expect(MOTION_ALIASES.dp).toBe("623");
    expect(MOTION_ALIASES.hcf).toBe("41236");
    expect(MOTION_ALIASES.hcb).toBe("63214");
  });
});

describe("renderInput", () => {
  it("draws directions as arrows facing right and buttons as letters", () => {
    const element = renderInput(parseInput("~D, DF, F, x"), "~D, DF, F, x");
    const keys = Array.from(element.querySelectorAll(".command-input__key"));
    expect(keys.map((key) => key.textContent)).toEqual(["↓", "↘", "→", "x"]);
    expect(
      element.querySelectorAll(".command-input__key--button"),
    ).toHaveLength(1);
  });

  it("draws each backward direction towards the left", () => {
    const element = renderInput(parseInput("B, DB, UB, U"), "B, DB, UB, U");
    const keys = Array.from(element.querySelectorAll(".command-input__key"));
    expect(keys.map((key) => key.textContent)).toEqual(["←", "↙", "↖", "↑"]);
  });

  it("shows the signs of a key beside it and the charge time", () => {
    const element = renderInput(parseInput("~30$D, >F"), "~30$D, >F");
    const marks = Array.from(element.querySelectorAll(".command-input__sign"));
    expect(marks.map((mark) => mark.textContent)).toEqual(["~30", "$", ">"]);
  });

  it("groups the keys of a + step and separates the steps", () => {
    const element = renderInput(parseInput("D, x+y"), "D, x+y");
    const steps = element.querySelectorAll(".command-input__step");
    expect(steps).toHaveLength(2);
    expect(steps[1]?.querySelectorAll(".command-input__key")).toHaveLength(2);
    expect(steps[1]?.textContent).toContain("+");
  });

  it("carries the input as written in the file for assistive technology, the drawing being decoration", () => {
    const element = renderInput(parseInput("~D, DF, F, x"), "~D, DF, F, x");
    expect(element.getAttribute("role")).toBe("img");
    expect(element.getAttribute("aria-label")).toBe("~D, DF, F, x");
  });

  it("falls back to the written text when the input has an error", () => {
    const element = renderInput(parseInput("D, Q"), "D, Q");
    expect(element.querySelector(".command-input__raw")?.textContent).toBe(
      "D, Q",
    );
    expect(element.querySelector(".command-input__key")).toBeNull();
  });

  it("says that an empty input is raised by the engine or the computer", () => {
    const element = renderInput(parseInput(""), "");
    expect(element.textContent).toBe("No keys");
  });
});
