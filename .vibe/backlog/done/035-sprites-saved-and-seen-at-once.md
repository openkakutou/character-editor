---
status: done
---
# Sprites saved in the sheet, and an edit seen at once on a large character

## Description
Imported, replaced, deleted and moved sprites were lost on save. On a large character an edit took minutes to be seen (208 s on a sheet of 2,033 sprites): every animation and every state was drawn again, on screen or not.

## Acceptance Criteria
- [x] The sheet is written with the edited sprites, the others unchanged, and a large one leaves the page alive
- [x] The work of an edit no longer grows with the sheet
- [ ] An edit is seen in 200 ms on a quiet machine

## Result (2026-12-24)
v0.25.0, with character v0.39.0. Delete then Undo in Chromium on a loaded machine: Kung Fu Man 21.8 s to 0.23 s, Hiryu 165.8 s to 0.48 s, Seiya (2,033 sprites) 0.78 s where it was 208 s in an earlier measure. The 200 ms on a quiet machine are not measured yet.
