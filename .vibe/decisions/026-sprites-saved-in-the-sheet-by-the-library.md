# 026 - Sprites saved in the sprite sheet by the library

Date: 2026-12-24. Item 032.

## Decision

- Edited sprites (import, replace, delete, axis move) are written by `saveSff` of the character library v0.37.0 (`src/save/sff-edits.ts` builds its edits). The sheet is written only when a sprite edit is pending and the `.sff` was read (a damaged one is never overwritten; a missing one is written from the blank stand-in when the `.def` names it).
- An axis move is a `replace` carrying the sprite's own picture and the new axis (the library has no move verb). A move merged with a pending add/replace is one edit.
- A refusal of the library is worded by `explainSffRefusal` (`src/save/sff-errors.ts`) and shown before downloading, as problem `export.spriteSheet`.
- The sheet is written by a worker from `WORKER_FROM_BYTES = 16 MiB`. Measured in Chromium on the page (machine load 30-47, so durations are high): 96 MB freezes it 1.0-1.3 s, 236 MB 1.2-1.4 s (about 10 ms a megabyte); with the worker the freeze is 0.3-0.5 s (copy of the sheet sent) and the page then runs. 200 ms is reached near 16 MB.
- The confirmation dialog's preview and the save share the same files (`run({ useLastPreview: true })`), so the original sheet is written once, not twice.

## Not decided here

A 100 MB sheet makes a sprite edit re-render slowly in the sprite browser (seen: 7.5 s on a small character, 208 s for the 2033-sprite one on a loaded machine); not changed in this item.

## Speed of an edit (added with the large-sheet measure)

An edit and an Undo drew every animation and every state of the character (all frames and controllers, hidden): 22 s and 39 s on Kung Fu Man, 166 s and 206 s on Hiryu (machine load about 50 on 8 cores). Now an animation or a state draws its body when opened; Undo and a sprite edit draw only the section on screen (the others when shown: `onShow` of the shell, `drawWhenShown` in `main.ts`); the validation tells its listeners once per change (`ValidationStore.batch`). Same measure after: 0.23 s and 0.17 s (KFM), 0.48 s and 0.35 s (Hiryu), 0.78 s and 0.63 s (2,033-sprite sheet), at the same load; 76-130 nodes added per edit whatever the sheet.
