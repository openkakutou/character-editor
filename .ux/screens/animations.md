---
slug: animations
title: Animations
flow: 003
status: implemented
source: src/animations/animation-editor.ts, src/animations/animation-box.ts, src/animations/stage-draw.ts, src/ui/viewport-fit.ts
---

# Animations

## Purpose

Change an animation of a character: the frames, how long each lasts, and the hit and hurt boxes, while seeing the result.

## Layout

A list of animations on one side (`animation-editor__index`, one row per animation, scrolls on its own). The open animation beside it: the stage on the left (the playback and, when opened for a frame, the box editor), its fields on the right (loop start, one row per frame, Add frame, Remove animation). Under 1024 px everything stacks: list, stage, fields. Until an animation is open the space beside the list says "Choose an animation in the list to edit its frames and boxes."

## States

| State | What the user sees |
|---|---|
| No animation | "No animations yet." and Add animation |
| No sprites | Message and a Go to Sprites button |
| Opening | The first frame is drawn at once on the stage |
| A frame cannot be decoded | A placeholder with Retry; the last good frame stays, dimmed and called outdated |
| 3D character | The model's pose for a 3D frame; clip and tick fields |

## Interactions

| Element | Action | Result |
|---|---|---|
| Animation row | Click / Enter | Opens it (the previous one closes and its playback stops) |
| Play / Pause / Next frame | Click | Every frame is drawn in one box on a fixed origin: the axis stays where it is |
| Remove animation | Click | Asks to confirm, with the frame count |
| Frame fields | Edit | Saved on blur; a change is one undo step |
