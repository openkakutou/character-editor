# Module: sprites
**Role:** The sprite browser (backlog item 004): browse every sprite group/image with a zoom/pan preview, import a new image as a sprite, replace an existing one's pixels, or delete one — against an in-memory edit overlay, not yet persisted to a real `.sff` file (see `.vibe/decisions/004-sprite-edits-in-memory-overlay-not-persisted.md`). Reads its own strings through `i18n.t()` and subscribes to `onLocaleChange` internally (item 012): which groups are expanded and which sprite is currently previewed are lifted into shared state (`expandedGroups`/`currentPreview`, no longer a per-group closure boolean) specifically so a locale-triggered rebuild of the list can restore both, reusing the same rebuild-then-reselect path a sprite edit's own `rerenderList` already used.
**Files:** `src/sprites/sprite-edits.ts`, `src/sprites/image-decode.ts`, `src/sprites/sprite-browser.ts`
**Exports:**
- `SpriteEdit`, `AddOrReplaceSpriteEdit`, `DeleteSpriteEdit` (sprite-edits.ts) — the pending-edit union type
- `applySpriteEdit(edits, edit): SpriteEdit[]`, `mergeSpriteGroups(baseGroups, edits): SpriteGroup[]`, `spriteEditFor(edits, ref)`, `nextAvailableImageIndex(group)`, `nextAvailableGroupIndex(groups)`, `countReferencingFrames(animations, group, image): number` — DOM-free pure logic (sprite-edits.ts)
- `DecodedImage`, `ImageDecodeResult`, `ImageDecodeOptions`, `decodeImageFile(file, options?): Promise<ImageDecodeResult>` (image-decode.ts)
- `SpriteBrowserOptions`, `renderSpriteBrowser(root, character, sffBytes, spriteEdits, options?): void`, `defaultDrawPixels(canvas, pixels, width, height): void` (sprite-browser.ts)
**Depends on:** `modules/wasm.md` (`resolveSpritePixels`, `CharacterData`), `modules/i18n.md`, `@openkakutou/web-ui-kit` (`<wuik-viewport>`, `<wuik-button>`, `<wuik-panel>`)

Previews carry a request token and show a placeholder with Retry on failure; import and replace failures appear under their control as inline errors that count on the Sprites badge and leave the registry when dismissed or when the screen is rebuilt.

- `MoveSpriteEdit` (axis) merges into a pending add/replace; the sprite panel has `axisX`/`axisY` number fields. All sprite edits are saved (the old "cannot be saved yet" note is `sprites.saveNote`).
