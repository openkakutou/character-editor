import { attachListNavigation } from "@openkakutou/web-ui-kit";
import { onLocaleChange, t } from "../i18n/i18n.ts";
import { createProblemView } from "../problems/problem-view.ts";
// Command editor (backlog item 008): a structured editor over the parsed
// `.cmd` model — view/edit an existing character's input commands (name,
// input sequence, timing overrides) and optionally map each one to a
// target combat state (from the state editor's own `character.stateDefs`,
// item 007). See
// .vibe/decisions/008-command-editor-state-link-and-validation-scope.md for
// why the mapping is represented as a `ChangeState` controller keyed by the
// command's name, why Name is a required, unique field, and why an invalid
// row (blank/duplicate name, blank input, or an unknown target state) is
// excluded from the committed model entirely rather than partially saved.
//
// `.cmd` isn't wired into `CharacterData` (unlike `.air`/`.cns`), so unlike
// every other editor screen in this app, this one owns its own WASM
// interaction: given the raw `.cmd` bytes captured by the file input (item
// 002), it parses them itself via the injectable `loadCmd` bridge call, the
// same "editor screen owns the WASM call for the raw bytes it's given"
// precedent `palette-editor.ts`/`sprite-browser.ts` already established for
// `resolveSpritePixels`. A missing or unparseable `.cmd` file degrades to a
// visible message plus a blank starting point, never a silent crash or a
// dead end -- the user can still create new commands from scratch.
import { createListRow } from "../ui/list-row.ts";
import {
  type LoadCmdResult,
  type WasmBridgeOptions,
  loadCmd as defaultLoadCmd,
} from "../wasm/bridge.ts";
import type {
  CharacterData,
  Command,
  CommandFile,
  StateDef,
} from "../wasm/types.ts";
import { parseInput, renderInput } from "./command-input.ts";
import {
  type LinkRef,
  addLinkedChange,
  emptyCommandFile,
  inputProblem,
  linkedChanges,
  moveLinkedChange,
  removeLinkedChange,
  renameLinkedCommand,
  setLinkedChangeTarget,
  setLinkedState,
  validateCommandRow,
} from "./command-logic.ts";

export interface CommandEditorOptions {
  /**
   * Called with the full, updated CommandFile on every committed edit
   * (add/edit/remove), and once more at mount to seed the caller with the
   * freshly parsed `.cmd` file (or an empty one) before any edit -- `isInitialLoad`
   * is `true` only for that one seeding call, `undefined` for every real
   * edit, so a caller that must treat the two differently (e.g. not
   * recording the initial seed as an undoable history entry) can.
   */
  onChange: (commandFile: CommandFile, isInitialLoad?: boolean) => void;
  /** The numbers of the states the character has now: a state added in the States section since this screen was drawn can be led to. Defaults to the states the character had when it was drawn. */
  stateNumbers?: () => number[];
  /** Parses raw `.cmd` bytes. Defaults to the real WASM bridge; injectable for testing. */
  loadCmd?: (
    cmdBytes: Uint8Array,
    options?: WasmBridgeOptions,
  ) => Promise<LoadCmdResult>;
  /** Forwarded to the default loadCmd; ignored if loadCmd is overridden. */
  bridgeOptions?: WasmBridgeOptions;
  /**
   * The commands the document holds now, for a screen built again after an
   * Undo or a Redo: shown as they are, with no parsing of `.cmd` bytes and no
   * first-load report. Without it, the `.cmd` bytes are parsed.
   */
  resume?: CommandFile;
}

export interface CommandEditorHandle {
  /** The commands this screen last reported, or parsed at the start. */
  currentFile(): CommandFile;
}

/** One command row's editor-only bookkeeping alongside its Command data. */
interface CommandRow {
  id: number;
  command: Command;
  /** Whether the user has left (blurred) a required field on this row yet -- gates only the *visual* invalid styling, never whether the row is actually committed. A freshly added row starts false; a loaded one starts true (see .vibe/decisions/008). */
  touched: boolean;
  /** The command name this row's ChangeState controller is currently keyed to in `commandFile.states`, or null if not linked -- tracked so a rename can re-point the *old* link instead of rebuilding it. */
  lastLinkedName: string | null;
  /** The input as the file had it (empty for a command just added): Ikemen GO's refusal of an input blocks the command only once the input was edited, never a command that loaded as it is. */
  loadedInput: string;
}

