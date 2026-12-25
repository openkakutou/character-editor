import { afterEach, describe, expect, it, vi } from "vitest";
import { getI18n, initAppI18n } from "../i18n/i18n.ts";
import type { LoadCmdResult } from "../wasm/bridge.ts";
import type { CharacterData, CommandFile, StateDef } from "../wasm/types.ts";
import { renderCommandEditor } from "./command-editor.ts";

function fixtureCharacter(
  overrides: Partial<CharacterData> = {},
): CharacterData {
  return {
    name: "Kung Fu Man",
    author: "Elecbyte",
    spriteFile: "kfm.sff",
    animationFile: "kfm.air",
    soundFile: "kfm.snd",
    model: "",
    commandFile: "kfm.cmd",
    constantsFile: "kfm.cns",
    stateFiles: [],
    palettes: [],
    animations: [],
    sprites: [],
    stateDefs: [stateDef({ number: 0 }), stateDef({ number: 1000 })],
    ...overrides,
  };
}

function stateDef(overrides: Partial<StateDef> = {}): StateDef {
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

function loadedCommandFile(overrides: Partial<CommandFile> = {}): CommandFile {
  return {
    remap: {},
    defaults: { time: 15, bufferTime: 1 },
    commands: [
      { name: "QCF_a", input: "~D, DF, F, a", time: 0, bufferTime: 0 },
    ],
    states: [
      stateDef({
        number: -1,
        controllers: [
          {
            type: "ChangeState",
            triggers: ['command = "QCF_a"'],
            parameters: { value: "1000" },
          },
        ],
      }),
    ],
    ...overrides,
  };
}

function stubLoadCmd(
  result: LoadCmdResult,
): (cmdBytes: Uint8Array) => Promise<LoadCmdResult> {
  return async () => result;
}

function rows(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(".command-editor__row"));
}

/** Time and Buffer time are the kit's text input in number mode. */
function numberField(row: HTMLElement, name: string): HTMLElement {
  const el = row.querySelector<HTMLElement>(
    `wuik-text-input[type="number"][data-field="${name}"]`,
  );
  if (!el) throw new Error(`number field ${name} not found`);
  return el;
}

/** The user types in a number field (the kit reports each keystroke). */
function typeNumber(el: HTMLElement, value: string): void {
  el.dispatchEvent(new CustomEvent("wuik-input", { detail: { value } }));
}

/** The user types in a number field and leaves it (the kit reports the change). */
function commitNumber(el: HTMLElement, value: string): void {
  typeNumber(el, value);
  el.dispatchEvent(new CustomEvent("wuik-change", { detail: { value } }));
}

/** Name/Input sequence are `<wuik-text-input>` (backlog item 013), never a plain `<input>` -- see .vibe/decisions/019. */
function textField(row: HTMLElement, name: string): HTMLElement {
  const el = row.querySelector<HTMLElement>(
    `wuik-text-input[data-field="${name}"]`,
  );
  if (!el) throw new Error(`text field ${name} not found`);
  return el;
}

function typeText(el: HTMLElement, value: string): void {
  el.dispatchEvent(new CustomEvent("wuik-input", { detail: { value } }));
}

/** `focusout` (composed + bubbling), not `blur` -- the one event that still crosses the component's shadow boundary. See .vibe/decisions/019. */
function leaveText(el: HTMLElement): void {
  el.dispatchEvent(new Event("focusout", { bubbles: true, composed: true }));
}

/** The lines of a command's "Leads to" list: place, state, conditions. */
function leadLines(row: HTMLElement): string[] {
  return [...row.querySelectorAll(".command-editor__lead")].map(
    (li) =>
      `${li.querySelector(".command-editor__lead-place")?.textContent} | ${li.querySelector("wuik-text-input")?.getAttribute("value")} | ${li.querySelector(".command-editor__lead-when")?.textContent}`,
  );
}

function addButton(root: HTMLElement): HTMLElement {
  return root.querySelector('[data-action="add-command"]') as HTMLElement;
}

function removeButton(row: HTMLElement): HTMLElement {
  return row.querySelector('[data-action="remove-command"]') as HTMLElement;
}

