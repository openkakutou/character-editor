---
status: done
---
# Content still lost or rewritten on save

## Description
Found on real characters while doing item 021:
- **Loss:** corrected in v0.20.1 (character v0.36.0): an edited command no longer damages the Shift-JIS names of the others.
- **Refused:** an imported, replaced or deleted sprite could not be saved. Done: sprites and a moved axis are saved through `saveSff` (character v0.37.0, decision 026).
- **Noise:** one edited frame rewrote its whole animation, and Clsn2Default became one list per frame. Not so any more: `src/save/real-air.test.ts` edits one frame's time and one box on three real `.air` files and finds that frame's lines only (the box edit gives that frame a list of its own, the other frames keep reading the default).
- A character whose .air or .cns is missing does not open at all. Done in v0.22.0 (decision 023); a missing .sff opens with a blank sheet and is written when sprites were imported (item 032).
🔒 MUST: MUGEN 1.0/1.1 and Ikemen GO, verified against Ikemen GO (roadmap decision 038).

## Acceptance Criteria
- [x] Editing one command of Takuma XIII changes that command's bytes only
- [x] Sprite edits are saved, or the screen says before the work that they cannot be
- [x] An edit is seen in under 200 ms whatever the size of the sheet (the animation and state lists draw an item when opened; the Animations section is drawn again when shown, not at each sprite edit; one change of the validation per edit). Measured in Chromium on Kung Fu Man, Hiryu and a 2,033-sprite sheet (docs/testing.md).
