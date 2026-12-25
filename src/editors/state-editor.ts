import { attachListNavigation } from "@openkakutou/web-ui-kit";
import { t } from "../i18n/i18n.ts";
// State/combat logic editor (backlog item 007): a structured editor over
// the parsed `.cns` model -- browse StateDefs and add/edit/remove/reorder
// their Controllers, including trigger expressions and parameters. A
// Controller's `type`/`triggers`/`parameters` are unevaluated data this
// app never interprets, only edits -- character/cns's own parser can never
// actually reject a controller (everything round-trips as raw strings),
// so the one real-world "unsupported" shape this editor can meaningfully
// flag is a controller whose `type` was already blank in the loaded data.
// See .vibe/decisions/006-state-editor-unsupported-controller-and-removal-scope.md
// for that definition, why it's frozen at load time rather than
// re-evaluated live, and why only removing a whole StateDef (not a single
// Controller) requires a confirm step.
import { tCount } from "../i18n/plural.ts";
import { createListRow } from "../ui/list-row.ts";
import { createTextField } from "../ui/text-field.ts";
import type { CharacterData, Controller, StateDef } from "../wasm/types.ts";
import {
  type ScriptBlockHandlers,
  type ScriptBlockRow,
  renderScriptBlockRow,
} from "./script-blocks.ts";
import { describeState, stateRowTitle } from "./state-naming.ts";

/** The pause after an edit before the text of the open state is read again. */
export const STATE_TEXT_REFRESH_MS = 250;

export interface StateEditorOptions {
  /** Called with a patch to merge into the loaded character on every committed edit. */
  onChange: (patch: Partial<CharacterData>) => void;
  /** The library's reading of one script block's text (item 022); without it nothing is checked. */
  checkScriptBody?: ScriptBlockHandlers["check"];
  /** Ctrl+Z and Ctrl+Y typed in a script field act on the app's history. */
  onUndo?: () => void;
  onRedo?: () => void;
  /** The comment above each `.cns` state of the file as it was opened, by state number; the list names a state with it. */
  stateTitles?: () => Promise<Map<number, string>>;
  /** The text of a `.cns` state as its file will have it (item 034); without it the state shows no text. */
  stateText?: (index: number) => Promise<string | null>;
}

/** A Controller plus editor-only bookkeeping: a stable row id (list
 * identity survives reorder/remove) and whether it was blank-typed in the
 * originally loaded data -- computed once, never re-derived from the live
 * (possibly mid-edit) type value. */
interface ControllerRow {
  id: number;
  controller: Controller;
  unsupported: boolean;
}

interface TriggerRow {
  id: number;
  value: string;
}

interface ParameterRow {
  id: number;
  key: string;
  value: string;
}

/** Which StateDefs are currently expanded, keyed off `root` itself via a
 * WeakMap so it survives a full re-render of the same `root` -- main.ts
 * re-invokes this on every Undo/Redo click (`renderDocumentBackedEditors`)
 * and on every locale change (`retranslateSimpleEditors`), and neither
 * should collapse a panel the user already had open. Mirrors
 * `animation-editor.ts`'s own `uiStateByRoot`, the same "reset only for an
 * independently rendered instance (e.g. this module's own tests)" shape.
 * See .vibe/decisions/015-i18n-integration-approach.md. */
const expandedByRoot = new WeakMap<HTMLElement, Set<string>>();

/**
 * Renders the state/combat logic editor into `root`, replacing its
 * previous content, pre-filled from `character.stateDefs`. Edits are
 * committed to the caller (via `options.onChange`) immediately, the same
 * "editor screen never touches the document store directly" convention
 * `characteristics-editor.ts` established.
 */
