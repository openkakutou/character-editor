---
date: 2026-12-24
status: accepted
---
# `.zss` blocks sit in the States list and their text is edited in a textarea over a coloured layer

**Context:** Backlog items 022 and 024. A character that keeps its states in `.zss` files (Ikemen GO's Lua-like scripts) showed "No states yet" in the editor. In the collection read in place (`~/workspace/ikemen-quick-versus/chars`, 57 folders) one character has `.zss` files, Akiha (7 files); the Ikemen GO engine folder beside it holds Kung Fu Man (4 files) and the `game` repository a reference copy of it. The collection described to this run as having about 101 such characters is not the one on this machine: not verified beyond these.

What the pinned `character` module (v0.36.1) gives: `load(…, stateFiles)` takes the `.zss` bytes under the `.def` entry that names them (`st`, `stN`, `stcommon` as written, or `<entry>.zss` for Ikemen GO's fallback) and returns `scripts`, one entry per file with its blocks (`Statedef` or `Function`, number or `numberRaw`, header parameters, function parameters and returns, and the body as raw text). `saveZss(original, script)` writes the file byte for byte when no block changed and rewrites only the blocks that did. The library parses structure only: a block header, never the statements of a body. The only thing it can refuse in a body is a line starting with `[` that is no header (an unterminated header: "line 8: unterminated block header"). Pinned in `src/wasm/zss-bridge.test.ts` and `src/scripts/script-check.test.ts`.

**Decision:**
- The blocks of every script the `.def` declares are rows of the States list, after the `.cns` states, told apart by a `zss` tag and the file name on a second line. The scripts are found as Ikemen GO finds them (`readScriptFiles`): an entry ending in `.zss` is that file, any other entry is a `.cns` unless the folder has none by that name, when `<entry>.zss` is tried. The entries come from the library's own `.def` parser (a load of the `.def` with a blank sprite sheet, only when the folder holds a `.zss`). The engine's own common states are not in the folder and are not listed.
- A search field above the list filters by number and by text (the header, the file and the body of a block, a state's number and summary).
- A block opens beside the list: its header (fields as a list, or name, parameters and returns), its file, and a code field. The field is a textarea over a coloured copy of its text, with line numbers; no editor library (CodeMirror and Monaco are several hundred kilobytes to megabytes for a field that needs five colours and Tab). Colours come from the kit's tokens (checked at 4.98:1 or more on the field's surface in both themes). Tab types a tab; Escape then Tab leaves the field. Ctrl+Z and Ctrl+Y in the field act on the app's history, so the field's own undo stack does not diverge from it.
- The text is kept on the model after a pause of 400 ms or when the field is left, as one coalesced history entry; the library then reads it: the line it names is marked and said under the field.
- Save writes each script with `saveZss`, then reads the written text again through the library. A script whose text does not read is left out with the library's message and a warning in the Output list, the other files are written. An unchanged script is given back as it was, without the second reading.
- The `.cns` states are not shown as text: the library gives no text span for a state, and rebuilding one from the model would not be what the file holds.

**Reason:** Many authors of `.zss` characters think in text, and a byte-exact round trip means an edit costs the lines of one block. The library is the only judge of what a block is.

**Not done:** a check of the statements of a body (there is none to ask: Ikemen GO compiles them at load); a read-only text view of `.cns` states; adding, removing or renaming a block; `.zss` files that no state entry names (they are given back unchanged when the folder holds exactly one).
