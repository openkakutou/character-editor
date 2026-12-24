// A text field for code: line numbers, a coloured layer under a transparent
// textarea (so the caret, the selection, the keyboard and the screen reader are
// the browser's own), Tab that types a tab, and the line a problem names marked.
// No editor library: a textarea over a layer is what the job needs, and the
// colouring is `scripts/zss-highlight.ts`.
import { t } from "../i18n/i18n.ts";
import { highlightZss } from "../scripts/zss-highlight.ts";

export interface CodeProblem {
  /** From 1; null when the problem names no line. */
  line: number | null;
  message: string;
}

export interface CodeEditorOptions {
  /** The accessible name of the text field. */
  label: string;
  value: string;
  readOnly?: boolean;
  /** Called on every change of the text. */
  onInput?: (value: string) => void;
  /** Ctrl+Z and Ctrl+Y act on the app's history, not on the textarea's own. */
  onUndo?: () => void;
  onRedo?: () => void;
}

export interface CodeEditor {
  readonly element: HTMLElement;
  readonly textarea: HTMLTextAreaElement;
  readonly value: string;
  /** Marks the line and says the problem under the field; null clears it. */
  setProblem(problem: CodeProblem | null): void;
}

function lineCount(text: string): number {
  return text.split("\n").length;
}

export function createCodeEditor(options: CodeEditorOptions): CodeEditor {
  const element = document.createElement("div");
  element.className = "code-editor";

  const frame = document.createElement("div");
  frame.className = "code-editor__frame";
  const gutter = document.createElement("div");
  gutter.className = "code-editor__gutter";
  gutter.setAttribute("aria-hidden", "true");
  const surface = document.createElement("div");
  surface.className = "code-editor__surface";
  const layer = document.createElement("pre");
  layer.className = "code-editor__layer";
  layer.setAttribute("aria-hidden", "true");
  const textarea = document.createElement("textarea");
  textarea.className = "code-editor__input";
  textarea.spellcheck = false;
  textarea.wrap = "off";
  textarea.readOnly = options.readOnly === true;
  textarea.setAttribute("aria-label", options.label);
  textarea.setAttribute("autocapitalize", "off");
  textarea.value = options.value;
  surface.append(layer, textarea);
  frame.append(gutter, surface);

  const hint = document.createElement("p");
  hint.className = "code-editor__hint";
  const problemLine = document.createElement("p");
  problemLine.className = "code-editor__problem";
  problemLine.setAttribute("role", "alert");
  problemLine.hidden = true;
  element.append(frame, hint, problemLine);

  let problem: CodeProblem | null = null;
  // Escape lets the next Tab leave the field instead of typing a tab.
  let tabLeaves = false;

  function paintHint(): void {
    hint.textContent = options.readOnly
      ? t("codeEditor.readOnly", "Read only.")
      : t(
          "codeEditor.tabHint",
          "Tab types a tab. Press Escape, then Tab, to leave the field.",
        );
  }

  function paintGutter(): void {
    const count = lineCount(textarea.value);
    gutter.replaceChildren();
    for (let line = 1; line <= count; line++) {
      const cell = document.createElement("div");
      cell.textContent = String(line);
      if (problem?.line === line) cell.classList.add("is-problem");
      gutter.append(cell);
    }
  }

  function paintLayer(): void {
    layer.replaceChildren();
    for (const token of highlightZss(textarea.value)) {
      if (token.type === "plain") {
        layer.append(document.createTextNode(token.text));
        continue;
      }
      const span = document.createElement("span");
      span.className = `code-editor__token code-editor__token--${token.type}`;
      span.textContent = token.text;
      layer.append(span);
    }
    // A last empty line has height only when something follows it.
    layer.append(document.createTextNode("\n"));
  }

  function paint(): void {
    paintLayer();
    paintGutter();
  }

  function syncScroll(): void {
    layer.scrollTop = textarea.scrollTop;
    layer.scrollLeft = textarea.scrollLeft;
    gutter.scrollTop = textarea.scrollTop;
  }

  textarea.addEventListener("input", () => {
    paint();
    options.onInput?.(textarea.value);
  });
  textarea.addEventListener("scroll", syncScroll);
  textarea.addEventListener("blur", () => {
    tabLeaves = false;
  });
  textarea.addEventListener("keydown", (event) => {
    const mod = event.ctrlKey || event.metaKey;
    if (mod && !event.shiftKey && event.key.toLowerCase() === "z") {
      event.preventDefault();
      options.onUndo?.();
      return;
    }
    if (
      mod &&
      (event.key.toLowerCase() === "y" ||
        (event.shiftKey && event.key.toLowerCase() === "z"))
    ) {
      event.preventDefault();
      options.onRedo?.();
      return;
    }
    if (event.key === "Escape") {
      tabLeaves = true;
      return;
    }
    if (
      event.key === "Tab" &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey
    ) {
      if (tabLeaves || options.readOnly) return;
      event.preventDefault();
      textarea.setRangeText(
        "\t",
        textarea.selectionStart,
        textarea.selectionEnd,
        "end",
      );
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    tabLeaves = false;
  });

  paintHint();
  paint();

  return {
    element,
    textarea,
    get value() {
      return textarea.value;
    },
    setProblem(next) {
      problem = next;
      problemLine.hidden = next === null;
      if (next === null) {
        problemLine.textContent = "";
      } else if (next.line === null) {
        problemLine.textContent = next.message;
      } else {
        problemLine.textContent = t(
          "codeEditor.problemAtLine",
          "Line {{line}}: {{message}}",
          { line: String(next.line), message: next.message },
        );
      }
      paintGutter();
    },
  };
}
