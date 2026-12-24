import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import type { CharacterData, ScriptFile } from "../wasm/types.ts";
import { renderStateEditor } from "./state-editor.ts";

beforeAll(async () => {
  await initAppI18n();
});

type CodeProblem = { line: number | null; message: string } | null;

/** The kit's own code field (the state editor imports the kit, which registers it); the problems it is told are noted here rather than read from its shadow DOM. */
interface NotedCodeField extends HTMLElement {
  value: string;
  problem: CodeProblem;
  setProblem(problem: CodeProblem): void;
}

function codeField(scope: ParentNode | null | undefined): NotedCodeField {
  const field = scope?.querySelector<NotedCodeField>("wuik-code-field");
  if (!field) throw new Error("no code field");
  field.problem = null;
  field.setProblem = (problem) => {
    field.problem = problem;
  };
  return field;
}

function typeInto(field: HTMLElement, value: string): void {
  field.dispatchEvent(
    new CustomEvent("wuik-input", { detail: { value }, bubbles: true }),
  );
}

function block(overrides: Partial<ScriptFile["script"]["blocks"][number]>) {
  return {
    kind: "Statedef" as const,
    number: 0,
    headerParams: {},
    params: [],
    ret: [],
    body: "",
    ...overrides,
  };
}

function character(scripts: ScriptFile[]): CharacterData {
  return {
    name: "Z",
    author: "",
    spriteFile: "",
    animationFile: "",
    soundFile: "",
    model: "",
    commandFile: "",
    constantsFile: "",
    stateFiles: [],
    palettes: [],
    animations: [],
    sprites: [],
    stateDefs: [
      {
        number: 5,
        type: "S",
        moveType: "I",
        physics: "S",
        anim: 0,
        ctrl: false,
        powerAdd: 0,
        juggle: 0,
        faceP2: false,
        hitDefPersist: false,
        moveHitPersist: false,
        hitCountPersist: false,
        sprPriority: 0,
        controllers: [],
      },
    ],
    scripts,
  };
}

function scriptFiles(): ScriptFile[] {
  return [
    {
      file: "moves.zss",
      script: {
        blocks: [
          block({
            number: 200,
            headerParams: { type: "S", physics: "N" },
            body: "changeState{value: 11}\n",
          }),
          block({
            kind: "Function",
            name: "Twice",
            params: ["x"],
            ret: ["ret"],
            body: "ret := $x * 2\n",
          }),
        ],
      },
    },
    {
      file: "broken.zss",
      script: { blocks: [] },
      error: 'zss: line 1: malformed block header "[x"',
    },
  ];
}

function setup(options = {}) {
  const root = document.createElement("div");
  document.body.append(root);
  const onChange = vi.fn();
  const scripts = scriptFiles();
  renderStateEditor(root, character(scripts), { onChange, ...options });
  return { root, onChange, scripts };
}

