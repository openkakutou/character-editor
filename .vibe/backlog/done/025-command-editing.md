---
status: done
---
# Command Editing

## Description
The editor cannot edit .cmd files, so special-move inputs cannot be changed. Add a Commands editor: list, add, remove, edit command name, input sequence, time and buffer values, with validation and undo.

## Acceptance Criteria
- [x] User can add, edit and remove a command, and the exported .cmd reflects it
- [x] An invalid input sequence is flagged with a clear message and blocks export of that command (Ikemen GO's own message; blocks once the input is edited, decision 025)
- [x] Edits are undoable and redoable
- [x] Untouched commands keep their text byte-exact on export
- [x] The input is drawn as buttons, every state a command leads to is listed with its conditions, and their order (the order the game checks them) can be changed

## Notes
Decision 025. An edited command was played in Ikemen GO's nightly (kfm_zss): the trace is that of the original until the first press of the edited command.

## Result (2026-12-24)
v0.24.0: the input is drawn under its field, every state a command leads to is listed with its conditions and its place among the ChangeState of state -1, moved, edited or removed. On five real characters a timing, input or target edit changes one line. An edited command was played in the real Ikemen GO: same trace until the first press, then the new move. Left: a second ChangeState for a command, [Remap] and [Defaults].
