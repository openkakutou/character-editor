---
status: done
depends_on: []
---
# Warn before saving an empty animation

## Description
An animation with no frame cannot be kept empty in a `.air` file: Ikemen GO, and `character` from the release that closes its item 086, give an empty action that is not the last one the frames of the next action in the file (Ikemen GO `src/anim.go:1341-1354` @ 54d4148a). The editor lets the user add an animation (`src/animations/animation-editor.ts`, `newAnimation` with `frames: []`) and save it empty, so after a reload that animation silently plays another one.

## Acceptance Criteria
- [x] Saving a character with an empty animation that is not the last one warns the user, naming the animation and what it will play once reloaded
- [x] The user can still save, or add a frame first

## Notes
Raised by the review of `character#086` (2026-12-11). Needs the `character` release carrying item 086.

## Result (2026-12-24)
v0.22.0, decision 023: said as soon as the animation is empty, in the Output list and before the save, with the animation it will play; "Save anyway" writes those frames, as the game would read them.