function toggle(root: HTMLElement, key: string): HTMLElement {
  const el = root.querySelector<HTMLElement>(
    `[data-script="${key}"].state-editor__script-toggle`,
  );
  if (!el) throw new Error(`no row ${key}`);
  return el;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("the .zss blocks in the States list", () => {
  it("lists the blocks beside the .cns states, told apart by a tag and their file", () => {
    const { root } = setup();
    const rows = [
      ...root.querySelectorAll<HTMLElement>(
        ".state-editor__index > wuik-list-row",
      ),
    ];
    expect(
      rows.map((row) => row.dataset.statedef ?? `zss ${row.dataset.script}`),
    ).toEqual(["5", "zss 0:0", "zss 0:1"]);
    const first = toggle(root, "0:0");
    expect(first.firstChild?.textContent).toBe(
      "State 200 (type: S, physics: N)",
    );
    expect(first.querySelector('[slot="end"]')?.textContent).toBe("zss");
    expect(first.querySelector('[slot="secondary"]')?.textContent).toBe(
      "moves.zss",
    );
    expect(toggle(root, "0:1").firstChild?.textContent).toBe(
      "Function Twice(x) → ret",
    );
  });

  it("says a script that could not be read, and lists what the others hold", () => {
    const { root } = setup();
    expect(root.querySelector(".state-editor__script-error")?.textContent).toBe(
      'broken.zss could not be read, so its states are not listed: zss: line 1: malformed block header "[x"',
    );
  });

  it("shows the header parameters and the file of an opened block, and its text in a code field", () => {
    const { root } = setup();
    toggle(root, "0:0").click();
    const panel = root.querySelector<HTMLElement>(
      '.script-block[data-script="0:0"]',
    );
    expect(panel?.hidden).toBe(false);
    expect(
      [...(panel?.querySelectorAll("dt, dd") ?? [])].map(
        (el) => el.textContent,
      ),
    ).toEqual(["type", "S", "physics", "N"]);
    expect(panel?.querySelector(".script-block__file")?.textContent).toBe(
      "In moves.zss",
    );
    expect(codeField(panel).value).toBe("changeState{value: 11}\n");
  });

  it("opens one block at a time, a .cns state included", () => {
    const { root } = setup();
    toggle(root, "0:0").click();
    toggle(root, "0:1").click();
    expect(
      root.querySelector<HTMLElement>('.script-block[data-script="0:0"]')
        ?.hidden,
    ).toBe(true);
    expect(
      root.querySelector<HTMLElement>('.script-block[data-script="0:1"]')
        ?.hidden,
    ).toBe(false);
  });

  it("searches by number and by the text of a block, hiding the rows that do not match", () => {
    const { root } = setup();
    const field = root.querySelector<HTMLElement>(
      '[data-field="state-search"]',
    );
    const search = (value: string) =>
      field?.dispatchEvent(
        new CustomEvent("wuik-input", { detail: { value } }),
      );
    const visible = () =>
      [
        ...root.querySelectorAll<HTMLElement>(
          ".state-editor__index > wuik-list-row",
        ),
      ]
        .filter((row) => !row.hidden)
        .map((row) => row.dataset.statedef ?? `zss ${row.dataset.script}`);

    search("200");
    expect(visible()).toEqual(["zss 0:0"]);
    search("$x * 2");
    expect(visible()).toEqual(["zss 0:1"]);
    search("");
    expect(visible()).toEqual(["5", "zss 0:0", "zss 0:1"]);
    search("nothing like this");
    expect(visible()).toEqual([]);
  });
});

describe("editing the text of a block", () => {
  function type(root: HTMLElement, key: string, value: string): NotedCodeField {
    toggle(root, key).click();
    const field = codeField(
      root.querySelector(`.script-block[data-script="${key}"]`),
    );
    typeInto(field, value);
    return field;
  }

  it("keeps the text on the model of that block only, after a pause", () => {
    const { root, onChange, scripts } = setup();
    type(root, "0:0", "changeState{value: 12}\n");
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ scripts });
    expect(scripts[0].script.blocks[0].body).toBe("changeState{value: 12}\n");
    expect(scripts[0].script.blocks[1].body).toBe("ret := $x * 2\n");
  });

  it("merges keys typed within the pause into one change", () => {
    const { root, onChange } = setup();
    const area = type(root, "0:0", "a");
    vi.advanceTimersByTime(300);
    typeInto(area, "ab");
    vi.advanceTimersByTime(300);
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("keeps the text at once when the field is left", () => {
    const { root, onChange, scripts } = setup();
    const area = type(root, "0:0", "x\n");
    area.dispatchEvent(new Event("focusout", { bubbles: true }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(scripts[0].script.blocks[0].body).toBe("x\n");
  });

  it("marks the line the library names, after the pause, and clears it when the text reads", async () => {
    const check = vi.fn(async (body: string) =>
      body.includes("[")
        ? { line: 2, message: 'malformed block header "[x]"' }
        : null,
    );
    const { root } = setup({ checkScriptBody: check });
    const area = type(root, "0:0", "a\n[x]\n");
    vi.advanceTimersByTime(400);
    await vi.advanceTimersByTimeAsync(0);
    expect(area.problem).toEqual({
      line: 2,
      message: 'malformed block header "[x]"',
    });

    typeInto(area, "a\nb\n");
    vi.advanceTimersByTime(400);
    await vi.advanceTimersByTimeAsync(0);
    expect(area.problem).toBeNull();
  });

  it("asks the app to undo or redo, after keeping what was typed, when Ctrl+Z or Ctrl+Y is pressed in the field", () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    const { root, onChange } = setup({ onUndo, onRedo });
    const area = type(root, "0:0", "typed\n");
    const undo = new Event("wuik-undo", { cancelable: true });
    area.dispatchEvent(undo);
    expect(undo.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onUndo).toHaveBeenCalledTimes(1);
    const redo = new Event("wuik-redo", { cancelable: true });
    area.dispatchEvent(redo);
    expect(redo.defaultPrevented).toBe(true);
    expect(onRedo).toHaveBeenCalledTimes(1);
  });
});
