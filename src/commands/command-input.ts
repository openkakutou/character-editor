// A command's input (`.cmd` "command = ~D, DF, F, x") read the way Ikemen GO
// reads it, and drawn as arrows and buttons facing right. Source: Ikemen GO
// src/input.go, `Command.ReadCommandSymbols` (l.2109-2335 at ref 54d4148a):
// - the input is split on "," into steps; the first step may be empty, a
//   later one may not;
// - a step holds its keys joined by "+" (all at once) or by "|" (either);
//   both in one step is an error;
// - before a key, in any order: ">" (on the step: nothing pressed in between),
//   "~" (release the key; "~30" after holding it 30 ticks), "/" (hold the key,
//   a number after it is the ticks), "$" (any direction that contains it: $D is
//   D, DF or DB), "*" (the direction on its own key, whatever else is held);
//   "$" and "*" are not used together;
// - a key is a direction (U D B F L R, the diagonals UB UF DB DF DL... written
//   as two letters, N for none) or a button (a b c x y z s d w m, remapped by
//   the file's [Remap]).
// What the signs do when the command is matched is src/input.go
// `InputBuffer.State` (l.763 onwards). The matching itself is not done here:
// the viewer only shows the input.
import { t } from "../i18n/i18n.ts";

export interface InputKey {
  /** "U", "D", "B", "F", "L", "R", "N", a diagonal such as "DF", or a button letter. */
  key: string;
  release: boolean;
  hold: boolean;
  /** `$`: any direction that holds this one. */
  any: boolean;
  /** `*`: this direction on its own key, whatever else is held. */
  raw: boolean;
  /** The ticks after `~` or `/`, 0 when none is written. */
  charge: number;
}

export interface InputStep {
  keys: InputKey[];
  /** Keys joined by `|`: either of them. */
  either: boolean;
  /** `>`: nothing else pressed between the previous step and this one. */
  strict: boolean;
}

export interface ParsedInput {
  steps: InputStep[];
  /** What Ikemen GO would refuse in this input, when it would. */
  error?: string;
}

const DIRECTIONS = new Set(["U", "D", "B", "F", "L", "R", "N"]);
const BUTTONS = new Set(["a", "b", "c", "x", "y", "z", "s", "d", "w", "m"]);
const DIAGONAL_SECOND = new Set(["B", "F", "L", "R"]);

interface KeyPart {
  key: InputKey | null;
  strict: boolean;
  error?: string;
}

function readKeyPart(text: string): KeyPart {
  const key: InputKey = {
    key: "",
    release: false,
    hold: false,
    any: false,
    raw: false,
    charge: 0,
  };
  let strict = false;
  let index = 0;
  let error: string | undefined;

  function readCharge(): number {
    let digits = "";
    while (index < text.length && /\d/.test(text.charAt(index))) {
      digits += text.charAt(index);
      index += 1;
    }
    return Number(digits);
  }

  let inPrefix = true;
  while (inPrefix && index < text.length) {
    const sign = text.charAt(index);
    if (sign === ">") {
      strict = true;
      index += 1;
    } else if (sign === "~") {
      key.release = true;
      index += 1;
      key.charge = readCharge();
    } else if (sign === "/") {
      key.hold = true;
      index += 1;
      key.charge = readCharge();
    } else if (sign === "$") {
      key.any = true;
      index += 1;
    } else if (sign === "*") {
      key.raw = true;
      index += 1;
    } else if (sign === " ") {
      index += 1;
    } else {
      inPrefix = false;
    }
  }

  const first = text.charAt(index);
  const second = text.charAt(index + 1);
  if ((first === "U" || first === "D") && DIAGONAL_SECOND.has(second)) {
    key.key = first + second;
  } else if (DIRECTIONS.has(first) || BUTTONS.has(first)) {
    key.key = first;
  } else if (first === "") {
    error = "No keys found in command step";
  } else {
    error = `Invalid symbol '${first}' found`;
  }
  if (error !== undefined) return { key: null, strict, error };
  return { key, strict };
}

