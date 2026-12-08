---
status: todo
---
# Hit and hurt boxes written with their corners in any order display correctly

## Description
An `.air` Clsn box is two corners, and real files often write them bottom-first (`Clsn2[0] = -16, 0, 16, -165`: top 0, bottom -165). The animation editor draws such a box with a negative height, so it collapses to a line at the feet and cannot be grabbed. Seen while checking item 027 on `character`'s mannequin fixture, whose `Clsn2Default` is written that way; it affects sprite characters the same way. Check how Ikemen GO reads the two corners (its `src/anim.go`) before deciding whether the editor draws the normalized rectangle, and keep the save byte-exact for boxes the user did not touch.

## Acceptance Criteria
- [ ] A box written bottom-first or right-first is drawn over the area it covers, and can be moved and resized
- [ ] Saving without touching that box writes its line unchanged
- [ ] The behaviour follows Ikemen GO's reading of the corners, with the source cited
