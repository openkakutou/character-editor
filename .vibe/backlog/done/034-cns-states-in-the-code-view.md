---
status: done
---
# The .cns states in the code view

## Description
A .zss block opens as its own text; a .cns state only as forms. Show a .cns state's text too, read only first. The `character` library says on which lines each state stands since v0.38.0 (`stateSpans`).

## Acceptance Criteria
- [x] A .cns state shows its lines exactly as the file will have them, comments included (read only, the kit's code field)
- [x] An edit made in the forms is seen in that text (read again after a pause)