describe("renderCommandEditor", () => {
  it("starts empty and lets the user create a new command with no .cmd file supplied", async () => {
    const root = document.createElement("div");
    const onChange = vi.fn();

    renderCommandEditor(root, fixtureCharacter(), null, { onChange });

    expect(root.querySelector(".command-editor__empty")).not.toBeNull();
    expect(rows(root)).toHaveLength(0);

    addButton(root).click();
    expect(rows(root)).toHaveLength(1);

    const row = rows(root)[0];
    // Freshly added row: blank required fields must not be flagged invalid yet.
    expect(textField(row, "name").hasAttribute("error")).toBe(false);
    expect(textField(row, "input").hasAttribute("error")).toBe(false);

    typeText(textField(row, "name"), "QCF_a");
    leaveText(textField(row, "name"));
    typeText(textField(row, "input"), "~D, DF, F, a");
    leaveText(textField(row, "input"));

    const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(last.commands).toEqual([
      { name: "QCF_a", input: "~D, DF, F, a", time: 0, bufferTime: 0 },
    ]);
    expect(last.states).toEqual([]);
  });

  it("marks the name and input-sequence fields required", async () => {
    const root = document.createElement("div");
    renderCommandEditor(root, fixtureCharacter(), null, { onChange: vi.fn() });

    addButton(root).click();
    const row = rows(root)[0];

    expect(textField(row, "name").hasAttribute("required")).toBe(true);
    expect(textField(row, "input").hasAttribute("required")).toBe(true);
  });

  it("loads and displays an existing command's input sequence, timing, and mapped target state", async () => {
    const root = document.createElement("div");
    const onChange = vi.fn();

    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: true, commandFile: loadedCommandFile() }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(1);
    });

    const row = rows(root)[0];
    expect(textField(row, "name").getAttribute("value")).toBe("QCF_a");
    expect(textField(row, "input").getAttribute("value")).toBe("~D, DF, F, a");
    expect(leadLines(row)).toEqual(["Checked 1 of 1 | 1000 | always"]);
    expect(onChange).toHaveBeenCalledWith(loadedCommandFile(), true);
  });

  it("clears an existing command's input sequence and shows an inline error instead of committing an invalid command, keeping its link", async () => {
    const root = document.createElement("div");
    const onChange = vi.fn();
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: true, commandFile: loadedCommandFile() }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(1);
    });
    const row = rows(root)[0];

    typeText(textField(row, "input"), "   ");
    leaveText(textField(row, "input"));

    expect(textField(row, "input").getAttribute("error")).toBe(
      "Input sequence cannot be empty.",
    );
    const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(last.commands).toEqual([]);
    // The state link stays while the row is broken: a typo must not delete
    // a controller, and fixing the row finds it exactly as it was.
    expect(last.states[0]?.controllers).toEqual([
      {
        type: "ChangeState",
        triggers: ['command = "QCF_a"'],
        parameters: { value: "1000" },
      },
    ]);
  });

  it("builds each command as a kit panel whose numeric fields are kit number inputs (flow 003, F10, F21)", async () => {
    const root = document.createElement("div");
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange: vi.fn(),
      loadCmd: stubLoadCmd({ ok: true, commandFile: loadedCommandFile() }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(1);
    });
    const row = rows(root)[0];

    expect(row.localName).toBe("wuik-panel");
    expect(row.querySelector('input[type="number"]')).toBeNull();
    for (const field of ["time", "bufferTime"]) {
      expect(numberField(row, field).localName).toBe("wuik-text-input");
    }
  });

  it("refuses a state the character does not have on a line of the command, keeping the line as it was, until it is fixed", async () => {
    const root = document.createElement("div");
    const onChange = vi.fn();
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: true, commandFile: loadedCommandFile() }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(1);
    });
    const row = rows(root)[0];
    const field = row.querySelector<HTMLElement>(
      ".command-editor__lead wuik-text-input",
    );
    if (!field) throw new Error("no line");

    onChange.mockClear();
    commitNumber(field, "42");
    expect(field.getAttribute("error")).toBe("No state 42 exists.");
    expect(onChange).not.toHaveBeenCalled();

    commitNumber(field, "0");
    expect(field.hasAttribute("error")).toBe(false);
    const fixed = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(fixed.states[0].controllers[0].parameters.value).toBe("0");
  });

  it("keeps a line whose state is an expression as it is written", async () => {
    const root = document.createElement("div");
    const onChange = vi.fn();
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: true, commandFile: loadedCommandFile() }),
    });
    await vi.waitFor(() => expect(rows(root)).toHaveLength(1));
    const field = rows(root)[0].querySelector<HTMLElement>(
      ".command-editor__lead wuik-text-input",
    );
    if (!field) throw new Error("no line");
    commitNumber(field, "200 + var(5)");
    const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(last.states[0].controllers[0].parameters.value).toBe("200 + var(5)");
  });

  it("moves focus to the first invalid field when Enter is pressed in an invalid row", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange: vi.fn(),
      loadCmd: stubLoadCmd({ ok: true, commandFile: loadedCommandFile() }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(1);
    });
    const row = rows(root)[0];
    const time = numberField(row, "time");
    typeText(textField(row, "input"), "   ");

    time.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );

    const inner = textField(row, "input").shadowRoot?.querySelector("input");
    expect(inner).toBeTruthy();
    expect(textField(row, "input").shadowRoot?.activeElement).toBe(inner);
    root.remove();
  });

  it("ignores Enter on a button of an invalid row", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange: vi.fn(),
      loadCmd: stubLoadCmd({ ok: true, commandFile: loadedCommandFile() }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(1);
    });
    const row = rows(root)[0];
    typeText(textField(row, "input"), "   ");
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    removeButton(row).dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(textField(row, "input").shadowRoot?.activeElement).toBeNull();
    root.remove();
  });

  it("moves focus to the adjacent line of the list (or Add command) and announces a removal", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange: vi.fn(),
      loadCmd: stubLoadCmd({ ok: true, commandFile: loadedCommandFile() }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(1);
    });
    addButton(root).click();
    expect(rows(root)).toHaveLength(2);

    removeButton(rows(root)[0]).click();

    expect(rows(root)).toHaveLength(1);
    expect(root.querySelector('[aria-live="polite"]')?.textContent).toContain(
      "removed",
    );
    const remaining = root.querySelector<HTMLElement>(
      ".command-editor__toggle",
    );
    const inner = remaining?.shadowRoot?.querySelector("button");
    expect(inner).toBeTruthy();
    expect(remaining?.shadowRoot?.activeElement).toBe(inner);
    root.remove();
  });

  it("re-keys a command's target-state link when the command is renamed", async () => {
    const root = document.createElement("div");
    const onChange = vi.fn();
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: true, commandFile: loadedCommandFile() }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(1);
    });
    const row = rows(root)[0];

    typeText(textField(row, "name"), "QCF_a_renamed");
    leaveText(textField(row, "name"));

    const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(last.commands).toEqual([
      { name: "QCF_a_renamed", input: "~D, DF, F, a", time: 0, bufferTime: 0 },
    ]);
    const controllers = last.states[0]?.controllers ?? [];
    expect(controllers).toHaveLength(1);
    expect(controllers[0].triggers).toContain('command = "QCF_a_renamed"');
    expect(controllers[0].parameters.value).toBe("1000");
  });

  it("keeps two commands that share a name and shows no error on either", async () => {
    const root = document.createElement("div");
    const onChange = vi.fn();
    const twoSameName = loadedCommandFile({
      commands: [
        { name: "Twin", input: "~D, F, x", time: 20, bufferTime: 1 },
        { name: "Twin", input: "~D, F, y", time: 20, bufferTime: 1 },
      ],
      states: [],
    });
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: true, commandFile: twoSameName }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(2);
    });
    const [first, second] = rows(root);
    expect(textField(first, "name").getAttribute("error")).toBeNull();
    expect(textField(second, "name").getAttribute("error")).toBeNull();

    commitNumber(numberField(first, "time"), "25");

    const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(last.commands).toEqual([
      { name: "Twin", input: "~D, F, x", time: 25, bufferTime: 1 },
      { name: "Twin", input: "~D, F, y", time: 20, bufferTime: 1 },
    ]);
  });

  it("leaves a linked controller exactly as loaded when only a command's timing is edited", async () => {
    const root = document.createElement("div");
    const onChange = vi.fn();
    const richController = {
      type: "ChangeState",
      triggers: ['command = "QCF_a"', "power >= 1000", "ctrl"],
      parameters: { value: "1000", ctrl: "0" },
    };
    const file = loadedCommandFile({
      states: [stateDef({ number: -1, controllers: [richController] })],
    });
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: true, commandFile: file }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(1);
    });
    const row = rows(root)[0];

    commitNumber(numberField(row, "time"), "30");

    const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(last.commands[0].time).toBe(30);
    expect(last.states[0]?.controllers).toEqual([richController]);
  });

  it("keeps a command that changes to a state defined outside the character's own files, such as a common state", async () => {
    const root = document.createElement("div");
    const onChange = vi.fn();
    const file = loadedCommandFile({
      commands: [
        { name: "FF", input: "F, F", time: 10, bufferTime: 0 },
        { name: "QCF_a", input: "~D, DF, F, a", time: 0, bufferTime: 0 },
      ],
      states: [
        stateDef({
          number: -1,
          controllers: [
            {
              type: "ChangeState",
              triggers: ['command = "FF"'],
              parameters: { value: "100" },
            },
          ],
        }),
      ],
    });
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: true, commandFile: file }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(2);
    });
    const [ff, other] = rows(root);
    expect(
      ff
        .querySelector(".command-editor__lead wuik-text-input")
        ?.hasAttribute("error"),
    ).toBe(false);

    commitNumber(numberField(other, "time"), "9");

    const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(last.commands.map((c) => c.name)).toEqual(["FF", "QCF_a"]);
  });

  it("keeps a linked controller's other triggers and parameters when its command is renamed", async () => {
    const root = document.createElement("div");
    const onChange = vi.fn();
    const file = loadedCommandFile({
      states: [
        stateDef({
          number: -1,
          controllers: [
            {
              type: "ChangeState",
              triggers: ['command = "QCF_a"', "power >= 1000"],
              parameters: { value: "1000", ctrl: "0" },
            },
          ],
        }),
      ],
    });
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: true, commandFile: file }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(1);
    });
    const row = rows(root)[0];

    typeText(textField(row, "name"), "Fireball");
    leaveText(textField(row, "name"));

    const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(last.states[0]?.controllers).toEqual([
      {
        type: "ChangeState",
        triggers: ['command = "Fireball"', "power >= 1000"],
        parameters: { value: "1000", ctrl: "0" },
      },
    ]);
  });

  it("removes a command and its target-state link immediately", async () => {
    const root = document.createElement("div");
    const onChange = vi.fn();
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: true, commandFile: loadedCommandFile() }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(1);
    });
    const row = rows(root)[0];

    removeButton(row).click();

    expect(rows(root)).toHaveLength(0);
    const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(last.commands).toEqual([]);
    expect(last.states[0]?.controllers).toEqual([]);
  });

  it("shows a clear error banner but stays usable when the .cmd file fails to parse", async () => {
    const root = document.createElement("div");
    const onChange = vi.fn();

    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: false, error: "malformed .cmd file" }),
    });

    await vi.waitFor(() => {
      const alert = root.querySelector('[role="alert"]');
      expect(alert).not.toBeNull();
      expect(alert?.textContent).toContain("Couldn't read the command file");
      expect(alert?.querySelector(".problem__detail")?.textContent).toBe(
        "malformed .cmd file",
      );
      expect(
        alert?.querySelector<HTMLElement>(".problem__detail")?.hidden,
      ).toBe(true);
    });

    addButton(root).click();
    expect(rows(root)).toHaveLength(1);
  });

  describe("list with the open command beside it (item 031)", () => {
    const twoCommands = loadedCommandFile({
      commands: [
        { name: "QCF_a", input: "~D, DF, F, a", time: 0, bufferTime: 0 },
        { name: "FF", input: "F, F", time: 10, bufferTime: 0 },
      ],
    });

    async function mountTwo(onChange = vi.fn()): Promise<HTMLElement> {
      const root = document.createElement("div");
      document.body.appendChild(root);
      renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
        onChange,
        loadCmd: stubLoadCmd({ ok: true, commandFile: twoCommands }),
      });
      await vi.waitFor(() => {
        expect(rows(root)).toHaveLength(2);
      });
      return root;
    }

    function toggles(root: HTMLElement): HTMLElement[] {
      return [...root.querySelectorAll<HTMLElement>(".command-editor__toggle")];
    }

    it("lists each command on one line with its name, its input and its target state", async () => {
      const root = await mountTwo();
      expect(toggles(root).map((row) => row.textContent)).toEqual([
        "QCF_a · ~D, DF, F, a → state 1000",
        "FF · F, F",
      ]);
      root.remove();
    });

    it("opens on the first command, then shows only the one chosen", async () => {
      const root = await mountTwo();
      const [first, second] = rows(root);
      expect([first.hidden, second.hidden]).toEqual([false, true]);
      expect(toggles(root)[0]?.hasAttribute("expanded")).toBe(true);
      expect(
        root.querySelector<HTMLElement>(".command-editor__detail-empty")
          ?.hidden,
      ).toBe(true);

      toggles(root)[1]?.click();
      expect([first.hidden, second.hidden]).toEqual([true, false]);
      expect(toggles(root)[1]?.hasAttribute("expanded")).toBe(true);

      toggles(root)[0]?.click();
      expect([first.hidden, second.hidden]).toEqual([false, true]);
      root.remove();
    });

    it("follows an edit of the name in the list line", async () => {
      const root = await mountTwo();
      typeText(textField(rows(root)[1], "name"), "Dash");
      expect(toggles(root)[1]?.textContent).toBe("Dash · F, F");
      root.remove();
    });

    it("says the input sequence sentence once, not in each command", async () => {
      const root = await mountTwo();
      const sentence = "a sequence Ikemen GO would refuse is said";
      expect(root.textContent?.split(sentence).length).toBe(2);
      expect(
        root.querySelector(".command-editor__row .command-editor__hint"),
      ).toBeNull();
      root.remove();
    });

    it("opens a command just added, with the focus in its name", async () => {
      const root = await mountTwo();
      addButton(root).click();
      const added = rows(root)[2];
      expect(added.hidden).toBe(false);
      expect(rows(root)[0].hidden).toBe(true);
      const name = textField(added, "name");
      expect(name.shadowRoot?.activeElement).toBe(
        name.shadowRoot?.querySelector("input"),
      );
      root.remove();
    });

    it("makes the list one tab stop that the arrow keys move along", async () => {
      const root = await mountTwo();
      await Promise.resolve();
      const stops = () =>
        toggles(root).map(
          (row) => row.shadowRoot?.querySelector("button")?.tabIndex,
        );
      expect(stops()).toEqual([0, -1]);
      toggles(root)[0]?.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
          composed: true,
        }),
      );
      expect(stops()).toEqual([-1, 0]);
      root.remove();
    });

    it("keeps the other commands and their links when one is removed", async () => {
      const onChange = vi.fn();
      const root = await mountTwo(onChange);
      removeButton(rows(root)[1]).click();
      const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
      expect(last.commands.map((c) => c.name)).toEqual(["QCF_a"]);
      expect(last.states[0]?.controllers).toHaveLength(1);
      root.remove();
    });
  });

  describe("a screen that was replaced", () => {
    it("does not report to its caller when a field of the removed screen loses focus, so another character's commands are left alone", async () => {
      const first = document.createElement("div");
      const onChangeFirst = vi.fn();
      renderCommandEditor(first, fixtureCharacter(), new Uint8Array([1]), {
        onChange: onChangeFirst,
        loadCmd: stubLoadCmd({ ok: true, commandFile: loadedCommandFile() }),
      });
      await vi.waitFor(() => {
        expect(rows(first)).toHaveLength(1);
      });
      const staleRow = rows(first)[0];
      onChangeFirst.mockClear();

      const second = document.createElement("div");
      renderCommandEditor(second, fixtureCharacter(), null, {
        onChange: vi.fn(),
      });
      leaveText(textField(staleRow, "name"));
      commitNumber(numberField(staleRow, "time"), "33");

      expect(onChangeFirst).not.toHaveBeenCalled();
    });
  });

  describe("resuming from the document after an undo or a redo", () => {
    it("shows the given commands without parsing a file or reporting a first load", async () => {
      const root = document.createElement("div");
      const onChange = vi.fn();
      const loadCmd = vi.fn();
      renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
        onChange,
        loadCmd,
        resume: loadedCommandFile(),
      });
      expect(loadCmd).not.toHaveBeenCalled();
      expect(onChange).not.toHaveBeenCalled();
      expect(rows(root)).toHaveLength(1);
      expect(textField(rows(root)[0], "name").getAttribute("value")).toBe(
        "QCF_a",
      );
      expect(leadLines(rows(root)[0])).toEqual([
        "Checked 1 of 1 | 1000 | always",
      ]);
    });

    it("builds its next edit on the given commands, not on the ones it had before", async () => {
      const root = document.createElement("div");
      const onChange = vi.fn();
      const restored = loadedCommandFile({
        commands: [
          { name: "QCF_a", input: "~D, DF, F, a", time: 0, bufferTime: 0 },
          { name: "FF", input: "F, F", time: 10, bufferTime: 0 },
        ],
      });
      renderCommandEditor(root, fixtureCharacter(), null, {
        onChange,
        resume: restored,
      });
      commitNumber(numberField(rows(root)[1], "time"), "11");
      const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
      expect(last.commands.map((c) => [c.name, c.time])).toEqual([
        ["QCF_a", 0],
        ["FF", 11],
      ]);
    });
  });

  describe("localization (backlog item 012)", () => {
    afterEach(async () => {
      await getI18n()?.changeLanguage("en");
      window.localStorage.clear();
    });

    it("retranslates the heading and a currently shown validation error, keeping the row's data", async () => {
      const root = document.createElement("div");
      renderCommandEditor(root, fixtureCharacter(), null, {
        onChange: vi.fn(),
      });
      addButton(root).click();
      leaveText(textField(rows(root)[0], "name"));
      expect(textField(rows(root)[0], "name").getAttribute("error")).toBe(
        "Name cannot be empty.",
      );

      await initAppI18n();
      await getI18n()?.changeLanguage("fr");

      expect(root.querySelector("h2")?.textContent).toBe("Commandes");
      expect(textField(rows(root)[0], "name").getAttribute("error")).toBe(
        "Le nom ne peut pas être vide.",
      );
    });

    it("retranslates a shown load-error status in place", async () => {
      const root = document.createElement("div");
      renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
        onChange: vi.fn(),
        loadCmd: stubLoadCmd({ ok: false, error: "malformed .cmd file" }),
      });
      await vi.waitFor(() => {
        expect(root.querySelector('[role="alert"]')).not.toBeNull();
      });

      await initAppI18n();
      await getI18n()?.changeLanguage("fr");

      const alert = root.querySelector('[role="alert"]');
      expect(alert?.textContent).toContain(
        "Impossible de lire le fichier de commandes",
      );
      expect(alert?.querySelector(".problem__detail")?.textContent).toBe(
        "malformed .cmd file",
      );
    });
  });
});

