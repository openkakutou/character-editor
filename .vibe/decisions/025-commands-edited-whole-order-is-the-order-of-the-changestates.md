---
date: 2026-12-24
status: accepted
---
# A command is edited whole; the order that matters is the order of the `ChangeState` controllers of state -1

**Context:** Backlog item 025. The Commands screen edited a name, an input (as plain text), two timings and one target state. The target state field set every `ChangeState` of the command to the same state, though a command often leads to several (`command = "x"` with `statetype = S` goes to 200, with `statetype = C` to 400), and nothing said which one wins when several commands hold at the same time.

**What the game does (Ikemen GO, ref 54d4148a):**
- The order of the `[Command]` blocks of the file does not decide anything. Commands of one name are alternatives, grouped under that name (`input.go` `CommandList.Add`: `cl.Names[c.name]` gives one index, each definition appends to `cl.Commands[i]`).
- What decides is the order of the controllers of state -1: a `ChangeState` that applies to the character itself stops the controllers after it (`bytecode.go` `changeState.Run`, l.5749-5771: `stop := (crun.id == c.id)`, cleared by `continue = 1`). When several commands hold at once, the first `ChangeState` in the file wins.
- The way an input is read is `input.go` `Command.ReadCommandSymbols` (l.2109-2335): steps split by `,`, keys joined by `+` or `|`, the signs `> ~ / $ *` before a key. `src/commands/command-input.ts` is the same port that character-viewer-web draws with.

**Decision:**
- The input is written as before and drawn under its field (arrows facing right and button letters, the signs beside their key). Ikemen GO's own message is shown when it would not read the input (`Invalid symbol 'Q' found`). The message blocks the command only when its input was edited: a command that loaded with an input Ikemen GO refuses is shown with the message and kept as it is (a scan of the 523 `.cmd` files of the collection found 2 refused inputs among 52,633, both trailing commas of AI commands).
- A command shows every `ChangeState` that names it: the state, its other conditions, its place among the `ChangeState` of state -1 ("Checked 3 of 41"), and buttons to check a line earlier or later, and to remove it. Moving a line swaps it with the neighbouring `ChangeState` (the controllers between that change nothing stay where they are). The state of a line is edited in place; the single "Target state" field remains for a command with one line, and is disabled when it has several (it used to rewrite all of them).
- Saving writes the library's own edit: one timing, one input or one target changes one line; a rename changes the `[Command]` name line and the `command = "…"` trigger of each `ChangeState` of that command; swapping two controllers rewrites those two controllers (measured: 7 lines out and 7 in on Kung Fu Man, 29/25 on Takuma XIII, 9/7 on Baldhead, 6/5 on Goku) and nothing else. `src/save/real-commands.test.ts`.

**Played:** Ikemen GO's own `kfm_zss` character with `kfm.cmd` edited by this code: `command = x` became `command = a` (one line). In the nightly in `ikemen-record`, on the engine's `kfm_zss-mirror` match, the trace is identical to the original until tick 491, where the original goes to state 600 on the first `x` and the edited one stays in state 50.

**Not done:** adding a new `ChangeState` for a command that has none beyond the single target field; the `[Remap]` and `[Defaults]` sections; the order of commands within the file (it decides nothing).
