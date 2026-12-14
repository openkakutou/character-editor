# Data models

## CharacterData
The full character graph returned by the `character` WASM module's `OpenKakutouCharacter.load`, including `.def` `[Info]`/`[Files]` metadata.

| Field | Type | Notes |
|---|---|---|
| name | string | |
| author | string | Empty when the source `.def` doesn't set it |
| spriteFile | string | Referenced `.sff` path, metadata only |
| animationFile | string | Referenced `.air` path, metadata only |
| soundFile | string | Referenced `.snd` path, metadata only |
| commandFile | string | Referenced `.cmd` path, metadata only |
| constantsFile | string | Referenced `.cns` path, metadata only |
| stateFiles | string[] | Additional `.st` files |
| palettes | string[] | `.act` palette files |
| animations | Animation[] | |
| sprites | SpriteGroup[] | |
| stateDefs | StateDef[] | |

Defined in: `src/wasm/types.ts`

## CharacterDocument
The in-memory representation of the currently loaded character: the parsed data, every supplied file's raw bytes, pending sprite edits, and the command editor's latest committed `.cmd` model.

| Field | Type | Notes |
|---|---|---|
| character | CharacterData | |
| files | LoadedFileBytes | Raw bytes per file kind, required kinds always present |
| spriteEdits | SpriteEdit[] | Pending sprite add/replace/delete edits (item 004); always reset to `[]` on a fresh load |
| commandFile | CommandFile | The command editor's latest commit (item 008); write-only from that editor's own perspective, always reset to `emptyCommandFile()` on a fresh load |

Defined in: `src/document/character-document.ts`

## SpriteEdit
A pending sprite browser edit against the WASM-parsed sprite list — never written back into `CharacterData` itself. `AddOrReplaceSpriteEdit` carries the already-decoded image to preview; `DeleteSpriteEdit` carries nothing beyond the sprite reference.

| Field | Type | Notes |
|---|---|---|
| kind | "add" \| "replace" \| "delete" | Discriminant |
| group, image | number | The `.sff` sprite reference this edit targets |
| pixels | Uint8Array | `add`/`replace` only — flat RGBA, straight alpha |
| width, height | number | `add`/`replace` only |

Defined in: `src/sprites/sprite-edits.ts`

## GatheredFile
A file found while gathering a folder selection: the `File` itself plus its `relativePath` within the chosen folder. The common currency `folder-entries.ts`'s picker/drag-and-drop gathering and `character-file-input.ts`'s resolution logic both work in.

Defined in: `src/input/folder-entries.ts`

## DefFileReferences
The 4 filenames a `.def`'s own `[Files]` section can reference, as read by a narrow local parse (not a full `.def` grammar): `spriteFile`/`animationFile`/`constantsFile`/`commandFile`. Any key the `.def` doesn't set is an empty string.

Defined in: `src/input/def-files-section.ts`

## LoadedFileBytes
The byte-buffer equivalent of a resolved folder-based load: one `Uint8Array` per kind actually resolved (`def`/`air`/`sff`/`cns` always present, `cmd`/`zss` only when found).

Defined in: `src/input/character-file-input.ts`

## CharacterResult / CharacterInputResult / CharacterFolderLoadResult
Discriminated-union results instead of thrown exceptions. `CharacterResult` is the WASM bridge's own `{ok: true, character} | {ok: false, error}`. `CharacterInputResult` wraps it one layer up: `{status: "success", character, files, zssAmbiguousCount?} | {status: "read-error", error} | {status: "bridge-error", message}`. `CharacterFolderLoadResult` is `CharacterInputResult` plus the folder/candidate/reference-resolution stages that can end a load earlier: `no-files`, `no-candidate`, `needs-selection` (with the candidate `.def`s), `reference-not-found`, `reference-ambiguous` (both naming which kind and referenced filename).

Defined in: `src/wasm/types.ts`, `src/input/character-file-input.ts`

## Color
An RGB triplet (`{r, g, b}`, 0-255 each) — a palette editor color, no alpha channel: `.act` files carry none.

Defined in: `src/palettes/palette.ts`

## StateDef / Controller
A `.cns` `[Statedef N]` block plus its ordered Controllers. `Controller`'s `type`/`triggers`/`parameters` are unevaluated data (`character/cns`'s own model) this app only edits, never interprets — none of them can ever fail to parse; a blank `type` is the one shape `state-editor.ts` flags as unsupported (see `.vibe/decisions/006`).

| Type | Field | Type | Notes |
|---|---|---|---|
| StateDef | number | number | The `[Statedef N]` identifier |
| StateDef | type / moveType / physics | StateType / MoveType / PhysicsType | Header classification fields; read-only in this app's editor |
| StateDef | anim, ctrl, powerAdd, juggle, faceP2, hitDefPersist, moveHitPersist, hitCountPersist, sprPriority | various | Other header fields; read-only in this app's editor |
| StateDef | controllers | Controller[] | In file order |
| Controller | type | string | The controller's declared type (e.g. `"ChangeState"`); blank means unsupported (see above) |
| Controller | triggers | string[] | Unevaluated trigger-condition strings, in file order |
| Controller | parameters | Record\<string, string\> | Unevaluated key/value pairs |

