// The blocks of the `.zss` state scripts a character declares, as rows of the
// States list beside the `.cns` states (item 022): a row to pick, and a panel
// with the block's header and the code field of its text. The library gives
// the structure (`character.scripts`); a block's body is raw text edited here,
// kept on the model after a pause or when the field is left, and checked by the
// library's own parser.
import { t } from "../i18n/i18n.ts";
import type { ScriptProblem } from "../scripts/script-check.ts";
import { createCodeEditor } from "../ui/code-editor.ts";
import { createListRow } from "../ui/list-row.ts";
import type { ScriptBlock, ScriptFile } from "../wasm/types.ts";

/** The pause after the last key before the text is kept and checked. */
export const SCRIPT_EDIT_PAUSE_MS = 400;

export interface ScriptBlockHandlers {
  /** Called after a block's body changed on the model (the same object, edited in place). */
  onChange: () => void;
  /** The library's reading of a body: null when it reads. */
  check?: (body: string) => Promise<ScriptProblem | null>;
  onUndo?: () => void;
  onRedo?: () => void;
}

export interface ScriptBlockRow {
  /** `zss:<file>:<block>`, the key of the row in the list. */
  key: string;
  toggle: HTMLElement;
  body: HTMLElement;
  /** Lower case text the search looks in: number or name, file, header, body. */
  searchText: () => string;
  /** Called when the row is opened: a block the file holds with a problem says so then, not for every block of every file at once. */
  opened: () => void;
}

/** `Statedef 200`, `Statedef const(StateDizzy)`, `Function Twice(x) → ret`. */
export function blockTitle(block: ScriptBlock): string {
  if (block.kind === "Function") {
    const params = block.params.join(", ");
    const ret = block.ret.length > 0 ? ` → ${block.ret.join(", ")}` : "";
    return t("scripts.functionTitle", "Function {{name}}({{params}}){{ret}}", {
      name: block.name ?? "",
      params,
      ret,
    });
  }
  const number = block.numberRaw ?? String(block.number);
  const type = block.headerParams.type ?? "?";
  const physics = block.headerParams.physics ?? "?";
  return t(
    "scripts.statedefTitle",
    "State {{number}} (type: {{type}}, physics: {{physics}})",
    { number, type, physics },
  );
}

function headerList(block: ScriptBlock): HTMLElement {
  const list = document.createElement("dl");
  list.className = "script-block__header";
  const entries: [string, string][] =
    block.kind === "Function"
      ? [
          [t("scripts.name", "Name"), block.name ?? ""],
          [t("scripts.parameters", "Parameters"), block.params.join(", ")],
          [t("scripts.returns", "Returns"), block.ret.join(", ")],
        ]
      : Object.entries(block.headerParams);
  for (const [key, value] of entries) {
    const term = document.createElement("dt");
    term.textContent = key;
    const detail = document.createElement("dd");
    detail.textContent = value;
    list.append(term, detail);
  }
  return list;
}

export function renderScriptBlockRow(
  file: ScriptFile,
  fileIndex: number,
  block: ScriptBlock,
  blockIndex: number,
  handlers: ScriptBlockHandlers,
): ScriptBlockRow {
  const key = `zss:${fileIndex}:${blockIndex}`;
  const toggle = createListRow({
    className: "state-editor__statedef-toggle state-editor__script-toggle",
    expandable: true,
    expanded: false,
    text: blockTitle(block),
  });
  toggle.dataset.script = `${fileIndex}:${blockIndex}`;
  const secondary = document.createElement("span");
  secondary.slot = "secondary";
  secondary.textContent = file.file;
  const tag = document.createElement("wuik-tag");
  tag.slot = "end";
  tag.textContent = "zss";
  toggle.append(secondary, tag);

  const body = document.createElement("div");
  body.className = "state-editor__statedef-body script-block";
  body.dataset.script = `${fileIndex}:${blockIndex}`;

  const where = document.createElement("p");
  where.className = "script-block__file";
  where.textContent = t("scripts.inFile", "In {{file}}", { file: file.file });

  const editor = createCodeEditor({
    label: t("scripts.textLabel", "Script of {{title}}", {
      title: blockTitle(block),
    }),
    value: block.body,
    onUndo: () => {
      flush();
      handlers.onUndo?.();
    },
    onRedo: () => {
      flush();
      handlers.onRedo?.();
    },
    onInput: () => {
      schedule();
    },
  });

  let timer: number | undefined;
  let pending = false;
  let checkRun = 0;

  async function checkNow(): Promise<void> {
    if (handlers.check === undefined) return;
    const run = ++checkRun;
    let problem: ScriptProblem | null = null;
    try {
      problem = await handlers.check(editor.value);
    } catch {
      // The engine itself is unavailable: its owner reports that, not this field.
      return;
    }
    if (run !== checkRun) return;
    editor.setProblem(problem);
  }

  function flush(): void {
    window.clearTimeout(timer);
    timer = undefined;
    if (!pending) return;
    pending = false;
    block.body = editor.value;
    handlers.onChange();
    void checkNow();
  }

  function schedule(): void {
    pending = true;
    window.clearTimeout(timer);
    timer = window.setTimeout(flush, SCRIPT_EDIT_PAUSE_MS);
  }

  editor.textarea.addEventListener("focusout", flush);

  body.append(headerList(block), where, editor.element);

  return {
    key,
    toggle,
    body,
    opened: () => {
      void checkNow();
    },
    searchText: () =>
      [
        block.numberRaw ?? String(block.number),
        block.name ?? "",
        file.file,
        Object.values(block.headerParams).join(" "),
        editor.value,
      ]
        .join("\n")
        .toLowerCase(),
  };
}
