// A light colouring of Ikemen GO's `.zss` text: comments (`#` to the end of
// the line), strings, numbers, keywords and controllers (a name directly followed by
// `{`, as `changeState{`: after a space it is a condition, `if x {`). It reads no grammar, only these shapes, so a wrong colour never means a
// wrong script: the library decides what a block is, the engine what its text
// means.

export type ZssTokenType =
  | "plain"
  | "comment"
  | "string"
  | "number"
  | "keyword"
  | "controller";

export interface ZssToken {
  type: ZssTokenType;
  text: string;
}

const KEYWORDS = new Set([
  "if",
  "else",
  "elseif",
  "switch",
  "case",
  "default",
  "for",
  "while",
  "break",
  "continue",
  "return",
  "var",
  "const",
  "persistent",
  "ignorehitpause",
]);

const IDENTIFIER = /[A-Za-z_$][A-Za-z0-9_$.]*/y;
const NUMBER = /\d+(?:\.\d+)?/y;

function matchAt(pattern: RegExp, text: string, index: number): string | null {
  pattern.lastIndex = index;
  const found = pattern.exec(text);
  return found === null ? null : found[0];
}

function endOfLine(text: string, from: number): number {
  const end = text.indexOf("\n", from);
  return end === -1 ? text.length : end;
}

/** Splits `text` into runs of one kind; joining their texts gives `text` back. */
export function highlightZss(text: string): ZssToken[] {
  const tokens: ZssToken[] = [];
  let plainFrom = 0;
  let index = 0;

  function push(type: ZssTokenType, end: number): void {
    if (plainFrom < index) {
      tokens.push({ type: "plain", text: text.slice(plainFrom, index) });
    }
    tokens.push({ type, text: text.slice(index, end) });
    index = end;
    plainFrom = end;
  }

  while (index < text.length) {
    const char = text[index];
    if (char === "#") {
      push("comment", endOfLine(text, index));
      continue;
    }
    if (char === '"') {
      const close = text.indexOf('"', index + 1);
      const lineEnd = endOfLine(text, index);
      const end = close !== -1 && close < lineEnd ? close + 1 : lineEnd;
      push("string", end);
      continue;
    }
    const word = matchAt(IDENTIFIER, text, index);
    if (word !== null) {
      const end = index + word.length;
      if (KEYWORDS.has(word.toLowerCase())) {
        push("keyword", end);
      } else if (text[end] === "{") {
        push("controller", end);
      } else {
        index = end;
      }
      continue;
    }
    const number = matchAt(NUMBER, text, index);
    if (number !== null) {
      push("number", index + number.length);
      continue;
    }
    index++;
  }
  if (plainFrom < text.length) {
    tokens.push({ type: "plain", text: text.slice(plainFrom) });
  }
  return tokens;
}
