import { afterEach, describe, expect, it } from "vitest";
import { getI18n, initAppI18n } from "../i18n/i18n.ts";
import type { StateDef } from "../wasm/types.ts";
import {
  addLinkedChange,
  emptyCommandFile,
  findLinkedStateNumber,
  inputProblem,
  linkedChanges,
  moveLinkedChange,
  removeLinkedChange,
  renameLinkedCommand,
  setLinkedChangeTarget,
  setLinkedState,
  validateCommandRow,
} from "./command-logic.ts";

function stateDef(overrides: Partial<StateDef> = {}): StateDef {
  return {
    number: -1,
    type: "U",
    moveType: "I",
    physics: "U",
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
    ...overrides,
  };
}

describe("emptyCommandFile", () => {
  it("returns a zero-value CommandFile with every collection non-null", () => {
    const file = emptyCommandFile();

    expect(file.remap).toEqual({});
    expect(file.defaults).toEqual({ time: 0, bufferTime: 0 });
    expect(file.commands).toEqual([]);
    expect(file.states).toEqual([]);
  });
});

describe("validateCommandRow", () => {
  it("passes for a well-formed row with no target state", () => {
    const result = validateCommandRow("QCF_a", "~D, DF, F, a", "", [0]);

    expect(result).toEqual({
      nameError: null,
      inputError: null,
      targetStateError: null,
      targetState: null,
    });
  });

  it("passes for a well-formed row mapped to an existing target state", () => {
    const result = validateCommandRow("QCF_a", "~D, DF, F, a", "1000", [1000]);

    expect(result.nameError).toBeNull();
    expect(result.inputError).toBeNull();
    expect(result.targetStateError).toBeNull();
    expect(result.targetState).toBe(1000);
  });

  it("flags a blank name", () => {
    const result = validateCommandRow("  ", "a", "", []);

    expect(result.nameError).toBe("Name cannot be empty.");
  });

  it("flags an empty input sequence", () => {
    const result = validateCommandRow("a", "   ", "", []);

    expect(result.inputError).toBe("Input sequence cannot be empty.");
  });

  it("flags a non-numeric target state", () => {
    const result = validateCommandRow("a", "a", "abc", [0, 1]);

    expect(result.targetStateError).toBe(
      "Target state must be a whole number.",
    );
    expect(result.targetState).toBeNull();
  });

  it("flags a target state number that doesn't exist among the character's StateDefs", () => {
    const result = validateCommandRow("a", "a", "42", [0, 1]);

    expect(result.targetStateError).toBe("No state 42 exists.");
    expect(result.targetState).toBeNull();
  });

  it("accumulates independent errors for name, input, and target state at once", () => {
    const result = validateCommandRow("", "", "42", [0]);

    expect(result.nameError).not.toBeNull();
    expect(result.inputError).not.toBeNull();
    expect(result.targetStateError).not.toBeNull();
  });

  describe("localization (backlog item 012)", () => {
    afterEach(async () => {
      await getI18n()?.changeLanguage("en");
      window.localStorage.clear();
    });

    it("translates validation messages under an active French locale", async () => {
      await initAppI18n();
      await getI18n()?.changeLanguage("fr");

      const result = validateCommandRow("", "", "99", [0]);
      expect(result.nameError).toBe("Le nom ne peut pas être vide.");
      expect(result.inputError).toBe(
        "La séquence d'entrée ne peut pas être vide.",
      );
      expect(result.targetStateError).toBe("Aucun état 99 n'existe.");
    });
  });
});

describe("findLinkedStateNumber", () => {
  it("finds the ChangeState controller's target keyed by the command's name", () => {
    const states = [
      stateDef({
        controllers: [
          {
            type: "ChangeState",
            triggers: ['command = "QCF_a"'],
            parameters: { value: "1000" },
          },
        ],
      }),
    ];

    expect(findLinkedStateNumber(states, "QCF_a")).toBe(1000);
  });

  it("returns null when no controller is linked to that command name", () => {
    const states = [
      stateDef({
        controllers: [
          {
            type: "ChangeState",
            triggers: ['command = "OtherCommand"'],
            parameters: { value: "1000" },
          },
        ],
      }),
    ];

    expect(findLinkedStateNumber(states, "QCF_a")).toBeNull();
  });

  it("returns null for an empty states array", () => {
    expect(findLinkedStateNumber([], "QCF_a")).toBeNull();
  });
});

