// What a state is called in the list (item "find a state by what it is"): its
// number, then the comment the author wrote above it, else the name of the
// common state with that number, and what it is (crouching, in the air,
// attacking...) only when that says something.
import { getI18n, t } from "../i18n/i18n.ts";
import type { StateDef } from "../wasm/types.ts";

/** A comment that only draws a line (`;-----`, `;=====`) or notes how hard the state is to read says nothing about the state. */
function saysSomething(text: string): boolean {
  if (text === "") return false;
  if (/^[-=_*#~\s]+$/.test(text)) return false;
  if (/^(cns|zss) difficulty/i.test(text)) return false;
  return true;
}

/** The first comment line among `lines` (the ones above a state's header) that says what the state is, or null. */
export function commentTitle(lines: readonly string[]): string | null {
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith(";")) continue;
    // `;===== <DODGE> =====` and `; ---Land---` are the same title, set off by rules.
    const text = trimmed
      .slice(1)
      .replace(/^[-=_*#~\s]+|[-=_*#~\s]+$/g, "")
      .trim();
    if (saysSomething(text)) return text;
  }
  return null;
}

/** The name of a common state (`Stand`, `Walk`...) in the language in use, or null for a number the common states do not use. */
export function commonStateName(number: number): string | null {
  const key = `commonStateNames.${number}`;
  const i18n = getI18n();
  if (i18n === undefined || !i18n.exists(key)) return null;
  return t(key, "");
}

export function stateRowTitle(def: StateDef, comment: string | null): string {
  const name = comment ?? commonStateName(def.number);
  if (name === null) {
    return t("stateNaming.row", "State {{number}}", {
      number: String(def.number),
    });
  }
  return t("stateNaming.rowNamed", "State {{number}} — {{name}}", {
    number: String(def.number),
    name,
  });
}

/** What the state is, in words, when it is not the plain standing idle one; empty otherwise. */
export function describeState(def: StateDef): string {
  const words: string[] = [];
  if (def.type === "C") words.push(t("stateNaming.typeC", "crouching"));
  if (def.type === "A") words.push(t("stateNaming.typeA", "in the air"));
  if (def.type === "L") words.push(t("stateNaming.typeL", "lying down"));
  if (def.moveType === "A") words.push(t("stateNaming.moveA", "attacking"));
  if (def.moveType === "H") words.push(t("stateNaming.moveH", "being hit"));
  return words.join(", ");
}