describe("the input drawn, and refused as Ikemen GO refuses it", () => {
  async function mount(commandFile: CommandFile, onChange = vi.fn()) {
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: true, commandFile }),
    });
    await vi.waitFor(() =>
      expect(rows(root)).toHaveLength(commandFile.commands.length),
    );
    return { root, onChange };
  }

  function drawn(row: HTMLElement): string[] {
    return [...row.querySelectorAll(".command-input__key")].map(
      (key) => key.textContent ?? "",
    );
  }

  it("draws the input as arrows and buttons under its field, and again as it is typed", async () => {
    const { root } = await mount(loadedCommandFile());
    expect(drawn(rows(root)[0])).toEqual(["↓", "↘", "→", "a"]);
    typeText(textField(rows(root)[0], "input"), "F, F, y");
    expect(drawn(rows(root)[0])).toEqual(["→", "→", "y"]);
    root.remove();
  });

  it("flags an edited input Ikemen GO would refuse, with its message, and keeps the command out of what it reports", async () => {
    const { root, onChange } = await mount(loadedCommandFile());
    onChange.mockClear();
    typeText(textField(rows(root)[0], "input"), "~D, Q");
    leaveText(textField(rows(root)[0], "input"));
    expect(textField(rows(root)[0], "input").getAttribute("error")).toBe(
      "Ikemen GO would not read this input: Invalid symbol 'Q' found.",
    );
    expect(onChange.mock.calls.at(-1)?.[0].commands).toEqual([]);
    root.remove();
  });

  it("says, without dropping it, that a command Ikemen GO refuses as the file has it", async () => {
    const odd = loadedCommandFile({
      commands: [{ name: "Odd", input: "x+y|z", time: 0, bufferTime: 0 }],
      states: [],
    });
    const { root, onChange } = await mount(odd);
    expect(
      rows(root)[0].querySelector(".command-editor__input-note")?.textContent,
    ).toBe(
      "Ikemen GO would not read this input: Cannot use both '+' and '|' in the same command step.",
    );
    typeText(textField(rows(root)[0], "name"), "Odd2");
    expect(onChange.mock.calls.at(-1)?.[0].commands).toEqual([
      { name: "Odd2", input: "x+y|z", time: 0, bufferTime: 0 },
    ]);
    root.remove();
  });
});

