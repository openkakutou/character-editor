---
date: 2026-12-24
status: accepted
---
# An empty animation is warned about and written as what it will play; a missing .air or .cns opens as an empty part

**Context:** Backlog items 030 and 032. Ikemen GO gives an animation with no frame that is not the last one in the file the frames of the next one (`src/anim.go:1341-1354` @ 54d4148a, `compileAction`: it recurses on the next action until a non-empty one, and only an empty last action stays empty). The `character` library does the same on read and refuses to write such an animation: with the module pinned in `.github/workflows/deploy-pages.yml` (v0.36.0 when checked, then v0.36.1 with the same results), reading `[Begin Action 1]` (empty), `[Begin Action 2]` (two frames), `[Begin Action 3]` (empty) gives animations 1 and 2 the two frames and leaves 3 empty, and `saveAir` asked to keep animation 1 empty fails with "the saved animation file does not read back as asked: [0].frames has 2 elements, 0 asked". Before this decision the editor reported every empty animation as an error that blocked Save, without saying what it would play.

For a missing file, Ikemen GO (`src/char.go` 4377, 4673) skips a `cns` or `anim` key that is empty and opens the character, and fails to load one that names a file it cannot find. The library's `load` takes empty bytes for a part (the empty-bytes test of `src/wasm/bridge.test.ts`), not null.

**Decision:**
- An animation with no frame and a later animation with frames is a warning, not an error, on the Animations badge and in the Output list: "Animation 7 has no frame. A file cannot keep it empty: once saved and reloaded it plays animation 9." It is also said on the animation itself as soon as it is empty. The later animation is the first one after it, in the order of the list, that has frames. An empty animation with nothing after it that has frames stays an error as before (it reads back empty, and the engine plays nothing).
- Save asks first, naming each animation and what it will play, with "Go back" focused and "Save anyway". Saving anyway writes the frames and loop start the animation will play in its place (`fillEmptyAnimations`), which the library accepts and reads back as asked, so the file says what the game would have done and no reload changes it.
- A character whose `.def` names no `.air` or `.cns`, or names one that is not in the folder, opens with that part empty (empty bytes), and the file is listed as missing (`UnreadableFile.missing`) in the banner and the Output list, with "Add the file" as the action. The file picker accepts the file the user adds; the character is read again with it. Export leaves a missing `.air` or `.cns` out instead of writing one from the empty part, and the existing confirmation names it. A file that exists but cannot be read still refuses to open (no safe stand-in for logic that is damaged).

**Reason:** The user loses nothing silently: the warning comes when the animation becomes empty and again at Save, and the file written is the one the game will play. Opening what can be opened follows Ikemen GO for the absent key and is more useful than Ikemen GO's refusal for a named file the user can add.

**Rejected alternatives:** *Drop the empty animation from the saved file*: the game would then play nothing for it, which is neither what the user saw nor what the engine does with the empty one. *Let Save fail with the library's message*: the user cannot save and the message names an index, not an animation. *Refuse to leave an empty animation in the editor*: it is the normal state between adding an animation and adding its first frame.

**Not decided here:** a missing `.sff` still refuses to open (sprite saving is being written in the library); it would use the same mechanism with the blank sheet the editor already keeps for an unreadable one.