/** Reads an input as Ikemen GO does; a step it could not read stays, without keys, and `error` says why. */
export function parseInput(text: string): ParsedInput {
  if (text.trim() === "") return { steps: [] };
  const steps: InputStep[] = [];
  let error: string | undefined;

  for (const stepText of text.split(",")) {
    const trimmed = stepText.trim();
    const step: InputStep = { keys: [], either: false, strict: false };
    steps.push(step);
    if (trimmed.includes("+") && trimmed.includes("|")) {
      error = "Cannot use both '+' and '|' in the same command step";
      continue;
    }
    step.either = trimmed.includes("|");
    const separator = step.either ? "|" : "+";
    for (const part of trimmed.split(separator)) {
      const read = readKeyPart(part.trim());
      if (read.strict) step.strict = true;
      if (read.error !== undefined) error = read.error;
      if (read.key !== null) step.keys.push(read.key);
    }
  }
  if (error !== undefined) return { steps, error };
  return { steps };
}

const NUMPAD: Record<string, string> = {
  DB: "1",
  D: "2",
  DF: "3",
  B: "4",
  L: "4",
  N: "5",
  F: "6",
  R: "6",
  UB: "7",
  U: "8",
  UF: "9",
};

/** The directions of an input as numpad digits facing right ("236" for a quarter circle forward), buttons left out. */
export function numpadOf(parsed: ParsedInput): string {
  let digits = "";
  for (const step of parsed.steps) {
    for (const key of step.keys) {
      digits += NUMPAD[key.key] ?? "";
    }
  }
  return digits;
}

/** Usual names of motions, in numpad digits, so that a search can say "QCF" for "236". */
export const MOTION_ALIASES: Readonly<Record<string, string>> = {
  qcf: "236",
  qcb: "214",
  dp: "623",
  rdp: "421",
  hcf: "41236",
  hcb: "63214",
  dqcf: "236236",
  dqcb: "214214",
};

const ARROWS: Record<string, string> = {
  U: "↑",
  D: "↓",
  F: "→",
  B: "←",
  R: "→",
  L: "←",
  UF: "↗",
  UB: "↖",
  DF: "↘",
  DB: "↙",
  UR: "↗",
  UL: "↖",
  DR: "↘",
  DL: "↙",
  N: "N",
};

function signsOf(key: InputKey): string[] {
  const signs: string[] = [];
  if (key.release) signs.push(key.charge > 0 ? `~${key.charge}` : "~");
  if (key.hold) signs.push(key.charge > 0 ? `/${key.charge}` : "/");
  if (key.any) signs.push("$");
  if (key.raw) signs.push("*");
  return signs;
}

function sign(text: string): HTMLElement {
  const element = document.createElement("span");
  element.className = "command-input__sign";
  element.textContent = text;
  return element;
}

function drawKey(key: InputKey): HTMLElement {
  const wrapper = document.createElement("span");
  wrapper.className = "command-input__keyed";
  for (const text of signsOf(key)) wrapper.appendChild(sign(text));
  const mark = document.createElement("span");
  const arrow = ARROWS[key.key];
  if (arrow !== undefined) {
    mark.className = "command-input__key command-input__key--direction";
    mark.textContent = arrow;
  } else {
    mark.className = "command-input__key command-input__key--button";
    mark.textContent = key.key;
  }
  wrapper.appendChild(mark);
  return wrapper;
}

/**
 * An input drawn: directions as arrows facing right, buttons as letters, the
 * signs of Ikemen GO beside the key they belong to. The drawing is
 * decoration: the element's label is the input as written in the file. An
 * input Ikemen GO could not read is shown as written, undrawn.
 */
export function renderInput(parsed: ParsedInput, raw: string): HTMLElement {
  const element = document.createElement("span");
  element.className = "command-input";
  element.setAttribute("role", "img");
  element.setAttribute("aria-label", raw);

  if (parsed.error !== undefined) {
    const written = document.createElement("span");
    written.className = "command-input__raw";
    written.textContent = raw;
    element.appendChild(written);
    return element;
  }
  if (parsed.steps.length === 0) {
    element.textContent = t("commands.noKeys", "No keys");
    return element;
  }

  for (const step of parsed.steps) {
    const stepElement = document.createElement("span");
    stepElement.className = "command-input__step";
    if (step.strict) stepElement.appendChild(sign(">"));
    const joiner = step.either ? "|" : "+";
    step.keys.forEach((key, index) => {
      if (index > 0) {
        const separator = document.createElement("span");
        separator.className = "command-input__join";
        separator.textContent = joiner;
        stepElement.appendChild(separator);
      }
      stepElement.appendChild(drawKey(key));
    });
    element.appendChild(stepElement);
  }
  return element;
}