function emptyState(text: string): HTMLElement {
  const el = document.createElement("wuik-empty-state");
  el.className = "command-editor__empty";
  el.textContent = text;
  return el;
}

// `main.ts` can call `renderCommandEditor` more than once per page (e.g. the
// new-character wizard replacing an already-loaded character) -- unsubscribed
// at the top of every call, before a fresh one is registered, so a
// locale-change subscription from a previous mount never accumulates. See
// .vibe/decisions/015-i18n-integration-approach.md.
let currentUnsubscribeLocaleChange: (() => void) | undefined;

/**
 * The screen mounted last. A screen that was replaced (another character was
 * opened) can still receive events from its removed fields, such as a focus
 * leaving: it must never report them to the caller, who now holds the other
 * character's commands.
 */
let latestMount: object | undefined;

/** The position of the open command in the list, kept per screen so that a screen built again after an Undo keeps it open. */
const openIndexByRoot = new WeakMap<HTMLElement, number>();

/**
 * Renders the command editor into `root`, replacing its previous content.
 * `cmdBytes` is the raw `.cmd` file bytes captured at input time (item
 * 002), or `null` when no `.cmd` file was supplied -- both start the editor
 * from a usable, editable state.
 */
export function renderCommandEditor(
  root: HTMLElement,
  character: CharacterData,
  cmdBytes: Uint8Array | null,
  options: CommandEditorOptions,
): CommandEditorHandle {
  root.replaceChildren();
  currentUnsubscribeLocaleChange?.();
  currentUnsubscribeLocaleChange = undefined;
  const thisMount = {};
  latestMount = thisMount;
  const report: CommandEditorOptions["onChange"] = (file, isInitialLoad) => {
    if (latestMount !== thisMount) return;
    options.onChange(file, isInitialLoad);
  };

  const loadCmdFn = options.loadCmd ?? defaultLoadCmd;

  const container = document.createElement("div");
  container.className = "command-editor";

  const heading = document.createElement("h2");

  heading.className = "editor-title";
  heading.textContent = t("commands.heading", "Commands");
  container.appendChild(heading);

  // Said once for the whole list, not in each command.
  const hint = document.createElement("p");
  hint.className = "command-editor__hint";
  container.appendChild(hint);
  function renderHint(): void {
    hint.textContent = t(
      "commands.inputHint",
      'An input sequence is written as Ikemen GO reads it, for example "~D, DF, F, a"; the keys are drawn under the field, and a sequence Ikemen GO would refuse is said.',
    );
  }
  renderHint();

  const statusEl = document.createElement("div");
  statusEl.className = "command-editor__status";
  statusEl.hidden = true;
  container.appendChild(statusEl);

  // Persistent polite region: announces removals, which move focus.
  const liveEl = document.createElement("p");
  liveEl.className = "visually-hidden";
  liveEl.setAttribute("aria-live", "polite");
  container.appendChild(liveEl);

  const listEl = document.createElement("div");
  listEl.className = "command-editor__list";
  container.appendChild(listEl);

  const addCommandButton = document.createElement("wuik-button");
  addCommandButton.setAttribute("variant", "secondary");
  addCommandButton.dataset.action = "add-command";
  addCommandButton.textContent = t("commands.addCommand", "Add command");
  container.appendChild(addCommandButton);

  root.appendChild(container);

  // A tagged description of what `statusEl` currently shows (or `null` for
  // "loaded, no status to show" -- see the `startReady` success path) so a
  // locale change can reformat it without re-parsing `.cmd` bytes. See
  // .vibe/decisions/015-i18n-integration-approach.md.
  let currentStatus:
    | { kind: "loading" }
    | { kind: "error"; message: string }
    | null = null;
  function renderStatus(): void {
    if (currentStatus === null) {
      statusEl.hidden = true;
      statusEl.textContent = "";
      return;
    }
    statusEl.hidden = false;
    if (currentStatus.kind === "loading") {
      statusEl.setAttribute("role", "status");
      statusEl.textContent = t("commands.loadingCommands", "Loading commands…");
    } else {
      statusEl.setAttribute("role", "alert");
      // The parser's own text stays behind "Show details".
      statusEl.replaceChildren(
        createProblemView({
          code: "load.commandFile",
          params: {},
          detail: currentStatus.message,
        }).element,
      );
    }
  }

  let commandFile: CommandFile = emptyCommandFile();
  let rows: CommandRow[] = [];
  let nextId = 0;
  let rowRefreshers = new Map<number, () => void>();
  /** The command edited beside the list, if one is open. */
  let openId: number | null = null;
  let indexEl: HTMLElement = document.createElement("div");
  let detailEl: HTMLElement = document.createElement("div");
  let detailEmptyEl: HTMLElement = document.createElement("p");

  function availableStateNumbers(): number[] {
    return options.stateNumbers?.() ?? character.stateDefs.map((s) => s.number);
  }

  /** Ikemen GO's refusal of the input, or `null`: shown for any command, blocking only the ones whose input was edited. */
  function inputRefusal(row: CommandRow): string | null {
    const problem = inputProblem(row.command.input);
    if (problem === null) return null;
    return t(
      "commands.inputRefused",
      "Ikemen GO would not read this input: {{problem}}.",
      { problem },
    );
  }

  function validateRow(row: CommandRow) {
    const validation = validateCommandRow(
      row.command.name,
      row.command.input,
      "",
      availableStateNumbers(),
    );
    const refusal = inputRefusal(row);
    if (
      validation.inputError === null &&
      refusal !== null &&
      row.command.input !== row.loadedInput
    ) {
      return { ...validation, inputError: refusal };
    }
    return validation;
  }

  /** Whether a row other than `row` is still linked under `name`: the controllers keyed to a shared name belong to all of them. */
  function nameSharedWithOtherRow(row: CommandRow, name: string): boolean {
    return rows.some((r) => r.id !== row.id && r.lastLinkedName === name);
  }

  /**
   * Re-points the `command = "..."` trigger of the `ChangeState` lines of a
   * renamed command (its other triggers and parameters stay), unless another
   * row still carries the old name. The lines themselves are edited in the
   * "Leads to" list, not here.
   */
  function syncRename(
    states: StateDef[],
    row: CommandRow,
    name: string,
  ): StateDef[] {
    const previous = row.lastLinkedName;
    let next = states;
    if (previous !== null && previous !== name) {
      if (nameSharedWithOtherRow(row, previous)) {
        row.lastLinkedName = null;
      } else {
        next = renameLinkedCommand(next, previous, name);
        row.lastLinkedName = name;
      }
    }
    if (row.lastLinkedName === null && linkedChanges(next, name).length > 0) {
      row.lastLinkedName = name;
    }
    return next;
  }

  /**
   * Recomputes `commandFile.commands`/`states` from every row and reports
   * it via `onChange`. A row that is invalid right now is left out of the
   * committed commands but its controller stays as it is until the row is
   * fixed or removed.
   */
  function commitAll(): void {
    let states = commandFile.states;
    const commands: Command[] = [];
    for (const row of rows) {
      const validation = validateRow(row);
      if (validation.nameError !== null || validation.inputError !== null) {
        continue;
      }
      const name = row.command.name.trim();
      commands.push({ ...row.command, name });
      states = syncRename(states, row, name);
    }
    commandFile = { ...commandFile, commands, states };
    report(commandFile);
  }

  function refreshAllRows(): void {
    for (const refresh of rowRefreshers.values()) refresh();
  }

  function onRowEdited(): void {
    commitAll();
    refreshAllRows();
  }

  /** A whole-number field: the kit's text input in number mode, with its own label, hint and error. */
  function buildNumberField(
    row: HTMLElement,
    field: string,
    label: string,
    hintText?: string,
  ): HTMLElement {
    const input = document.createElement("wuik-text-input");
    input.setAttribute("type", "number");
    input.setAttribute("label", label);
    if (hintText !== undefined) input.setAttribute("hint", hintText);
    input.dataset.field = field;
    row.appendChild(input);
    return input;
  }

  /**
   * Builds a `<wuik-text-input>` (backlog item 013) for a Name/Input-sequence
   * field -- both are always required. Unlike `buildField` above, this owns
   * no separate `<label>`/error `<span>`: the component renders its own
   * label and, once `error` is set, its own invalid-state cue and message
   * text internally. See
   * .vibe/decisions/019-text-input-migration-to-wuik-text-input.md.
   */
  function buildTextField(
    row: HTMLElement,
    field: string,
    label: string,
  ): HTMLElement {
    const input = document.createElement("wuik-text-input");
    input.setAttribute("label", label);
    input.setAttribute("required", "");
    input.dataset.field = field;
    row.appendChild(input);
    return input;
  }

  function applyTextFieldValidity(
    input: HTMLElement,
    message: string | null,
  ): void {
    if (message === null) {
      input.removeAttribute("error");
      return;
    }
    input.setAttribute("error", message);
  }

  function focusField(field: HTMLElement): void {
    field.focus();
  }

  /** The text of a command's line in the list: its name, its input and where it leads. */
  function summaryOf(row: CommandRow): string {
    const name = row.command.name.trim() || t("commands.unnamed", "(unnamed)");
    const input = row.command.input.trim();
    const targets = linkedChanges(commandFile.states, row.command.name.trim())
      .map((link) => link.target)
      .join(", ");
    if (targets === "") {
      return t("commands.rowSummaryNoState", "{{name}} · {{input}}", {
        name,
        input,
      });
    }
    return t("commands.rowSummary", "{{name}} · {{input}} → state {{state}}", {
      name,
      input,
      state: targets,
    });
  }

  function buildRow(row: CommandRow): {
    toggle: HTMLElement;
    body: HTMLElement;
    refresh: () => void;
  } {
    const toggle = createListRow({
      className: "command-editor__toggle",
      expandable: true,
      expanded: openId === row.id,
      text: summaryOf(row),
    });
    toggle.dataset.commandToggle = String(row.id);

    const rowEl = document.createElement("wuik-panel");
    rowEl.className = "command-editor__row";
    rowEl.dataset.commandRow = String(row.id);

    const nameInput = buildTextField(
      rowEl,
      "name",
      t("commands.nameLabel", "Name"),
    );
    nameInput.setAttribute("value", row.command.name);

    const inputInput = buildTextField(
      rowEl,
      "input",
      t("commands.inputSequenceLabel", "Input sequence"),
    );
    inputInput.setAttribute("value", row.command.input);

    // The input drawn as the game reads it: arrows and buttons, the signs
    // beside their key; and what Ikemen GO would refuse in it.
    const drawn = document.createElement("div");
    drawn.className = "command-editor__drawn";
    rowEl.appendChild(drawn);

    const time = buildNumberField(
      rowEl,
      "time",
      t("commands.timeLabel", "Sequence window (ticks)"),
      t(
        "commands.timeHelp",
        "Number of ticks within which the whole sequence must be entered. 1 tick = 1/60 s.",
      ),
    );
    time.setAttribute("value", String(row.command.time));

    const bufferTime = buildNumberField(
      rowEl,
      "bufferTime",
      t("commands.bufferTimeLabel", "Command buffer (ticks)"),
      t(
        "commands.bufferTimeHelp",
        "Number of ticks a command stays active once entered, so that a slightly early press still counts. 1 tick = 1/60 s.",
      ),
    );
    bufferTime.setAttribute("value", String(row.command.bufferTime));

    // Every state the command leads to, in the order the game checks them.
    const leadsTo = document.createElement("div");
    leadsTo.className = "command-editor__leads";
    rowEl.appendChild(leadsTo);
    let leadsKey = "";
    let addLeadButton: HTMLElement | null = null;

    const removeButton = document.createElement("wuik-button");
    removeButton.setAttribute("variant", "secondary");
    removeButton.dataset.action = "remove-command";
    removeButton.setAttribute(
      "aria-label",
      t("commands.removeCommandAriaLabel", "Remove command {{name}}", {
        name: row.command.name || t("commands.unnamed", "(unnamed)"),
      }),
    );
    removeButton.textContent = t("commands.remove", "Remove");
    rowEl.appendChild(removeButton);

    toggle.addEventListener("click", () => {
      if (openId === row.id) openId = null;
      else openId = row.id;
      paintOpen();
    });

    nameInput.addEventListener("wuik-input", (event) => {
      const value = (event as CustomEvent<{ value: string }>).detail.value;
      row.command = { ...row.command, name: value };
      onRowEdited();
    });
    // `focusout` (composed + bubbling), not `wuik-change` (fires only if the
    // value actually differs from focus-time) -- a row focused and left
    // untouched must still reveal its "required" state on leave exactly
    // like an edited one did via the old native `blur`. See
    // .vibe/decisions/019.
    nameInput.addEventListener("focusout", () => {
      row.touched = true;
      onRowEdited();
    });

    inputInput.addEventListener("wuik-input", (event) => {
      const value = (event as CustomEvent<{ value: string }>).detail.value;
      row.command = { ...row.command, input: value };
      onRowEdited();
    });
    inputInput.addEventListener("focusout", () => {
      row.touched = true;
      onRowEdited();
    });

    time.addEventListener("wuik-change", (event) => {
      const value = (event as CustomEvent<{ value: string }>).detail.value;
      const parsed = Number.parseInt(value, 10);
      if (Number.isInteger(parsed)) {
        row.command = { ...row.command, time: parsed };
      }
      time.setAttribute("value", String(row.command.time));
      onRowEdited();
    });

    bufferTime.addEventListener("wuik-change", (event) => {
      const value = (event as CustomEvent<{ value: string }>).detail.value;
      const parsed = Number.parseInt(value, 10);
      if (Number.isInteger(parsed)) {
        row.command = { ...row.command, bufferTime: parsed };
      }
      bufferTime.setAttribute("value", String(row.command.bufferTime));
      onRowEdited();
    });

    // "Submit": Enter in a field of this row reveals every error and moves
    // focus to the first invalid field. The kit's text inputs announce their
    // own error, so no live attribute is added here (announce once).
    rowEl.addEventListener("keydown", (event) => {
      // Only a field submits; a button keeps Enter for itself.
      const fields = [nameInput, inputInput, time, bufferTime];
      const target = event.target as HTMLElement | null;
      const isField = target !== null && fields.includes(target);
      if (event.key !== "Enter" || !isField) return;
      const validation = validateRow(row);
      let firstInvalid: HTMLElement | null = null;
      if (validation.nameError !== null) firstInvalid = nameInput;
      else if (validation.inputError !== null) firstInvalid = inputInput;
      if (firstInvalid === null) return;
      event.preventDefault();
      row.touched = true;
      refresh();
      focusField(firstInvalid);
    });

    removeButton.addEventListener("click", () => {
      const index = rows.findIndex((r) => r.id === row.id);
      const removedName = row.command.name;
      rows = rows.filter((r) => r.id !== row.id);
      if (
        row.lastLinkedName !== null &&
        !nameSharedWithOtherRow(row, row.lastLinkedName)
      ) {
        commandFile = {
          ...commandFile,
          states: setLinkedState(commandFile.states, row.lastLinkedName, null),
        };
      }
      openId = null;
      commitAll();
      renderList();
      const neighbour = rows[Math.min(index, rows.length - 1)];
      const nextToggle =
        neighbour === undefined
          ? null
          : listEl.querySelector<HTMLElement>(
              `[data-command-toggle="${neighbour.id}"]`,
            );
      if (nextToggle) nextToggle.focus();
      else addCommandButton.focus();
      liveEl.textContent = t("commands.removed", "Command removed: {{name}}", {
        name: removedName || t("commands.unnamed", "(unnamed)"),
      });
    });

    function renderDrawn(): void {
      const parsed = parseInput(row.command.input);
      drawn.replaceChildren(renderInput(parsed, row.command.input));
      const refusal = inputRefusal(row);
      if (refusal !== null) {
        const note = document.createElement("p");
        note.className = "command-editor__input-note";
        note.textContent = refusal;
        drawn.append(note);
      }
    }

    function changeLinks(next: typeof commandFile.states): void {
      commandFile = { ...commandFile, states: next };
      report(commandFile);
      refreshAllRows();
    }

    /** Why a whole-number target is refused: the character has no such state. `null` for a state it has and for an expression. */
    function stateProblem(text: string): string | null {
      if (!/^-?\d+$/.test(text)) return null;
      if (availableStateNumbers().includes(Number(text))) return null;
      return t("commands.targetStateNotFound", "No state {{state}} exists.", {
        state: text,
      });
    }

    function addRow(): HTMLElement {
      const wrapper = document.createElement("div");
      wrapper.className = "command-editor__lead-add";
      const field = document.createElement("wuik-text-input");
      field.setAttribute("type", "number");
      field.setAttribute("step", "1");
      field.setAttribute(
        "label",
        t("commands.addLeadLabel", "State to lead to"),
      );
      field.dataset.field = "addState";
      const button = document.createElement("wuik-button");
      button.setAttribute("variant", "secondary");
      button.dataset.action = "add-lead";
      button.textContent = t("commands.addLead", "Add a state");
      addLeadButton = button;
      let typed = "";
      field.addEventListener("wuik-input", (event) => {
        typed = (event as CustomEvent<{ value: string }>).detail.value;
        field.removeAttribute("error");
      });
      button.addEventListener("click", () => {
        const name = row.command.name.trim();
        const text = typed.trim();
        if (name === "") return;
        if (!/^-?\d+$/.test(text)) {
          field.setAttribute(
            "error",
            t(
              "commands.targetStateNotWholeNumber",
              "Target state must be a whole number.",
            ),
          );
          return;
        }
        const problem = stateProblem(text);
        if (problem !== null) {
          field.setAttribute("error", problem);
          return;
        }
        row.lastLinkedName = name;
        changeLinks(addLinkedChange(commandFile.states, name, Number(text)));
      });
      wrapper.append(field, button);
      return wrapper;
    }

    function leadEntry(
      link: ReturnType<typeof linkedChanges>[number],
      index: number,
      count: number,
    ): HTMLElement {
      const ref: LinkRef = {
        defIndex: link.defIndex,
        controllerIndex: link.controllerIndex,
      };
      const item = document.createElement("li");
      item.className = "command-editor__lead";

      const place = document.createElement("span");
      place.className = "command-editor__lead-place";
      place.textContent = t(
        "commands.leadPlace",
        "Checked {{position}} of {{total}}",
        { position: String(link.position), total: String(link.total) },
      );

      const target = document.createElement("wuik-text-input");
      target.setAttribute("compact", "");
      target.className = "command-editor__lead-target";
      target.setAttribute(
        "aria-label",
        t("commands.leadTargetLabel", "State of line {{n}}", {
          n: String(index + 1),
        }),
      );
      target.setAttribute("value", link.target);
      target.addEventListener("wuik-change", (event) => {
        const value = (event as CustomEvent<{ value: string }>).detail.value;
        const text = value.trim();
        if (text === "" || text === link.target) return;
        // A number must be a state the character has; an expression is kept as written.
        const problem = stateProblem(text);
        if (problem !== null) {
          target.setAttribute("error", problem);
          return;
        }
        target.removeAttribute("error");
        changeLinks(setLinkedChangeTarget(commandFile.states, ref, text));
      });

      const when = document.createElement("span");
      when.className = "command-editor__lead-when";
      when.textContent =
        link.conditions.length === 0
          ? t("commands.leadAlways", "always")
          : link.conditions.join(" · ");

      const up = document.createElement("wuik-button");
      up.setAttribute("variant", "secondary");
      up.setAttribute("icon", "");
      up.dataset.action = "lead-up";
      up.setAttribute(
        "aria-label",
        t("commands.leadUp", "Check line {{n}} earlier", {
          n: String(index + 1),
        }),
      );
      up.textContent = "↑";
      if (link.position === 1) up.setAttribute("disabled", "");
      up.addEventListener("click", () => {
        changeLinks(
          moveLinkedChange(
            commandFile.states,
            ref,
            -1,
          ) as typeof commandFile.states,
        );
      });

      const down = document.createElement("wuik-button");
      down.setAttribute("variant", "secondary");
      down.setAttribute("icon", "");
      down.dataset.action = "lead-down";
      down.setAttribute(
        "aria-label",
        t("commands.leadDown", "Check line {{n}} later", {
          n: String(index + 1),
        }),
      );
      down.textContent = "↓";
      if (link.position === link.total) down.setAttribute("disabled", "");
      down.addEventListener("click", () => {
        changeLinks(
          moveLinkedChange(
            commandFile.states,
            ref,
            1,
          ) as typeof commandFile.states,
        );
      });

      const remove = document.createElement("wuik-button");
      remove.setAttribute("variant", "secondary");
      remove.setAttribute("icon", "");
      remove.dataset.action = "lead-remove";
      remove.setAttribute(
        "aria-label",
        t("commands.leadRemove", "Remove line {{n}}", { n: String(index + 1) }),
      );
      remove.textContent = "✕";
      remove.addEventListener("click", () => {
        changeLinks(removeLinkedChange(commandFile.states, ref));
      });

      item.append(place, target, when, up, down, remove);
      void count;
      return item;
    }

    function renderLeadsTo(): void {
      const name = row.command.name.trim();
      // A command with no name cannot be linked: the button says so by being off.
      addLeadButton?.toggleAttribute("disabled", name === "");
      const links = linkedChanges(commandFile.states, name);
      const key = JSON.stringify(links);
      if (key === leadsKey) return;
      leadsKey = key;
      const title = document.createElement("p");
      title.className = "command-editor__leads-title";
      title.textContent = t("commands.leadsTitle", "Leads to");
      const note = document.createElement("p");
      note.className = "command-editor__leads-note";
      note.textContent =
        links.length === 0
          ? t(
              "commands.leadsNone",
              "No state yet: this command does nothing until a line leads it somewhere.",
            )
          : t(
              "commands.leadsNote",
              "The game checks these lines from the first, in state -1, and goes to the first state whose conditions hold: move a line up to check it earlier.",
            );
      const list = document.createElement("ol");
      list.className = "command-editor__leads-list";
      list.append(...links.map((link, i) => leadEntry(link, i, links.length)));
      leadsTo.replaceChildren(title, list, note, addRow());
      addLeadButton?.toggleAttribute("disabled", name === "");
    }

    function refresh(): void {
      const validation = validateRow(row);
      renderDrawn();
      renderLeadsTo();
      toggle.textContent = summaryOf(row);
      applyTextFieldValidity(
        nameInput,
        row.touched ? validation.nameError : null,
      );
      applyTextFieldValidity(
        inputInput,
        row.touched ? validation.inputError : null,
      );
    }

    refresh();
    return { toggle, body: rowEl, refresh };
  }

  /** Opens the chosen command beside the list, and closes the others. */
  function paintOpen(): void {
    const openIndex = rows.findIndex((r) => r.id === openId);
    if (openIndex < 0) openIndexByRoot.delete(root);
    else openIndexByRoot.set(root, openIndex);
    const panels = detailEl.querySelectorAll<HTMLElement>("[data-command-row]");
    for (const panel of panels) {
      panel.hidden = panel.dataset.commandRow !== String(openId);
    }
    const toggles = indexEl.querySelectorAll<HTMLElement>(
      "[data-command-toggle]",
    );
    for (const toggle of toggles) {
      toggle.toggleAttribute(
        "expanded",
        toggle.dataset.commandToggle === String(openId),
      );
    }
    detailEmptyEl.hidden = openId !== null;
  }

  function renderList(): void {
    rowRefreshers = new Map();
    if (rows.length === 0) {
      listEl.replaceChildren(
        emptyState(t("commands.noCommandsYet", "No commands yet.")),
      );
      return;
    }
    indexEl = document.createElement("div");
    indexEl.className = "command-editor__index";
    attachListNavigation(indexEl);
    detailEl = document.createElement("div");
    detailEl.className = "command-editor__detail";
    detailEmptyEl = document.createElement("p");
    detailEmptyEl.className = "command-editor__detail-empty";
    detailEmptyEl.textContent = t(
      "commands.selectOne",
      "Choose a command in the list to edit it.",
    );
    for (const row of rows) {
      const { toggle, body, refresh } = buildRow(row);
      rowRefreshers.set(row.id, refresh);
      indexEl.appendChild(toggle);
      detailEl.appendChild(body);
    }
    detailEl.appendChild(detailEmptyEl);
    listEl.replaceChildren(indexEl, detailEl);
    paintOpen();
  }

  addCommandButton.addEventListener("click", () => {
    rows = [
      ...rows,
      {
        id: nextId++,
        command: { name: "", input: "", time: 0, bufferTime: 0 },
        touched: false,
        lastLinkedName: null,
        loadedInput: "",
      },
    ];
    openId = nextId - 1;
    renderList();
    const nameField = listEl.querySelector<HTMLElement>(
      `[data-command-row="${openId}"] [data-field="name"]`,
    );
    if (nameField) focusField(nameField);
  });

  function startReady(initial: CommandFile, isSeed: boolean): void {
    commandFile = initial;
    rows = initial.commands.map((command) => {
      const linked = linkedChanges(initial.states, command.name).length > 0;
      return {
        id: nextId++,
        command,
        // Loaded rows reflect already-existing data: a blank/duplicate
        // name or empty input in the source file should show as invalid
        // immediately, unlike a row the user just added.
        touched: true,
        lastLinkedName: linked ? command.name : null,
        loadedInput: command.input,
      };
    });
    // The screen opens on the first command, not on an empty right side.
    openId = rows[0]?.id ?? null;
    // Hands the parsed data to the caller as-is, before any edit, so the
    // shared document reflects the loaded commands right away rather than
    // staying at its empty placeholder until the user touches something.
    // `isInitialLoad: true` tells the caller this is that one-time seed,
    // not a user edit -- see this option's own doc comment.
    if (isSeed) report(commandFile, true);
    renderList();
  }

  // This screen is only ever mounted once per loaded character (see
  // main.ts's `mountCommandEditor`) -- unsubscribed at the top of every
  // call above, so a locale-change subscription from a previous mount
  // never accumulates. Retranslates the heading/add-button/status in place
  // and every row's own already-shown validation messages, never
  // re-parsing the `.cmd` bytes or resetting a row's data.
  currentUnsubscribeLocaleChange = onLocaleChange(() => {
    heading.textContent = t("commands.heading", "Commands");
    renderHint();
    addCommandButton.textContent = t("commands.addCommand", "Add command");
    renderStatus();
    renderList();
  });

  const handle: CommandEditorHandle = { currentFile: () => commandFile };

  if (options.resume !== undefined) {
    const openIndex = openIndexByRoot.get(root);
    startReady(options.resume, false);
    const reopened = openIndex === undefined ? undefined : rows[openIndex];
    if (reopened !== undefined) {
      openId = reopened.id;
      paintOpen();
    }
    return handle;
  }

  if (cmdBytes === null) {
    startReady(emptyCommandFile(), true);
    return handle;
  }

  currentStatus = { kind: "loading" };
  renderStatus();

  loadCmdFn(cmdBytes, options.bridgeOptions).then((result) => {
    if (result.ok) {
      currentStatus = null;
      renderStatus();
      startReady(result.commandFile, true);
      return;
    }
    currentStatus = { kind: "error", message: result.error };
    renderStatus();
    startReady(emptyCommandFile(), true);
  });
  return handle;
}
