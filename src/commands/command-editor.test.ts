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

/** Time/Buffer time/Target state stay plain native `<input type="number">` -- no equivalent component exists, see .vibe/decisions/019. */
function setValue(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function blur(input: HTMLInputElement): void {
  input.dispatchEvent(new Event("blur", { bubbles: true }));
}

function rows(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(".command-editor__row"));
}

function numberField(row: HTMLElement, name: string): HTMLInputElement {
  const el = row.querySelector<HTMLInputElement>(`input[data-field="${name}"]`);
  if (!el) throw new Error(`field ${name} not found`);
  return el;
}

function fieldError(row: HTMLElement, name: string): HTMLElement {
  const el = row.querySelector<HTMLElement>(`[data-field-error="${name}"]`);
  if (!el) throw new Error(`error slot ${name} not found`);
  return el;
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
    expect(numberField(row, "targetState").value).toBe("1000");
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

  it("builds each command as a kit panel whose numeric fields share the one field class (flow 003, F10, F21)", async () => {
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
    for (const field of ["time", "bufferTime", "targetState"]) {
      expect(numberField(row, field).classList.contains("field-number")).toBe(
        true,
      );
    }
  });

  it("shows an inline error for a target state number that doesn't exist, without touching an existing link until fixed", async () => {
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

    setValue(numberField(row, "targetState"), "42");
    blur(numberField(row, "targetState"));

    expect(
      numberField(row, "targetState").classList.contains("is-invalid"),
    ).toBe(true);
    expect(fieldError(row, "targetState").textContent).toBe(
      "No state 42 exists.",
    );
    const last = onChange.mock.calls.at(-1)?.[0] as CommandFile;
    expect(last.commands).toEqual([]);
  });

  it("links an invalid field to its visible error with aria-invalid and aria-describedby, and removes both once fixed", async () => {
    const root = document.createElement("div");
    renderCommandEditor(root, fixtureCharacter(), new Uint8Array([1]), {
      onChange: vi.fn(),
      loadCmd: stubLoadCmd({ ok: true, commandFile: loadedCommandFile() }),
    });
    await vi.waitFor(() => {
      expect(rows(root)).toHaveLength(1);
    });
    const row = rows(root)[0];
    const field = numberField(row, "targetState");

    setValue(field, "42");

    const error = fieldError(row, "targetState");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(field.getAttribute("aria-describedby")).toBe(error.id);
    expect(error.id).not.toBe("");
    expect(error.hidden).toBe(false);
    expect(error.getAttribute("role")).toBe("alert");
    expect(error.hasAttribute("aria-live")).toBe(false);

    setValue(field, "");
    expect(error.hasAttribute("role")).toBe(false);

    expect(field.hasAttribute("aria-invalid")).toBe(false);
    expect(field.hasAttribute("aria-describedby")).toBe(false);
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
    setValue(numberField(row, "targetState"), "42");

    time.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );

    expect(document.activeElement).toBe(numberField(row, "targetState"));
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
    setValue(numberField(row, "targetState"), "42");
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    removeButton(row).dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(numberField(row, "targetState"));
    root.remove();
  });

  it("moves focus to the adjacent row (or Add command) and announces a removal", async () => {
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
    const inner = textField(rows(root)[0], "name").shadowRoot?.querySelector(
      "input",
    );
    expect(inner).toBeTruthy();
    expect(textField(rows(root)[0], "name").shadowRoot?.activeElement).toBe(
      inner,
    );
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

    setValue(numberField(first, "time"), "25");
    blur(numberField(first, "time"));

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

    setValue(numberField(row, "time"), "30");
    blur(numberField(row, "time"));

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
    expect(fieldError(ff, "targetState").hidden).toBe(true);

    setValue(numberField(other, "time"), "9");
    blur(numberField(other, "time"));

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
