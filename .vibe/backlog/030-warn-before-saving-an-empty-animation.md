---
status: todo
depends_on: []
---
# Warn before saving an empty animation

## Description
An animation with no frame cannot be kept empty in a `.air` file: Ikemen GO, and `character` from the release that closes its item 086, give an empty action that is not the last one the frames of the next action in the file (Ikemen GO `src/anim.go:1341-1354` @ 54d4148a). The editor lets the user add an animation (`src/animations/animation-editor.ts`, `newAnimation` with `frames: []`) and save it empty, so after a reload that animation silently plays another one.

## Acceptance Criteria
- [ ] Saving a character with an empty animation that is not the last one warns the user, naming the animation and what it will play once reloaded
- [ ] The user can still save, or add a frame first

## Notes
Raised by the review of `character#086` (2026-12-11). Needs the `character` release carrying item 086.
