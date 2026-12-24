---
status: done
---
# Leftovers of the editor's screens

## Description
Left by item 031: native selects in the 3D view controls, clip and frame type (`wuik-select` exists); the cells of a frame and of a box are native number inputs, the kit's text input giving no accessible name without a visible label; a frame with a 3D pose may wrap; at 1024 px the frames drop below the stage; Commands opens on an empty right side until one is chosen; the keyboard walk covered the lists, not a whole edit and save.

## Acceptance Criteria
- [ ] The kit has a number input with a name and no visible label, and the cells use it
- [ ] At 1024 px the frames stay beside the stage
- [ ] A whole edit, undo and save is done with the keyboard alone

## Result (2026-12-24)
v0.22.0: the kit's compact number inputs, selects and icon buttons; at 1024 px the frames stay beside the stage; Commands opens on its first command; a whole edit, undo, redo and save with the keyboard alone, tested in a browser. Left: at 1440 px the stage is as wide as the frames (430 px), not wider; the header 'Duration (ticks)' takes two lines; a frame with a 3D pose was not looked at.
