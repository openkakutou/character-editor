---
status: todo
---
# Content still lost or rewritten on save

## Description
Found on real characters while doing item 021:
- **Loss:** corrected in v0.20.1 (character v0.36.0): an edited command no longer damages the Shift-JIS names of the others.
- **Refused:** an imported, replaced or deleted sprite cannot be saved, the sff library has no writing path; the editor lets the user do the work and refuses at the end.
- **Noise:** one edited frame rewrites its whole animation, and Clsn2Default becomes one list per frame (see item 024).
- A character whose .air or .cns is missing does not open at all. Done in v0.22.0 (decision 023); a missing .sff still refuses.
🔒 MUST: MUGEN 1.0/1.1 and Ikemen GO, verified against Ikemen GO (roadmap decision 038).

## Acceptance Criteria
- [x] Editing one command of Takuma XIII changes that command's bytes only
- [ ] Sprite edits are saved, or the screen says before the work that they cannot be
