import { afterEach, describe, expect, it, vi } from "vitest";
import { getI18n, initAppI18n } from "../i18n/i18n.ts";
import type { CharacterData, StateDef } from "../wasm/types.ts";
import { STATE_TEXT_REFRESH_MS, renderStateEditor } from "./state-editor.ts";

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
    stateDefs: [],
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

function toggle(root: HTMLElement, statedefNumber: number): HTMLButtonElement {
  const el = root.querySelector<HTMLButtonElement>(
    `.state-editor__statedef-toggle[data-statedef="${statedefNumber}"]`,
  );
  if (!el) throw new Error(`toggle not found for statedef ${statedefNumber}`);
  return el;
}

function controllerRows(
  root: HTMLElement,
  statedefNumber: number,
): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      `[data-statedef="${statedefNumber}"] .state-editor__controller`,
    ),
  );
}

/** Types into a kit text field (reported as `wuik-input`). */
function setValue(input: Element, value: string): void {
  input.setAttribute("value", value);
  input.dispatchEvent(
    new CustomEvent("wuik-input", { detail: { value }, bubbles: true }),
  );
}

/** Leaves a kit text field (`focusout` crosses the shadow boundary). */
function blur(input: Element): void {
  input.dispatchEvent(new Event("focusout", { bubbles: true }));
}

