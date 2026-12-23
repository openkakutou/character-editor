---
status: done
---
# Second pass on the editor's screens

## Description
Left by item 021: a frame of an animation takes three lines of text buttons; Commands is a long column of cards with the same sentence repeated in each; Sounds, Palettes and Identity kept their layout; the toolbar takes four rows at 390 px; each row of a list is a tab stop (about 40 for Kung Fu Man) and the arrows do nothing; the header of the shortcuts table is not aligned with its columns; native number inputs, radios and selects. Undo of each removal was read in the code, not tried. The WebGL e2e spec was edited and not run.

## Acceptance Criteria
- [x] A frame fits on one line at 1440 px, and Commands is a list with the open command beside it
- [x] The arrows move in the lists, which are one tab stop each
- [x] Every removal is undone in a real browser, and the e2e spec passes

## Result (2026-12-23)
v0.21.0. A frame is one line, Commands is a list with the open command beside it, five lists are one tab stop each with arrows and type-to-find. Undo of each removal tried in a real browser: a removed command came back in the document and not on the screen, fixed. On Kung Fu Man and Takuma (XIII) an unchanged save is byte-identical and one edit changes one line. Left: item 033.
