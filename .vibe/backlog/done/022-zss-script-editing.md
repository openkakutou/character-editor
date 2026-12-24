---
status: done
---
# View and edit .zss state scripts

## Description
The editor handles .cns controllers but not Ikemen GO .zss scripts, which character can now parse. Add a viewer/editor for Statedef/Function blocks with raw body editing, syntax-aware highlighting and parse-error feedback.

## Acceptance Criteria
- [x] Open a character that uses .zss and browse its blocks (States list, search by number and text, header and file shown; decision 024)
- [x] Edit a block body, validate syntax, save byte-exact where unchanged (the library reads headers only, so "validate" means a stray block line is named by its line; unchanged scripts are byte for byte, an edit changes its block's lines; Akiha, Ikemen GO's Kung Fu Man and the game repository's kfm_zss)
- [x] Undo/redo integration (one coalesced entry per pause, Ctrl+Z and Ctrl+Y in the field act on the app's history)

## Notes
character#060 landed (character v0.36.1 reads and writes .zss). An edited kfm.zss was played in Ikemen GO's nightly (ikemen-record): same trace as the original until the first walk, then the edited speed. Not done: a check of the statements of a body (Ikemen GO compiles them at load, the library does not), adding, removing or renaming a block.

## Result (2026-12-24)
v0.23.0: the blocks of a character's .zss scripts are in the States list, searched, edited in a code field and saved by the library. An edited kfm.zss was played in the real Ikemen GO: same trace until the first walk, then the edited speed. The library checks the block headers only, not the statements. The .cns states as text became item 034.