describe("the states a command leads to, and the order the game checks them", () => {
  function twoStates(): CommandFile {
    return loadedCommandFile({
      commands: [
        { name: "x", input: "x", time: 0, bufferTime: 0 },
        { name: "a", input: "a", time: 0, bufferTime: 0 },
      ],
      states: [
        stateDef({
          number: -1,
          controllers: [
            {
              type: "ChangeState",
              triggers: ['command = "x"', "statetype = S"],
              parameters: { value: "200" },
            },
            {
              type: "ChangeState",
              triggers: ['command = "a"'],
              parameters: { value: "1000" },
            },
            {
              type: "ChangeState",
              triggers: ['command = "x"', "statetype = C"],
              parameters: { value: "400" },
            },
          ],
        }),
      ],
    });
  }

  async function mount() {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const onChange = vi.fn();
    renderCommandEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({ number: 0 }),
          stateDef({ number: 200 }),
          stateDef({ number: 400 }),
          stateDef({ number: 1000 }),
        ],
      }),
      new Uint8Array([1]),
      {
        onChange,
        loadCmd: stubLoadCmd({ ok: true, commandFile: twoStates() }),
      },
    );
    await vi.waitFor(() => expect(rows(root)).toHaveLength(2));
    return { root, onChange };
  }

  function lines(row: HTMLElement): string[] {
    return [...row.querySelectorAll(".command-editor__lead")].map(
      (li) =>
        `${li.querySelector(".command-editor__lead-place")?.textContent} | ${li.querySelector("wuik-text-input")?.getAttribute("value")} | ${li.querySelector(".command-editor__lead-when")?.textContent}`,
    );
  }

  it("lists every state it leads to, the conditions beside it and its place among the checks", async () => {
    const { root } = await mount();
    expect(lines(rows(root)[0])).toEqual([
      "Checked 1 of 3 | 200 | statetype = S",
      "Checked 3 of 3 | 400 | statetype = C",
    ]);
    expect(lines(rows(root)[1])).toEqual(["Checked 2 of 3 | 1000 | always"]);
    root.remove();
  });

  it("moves a line up to check it earlier, and reports the controllers in their new order", async () => {
    const { root, onChange } = await mount();
    const second = rows(root)[0].querySelectorAll<HTMLElement>(
      '[data-action="lead-up"]',
    )[1];
    second.click();
    const values = onChange.mock.calls
      .at(-1)?.[0]
      .states[0].controllers.map(
        (c: { parameters: { value: string } }) => c.parameters.value,
      );
    expect(values).toEqual(["200", "400", "1000"]);
    expect(lines(rows(root)[0])).toEqual([
      "Checked 1 of 3 | 200 | statetype = S",
      "Checked 2 of 3 | 400 | statetype = C",
    ]);
    root.remove();
  });

  it("changes one state of the command and leaves the other where it was", async () => {
    const { root, onChange } = await mount();
    const field = rows(root)[0].querySelectorAll<HTMLElement>(
      ".command-editor__lead wuik-text-input",
    )[1];
    field.dispatchEvent(
      new CustomEvent("wuik-change", { detail: { value: "0" } }),
    );
    const values = onChange.mock.calls
      .at(-1)?.[0]
      .states[0].controllers.map(
        (c: { parameters: { value: string } }) => c.parameters.value,
      );
    expect(values).toEqual(["200", "1000", "0"]);
    root.remove();
  });

  it("takes one line out and keeps the others", async () => {
    const { root, onChange } = await mount();
    rows(root)[0]
      .querySelectorAll<HTMLElement>('[data-action="lead-remove"]')[0]
      .click();
    const values = onChange.mock.calls
      .at(-1)?.[0]
      .states[0].controllers.map(
        (c: { parameters: { value: string } }) => c.parameters.value,
      );
    expect(values).toEqual(["1000", "400"]);
    root.remove();
  });

  it("is the one place the states of a command are said: there is no second field for the first of them", async () => {
    const { root } = await mount();
    expect(
      rows(root)[0].querySelector('[data-field="targetState"]'),
    ).toBeNull();
    expect(rows(root)[0].textContent).not.toContain("Target state");
    root.remove();
  });
});