export function renderStateEditor(
  root: HTMLElement,
  character: CharacterData,
  options: StateEditorOptions,
): void {
  root.replaceChildren();

  const container = document.createElement("div");
  container.className = "state-editor";

  const heading = document.createElement("h2");

  heading.className = "editor-title";
  heading.textContent = t("stateEditor.heading", "State and combat logic");
  container.appendChild(heading);

  // Looks in the number, the summary, and the text of a script block.
  const searchField = {
    element: document.createElement("wuik-text-input"),
    onsearch: (_value: string): void => undefined,
  };
  searchField.element.className = "state-editor__search";
  searchField.element.setAttribute("type", "search");
  searchField.element.setAttribute(
    "label",
    t("stateEditor.search", "Search states by number or text"),
  );
  searchField.element.dataset.field = "state-search";
  searchField.element.addEventListener("wuik-input", (event) => {
    searchField.onsearch(
      (event as CustomEvent<{ value: string }>).detail.value,
    );
  });
  container.appendChild(searchField.element);

  const list = document.createElement("div");
  list.className = "state-editor__list";
  container.appendChild(list);

  const addStateDefButton = document.createElement("wuik-button");
  addStateDefButton.setAttribute("variant", "secondary");
  addStateDefButton.dataset.action = "add-statedef";
  addStateDefButton.textContent = t("stateEditor.addStateDef", "Add state");
  container.appendChild(addStateDefButton);

  let stateDefs: StateDef[] = character.stateDefs;
  let expandedState = expandedByRoot.get(root);
  if (!expandedState) {
    expandedState = new Set();
    expandedByRoot.set(root, expandedState);
  }
  const expanded = expandedState;

  /** The comment above each state in its file, by state number: how the list names a state. */
  const titles = new Map<number, string>();
  if (options.stateTitles !== undefined) {
    void options.stateTitles().then((found) => {
      for (const [number, title] of found) titles.set(number, title);
      for (const def of stateDefs) refreshRow(def);
    });
  }

  /** Redraws the text of the states opened, from the states as they now are: one at a time is open, and a run of edits is one redraw. */
  const textRefreshers = new Set<() => void>();
  let textRefreshTimer: number | undefined;

  function commit(): void {
    options.onChange({ stateDefs });
    window.clearTimeout(textRefreshTimer);
    textRefreshTimer = window.setTimeout(() => {
      for (const refresh of textRefreshers) refresh();
    }, STATE_TEXT_REFRESH_MS);
  }

  interface OpenStateDef {
    toggle: HTMLElement;
    body: HTMLElement;
    /** Called when the state is opened: its controllers are drawn then, not for every state of the list at once. */
    opened: () => void;
  }

  let query = "";

  /** One row of the list: a `.cns` state or a `.zss` block, with what the search looks in. */
  interface ListEntry {
    key: string;
    toggle: HTMLElement;
    body: HTMLElement;
    searchText: () => string;
    opened?: () => void;
  }

  function scriptEntries(): ListEntry[] {
    const entries: ListEntry[] = [];
    const scripts = character.scripts ?? [];
    scripts.forEach((file, fileIndex) => {
      file.script.blocks.forEach((block, blockIndex) => {
        const row: ScriptBlockRow = renderScriptBlockRow(
          file,
          fileIndex,
          block,
          blockIndex,
          {
            onChange: () => options.onChange({ scripts }),
            check: options.checkScriptBody,
            onUndo: options.onUndo,
            onRedo: options.onRedo,
          },
        );
        entries.push(row);
      });
    });
    return entries;
  }

  function scriptErrors(): HTMLElement[] {
    return (character.scripts ?? [])
      .filter((file) => (file.error ?? "") !== "")
      .map((file) => {
        const note = document.createElement("p");
        note.className = "state-editor__script-error";
        note.textContent = t(
          "scripts.fileError",
          "{{file}} could not be read, so its states are not listed: {{error}}",
          { file: file.file, error: file.error ?? "" },
        );
        return note;
      });
  }

  function renderList(): void {
    // The fields of the list drawn before are gone.
    textRefreshers.clear();
    const scriptRows = scriptEntries();
    if (stateDefs.length === 0 && scriptRows.length === 0) {
      list.replaceChildren(
        ...scriptErrors(),
        emptyState(t("stateEditor.noStateDefsYet", "No states yet.")),
      );
      return;
    }
    // The states are listed on one side; the open one is edited beside them.
    // One is open at a time.
    const index = document.createElement("div");
    index.className = "state-editor__index";
    attachListNavigation(index);
    const detail = document.createElement("div");
    detail.className = "state-editor__detail";
    const detailEmpty = document.createElement("p");
    detailEmpty.className = "state-editor__detail-empty";
    detailEmpty.textContent = t(
      "stateEditor.selectOne",
      "Choose a state in the list to edit its controllers.",
    );
    const entries: ListEntry[] = [];
    for (const def of stateDefs) {
      const parts = renderStateDefPanel(def);
      entries.push({
        key: `state:${def.number}`,
        ...parts,
        searchText: () =>
          `${def.number}\n${parts.toggle.textContent ?? ""}\n${def.controllers
            .map((c) => `${c.type} ${c.triggers.join(" ")}`)
            .join("\n")}`.toLowerCase(),
      });
    }
    entries.push(...scriptRows);
    const openOnes = new Map<string, ListEntry>();
    for (const entry of entries) {
      openOnes.set(entry.key, entry);
      index.appendChild(entry.toggle);
      detail.appendChild(entry.body);
    }
    // Several states expanded in a restored state: only the last stays.
    const restored = [...expanded];
    for (const key of restored.slice(0, -1)) expanded.delete(key);
    for (const [key, parts] of openOnes) {
      const isOpen = expanded.has(key);
      parts.body.hidden = !isOpen;
      parts.toggle.toggleAttribute("expanded", isOpen);
      if (isOpen) parts.opened?.();
    }
    detailEmpty.hidden = expanded.size > 0;
    detail.appendChild(detailEmpty);

    for (const [key, parts] of openOnes) {
      parts.toggle.addEventListener("click", () => {
        const nowOpen = parts.body.hidden;
        for (const [otherKey, other] of openOnes) {
          if (otherKey === key) continue;
          other.body.hidden = true;
          other.toggle.removeAttribute("expanded");
          expanded.delete(otherKey);
        }
        parts.body.hidden = !nowOpen;
        parts.toggle.toggleAttribute("expanded", nowOpen);
        if (nowOpen) {
          expanded.add(key);
          parts.opened?.();
        } else {
          expanded.delete(key);
        }
        detailEmpty.hidden = expanded.size > 0;
      });
    }

    function applySearch(): void {
      const needle = query.trim().toLowerCase();
      for (const entry of entries) {
        entry.toggle.hidden =
          needle !== "" && !entry.searchText().includes(needle);
      }
    }
    searchField.onsearch = (value) => {
      query = value;
      applySearch();
    };
    applySearch();
    list.replaceChildren(...scriptErrors(), index, detail);
  }

  function renderStateDefPanel(def: StateDef): OpenStateDef {
    const toggle = createListRow({
      className: "state-editor__statedef-toggle",
      expandable: true,
      expanded: false,
      text: stateRowTitle(def, titles.get(def.number) ?? null),
    });
    toggle.dataset.statedef = String(def.number);
    const what = document.createElement("span");
    what.slot = "secondary";
    what.textContent = describeState(def);
    what.hidden = what.textContent === "";
    toggle.append(what);

    const body = document.createElement("div");
    body.className = "state-editor__statedef-body";
    body.dataset.statedef = String(def.number);
    let built = false;
    return {
      toggle,
      body,
      opened: () => {
        if (built) return;
        built = true;
        renderStateDefBody(body, def);
      },
    };
  }

  function renderStateDefBody(body: HTMLElement, def: StateDef): void {
    let nextControllerRowId = 0;
    let rows: ControllerRow[] = def.controllers.map((controller) => ({
      id: nextControllerRowId++,
      controller,
      unsupported: controller.type.trim() === "",
    }));

    const controllersList = document.createElement("div");
    controllersList.className = "state-editor__controllers";

    const addControllerButton = document.createElement("wuik-button");
    addControllerButton.setAttribute("variant", "secondary");
    addControllerButton.dataset.action = "add-controller";
    addControllerButton.textContent = t(
      "stateEditor.addController",
      "Add state controller",
    );

    const removeStateDefButton = document.createElement("wuik-button");

    removeStateDefButton.setAttribute("variant", "secondary");
    removeStateDefButton.dataset.action = "remove-statedef";
    removeStateDefButton.textContent = t(
      "stateEditor.removeStateDef",
      "Remove state",
    );

    const removeConfirmArea = document.createElement("div");
    removeConfirmArea.className = "state-editor__statedef-remove-confirm";

    function commitControllers(): void {
      def.controllers = rows.map((r) => r.controller);
      commit();
    }

    function renderControllers(): void {
      if (rows.length === 0) {
        controllersList.replaceChildren(
          emptyState(
            t("stateEditor.noControllersYet", "No state controllers yet."),
          ),
        );
        return;
      }
      controllersList.replaceChildren(
        ...rows.map((row, index) =>
          renderControllerRow(row, index, rows.length, {
            onMoveUp: () => {
              // Guarded here, not just via the button's `disabled`
              // attribute: a boundary row's handler must never run even if
              // somehow invoked anyway (found by real-browser runtime
              // verification -- a forced/synthetic click bypassing the
              // disabled state otherwise swaps in `undefined` and crashes
              // the next commit).
              if (index === 0) return;
              [rows[index - 1], rows[index]] = [rows[index], rows[index - 1]];
              commitControllers();
              renderControllers();
            },
            onMoveDown: () => {
              if (index === rows.length - 1) return;
              [rows[index], rows[index + 1]] = [rows[index + 1], rows[index]];
              commitControllers();
              renderControllers();
            },
            onRemove: () => {
              rows = rows.filter((r) => r.id !== row.id);
              commitControllers();
              renderControllers();
            },
            onCommit: commitControllers,
          }),
        ),
      );
    }

    addControllerButton.addEventListener("click", () => {
      rows = [
        ...rows,
        {
          id: nextControllerRowId++,
          controller: { type: "", triggers: [], parameters: {} },
          // A freshly-added controller is never frozen into the
          // unsupported/read-only state just because it starts blank --
          // see .vibe/decisions/006.
          unsupported: false,
        },
      ];
      commitControllers();
      renderControllers();
    });

    removeStateDefButton.addEventListener("click", () => {
      removeConfirmArea.replaceChildren(
        renderRemoveStateDefConfirm(rows.length, {
          onConfirm: () => {
            stateDefs = stateDefs.filter((s) => s.number !== def.number);
            commit();
            renderList();
          },
          onCancel: () => {
            removeConfirmArea.replaceChildren();
          },
        }),
      );
    });

    renderControllers();
    body.replaceChildren(
      stateHeaderSection(def),
      ...stateTextSection(def),
      controllersList,
      addControllerButton,
      removeStateDefButton,
      removeConfirmArea,
    );
  }

  /** The fields of the state's header: what it is (type, move type, physics), the animation it starts and whether the player keeps control. */
  function stateHeaderSection(def: StateDef): HTMLElement {
    const section = document.createElement("div");
    section.className = "state-editor__header";

    function choice(
      name: string,
      label: string,
      options: [string, string][],
      current: string,
      apply: (value: string) => void,
    ): HTMLElement {
      const select = document.createElement("wuik-select");
      select.dataset.field = name;
      select.setAttribute("label", label);
      // A header the file does not write is not set: say so rather than show a blank.
      const choices: [string, string][] =
        current === ""
          ? [["", t("stateEditor.notSet", "Not set")], ...options]
          : options;
      for (const [value, text] of choices) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = text;
        select.append(option);
      }
      select.setAttribute("value", current);
      select.addEventListener("wuik-change", (event) => {
        apply((event as CustomEvent<{ value: string }>).detail.value);
        commit();
        refreshRow(def);
      });
      return select;
    }

    // The number is what the game and the commands call the state by (0 stand,
    // 200 a punch...): the author chooses it, and no two states share one.
    const number = document.createElement("wuik-text-input");
    number.dataset.field = "state-number";
    number.setAttribute("type", "number");
    number.setAttribute("step", "1");
    number.setAttribute("label", t("stateEditor.number", "State number"));
    number.setAttribute("value", String(def.number));
    number.addEventListener("wuik-change", (event) => {
      const text = (event as CustomEvent<{ value: string }>).detail.value;
      const parsed = Number(text);
      const taken = stateDefs.some(
        (other) => other !== def && other.number === parsed,
      );
      if (text.trim() === "" || !Number.isInteger(parsed) || taken) {
        number.setAttribute("value", String(def.number));
        return;
      }
      if (parsed === def.number) return;
      if (expanded.delete(`state:${def.number}`))
        expanded.add(`state:${parsed}`);
      def.number = parsed;
      commit();
      renderList();
    });

    const stateType = choice(
      "state-type",
      t("stateEditor.type", "Type"),
      [
        ["S", t("stateEditor.typeS", "Standing")],
        ["C", t("stateEditor.typeC", "Crouching")],
        ["A", t("stateEditor.typeA", "In the air")],
        ["L", t("stateEditor.typeL", "Lying down")],
      ],
      def.type,
      (value) => {
        def.type = value as StateDef["type"];
      },
    );
    const moveType = choice(
      "state-movetype",
      t("stateEditor.moveType", "Move type"),
      [
        ["I", t("stateEditor.moveTypeI", "Idle")],
        ["A", t("stateEditor.moveTypeA", "Attacking")],
        ["H", t("stateEditor.moveTypeH", "Being hit")],
      ],
      def.moveType,
      (value) => {
        def.moveType = value as StateDef["moveType"];
      },
    );
    const physics = choice(
      "state-physics",
      t("stateEditor.physics", "Physics"),
      [
        ["S", t("stateEditor.physicsS", "Standing (friction)")],
        ["C", t("stateEditor.physicsC", "Crouching (friction)")],
        ["A", t("stateEditor.physicsA", "In the air (gravity)")],
        ["N", t("stateEditor.physicsN", "None")],
      ],
      def.physics,
      (value) => {
        def.physics = value as StateDef["physics"];
      },
    );
    const control = choice(
      "state-ctrl",
      t("stateEditor.control", "Player control"),
      [
        ["1", t("stateEditor.controlYes", "Kept")],
        ["0", t("stateEditor.controlNo", "Taken away")],
      ],
      def.ctrl ? "1" : "0",
      (value) => {
        def.ctrl = value === "1";
        // The header writes `ctrl = 0` only when it names it; a state set to 0 here does.
        def.written = { ...(def.written ?? {}), ctrl: value };
      },
    );

    const anim = document.createElement("wuik-text-input");
    anim.dataset.field = "state-anim";
    anim.setAttribute("type", "number");
    anim.setAttribute("min", "0");
    anim.setAttribute("step", "1");
    anim.setAttribute("label", t("stateEditor.anim", "Animation it starts"));
    anim.setAttribute("value", String(def.anim));
    anim.addEventListener("wuik-change", (event) => {
      const parsed = Number(
        (event as CustomEvent<{ value: string }>).detail.value,
      );
      if (!Number.isInteger(parsed) || parsed < 0) {
        anim.setAttribute("value", String(def.anim));
        return;
      }
      def.anim = parsed;
      def.written = { ...(def.written ?? {}), anim: String(parsed) };
      commit();
    });

    section.append(number, stateType, moveType, physics, anim, control);
    return section;
  }

  /** The list row of a state says what it is, after its header changed. */
  function refreshRow(def: StateDef): void {
    const row = list.querySelector<HTMLElement>(
      `.state-editor__statedef-toggle[data-statedef="${def.number}"]`,
    );
    if (row === null) return;
    row.firstChild?.replaceWith(
      document.createTextNode(
        stateRowTitle(def, titles.get(def.number) ?? null),
      ),
    );
    const what = row.querySelector<HTMLElement>('[slot="secondary"]');
    if (what !== null) {
      what.textContent = describeState(def);
      what.hidden = what.textContent === "";
    }
  }

  /** The state as the text of its file, read only, drawn when the state is opened. */
  function stateTextSection(def: StateDef): HTMLElement[] {
    const loadText = options.stateText;
    if (loadText === undefined) return [];
    const field = document.createElement("wuik-code-field");
    field.className = "state-editor__text";
    field.setAttribute("readonly", "");
    field.setAttribute(
      "label",
      t("stateEditor.textLabel", "Text of state {{number}} in its file", {
        number: String(def.number),
      }),
    );
    let run = 0;
    const show = (): void => {
      const mine = ++run;
      void loadText(stateDefs.indexOf(def)).then((text) => {
        if (mine !== run) return;
        field.hidden = text === null;
        field.value = text ?? "";
      });
    };
    show();
    textRefreshers.add(show);
    return [field];
  }

  function renderControllerRow(
    row: ControllerRow,
    index: number,
    total: number,
    handlers: {
      onMoveUp: () => void;
      onMoveDown: () => void;
      onRemove: () => void;
      onCommit: () => void;
    },
  ): HTMLElement {
    const rowEl = document.createElement("div");
    rowEl.className = "state-editor__controller";

    if (row.unsupported) {
      const badge = document.createElement("span");
      badge.className = "state-editor__unsupported-badge";
      badge.textContent = t(
        "stateEditor.unsupportedBadge",
        "Unsupported (from file)",
      );
      rowEl.appendChild(badge);

      const none = t("stateEditor.none", "(none)");
      const readOnly = document.createElement("p");
      readOnly.className = "state-editor__controller-readonly";
      readOnly.textContent = t(
        "stateEditor.controllerReadonlySummary",
        "triggers: {{triggers}}; parameters: {{parameters}}",
        {
          triggers: row.controller.triggers.join(", ") || none,
          parameters:
            Object.entries(row.controller.parameters)
              .map(([k, v]) => `${k}=${v}`)
              .join(", ") || none,
        },
      );
      rowEl.appendChild(readOnly);
    } else {
      const typeInput = createTextField({
        label: t("stateEditor.controllerType", "State controller type"),
        value: row.controller.type,
        onCommit: (value) => {
          row.controller = { ...row.controller, type: value };
          handlers.onCommit();
        },
      });
      typeInput.dataset.field = "type";
      rowEl.appendChild(typeInput);

      rowEl.appendChild(renderTriggers(row, handlers.onCommit));
      rowEl.appendChild(renderParameters(row, handlers.onCommit));
    }

    const moveUp = document.createElement("wuik-button");
    moveUp.setAttribute("variant", "secondary");
    moveUp.dataset.action = "move-up";
    moveUp.textContent = t("stateEditor.moveUp", "Move up");
    if (index === 0) moveUp.setAttribute("disabled", "");
    moveUp.addEventListener("click", handlers.onMoveUp);

    const moveDown = document.createElement("wuik-button");
    moveDown.setAttribute("variant", "secondary");
    moveDown.dataset.action = "move-down";
    moveDown.textContent = t("stateEditor.moveDown", "Move down");
    if (index === total - 1) moveDown.setAttribute("disabled", "");
    moveDown.addEventListener("click", handlers.onMoveDown);

    const remove = document.createElement("wuik-button");

    remove.setAttribute("variant", "secondary");
    remove.dataset.action = "remove-controller";
    remove.textContent = t("stateEditor.remove", "Remove");
    remove.addEventListener("click", handlers.onRemove);

    rowEl.append(moveUp, moveDown, remove);
    return rowEl;
  }

  function renderTriggers(
    row: ControllerRow,
    onCommit: () => void,
  ): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "state-editor__triggers";

    let nextId = 0;
    let triggerRows: TriggerRow[] = row.controller.triggers.map((value) => ({
      id: nextId++,
      value,
    }));

    function commitTriggers(): void {
      row.controller = {
        ...row.controller,
        triggers: triggerRows.map((triggerRow) => triggerRow.value),
      };
      onCommit();
    }

    const list = document.createElement("div");
    list.className = "state-editor__field-list";
    const addButton = document.createElement("wuik-button");
    addButton.setAttribute("variant", "secondary");
    addButton.dataset.action = "add-trigger";
    addButton.textContent = t("stateEditor.addTrigger", "Add trigger");

    function render(): void {
      list.replaceChildren(
        ...triggerRows.map((triggerRow, i) => {
          const rowEl = document.createElement("div");
          rowEl.className = "state-editor__field-row";
          const input = createTextField({
            label: t("stateEditor.triggerLabel", "Trigger {{index}}", {
              index: String(i + 1),
            }),
            value: triggerRow.value,
            onCommit: (value) => {
              triggerRow.value = value;
              commitTriggers();
            },
          });
          input.dataset.triggerIndex = String(i);

          const removeButton = document.createElement("wuik-button");
          removeButton.setAttribute("variant", "secondary");
          removeButton.dataset.action = "remove-trigger";
          removeButton.dataset.removeTriggerIndex = String(i);
          removeButton.setAttribute(
            "aria-label",
            t(
              "stateEditor.removeTriggerAriaLabel",
              "Remove trigger #{{index}}",
              {
                index: String(i + 1),
              },
            ),
          );
          removeButton.textContent = t(
            "stateEditor.removeTrigger",
            "Remove trigger",
          );
          removeButton.addEventListener("click", () => {
            triggerRows = triggerRows.filter((r) => r.id !== triggerRow.id);
            commitTriggers();
            render();
          });

          rowEl.append(input, removeButton);
          return rowEl;
        }),
      );
    }

    addButton.addEventListener("click", () => {
      triggerRows = [...triggerRows, { id: nextId++, value: "" }];
      commitTriggers();
      render();
    });

    render();
    wrapper.append(list, addButton);
    return wrapper;
  }

  function renderParameters(
    row: ControllerRow,
    onCommit: () => void,
  ): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "state-editor__parameters";

    let nextId = 0;
    let paramRows: ParameterRow[] = Object.entries(
      row.controller.parameters,
    ).map(([key, value]) => ({ id: nextId++, key, value }));

    function commitParameters(): void {
      // Duplicate keys collapse the normal JS way (last one wins) -- see
      // .vibe/decisions/006.
      row.controller = {
        ...row.controller,
        parameters: Object.fromEntries(paramRows.map((p) => [p.key, p.value])),
      };
      onCommit();
    }

    const list = document.createElement("div");
    list.className = "state-editor__field-list";
    const addButton = document.createElement("wuik-button");
    addButton.setAttribute("variant", "secondary");
    addButton.dataset.action = "add-parameter";
    addButton.textContent = t("stateEditor.addParameter", "Add parameter");

    function render(): void {
      list.replaceChildren(
        ...paramRows.map((p, i) => {
          const rowEl = document.createElement("div");
          rowEl.className = "state-editor__field-row";

          const keyInput = createTextField({
            label: t("stateEditor.parameterName", "Parameter {{index}} name", {
              index: String(i + 1),
            }),
            value: p.key,
            onCommit: (value) => {
              p.key = value;
              commitParameters();
            },
          });
          keyInput.dataset.parameterIndex = String(i);
          keyInput.dataset.parameterPart = "key";

          const valueInput = createTextField({
            label: t(
              "stateEditor.parameterValue",
              "Parameter {{index}} value",
              { index: String(i + 1) },
            ),
            value: p.value,
            onCommit: (value) => {
              p.value = value;
              commitParameters();
            },
          });
          valueInput.dataset.parameterIndex = String(i);
          valueInput.dataset.parameterPart = "value";

          const removeButton = document.createElement("wuik-button");
          removeButton.setAttribute("variant", "secondary");
          removeButton.dataset.action = "remove-parameter";
          removeButton.dataset.removeParameterIndex = String(i);
          removeButton.setAttribute(
            "aria-label",
            t(
              "stateEditor.removeParameterAriaLabel",
              "Remove parameter #{{index}}",
              { index: String(i + 1) },
            ),
          );
          removeButton.textContent = t(
            "stateEditor.removeParameter",
            "Remove parameter",
          );
          removeButton.addEventListener("click", () => {
            paramRows = paramRows.filter((r) => r.id !== p.id);
            commitParameters();
            render();
          });

          rowEl.append(keyInput, valueInput, removeButton);
          return rowEl;
        }),
      );
    }

    addButton.addEventListener("click", () => {
      paramRows = [...paramRows, { id: nextId++, key: "", value: "" }];
      commitParameters();
      render();
    });

    render();
    wrapper.append(list, addButton);
    return wrapper;
  }

  function renderRemoveStateDefConfirm(
    controllerCount: number,
    handlers: { onConfirm: () => void; onCancel: () => void },
  ): HTMLElement {
    const wrapper = document.createElement("div");

    const warning = document.createElement("p");
    warning.setAttribute("role", "status");
    warning.textContent =
      controllerCount === 0
        ? t(
            "stateEditor.removeStateDefEmpty",
            "This state has no controllers. Other controllers may target this state number.",
          )
        : tCount("stateEditor.removeStateDefWarning", controllerCount, {
            one: "This state has {{count}} controller. Other controllers may target this state number.",
            other:
              "This state has {{count}} controllers. Other controllers may target this state number.",
          });

    const confirmButton = document.createElement("wuik-button");

    confirmButton.setAttribute("variant", "danger");
    confirmButton.dataset.action = "confirm-remove-statedef";
    confirmButton.textContent =
      controllerCount === 0
        ? t("stateEditor.confirmRemoveEmpty", "Confirm remove")
        : tCount("stateEditor.confirmRemoveStateDef", controllerCount, {
            one: "Confirm remove ({{count}} controller)",
            other: "Confirm remove ({{count}} controllers)",
          });
    confirmButton.addEventListener("click", handlers.onConfirm);

    const cancelButton = document.createElement("wuik-button");
    cancelButton.setAttribute("variant", "secondary");
    cancelButton.dataset.action = "cancel-remove-statedef";
    cancelButton.textContent = t("stateEditor.cancel", "Cancel");
    cancelButton.addEventListener("click", handlers.onCancel);

    wrapper.append(warning, confirmButton, cancelButton);
    return wrapper;
  }

  function nextStateDefNumber(): number {
    if (stateDefs.length === 0) return 0;
    return Math.max(...stateDefs.map((s) => s.number)) + 1;
  }

  addStateDefButton.addEventListener("click", () => {
    const number = nextStateDefNumber();
    stateDefs = [
      ...stateDefs,
      {
        number,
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
        // A new state keeps its `ctrl = 0` line, as the header of a state written before.
        written: { ctrl: "0" },
        controllers: [],
      },
    ];
    expanded.add(`state:${number}`);
    commit();
    renderList();
  });

  function emptyState(text: string): HTMLElement {
    const el = document.createElement("wuik-empty-state");
    el.className = "state-editor__empty";
    el.textContent = text;
    return el;
  }

  renderList();
  root.appendChild(container);
}
