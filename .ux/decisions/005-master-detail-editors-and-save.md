---
id: 005
date: 2026-12-23
status: accepted
flow: 003
---

# Master-detail editors, one fixed axis, "Save"

**Context:** The product owner calls the editors ugly and unusable. Opening Kung Fu Man (Ikemen GO's `kfm`) shows three things. Animations and States are one long accordion of up to hundreds of rows, with the frames' fields far from the picture; the playback preview refits each frame on its own, so the character jumps. And the job itself fails: the toolbar says "Export", saves the definition as `character.def`, and editing one command deletes others (see the CHANGELOG).
**Options considered:** (A) keep the accordions and only restyle them; (B) a list on one side and the open item beside it, one open at a time, the stage and the fields side by side for an animation (chosen); (C) a modal editor per animation. For the preview: (1) fit each frame (as before); (2) one box for the whole animation on a fixed origin, as `character-viewer-web` v0.20.0 does (chosen). For the name of the main action: (i) keep "Export"; (ii) "Save" (chosen), though the app downloads files rather than writing to a disk.
**Decision:** B, 2 and ii.
**Reason:** A leaves the cause (stage and fields far apart, hundreds of rows) in place. C hides the list and the keyboard walk gets longer. 1 makes the axis move between frames, which is what an animator checks first; 2 is what the sibling viewer settled on after comparing with the game. "Save" is the word the owner asked for and what a user looks for; the section note and the start screen say that saving downloads the changed files.
**Consequences:** One open item at a time (the old accordion allowed several). Tests that look for a toggle use `[data-animation]` / `[data-statedef]` on the toggle and on the body. Sections other than Animations and States keep their layout. Sprite edits still cannot be saved (the `.sff` write path does not exist): Save is blocked with the reason, stated on the Sprites screen.
