import { afterEach, describe, expect, it, vi } from "vitest";
import { createCodeEditor } from "./code-editor.ts";

function press(
  el: HTMLElement,
  key: string,
  init: KeyboardEventInit = {},
): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  el.dispatchEvent(event);
  return event;
}

afterEach(() => {
  document.body.replaceChildren();
});

function mount(value: string, extra = {}) {
  const editor = createCodeEditor({
    label: "Script of state 200",
    value,
    ...extra,
  });
  document.body.append(editor.element);
  return editor;
}

describe("createCodeEditor", () => {
  it("numbers the lines of the text, and follows the text as it grows", () => {
    const editor = mount("a\nb\n");
    const numbers = () =>
      [...editor.element.querySelectorAll(".code-editor__gutter div")].map(
        (cell) => cell.textContent,
      );
    expect(numbers()).toEqual(["1", "2", "3"]);
    editor.textarea.value = "a\nb\nc\nd";
    editor.textarea.dispatchEvent(new Event("input"));
    expect(numbers()).toEqual(["1", "2", "3", "4"]);
  });

  it("colours what it reads in a layer that holds the same text", () => {
    const editor = mount("changeState{value: 200} # go\n");
    const layer = editor.element.querySelector(".code-editor__layer");
    expect(layer?.textContent).toBe("changeState{value: 200} # go\n\n");
    expect(
      [...(layer?.querySelectorAll(".code-editor__token") ?? [])].map(
        (span) => [
          span.className.replace("code-editor__token code-editor__token--", ""),
          span.textContent,
        ],
      ),
    ).toEqual([
      ["controller", "changeState"],
      ["number", "200"],
      ["comment", "# go"],
    ]);
  });

  it("names the field for assistive technology and keeps the text in a real textarea", () => {
    const editor = mount("x");
    expect(editor.textarea.getAttribute("aria-label")).toBe(
      "Script of state 200",
    );
    expect(
      editor.element
        .querySelector(".code-editor__layer")
        ?.getAttribute("aria-hidden"),
    ).toBe("true");
  });

  it("reports each change of the text", () => {
    const onInput = vi.fn();
    const editor = mount("a", { onInput });
    editor.textarea.value = "ab";
    editor.textarea.dispatchEvent(new Event("input"));
    expect(onInput).toHaveBeenCalledWith("ab");
  });

  it("types a tab at the caret on Tab, replacing the selection", () => {
    const onInput = vi.fn();
    const editor = mount("abcd", { onInput });
    editor.textarea.setSelectionRange(1, 3);
    const event = press(editor.textarea, "Tab");
    expect(event.defaultPrevented).toBe(true);
    expect(editor.textarea.value).toBe("a\td");
    expect(editor.textarea.selectionStart).toBe(2);
    expect(onInput).toHaveBeenCalledWith("a\td");
  });

  it("lets Tab leave once Escape has been pressed, until the next other key", () => {
    const editor = mount("abc");
    press(editor.textarea, "Escape");
    expect(press(editor.textarea, "Tab").defaultPrevented).toBe(false);
    expect(editor.textarea.value).toBe("abc");
    press(editor.textarea, "a");
    expect(press(editor.textarea, "Tab").defaultPrevented).toBe(true);
  });

  it("never types a tab in a read only field", () => {
    const editor = mount("abc", { readOnly: true });
    expect(press(editor.textarea, "Tab").defaultPrevented).toBe(false);
    expect(editor.textarea.value).toBe("abc");
    expect(
      editor.element.querySelector(".code-editor__hint")?.textContent,
    ).toBe("Read only.");
  });

  it("sends Ctrl+Z and Ctrl+Y to the app's history instead of the textarea's own", () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    const editor = mount("abc", { onUndo, onRedo });
    expect(
      press(editor.textarea, "z", { ctrlKey: true }).defaultPrevented,
    ).toBe(true);
    expect(
      press(editor.textarea, "y", { ctrlKey: true }).defaultPrevented,
    ).toBe(true);
    press(editor.textarea, "Z", { ctrlKey: true, shiftKey: true });
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onRedo).toHaveBeenCalledTimes(2);
  });

  it("marks the line a problem names and says it under the field, then clears both", () => {
    const editor = mount("a\nb\nc");
    editor.setProblem({ line: 2, message: 'malformed block header "[b"' });
    expect(
      [
        ...editor.element.querySelectorAll(".code-editor__gutter .is-problem"),
      ].map((cell) => cell.textContent),
    ).toEqual(["2"]);
    const message = editor.element.querySelector<HTMLElement>(
      ".code-editor__problem",
    );
    expect(message?.hidden).toBe(false);
    expect(message?.textContent).toBe('Line 2: malformed block header "[b"');
    editor.setProblem(null);
    expect(
      editor.element.querySelector(".code-editor__gutter .is-problem"),
    ).toBeNull();
    expect(message?.hidden).toBe(true);
  });

  it("says a problem that names no line without a line number", () => {
    const editor = mount("a");
    editor.setProblem({ line: null, message: "reading script source: boom" });
    expect(
      editor.element.querySelector(".code-editor__problem")?.textContent,
    ).toBe("reading script source: boom");
  });
});