describe("setLinkedState", () => {
  it("creates an implicit always-state when none exists yet", () => {
    const result = setLinkedState([], "QCF_a", 1000);

    expect(result).toHaveLength(1);
    expect(result[0].number).toBe(-1);
    expect(result[0].controllers).toHaveLength(1);
    expect(result[0].controllers[0]).toEqual({
      type: "ChangeState",
      triggers: ['command = "QCF_a"'],
      parameters: { value: "1000" },
    });
  });

  it("appends a new ChangeState controller to an existing always-state without touching its other controllers", () => {
    const varSet = {
      type: "VarSet",
      triggers: ["1"],
      parameters: { value: "1" },
    };
    const before = [stateDef({ controllers: [varSet] })];

    const after = setLinkedState(before, "QCF_a", 1000);

    expect(after[0].controllers).toHaveLength(2);
    expect(after[0].controllers[0]).toEqual(varSet);
    expect(after[0].controllers[1].type).toBe("ChangeState");
  });

  it("updates an existing linked controller's target instead of duplicating it", () => {
    const before = [
      stateDef({
        controllers: [
          {
            type: "ChangeState",
            triggers: ['command = "QCF_a"'],
            parameters: { value: "1000" },
          },
        ],
      }),
    ];

    const after = setLinkedState(before, "QCF_a", 2000);

    expect(after[0].controllers).toHaveLength(1);
    expect(after[0].controllers[0].parameters.value).toBe("2000");
  });

  it("removes the linked controller when targetState is null, leaving other controllers untouched", () => {
    const varSet = {
      type: "VarSet",
      triggers: ["1"],
      parameters: { value: "1" },
    };
    const before = [
      stateDef({
        controllers: [
          varSet,
          {
            type: "ChangeState",
            triggers: ['command = "QCF_a"'],
            parameters: { value: "1000" },
          },
        ],
      }),
    ];

    const after = setLinkedState(before, "QCF_a", null);

    expect(after[0].controllers).toEqual([varSet]);
  });

  it("is a no-op when asked to remove a link that doesn't exist", () => {
    const before = [stateDef({ controllers: [] })];

    const after = setLinkedState(before, "QCF_a", null);

    expect(after).toEqual(before);
  });
});

describe("renameLinkedCommand", () => {
  it("re-points only the command trigger and keeps the other triggers and parameters", () => {
    const states: StateDef[] = [
      {
        ...stateDef(),
        controllers: [
          {
            type: "ChangeState",
            triggers: ['command = "old"', "power >= 1000"],
            parameters: { value: "3000", ctrl: "0" },
          },
          {
            type: "ChangeState",
            triggers: ['command = "other"'],
            parameters: { value: "200" },
          },
        ],
      },
    ];

    const renamed = renameLinkedCommand(states, "old", "new");

    expect(renamed[0].controllers).toEqual([
      {
        type: "ChangeState",
        triggers: ['command = "new"', "power >= 1000"],
        parameters: { value: "3000", ctrl: "0" },
      },
      {
        type: "ChangeState",
        triggers: ['command = "other"'],
        parameters: { value: "200" },
      },
    ]);
    expect(states[0].controllers[0].triggers[0]).toBe('command = "old"');
  });
});

function change(
  command: string,
  value: string,
  ...conditions: string[]
): StateDef["controllers"][number] {
  return {
    type: "ChangeState",
    triggers: [`command = "${command}"`, ...conditions],
    parameters: { value },
  };
}

