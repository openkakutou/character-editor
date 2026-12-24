---
status: done
---
# Save modified files without losing comments and ordering

## Description
Export is byte-exact only for untouched files. Adopt character's format-preserving edits once available so edited files keep their comments and layout.

## Acceptance Criteria
- [x] Edited files retain untouched comments and ordering (character v0.36.0 and later write the edited lines only: one edit of a name, a frame, a state, a command or a .zss block changes one line of its own file on five real characters)
- [x] Regression test with a real commented character (`src/save/real-characters.test.ts`: Kung Fu Man, Takuma XIII, Goku, Akiha, Baldhead in Shift-JIS; `src/save/real-scripts.test.ts`: three .zss characters)
- [x] No behavioural change for unmodified files (every file is the original byte for byte, also after undoing everything)

## Notes
Done with character#061. What it does not cover is tracked elsewhere: the sprite sheet cannot be written yet (item 032), and an empty animation not at the end of its file is written as the frames it will play (decision 023).
