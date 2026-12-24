import { describe, expect, it } from "vitest";
import { highlightZss } from "./zss-highlight.ts";

function kinds(text: string): [string, string][] {
  return highlightZss(text)
    .filter((token) => token.type !== "plain")
    .map((token) => [token.type, token.text]);
}

describe("highlightZss", () => {
  it("covers the whole text, unchanged, in order", () => {
    const text = "if time = 0 {\n\tplaySnd{value: s5, 1.5} # go\n}\n";
    expect(
      highlightZss(text)
        .map((token) => token.text)
        .join(""),
    ).toBe(text);
  });

  it("marks keywords, whatever their case, and not the words that only contain one", () => {
    expect(kinds("If x { } elseif y { } iffy")).toEqual([
      ["keyword", "If"],
      ["keyword", "elseif"],
    ]);
  });

  it("marks a controller by the brace that follows its name", () => {
    expect(kinds("changeState{value: 200}\nplaySnd{value: 1}")).toEqual([
      ["controller", "changeState"],
      ["number", "200"],
      ["controller", "playSnd"],
      ["number", "1"],
    ]);
  });

  it("does not take a condition before a brace for a controller", () => {
    expect(kinds("if animTime { }")).toEqual([["keyword", "if"]]);
  });

  it("marks numbers, with a decimal part, but not the digits of a name", () => {
    expect(kinds("var(5) := 1.25 + x2 - 3")).toEqual([
      ["keyword", "var"],
      ["number", "5"],
      ["number", "1.25"],
      ["number", "3"],
    ]);
  });

  it("marks a string, and sees no comment or number inside it", () => {
    expect(kinds('map{name: "a # 5"}')).toEqual([
      ["controller", "map"],
      ["string", '"a # 5"'],
    ]);
  });

  it("marks a comment to the end of its line only", () => {
    expect(kinds("x = 1 # note 7\ny = 2")).toEqual([
      ["number", "1"],
      ["comment", "# note 7"],
      ["number", "2"],
    ]);
  });

  it("leaves a string that is never closed to the end of its line", () => {
    expect(kinds('a "oops\nb 3')).toEqual([
      ["string", '"oops'],
      ["number", "3"],
    ]);
  });
});