function click(el: Element | null): void {
  if (!el) throw new Error("cannot click a null element");
  el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

function need<T>(el: T | null, what: string): T {
  if (!el) throw new Error(`${what} not found`);
  return el;
}

describe("renderStateEditor", () => {
  it("lists every StateDef by its number, its common name, and what it is only when that says something", async () => {
    await initAppI18n();
    await getI18n()?.changeLanguage("en");
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({ number: 0, type: "S", moveType: "I", physics: "S" }),
          stateDef({ number: 200, type: "A", moveType: "A", physics: "A" }),
        ],
      }),
      { onChange: vi.fn() },
    );

    // 0 is the common state "Stand"; a plain standing idle state says no more.
    expect(toggle(root, 0).textContent).toBe("State 0 — Stand");
    // A state of no common name is its number, and what it is.
    expect(toggle(root, 200).textContent).toBe(
      "State 200in the air, attacking",
    );
    expect(
      toggle(root, 200).querySelector('[slot="secondary"]')?.textContent,
    ).toBe("in the air, attacking");
  });

  it("shows a StateDef's controllers, in order, once expanded", () => {
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({
            number: 0,
            controllers: [
              {
                type: "VelSet",
                triggers: ["Time = 0"],
                parameters: { x: "0" },
              },
              { type: "ChangeState", triggers: [], parameters: { value: "0" } },
            ],
          }),
        ],
      }),
      { onChange: vi.fn() },
    );

    click(toggle(root, 0));

    const rows = controllerRows(root, 0);
    expect(rows).toHaveLength(2);
    expect(
      rows[0]
        .querySelector<HTMLElement>('[data-field="type"]')
        ?.getAttribute("value"),
    ).toBe("VelSet");
    expect(
      rows[1]
        .querySelector<HTMLElement>('[data-field="type"]')
        ?.getAttribute("value"),
    ).toBe("ChangeState");
  });

  it("shows an empty state, not a blank list, for a StateDef with no controllers", () => {
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [stateDef({ number: 0, controllers: [] })],
      }),
      { onChange: vi.fn() },
    );

    click(toggle(root, 0));

    expect(controllerRows(root, 0)).toHaveLength(0);
    expect(
      root.querySelector(`.state-editor__statedef-body[data-statedef="0"]`)
        ?.textContent,
    ).toMatch(/no state controllers/i);
  });

  it("commits an edited controller type, trigger, and parameter into a patch", () => {
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({
            number: 0,
            controllers: [
              {
                type: "VelSet",
                triggers: ["Time = 0"],
                parameters: { x: "0" },
              },
            ],
          }),
        ],
      }),
      { onChange },
    );
    click(toggle(root, 0));

    const row = controllerRows(root, 0)[0];
    const typeInput = row.querySelector<HTMLElement>('[data-field="type"]');
    if (!typeInput) throw new Error("type input not found");
    setValue(typeInput, "VelAdd");
    blur(typeInput);

    const triggerInput = row.querySelector<HTMLElement>(
      '[data-trigger-index="0"]',
    );
    if (!triggerInput) throw new Error("trigger input not found");
    setValue(triggerInput, "Time = 1");
    blur(triggerInput);

    const paramValueInput = row.querySelector<HTMLElement>(
      '[data-parameter-index="0"][data-parameter-part="value"]',
    );
    if (!paramValueInput) throw new Error("parameter value input not found");
    setValue(paramValueInput, "5");
    blur(paramValueInput);

    expect(onChange).toHaveBeenCalled();
    const lastPatch = onChange.mock.calls.at(-1)?.[0] as Partial<CharacterData>;
    const committed = lastPatch.stateDefs?.[0].controllers[0];
    expect(committed).toEqual({
      type: "VelAdd",
      triggers: ["Time = 1"],
      parameters: { x: "5" },
    });
  });

  it("edits type, triggers and parameters with labelled kit text fields (flow 003, F10)", () => {
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({
            number: 0,
            controllers: [
              {
                type: "VelSet",
                triggers: ["Time = 0"],
                parameters: { x: "1" },
              },
            ],
          }),
        ],
      }),
      { onChange: vi.fn() },
    );
    click(toggle(root, 0));

    const row = controllerRows(root, 0)[0];
    const fields = [
      row.querySelector('[data-field="type"]'),
      row.querySelector('[data-trigger-index="0"]'),
      row.querySelector('[data-parameter-part="key"]'),
      row.querySelector('[data-parameter-part="value"]'),
    ];
    expect(fields.map((f) => f?.localName)).toEqual(
      Array(4).fill("wuik-text-input"),
    );
    expect(fields.map((f) => f?.getAttribute("label"))).toEqual([
      "State controller type",
      "Trigger 1",
      "Parameter 1 name",
      "Parameter 1 value",
    ]);
    expect(row.querySelector("input")).toBeNull();
  });

  it("adds a new controller with an empty, editable type -- never flagged unsupported", () => {
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [stateDef({ number: 0, controllers: [] })],
      }),
      { onChange },
    );
    click(toggle(root, 0));

    click(
      root.querySelector(`[data-statedef="0"] [data-action="add-controller"]`),
    );

    const rows = controllerRows(root, 0);
    expect(rows).toHaveLength(1);
    expect(
      rows[0].querySelector(".state-editor__unsupported-badge"),
    ).toBeNull();
    const typeInput = rows[0].querySelector<HTMLElement>('[data-field="type"]');
    expect(typeInput).not.toBeNull();
    expect(typeInput?.getAttribute("value")).toBe("");
    expect(typeInput?.hasAttribute("disabled")).toBe(false);

    const lastPatch = onChange.mock.calls.at(-1)?.[0] as Partial<CharacterData>;
    expect(lastPatch.stateDefs?.[0].controllers).toHaveLength(1);
  });

  it("removes a controller immediately, with no confirmation step", () => {
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({
            number: 0,
            controllers: [
              { type: "VelSet", triggers: [], parameters: {} },
              { type: "ChangeState", triggers: [], parameters: {} },
            ],
          }),
        ],
      }),
      { onChange },
    );
    click(toggle(root, 0));

    click(
      controllerRows(root, 0)[0].querySelector(
        '[data-action="remove-controller"]',
      ),
    );

    expect(controllerRows(root, 0)).toHaveLength(1);
    const lastPatch = onChange.mock.calls.at(-1)?.[0] as Partial<CharacterData>;
    expect(lastPatch.stateDefs?.[0].controllers).toEqual([
      { type: "ChangeState", triggers: [], parameters: {} },
    ]);
  });

  it("reorders controllers with move-up/move-down, disabled at the list boundary", () => {
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({
            number: 0,
            controllers: [
              { type: "First", triggers: [], parameters: {} },
              { type: "Second", triggers: [], parameters: {} },
            ],
          }),
        ],
      }),
      { onChange },
    );
    click(toggle(root, 0));

    let rows = controllerRows(root, 0);
    expect(
      rows[0]
        .querySelector('[data-action="move-up"]')
        ?.hasAttribute("disabled"),
    ).toBe(true);
    expect(
      rows[1]
        .querySelector('[data-action="move-down"]')
        ?.hasAttribute("disabled"),
    ).toBe(true);

    click(rows[1].querySelector('[data-action="move-up"]'));

    rows = controllerRows(root, 0);
    expect(
      rows[0]
        .querySelector<HTMLElement>('[data-field="type"]')
        ?.getAttribute("value"),
    ).toBe("Second");
    expect(
      rows[1]
        .querySelector<HTMLElement>('[data-field="type"]')
        ?.getAttribute("value"),
    ).toBe("First");

    const lastPatch = onChange.mock.calls.at(-1)?.[0] as Partial<CharacterData>;
    expect(lastPatch.stateDefs?.[0].controllers.map((c) => c.type)).toEqual([
      "Second",
      "First",
    ]);
  });

  it("never crashes when a boundary row's move button is clicked despite being disabled", () => {
    // jsdom doesn't enforce a custom element's `disabled` attribute the way
    // a real browser blocks a disabled native button's clicks, so a stray
    // programmatic/synthetic click on a boundary row's move button (found
    // via real-browser runtime verification) must still be a safe no-op,
    // not rely solely on the DOM attribute to prevent it.
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({
            number: 0,
            controllers: [
              { type: "First", triggers: [], parameters: {} },
              { type: "Second", triggers: [], parameters: {} },
            ],
          }),
        ],
      }),
      { onChange },
    );
    click(toggle(root, 0));

    const rows = controllerRows(root, 0);
    expect(() =>
      click(rows[0].querySelector('[data-action="move-up"]')),
    ).not.toThrow();
    expect(() =>
      click(rows[1].querySelector('[data-action="move-down"]')),
    ).not.toThrow();

    const types = controllerRows(root, 0).map((r) =>
      r
        .querySelector<HTMLElement>('[data-field="type"]')
        ?.getAttribute("value"),
    );
    expect(types).toEqual(["First", "Second"]);
  });

  it("adds and removes trigger rows within a controller", () => {
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({
            number: 0,
            controllers: [
              { type: "VelSet", triggers: ["Time = 0"], parameters: {} },
            ],
          }),
        ],
      }),
      { onChange },
    );
    click(toggle(root, 0));

    click(
      controllerRows(root, 0)[0].querySelector('[data-action="add-trigger"]'),
    );
    let row = controllerRows(root, 0)[0];
    const newTrigger = row.querySelector<HTMLElement>(
      '[data-trigger-index="1"]',
    );
    expect(newTrigger).not.toBeNull();
    setValue(newTrigger as HTMLElement, "Ctrl");
    blur(newTrigger as HTMLElement);

    let lastPatch = onChange.mock.calls.at(-1)?.[0] as Partial<CharacterData>;
    expect(lastPatch.stateDefs?.[0].controllers[0].triggers).toEqual([
      "Time = 0",
      "Ctrl",
    ]);

    click(row.querySelector('[data-remove-trigger-index="0"]'));
    row = controllerRows(root, 0)[0];
    lastPatch = onChange.mock.calls.at(-1)?.[0] as Partial<CharacterData>;
    expect(lastPatch.stateDefs?.[0].controllers[0].triggers).toEqual(["Ctrl"]);
  });

  it("adds a parameter row and commits duplicate keys as last-value-wins", () => {
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({
            number: 0,
            controllers: [
              { type: "VelSet", triggers: [], parameters: { x: "1" } },
            ],
          }),
        ],
      }),
      { onChange },
    );
    click(toggle(root, 0));

    click(
      controllerRows(root, 0)[0].querySelector('[data-action="add-parameter"]'),
    );
    const row = controllerRows(root, 0)[0];
    const newKey = row.querySelector<HTMLElement>(
      '[data-parameter-index="1"][data-parameter-part="key"]',
    );
    const newValue = row.querySelector<HTMLElement>(
      '[data-parameter-index="1"][data-parameter-part="value"]',
    );
    if (!newKey || !newValue) throw new Error("new parameter row not found");
    setValue(newKey, "x");
    blur(newKey);
    setValue(newValue, "9");
    blur(newValue);

    const lastPatch = onChange.mock.calls.at(-1)?.[0] as Partial<CharacterData>;
    expect(lastPatch.stateDefs?.[0].controllers[0].parameters).toEqual({
      x: "9",
    });
  });

  it("flags a controller loaded with a blank type as unsupported, read-only, but still removable", () => {
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({
            number: 0,
            controllers: [
              { type: "", triggers: ["Time = 0"], parameters: { x: "1" } },
            ],
          }),
        ],
      }),
      { onChange },
    );
    click(toggle(root, 0));

    const row = controllerRows(root, 0)[0];
    expect(
      row.querySelector(".state-editor__unsupported-badge"),
    ).not.toBeNull();
    expect(row.querySelector('[data-field="type"]')).toBeNull();
    expect(row.textContent).toContain("Time = 0");

    click(row.querySelector('[data-action="remove-controller"]'));
    expect(controllerRows(root, 0)).toHaveLength(0);
  });

  it("never locks a controller into unsupported just because its type is edited down to blank", () => {
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({
            number: 0,
            controllers: [{ type: "VelSet", triggers: [], parameters: {} }],
          }),
        ],
      }),
      { onChange },
    );
    click(toggle(root, 0));

    const typeInput = controllerRows(root, 0)[0].querySelector<HTMLElement>(
      '[data-field="type"]',
    );
    if (!typeInput) throw new Error("type input not found");
    setValue(typeInput, "");
    blur(typeInput);

    const row = controllerRows(root, 0)[0];
    expect(row.querySelector(".state-editor__unsupported-badge")).toBeNull();
    expect(
      row
        .querySelector<HTMLElement>('[data-field="type"]')
        ?.hasAttribute("disabled"),
    ).toBe(false);
  });

  it("creates a new StateDef with the next unused number and zero controllers", () => {
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [stateDef({ number: 0 }), stateDef({ number: 200 })],
      }),
      { onChange },
    );

    click(root.querySelector('[data-action="add-statedef"]'));

    expect(root.querySelector('[data-statedef="201"]')).not.toBeNull();
    const lastPatch = onChange.mock.calls.at(-1)?.[0] as Partial<CharacterData>;
    expect(lastPatch.stateDefs).toHaveLength(3);
    const added = lastPatch.stateDefs?.find((s) => s.number === 201);
    expect(added?.controllers).toEqual([]);
    expect(added?.written).toEqual({ ctrl: "0" });
  });

  it("starts numbering from 0 when creating the first StateDef", () => {
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(root, fixtureCharacter({ stateDefs: [] }), { onChange });

    click(root.querySelector('[data-action="add-statedef"]'));

    expect(root.querySelector('[data-statedef="0"]')).not.toBeNull();
  });

  it("requires a confirm step before removing a StateDef, showing its controller count", () => {
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({
            number: 0,
            controllers: [
              { type: "VelSet", triggers: [], parameters: {} },
              { type: "ChangeState", triggers: [], parameters: {} },
            ],
          }),
        ],
      }),
      { onChange },
    );
    click(toggle(root, 0));

    click(
      root.querySelector('[data-statedef="0"] [data-action="remove-statedef"]'),
    );

    const confirmButton = root.querySelector(
      '[data-statedef="0"] [data-action="confirm-remove-statedef"]',
    );
    expect(confirmButton).not.toBeNull();
    expect(confirmButton?.textContent).toContain("2");
    expect(onChange).not.toHaveBeenCalled();

    click(
      root.querySelector(
        '[data-statedef="0"] [data-action="cancel-remove-statedef"]',
      ),
    );
    expect(root.querySelector('[data-statedef="0"]')).not.toBeNull();
    expect(onChange).not.toHaveBeenCalled();

    click(
      root.querySelector('[data-statedef="0"] [data-action="remove-statedef"]'),
    );
    click(
      root.querySelector(
        '[data-statedef="0"] [data-action="confirm-remove-statedef"]',
      ),
    );

    expect(root.querySelector('[data-statedef="0"]')).toBeNull();
    const lastPatch = onChange.mock.calls.at(-1)?.[0] as Partial<CharacterData>;
    expect(lastPatch.stateDefs).toEqual([]);
  });

  describe("localization (backlog item 012)", () => {
    afterEach(async () => {
      await getI18n()?.changeLanguage("en");
      window.localStorage.clear();
    });

    it("renders in French once initialized under an active French locale", async () => {
      await initAppI18n();
      await getI18n()?.changeLanguage("fr");

      const root = document.createElement("div");
      renderStateEditor(
        root,
        fixtureCharacter({ stateDefs: [stateDef({ number: 5, type: "A" })] }),
        { onChange: vi.fn() },
      );

      expect(root.querySelector("h2")?.textContent).toBe(
        "Logique d'état et de combat",
      );
      const toggle = root.querySelector(
        '.state-editor__statedef-toggle[data-statedef="5"]',
      );
      // The name of the state is French, and so is what it is.
      expect(toggle?.textContent).toContain("État 5");
      expect(toggle?.textContent).toContain("en l'air");
    });

    it("keeps an already-expanded StateDef expanded across a re-render of the same root triggered by a locale change", async () => {
      const root = document.createElement("div");
      const character = fixtureCharacter({
        stateDefs: [stateDef({ number: 0 })],
      });
      renderStateEditor(root, character, { onChange: vi.fn() });
      click(
        root.querySelector('.state-editor__statedef-toggle[data-statedef="0"]'),
      );
      expect(
        root
          .querySelector('.state-editor__statedef-body[data-statedef="0"]')
          ?.hasAttribute("hidden"),
      ).toBe(false);

      await initAppI18n();
      await getI18n()?.changeLanguage("fr");
      // Re-invoking the same render (what main.ts's own locale-change
      // subscription does) must not collapse the panel back to hidden.
      renderStateEditor(root, character, { onChange: vi.fn() });

      expect(
        root
          .querySelector('.state-editor__statedef-body[data-statedef="0"]')
          ?.hasAttribute("hidden"),
      ).toBe(false);
    });
  });
});