Defined in: `src/wasm/types.ts`

## ParseActResult
A discriminated-union result instead of a thrown exception for `.act` file parsing: `{ok: true, palette: Uint8Array} | {ok: false, error: string}`. `palette` is 768 bytes in semantic MUGEN index order (never raw file order) — see `.vibe/decisions/005-palette-model-semantic-index-order-shared-reversal.md`.

Defined in: `src/palettes/palette.ts`

## Animation / Frame / ClsnBox
A `.air` `[Begin Action N]` block (`Animation`), its ordered Frames, and each Frame's Clsn1/Clsn2 collision boxes — edited by `animations` (backlog item 006). Every field round-trips as-is; this app never resolves a Frame's sprite reference against real pixels except for its own live preview.

| Type | Field | Type | Notes |
|---|---|---|---|
| Animation | number | number | The `[Begin Action N]` identifier |
| Animation | frames | Frame[] | In file order |
| Animation | loopStart | number | Index playback loops back to once past the last frame |
| Frame | group, image | number | The Sprite this frame displays |
| Frame | x, y | number | Display offset |
| Frame | time | number | Duration in ticks; non-positive means "hold indefinitely" (MUGEN convention) — see `animation-playback.ts`'s `advanceFrame` |
| Frame | flip | Flip (`""` \| `"H"` \| `"V"` \| `"HV"`) | Mirroring axis |
| Frame | blend | BlendMode (string) | Blend mode token, e.g. `"A"` for additive |
| Frame | clsn1, clsn2 | ClsnBox[] | Hit boxes / hurt boxes, editable in `animations`' Clsn editor |
| ClsnBox | left, top, right, bottom | number | Axis-aligned box in the sprite's own pixel coordinates, always integers once committed by `animations` (see `.vibe/decisions/007`); the two corners are kept in file order, which may be bottom-first or right-first (item 029) |

Defined in: `src/wasm/types.ts`

## CharacterInfoFields
Exactly the 9 `CharacterData` fields (`name`/`author`/`spriteFile`/`animationFile`/`soundFile`/`commandFile`/`constantsFile`/`stateFiles`/`palettes`) the WASM `saveDef` call expects — a `Pick<CharacterData, ...>`, everything except `animations`/`sprites`/`stateDefs`, which `saveAir`/`saveCns` serialize instead.

Defined in: `src/wasm/types.ts`

## ExportedFile / ExportResult / ExportBlockedReason
Save/Export's (item 009) own result shapes. `ExportedFile` is one file ready to download (`kind`, `fileName`, `bytes`, `unchanged` — byte-for-byte identical to the original, or always `true` for `.zss`, which is never reserialized). `ExportResult` is a discriminated union: `{ok: true, files: ExportedFile[]} | {ok: false, reason: ExportBlockedReason}`. `ExportBlockedReason` is itself a union: `{kind: "pending-sprite-edits", edits}` (one or more sprite edits can't yet be written back to `.sff`) or `{kind: "serialize-error", fileKind, fileName, message}` (a `saveX` WASM call itself rejected the edited data). See `.vibe/decisions/009-export-scope-input-files-only-block-on-unwritable-sprite-edits.md`.

Defined in: `src/save/character-export.ts`

## CommandFile / Command / CommandDefaults
A `.cmd` file's model, parsed separately from `CharacterData` via `wasm.loadCmd` since `.cmd` isn't wired into the `load` JSON contract (item 008). A command's link to a target state is not a dedicated field — it flows through a `ChangeState` Controller inside `states`, triggered by `command = "<name>"` (see `.vibe/decisions/008-command-editor-state-link-and-validation-scope.md`).

| Type | Field | Type | Notes |
|---|---|---|---|
| CommandFile | remap | Record\<string, string\> | Physical button -> remapped button; empty when the file defines none |
| CommandFile | defaults | CommandDefaults | File-level recognition-window fallback |
| CommandFile | commands | Command[] | In file order |
| CommandFile | states | StateDef[] | The `[Statedef -1]` block, same model as `CharacterData.stateDefs` |
| CommandDefaults | time, bufferTime | number | Fallback recognition window a Command uses when its own is unset (0) |
| Command | name | string | Referenced by its linked ChangeState controller's trigger; required and unique in this app's editor |
| Command | input | string | Raw, unevaluated MUGEN input-sequence expression (e.g. `"~D, DF, F, a"`), stored verbatim |
| Command | time, bufferTime | number | This command's own recognition-window override; 0 means "not set" |

Defined in: `src/wasm/types.ts`

## Problem
| Field | Type | Notes |
|---|---|---|
| code | ProblemCode | one of `PROBLEM_CODES`; every code needs English and French texts (tested) |
| params | Record<string,string> | interpolated into title, cause and action; `cause` overrides the default cause, `retry: "1"` offers Retry |
| detail | string? | raw technical text, shown only behind "Show details" |
Defined in: `src/problems/problem.ts`

## UnreadableFile
| Field | Type | Notes |
|---|---|---|
| kind | FileKind \| "snd" | sff, snd, cmd or zss reach the list |
| fileName | string | |
| detail | string | the browser's raw error |
Defined in: `src/input/character-file-input.ts`; held in `CharacterDocument.unreadable`.
