---
status: todo
---
# Second pass on the editor's screens

## Description
Left by item 021: a frame of an animation takes three lines of text buttons; Commands is a long column of cards with the same sentence repeated in each; Sounds, Palettes and Identity kept their layout; the toolbar takes four rows at 390 px; each row of a list is a tab stop (about 40 for Kung Fu Man) and the arrows do nothing; the header of the shortcuts table is not aligned with its columns; native number inputs, radios and selects. Undo of each removal was read in the code, not tried. The WebGL e2e spec was edited and not run.

## Acceptance Criteria
- [ ] A frame fits on one line at 1440 px, and Commands is a list with the open command beside it
- [ ] The arrows move in the lists, which are one tab stop each
- [ ] Every removal is undone in a real browser, and the e2e spec passes