/** The tab order of a list of kit rows: the inner button of each row, as the kit builds it. */
function tabIndexes(root: HTMLElement): (number | undefined)[] {
  return [...root.querySelectorAll<HTMLElement>("wuik-list-row")].map(
    (row) => row.shadowRoot?.querySelector("button")?.tabIndex,
  );
}

describe("renderStateEditor list keyboard (item 031)", () => {
  it("is one tab stop that the arrow keys and typing a number move along", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({ number: 0 }),
          stateDef({ number: 200 }),
          stateDef({ number: 5120 }),
        ],
      }),
      { onChange: vi.fn() },
    );
    await Promise.resolve();
    expect(tabIndexes(root)).toEqual([0, -1, -1]);

    toggle(root, 0).dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        composed: true,
      }),
    );
    expect(tabIndexes(root)).toEqual([-1, 0, -1]);

    toggle(root, 200).dispatchEvent(
      new KeyboardEvent("keydown", { key: "5", bubbles: true, composed: true }),
    );
    expect(tabIndexes(root)).toEqual([-1, -1, 0]);
    root.remove();
  });

  it("shows the text of an opened state as its file has it, read only, and none when the file does not give it", async () => {
    const root = document.createElement("div");
    const stateText = vi.fn(async (index: number) =>
      index === 0 ? "[Statedef 0]\ntype = S" : null,
    );
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [stateDef({ number: 0 }), stateDef({ number: 200 })],
      }),
      { onChange: vi.fn(), stateText },
    );
    expect(stateText).not.toHaveBeenCalled();

    click(
      root.querySelector('.state-editor__statedef-toggle[data-statedef="0"]'),
    );
    click(
      root.querySelector('.state-editor__statedef-toggle[data-statedef="200"]'),
    );
    await vi.waitFor(() => expect(stateText).toHaveBeenCalledTimes(2));
    expect(stateText.mock.calls.map(([index]) => index)).toEqual([0, 1]);

    const first = root.querySelector<HTMLElement & { value: string }>(
      '[data-statedef="0"].state-editor__statedef-body wuik-code-field',
    );
    expect(first?.hasAttribute("readonly")).toBe(true);
    expect(first?.value).toBe("[Statedef 0]\ntype = S");
    expect(first?.hidden).toBe(false);
    const second = root.querySelector<HTMLElement>(
      '[data-statedef="200"].state-editor__statedef-body wuik-code-field',
    );
    expect(second?.hidden).toBe(true);
  });

  it("reads the text of the open state again after an edit made in the forms", async () => {
    vi.useFakeTimers();
    try {
      const root = document.createElement("div");
      let shown = "first";
      const stateText = vi.fn(async () => shown);
      renderStateEditor(
        root,
        fixtureCharacter({ stateDefs: [stateDef({ number: 0 })] }),
        { onChange: vi.fn(), stateText },
      );
      click(
        root.querySelector('.state-editor__statedef-toggle[data-statedef="0"]'),
      );
      await vi.advanceTimersByTimeAsync(0);
      const field = root.querySelector<HTMLElement & { value: string }>(
        "wuik-code-field",
      );
      expect(field?.value).toBe("first");

      shown = "second";
      click(root.querySelector('[data-action="add-controller"]'));
      expect(field?.value).toBe("first");
      await vi.advanceTimersByTimeAsync(STATE_TEXT_REFRESH_MS);
      expect(field?.value).toBe("second");
    } finally {
      vi.useRealTimers();
    }
  });

  it("renumbers a state from its field, keeping it open, and refuses a number another state has or one that is not a whole number", () => {
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [stateDef({ number: 5 }), stateDef({ number: 6 })],
      }),
      { onChange },
    );
    click(
      root.querySelector('.state-editor__statedef-toggle[data-statedef="5"]'),
    );
    const numberField = () =>
      need(
        root.querySelector(
          '.state-editor__statedef-body:not([hidden]) [data-field="state-number"]',
        ),
        "number field",
      );
    numberField().dispatchEvent(
      new CustomEvent("wuik-change", {
        detail: { value: "200" },
        bubbles: true,
      }),
    );
    const patched = onChange.mock.calls.at(-1)?.[0] as Partial<CharacterData>;
    expect(patched.stateDefs?.map((s) => s.number)).toEqual([200, 6]);
    expect(
      root
        .querySelector('.state-editor__statedef-body[data-statedef="200"]')
        ?.hasAttribute("hidden"),
    ).toBe(false);

    onChange.mockClear();
    for (const refused of ["6", "x", "1.5", ""]) {
      numberField().dispatchEvent(
        new CustomEvent("wuik-change", {
          detail: { value: refused },
          bubbles: true,
        }),
      );
    }
    expect(onChange).not.toHaveBeenCalled();
  });

  it("edits the header of a state (type, move type, physics, animation, control) from its fields", () => {
    const onChange = vi.fn();
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({ stateDefs: [stateDef({ number: 200 })] }),
      { onChange },
    );
    click(
      root.querySelector('.state-editor__statedef-toggle[data-statedef="200"]'),
    );
    const body = need(
      root.querySelector<HTMLElement>(
        '.state-editor__statedef-body[data-statedef="200"]',
      ),
      "body",
    );
    const change = (name: string, value: string) =>
      need(body.querySelector(`[data-field="${name}"]`), name).dispatchEvent(
        new CustomEvent("wuik-change", { detail: { value }, bubbles: true }),
      );

    change("state-type", "A");
    change("state-movetype", "A");
    change("state-physics", "N");
    change("state-anim", "200");
    change("state-ctrl", "0");

    const patched = onChange.mock.calls.at(-1)?.[0] as Partial<CharacterData>;
    expect(patched.stateDefs?.[0]).toMatchObject({
      number: 200,
      type: "A",
      moveType: "A",
      physics: "N",
      anim: 200,
      ctrl: false,
    });
    // The row of the list says what the state now is.
    expect(
      root.querySelector('.state-editor__statedef-toggle[data-statedef="200"]')
        ?.textContent,
    ).toContain("200");

    onChange.mockClear();
    change("state-anim", "-4");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows a header the file does not write as not set, not as a blank choice", () => {
    const root = document.createElement("div");
    renderStateEditor(
      root,
      fixtureCharacter({
        stateDefs: [
          stateDef({
            number: 170,
            moveType: "" as never,
            physics: "" as never,
          }),
        ],
      }),
      { onChange: vi.fn() },
    );
    click(
      root.querySelector('.state-editor__statedef-toggle[data-statedef="170"]'),
    );
    const options = [
      ...root.querySelectorAll('[data-field="state-movetype"] option'),
    ].map((option) => option.textContent);
    expect(options[0]).toBe("Not set");
    const typeOptions = [
      ...root.querySelectorAll('[data-field="state-type"] option'),
    ].map((option) => option.textContent);
    expect(typeOptions).not.toContain("Not set");
  });
});