describe("adding a state to a command that leads nowhere", () => {
  async function mountOne(commandFile: CommandFile) {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const onChange = vi.fn();
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: true, commandFile }),
    });
    await vi.waitFor(() =>
      expect(rows(root)).toHaveLength(commandFile.commands.length),
    );
    return { root, onChange };
  }

  const nowhere = (): CommandFile =>
    loadedCommandFile({
      commands: [{ name: "Jab", input: "x", time: 0, bufferTime: 0 }],
      states: [],
    });

  function addState(row: HTMLElement, value: string): void {
    const field = row.querySelector<HTMLElement>('[data-field="addState"]');
    field?.dispatchEvent(new CustomEvent("wuik-input", { detail: { value } }));
    row.querySelector<HTMLElement>('[data-action="add-lead"]')?.click();
  }

  it("says that it leads nowhere yet, and offers to add a state", async () => {
    const { root } = await mountOne(nowhere());
    const row = rows(root)[0];
    expect(leadLines(row)).toEqual([]);
    expect(row.querySelector(".command-editor__leads-note")?.textContent).toBe(
      "No state yet: this command does nothing until a line leads it somewhere.",
    );
    root.remove();
  });

  it("adds a ChangeState to a state of the character, in state -1, and lists it", async () => {
    const { root, onChange } = await mountOne(nowhere());
    const row = rows(root)[0];
    addState(row, "1000");
    const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(last.states).toHaveLength(1);
    expect(last.states[0].number).toBe(-1);
    expect(last.states[0].controllers).toEqual([
      {
        type: "ChangeState",
        triggers: ['command = "Jab" && ctrl'],
        parameters: { value: "1000" },
      },
    ]);
    expect(leadLines(rows(root)[0])).toEqual(["Checked 1 of 1 | 1000 | ctrl"]);
    expect(
      rows(root)[0].querySelector(
        ".command-editor__toggle, [data-command-toggle]",
      ),
    ).toBeNull();
    root.remove();
  });

  it("adds another line after the lines a command already has", async () => {
    const { root, onChange } = await mountOne(loadedCommandFile());
    addState(rows(root)[0], "0");
    const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(last.states[0].controllers.map((c) => c.parameters.value)).toEqual([
      "1000",
      "0",
    ]);
    expect(leadLines(rows(root)[0])).toHaveLength(2);
    root.remove();
  });

  it("knows the states the character has now, not those it had when the screen was drawn: a state added since can be led to", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const states = [0];
    const onChange = vi.fn();
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange,
      loadCmd: stubLoadCmd({ ok: true, commandFile: nowhere() }),
      stateNumbers: () => states,
    });
    await vi.waitFor(() => expect(rows(root)).toHaveLength(1));
    const row = rows(root)[0];
    const field = row.querySelector<HTMLElement>('[data-field="addState"]');

    addState(row, "200");
    expect(field?.getAttribute("error")).toBe("No state 200 exists.");

    states.push(200);
    addState(row, "200");
    const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(last.states[0].controllers.map((c) => c.parameters.value)).toEqual([
      "200",
    ]);
    root.remove();
  });

  it("refuses what is not a state number, and a state the character does not have, saying why", async () => {
    const { root, onChange } = await mountOne(nowhere());
    const row = rows(root)[0];
    const field = row.querySelector<HTMLElement>('[data-field="addState"]');
    onChange.mockClear();
    addState(row, "");
    expect(field?.getAttribute("error")).toBe(
      "Target state must be a whole number.",
    );
    addState(row, "42");
    expect(field?.getAttribute("error")).toBe("No state 42 exists.");
    expect(onChange).not.toHaveBeenCalled();
    root.remove();
  });
});