describe("a command that leads to several states", () => {
  const varSet = {
    type: "VarSet",
    triggers: ["1"],
    parameters: { value: "1" },
  };
  function states(): StateDef[] {
    return [
      stateDef({
        controllers: [
          change("x", "200", "statetype = S"),
          varSet,
          change("a", "1000"),
          change("x", "400", "statetype = C"),
        ],
      }),
    ];
  }

  it("lists every ChangeState of the command, in the order the game checks them, with the conditions beside the command", () => {
    expect(linkedChanges(states(), "x")).toEqual([
      {
        defIndex: 0,
        controllerIndex: 0,
        target: "200",
        conditions: ["statetype = S"],
        position: 1,
        total: 3,
      },
      {
        defIndex: 0,
        controllerIndex: 3,
        target: "400",
        conditions: ["statetype = C"],
        position: 3,
        total: 3,
      },
    ]);
  });

  it("lists nothing for a command no ChangeState names", () => {
    expect(linkedChanges(states(), "y")).toEqual([]);
  });

  it("changes the target of one of them only", () => {
    const after = setLinkedChangeTarget(
      states(),
      { defIndex: 0, controllerIndex: 3 },
      "410",
    );
    expect(after[0].controllers.map((c) => c.parameters.value)).toEqual([
      "200",
      "1",
      "1000",
      "410",
    ]);
  });

  it("sets the target of the first one only, when the command has several", () => {
    const after = setLinkedState(states(), "x", 300);
    expect(after[0].controllers.map((c) => c.parameters.value)).toEqual([
      "300",
      "1",
      "1000",
      "400",
    ]);
  });

  it("moves a ChangeState to where the previous ChangeState is, and that one takes its place", () => {
    const after = moveLinkedChange(
      states(),
      { defIndex: 0, controllerIndex: 3 },
      -1,
    );
    expect(after[0].controllers.map((c) => c.parameters.value)).toEqual([
      "200",
      "1",
      "400",
      "1000",
    ]);
  });

  it("does not move the first ChangeState up nor the last down", () => {
    const before = states();
    expect(
      moveLinkedChange(before, { defIndex: 0, controllerIndex: 0 }, -1),
    ).toBe(before);
    expect(
      moveLinkedChange(before, { defIndex: 0, controllerIndex: 3 }, 1),
    ).toBe(before);
  });

  it("removes one of them and leaves the others", () => {
    const after = removeLinkedChange(states(), {
      defIndex: 0,
      controllerIndex: 0,
    });
    expect(after[0].controllers.map((c) => c.parameters.value)).toEqual([
      "1",
      "1000",
      "400",
    ]);
  });

  it("never mutates the states it is given", () => {
    const before = states();
    const snapshot = structuredClone(before);
    moveLinkedChange(before, { defIndex: 0, controllerIndex: 3 }, -1);
    removeLinkedChange(before, { defIndex: 0, controllerIndex: 0 });
    setLinkedChangeTarget(before, { defIndex: 0, controllerIndex: 0 }, "9");
    expect(before).toEqual(snapshot);
  });
});

describe("inputProblem", () => {
  it("accepts what Ikemen GO reads", () => {
    for (const input of [
      "x",
      "~D, DF, F, x",
      "x+y",
      "a|b",
      "/F, x",
      "~30$D, a",
      ">~F, a",
    ]) {
      expect(inputProblem(input), input).toBeNull();
    }
  });

  it("says why Ikemen GO would refuse one", () => {
    expect(inputProblem("~D, Q")).toBe("Invalid symbol 'Q' found");
    expect(inputProblem("x+y|z")).toBe(
      "Cannot use both '+' and '|' in the same command step",
    );
  });
});

describe("addLinkedChange", () => {
  it("adds a ChangeState for the command after the controllers of the first state, whatever else is there", () => {
    const states = [
      stateDef({
        controllers: [
          change("x", "200", "statetype = S"),
          { type: "VarSet", triggers: ["1"], parameters: { value: "1" } },
        ],
      }),
    ];
    const after = addLinkedChange(states, "x", 400);
    expect(
      after[0].controllers.map((c) => [
        c.type,
        c.parameters.value,
        c.triggers[0],
      ]),
    ).toEqual([
      ["ChangeState", "200", 'command = "x"'],
      ["VarSet", "1", "1"],
      ["ChangeState", "400", 'command = "x" && ctrl'],
    ]);
    expect(states[0].controllers).toHaveLength(2);
  });

  it("makes the line a command leads by act only while the player has control, so that it does not fire in a hit or in the middle of another move", () => {
    const after = addLinkedChange([], "x", 100);
    expect(after[0].controllers[0].triggers).toEqual(['command = "x" && ctrl']);
    // Still the line of that command, with its condition read apart.
    expect(linkedChanges(after, "x")[0].conditions).toEqual(["ctrl"]);
    expect(
      renameLinkedCommand(after, "x", "y")[0].controllers[0].triggers,
    ).toEqual(['command = "y" && ctrl']);
  });

  it("makes state -1 when the file has none", () => {
    const after = addLinkedChange([], "x", 100);
    expect(after).toHaveLength(1);
    expect(after[0].number).toBe(-1);
    expect(after[0].controllers).toEqual([
      {
        type: "ChangeState",
        triggers: ['command = "x" && ctrl'],
        parameters: { value: "100" },
      },
    ]);
  });
});
