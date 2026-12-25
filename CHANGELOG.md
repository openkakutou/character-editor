# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.28.0] - 2026-12-25

### Added

- Fighter: every kind of attack in one step, chosen in words (`.vibe/decisions/029`), each played in Ikemen GO against Kung Fu Man.
  - A crouching attack ends crouching; an attack in the air ends on landing; how each is blocked (standing, crouching, both) is a choice, set by custom.
  - A throw: near an opponent on the ground, who is held, loses life, falls and gets up with its own animations; it cannot be blocked.
  - A projectile: the fighter's pictures and what flies, with its own animation, box and end, one on screen at a time.
  - The button proposed is a free one; keys that already play an attack from the same place are refused, naming it.
- An attack goes on with another when it hits, or when it hits or is blocked, chosen from a list beside the attacks.
- A WAV file for the swing of an attack and one for its hit, listened to there; a character with no sound file gets one.
- Pictures with a plain background: it is cut out of all of them in one click, seen before, with a tolerance and the closed gaps if asked. Pictures that look left are turned at once, with their boxes.

### Changed

- Opening Fighter on a large character is about twice as fast (Dizzy, a sheet of 29 MB: 1.06 s to 0.58 s on a machine that is not busy), and the section is on the screen before its pictures are read (0.19 s).
- The attacks of a character are a list with the chosen one beside it.
- File names such as `crouch_kick`, `jump_punch`, `throw`, `cast` and `fireball` say what their picture is.
- The Sounds section counts the hits that play a sound (`hitsound`, `guardsound`) before it is deleted.

## [0.27.0] - 2026-12-25

### Added

- Fighter, a new section where a new character opens: a fighter made from its pictures by someone who does not know the format's numbers. The same small character that took 356 gestures takes 21 (`.vibe/decisions/028`), and plays in Ikemen GO: walks, jumps, crouches, punches and hits, is hit, falls, gets up, with its portrait in the life bar and the select screen.
  - Pictures: several files at once, in their order; what each is for is said in words (Standing, Walking, Jumping, Crouching, Punch, Hit, Falling, Lying…), from a list, by dropping it on a place, or read from its file name. The app numbers them and makes the 57 animations the game's common states ask for; a place with no picture shows the nearest one and says so ("Made from Standing 1: give it its own picture."). The numbers stay shown, can be changed, and lead to the animations. An animation changed by hand is left as it is.
  - Attacks: a name, a button or a motion, a strength; the animation, its state with the hit and the return to standing, the command and the line that leads to it are made in one step and one undo, and the state opens from there.
  - Boxes: a hurt box proposed from each picture's own opaque pixels, accepted for all in one click; a hit box where the picture of the blow reaches out compared to standing; both moved and resized by drag, arrows or numbers, wherever their picture is shown.
  - Portraits: 9000,0 (25 × 25) and 9000,1 (120 × 140), cut out of a picture of the fighter or of a file, under a frame to drag.
- An attack state its file says nothing about is called by the command that leads to it in the state list ("State 200 — punch").

### Changed

- A new character runs with two taps forward and hops back with two taps back: its `.cmd` had the two commands, nothing led from them to the states.
- The sections are nine: Fighter is the second, so Alt+3 to Alt+9 now open Sprites to Save (they were Alt+2 to Alt+8).
- Pins: web-ui-kit 0.29.5; character v0.43.0.

### Fixed

- A box dragged in the Animations section follows the pointer when the stage is zoomed: it moved as many of the picture's pixels as the pointer moved on the screen.
- The `.def` of a new character no longer names a sound file that is not written.
- After an Undo, the Sprites section still shows the pictures imported in the session.

## [0.26.0] - 2026-12-25

### Added

- States: a state's number, type, move type, physics, the animation it starts and whether the player keeps control are fields of its panel (a new state could only be 1, 2, 3... and nothing else about its header could be set).
- Animations: the number of an animation is a field (a new one could only be the next number: there was no way to make animation 20, the walk, or 5000, a hit).
- The state list names a state by its number and, after it, the comment above it in its file, else the name of the common state ("Stand", "Walk", "Lose by Time Over"), in English and French; what it is (crouching, in the air, attacking...) only when that says something.

### Changed

- A new character walks, jumps, crouches, punches, is hit, falls and gets up in the game once its animations and its punch are made (played against Kung Fu Man in Ikemen GO, decision 027): its `.def` names the common states (`stcommon`) and lists its `.cns` as `st`, its `.cmd` starts with the commands the common states ask for (hold forward, back, up, down, the six buttons, double taps) and an empty state -1 with comments, and it has no `[Statedef 0]` of its own.
- The palette preview of a sprite imported in the session says that it shows once the character is saved and opened again.
- A new character starts on the library's empty sprite sheet (no picture of anyone's ships with the app), with its `.def` named after it (`bolt.def`), its sheet written on the first save even with no sprite imported, and the constants a fighter needs to move (walk and jump speeds, gravity, size) in its `.cns`.
- The pictures imported one after the other go to the same group, and a picture stands on its bottom middle (it was drawn from its top left corner, below the floor).
- A command's "Leads to" line can be added to a state added a moment ago in the States section, and a new line acts only while the player has control (`command = "x" && ctrl`): without it the move fired in a hit, in the middle of another move.
- The errors are listed before the warnings in the Save section.
- Pins: character v0.42.0, web-ui-kit 0.29.4 (`emptySff`, `stateSpans`).

## [0.25.0] - 2026-12-24

### Added

- A `.cns` state shows its text as its file will have it, read only, in its panel; an edit made in the forms is seen in it (character v0.38.0 `stateSpans`).
- Sprites: imported, replaced, deleted sprites and a moved axis (two number fields in the sprite's panel) are now saved in the sprite sheet, through the character library v0.37.0. Only the sheet is rewritten and only when a sprite changed; the other sprites stay pixel for pixel as they were.
- Saving a big sprite sheet shows its size and a progress bar, and a sheet of 16 MB or more is written by a worker, so the page stays alive meanwhile.
- A sheet the library refuses is said before anything is saved, with the sprite and the reason in plain words (a new colour the palette cannot hold says what to do).
- A character whose `.sff` is missing from the folder opens with a blank sheet, says so, and saves the sheet with the sprites imported meanwhile.

### Changed

- A sprite edit and an Undo are seen at once on a large character (a sheet of 2,033 sprites took 208 s to show an edit): the animation and state lists draw an animation or a state when it is opened, the Animations section is drawn again when it is shown, and the problems are counted once per change.
- The French toolbar is one row at 1440 px ("Non enregistré").
- The script field is the kit's `wuik-code-field` (web-ui-kit 0.29.1); the app's own copy is gone.
- Commands: "Target state" is gone, "Leads to" is the only place for the states a command leads to, and a state can be added there to a command that has none.
- The dialog of a script left out highlights "Go back", and counts the line as the code field counts it (from the block's first line), naming the block.
- The library is pinned at v0.39.0 (a new state keeps its `ctrl = 0` line through `written`) (workflow, README, docs).

## [0.24.0] - 2026-12-24

### Added

- Commands: the input is drawn under its field as arrows and buttons, and the message of Ikemen GO is said when it would not read it (it blocks the command once the input was edited). A command lists every state it leads to with its conditions, and the game checks them in the order of state -1: a line can be checked earlier or later, changed or removed. A saved edit changes its own lines (timing or input: one line; a swap: the two controllers).
- Saving with a `.zss` script that cannot be written asks first, naming the file, the line and why; going back is the default.
- Sprites and animation previews are drawn with palette 1 of the `.def`, as the game draws a character first, not with the sprites' own palette (Hiryu, Sakura (CVS), Yoko).

### Changed

- web-ui-kit 0.28.0: `focus()` on the host instead of reaching into its shadow root, and `<wuik-empty-state>` for the screens with nothing to list.
- A section's explanation is behind the "?" next to its title, which stays on one line. From 1024 px the toolbar is one row (short labels for Open and the theme, no sentence beside Undo and Redo unless something is unsaved).
- The "Target state" field of a command sets the first state it leads to, not all of them.

## [0.23.0] - 2026-12-24

### Added

- States lists the blocks of the `.zss` state scripts a character declares (its `st`, `stN` and `stcommon` files), beside the `.cns` states, with a `zss` tag and the file name. A search above the list looks for a number or a text. A block opens with its header and its file, and its text in a code field: line numbers, colours for comments, strings, numbers, keywords and controllers, Tab that types a tab (Escape then Tab leaves), Ctrl+Z and Ctrl+Y on the app's history. The library reads the text after a pause and the line it names is marked.
- Save writes each `.zss` script with the library: byte for byte when no block changed, only the changed blocks otherwise. A script whose text does not read is left out with a warning, the other files are saved. Checked on Akiha and two Kung Fu Man scripts, and an edited script (one line of `kfm.zss`) played in Ikemen GO's nightly: same trace as the original until the first walk, then the edited speed.

## [0.22.0] - 2026-12-24

### Added

- An animation left with no frame before another one that has frames is flagged as soon as it is empty and in the Output list, naming the animation it will play once the file is read again; Save asks first and, if confirmed, writes those frames in its place (a file cannot keep it empty).
- A character whose `.air` or `.cns` is missing from the folder, or not named by the `.def`, opens with that part empty and says what is missing; adding the file with "Replace" reads the character again with it. Save leaves a missing file out.
- Keyboard test: a character made, a frame edited, undone, redone and saved with the keys only, and the two questions that ask before leaving (the safe button has the focus, Tab stays on the dialog).
- A test that saves five real characters of the collection (Kung Fu Man, Takuma XIII, a large one, one with `.zss` files, one in Shift-JIS): one edit of each kind changes one line of its own file, and undoing everything gives every file back byte for byte.

### Changed

- web-ui-kit 0.27.0: the kit's list navigation, theme switch, compact number input, select, icon buttons, heading levels of the groups and `autofocus` on the safe button of a question replace the app's own copies; its types replace `src/types/web-ui-kit.d.ts`.
- Commands opens on its first command instead of an empty right side.
- At 1024 px the frames of an animation stay beside the stage (the list of animations goes above them); at 1440 px the stage is as wide as the frames and taller.
- The cells of a frame and of a box, the clip, the frame type, the facing and the palette of the 3D preview are the kit's compact number input and select.

## [0.21.0] - 2026-12-23

### Added

- Commands are a list (name, input, target state) with the open command beside it, like States and Animations; the sentence about input sequences is said once.
- A frame of an animation is one line (number, group, image, duration, boxes, and icon buttons named by what they do). The frame the stage shows is marked in the list and captioned on the stage, and a click on a frame shows it; opening the boxes of a frame shows that frame.
- The lists (Animations, States, Commands, Sprites, Sounds) are one tab stop each: the arrow keys, Home and End move along them, and typing a number or the start of a name goes to the next row that has it.
- The Sprites screen says, before any work, that the sprite file cannot be written yet and that Save is refused while an imported, replaced or deleted sprite remains.
- The Palettes screen says what to do while no palette is open.

### Changed

- Sounds, Palettes and Identity are laid out like the other screens (Sounds: the groups beside the import form and the selected sound; Identity: the two field groups side by side).
- On a window as narrow as a phone the toolbar is two rows: the menu, the character, undo, redo and save, then open, help, language and theme.
- The shortcuts table in the help dialog is a real table: its header sits over its columns.
- The choice among several definition files, the group and number of an imported sprite or sound, the command numbers and the loop start use the kit's radio group and number input instead of native ones.

### Fixed

- Undo (and Redo) of a change in Commands now updates the Commands screen: before, the list kept showing the commands as they were before the undo, and the next edit built on that stale list.

## [0.20.1] - 2026-12-23

### Fixed

- Editing one command, one state or one definition field of a character whose files are written in Shift-JIS no longer damages the other names: every byte that was not edited is kept (character library v0.36.0, measured on every file of a collection of 470 characters).
- Adding or changing a box of one animation frame no longer rewrites the whole animation.
- A save that would not read back as asked is refused, and the message names the field.

## [0.20.0] - 2026-12-23

### Added

- The toolbar names the character that is open (cut with an ellipsis when long, in full as a tooltip) and always says whether there are unsaved changes: "No unsaved changes" or "Unsaved changes" with a mark besides the colour.
- The start screen says what the editor does in one sentence, lists what each of the eight sections is for, and says that nothing is uploaded and that saving downloads the changed files.
- The theme follows the system on the first visit and remembers the choice made with the toggle.
- The animation editor plays an animation on one fixed axis: every frame is drawn in the same box and at the same scale, so a frame no longer jumps from one image size to the next, and the first frame is shown as soon as an animation is opened.

### Changed

- Export is now called Save everywhere (toolbar button, section, messages), and "Open another character…" shows with an ellipsis as it opens a question when there are unsaved changes.
- Animations and States are a list on one side and the open one beside it: its stage and its frames together for an animation, its controllers for a state. One is open at a time.
- web-ui-kit is updated to 0.24.0.

### Fixed

- Saving a character saved its definition as `character.def`; it now keeps the name of the file that was opened (`kfm.def`), so it replaces the original in the folder.
- Editing one command in a real character (Kung Fu Man) deleted the commands that share a name with another (its super moves), the double taps (`FF`, `BB`) and every other line of its `ChangeState` controllers in `[Statedef -1]`. Two commands may now share a name, as MUGEN and Ikemen GO allow; a command that changes to a state defined in a common file is kept; editing a command's timing or input no longer rewrites its controller, and renaming a command keeps the other triggers of its controller.
- A `.cmd` file whose commands were not touched is saved byte for byte as it was read. Before, command names written in Shift-JIS were turned into replacement characters on every save, even when no command was edited.

## [0.19.1] - 2026-12-15

### Fixed

- Hit and hurt boxes written with their corners in any order, such as from the feet up, are now drawn over the area they cover, as Ikemen GO reads them, instead of collapsing to a thin line that could not be grabbed. They can be moved and resized like any other box, an edited box keeps the corner order its file used, and a box left untouched is saved exactly as it was written.

## [0.19.0] - 2026-12-08

### Added

- 3D characters open in the editor, and their actions can be previewed and edited. A 3D frame shows the character's model in the pose it names, in the hit and hurt box editor and in playback, next to the sprite frames of the same action. Its clip is picked from the model's animations, and its position in the clip is set in ticks; both are saved. A frame can be switched between a sprite and a 3D pose. The preview can turn the model to face left, a half turn rather than a mirror image, and can show each of the model's palettes. A missing or unreadable model is reported, and the rest of the character still opens.

## [0.18.0] - 2026-11-06

### Added

- Sounds can now be imported, replaced and deleted in the Sounds section. Import a WAV file as a new sound under a group and number of your choice, replace the audio of the selected sound, or delete it. Only plain 8-bit or 16-bit PCM WAV files are accepted, and anything else is refused with a clear message instead of being converted. Deleting a sound tells you how many controllers use it. Changes can be undone, and Export now writes the edited sound file along with the other files.
- Opening a folder shows its steps (reading, finding the character, reading files, engine, opening) with a Cancel button; cancelling returns to Home with nothing opened.
- A character whose sprite sheet, sound, command or script file cannot be read now opens anyway: a banner lists each file with "Replace file" (undoable), the sections that need it say so, and exporting asks first, naming the files left out.
- A sprite sheet from an unsupported version gets its own screen with the found and supported versions and a way back.
- Failures are explained in plain words in English and French, with the technical text behind "Show details" and "Copy details".

- Collision boxes can be moved and resized from the keyboard: `R` switches between moving and resizing, arrows change the box (Shift for steps of 10), Escape leaves the mode, with the mode shown and announced.
- Folders can be opened with the browser's own folder picker where it exists.

### Fixed

- Shortcut labels, file pickers, plurals, error messages and the names of states, sound files and hit/hurt boxes are now fully in the chosen language, with plain wording and help on timing fields.
- Palette swatches show which one is selected without relying on colour; preview canvases have names; command field errors are announced; a sound row is no longer announced twice.

- The new-character dialog no longer stays stuck on "Creating…" when creation fails: it keeps your entries and shows what went wrong.
- Sprite and palette previews no longer stay on "Loading…" or show a stale image: a failed preview has its own Retry, and the engine failing shows a banner with Retry instead of an unhandled error.
- Failed sprite and palette imports are explained under the control, counted on the section badge and dismissable.

### Changed

- Editors share the same building blocks (panels, list rows, fields, buttons) with one primary button per view; the toolbar wraps on narrow windows.

- The editor is now organised as an application: a sidebar lists the eight sections (Identity, Sprites, Sounds, Palettes, States, Commands, Animations, Export) and only one is shown at a time, with the others kept as you left them. Alt+1…8 jump to a section and `?` opens the help.
- A new home screen offers Open folder, a folder drop zone and New character; the keyboard shortcuts moved into a Help dialog.
- Export is one button in the toolbar: it shows its progress, then "Saved at HH:MM". Leaving a character with changes that were not exported asks for confirmation.
- Undo and Redo move to the section they changed and say what they undid; "modified" clears again when you undo back to the last export.
- Sections show a badge for real errors and warnings (missing name, duplicated animations, StateDefs or command names, empty command input, animations using a missing sprite…), and the Export section lists them with a way to reach each one.
- New look from the web-ui-kit "Studio" identity (dark by default, light available); the interface is fully available in English and French, and below 1024 px the sidebar becomes a drawer.

## [0.17.0] - 2026-10-07

### Added

- A first native desktop app for Windows, Mac and Linux: open a character from its definition file, see its name, author and number of sprites and animations, rename it and save it back without losing the file's formatting. Each release now ships a downloadable build per system; the web version is unchanged.

## [0.16.0] - 2026-10-06

### Added

- A new Sounds panel lists every sound of a loaded character's sound file, grouped like the sprites, and plays one with a click (or Enter/Space) with a clear Play/Stop state; only one sound plays at a time. A sound that cannot be decoded stays in the list with the reason while the others remain playable, a character without a sound file shows an explanatory empty state, and a sound file that is missing or invalid shows an error with its cause without preventing the rest of the character from loading.

## [0.15.0] - 2026-09-27

### Added

- The characteristics editor, the new-character wizard's Name field, and the command editor's Name/Input-sequence fields now use the design system's own text-input component instead of a plain styled text box, matching the look and feel of every other field in the app more closely.

## [0.14.1] - 2026-09-21

### Fixed

- Automated screenshot comparison tests now cover the sprite browser's decoded sprite preview, the palette editor's live-recolored preview, and the animation editor's Clsn hit/hurt box overlay, guarding against a rendering regression going unnoticed. They run as their own step in the deployment pipeline, separate from the regular test suite.

## [0.14.0] - 2026-09-20

### Added

- The version number shown in the app now always matches the actual released version, with no risk of it going stale on a future release.

## [0.13.0] - 2026-09-18

### Added

- Loading a character now works by selecting or dragging in its whole folder, instead of picking each file one by one. If the folder has more than one `.def` file, you're asked which one is the character; otherwise it's picked automatically. The referenced sprite, animation, and combat-logic files are found by the exact name the character's own file specifies, even in a subfolder, so a folder with leftover or alternate files of the same type is never mistaken for the ones actually used. A referenced file that can't be found anywhere in the folder shows a clear error naming exactly which one is missing. This replaces the previous file-by-file picker on the web app.

## [0.12.0] - 2026-09-17

### Added

- Users can now switch the app's language between English and French from a new selector in the toolbar. The switch applies immediately, without a page reload, and the choice is remembered on later visits. On first visit, the app matches the browser's own language when it's supported, English otherwise. Switching language never loses an in-progress edit, a loaded character, or an expanded panel.

## [0.11.0] - 2026-09-13

### Added

- Users can now see and rebind this app's keyboard shortcuts (Undo, Redo, Save/export, Add animation, Add StateDef, Add command) from a new "Keyboard shortcuts" panel, visible even before a character is loaded. Rebound keys persist across reloads, and trying to bind a key already used by another action offers to swap the two instead of silently overwriting it. Shortcuts never fire while typing in a text field.

## [0.10.0] - 2026-09-09

### Added

- Users can now undo and redo edits made across any editor screen — characteristics, sprites, palettes, animations, state/combat logic, and commands — from two new toolbar buttons, in the correct order regardless of which screen an edit was made in. Rapid successive edits to the same field (like typing a name) merge into a single undo step. Undo/redo never errors, even with nothing left to undo or redo.
- Closing the tab or navigating away with unsaved changes now shows the browser's own confirmation prompt; with no unsaved changes, it doesn't. A toolbar indicator also shows "Unsaved changes" whenever there's something not yet saved, clearing once "Download all" is used in Export.
- A "New character" button next to the file import now opens a wizard to start a character from scratch instead of only ever editing an imported one — a blank template, or a "basic" template pre-populated with one starting animation and state. The created character loads into every editor exactly like an imported one.

## [0.9.0] - 2026-09-05

### Added

- Users can now export a loaded character back out as downloadable files, reflecting the characteristics, animation, state/combat logic, and command edits made across the app. Files that weren't touched download byte-for-byte identical to the original. Each file is offered individually or all at once via "Download all", and is clearly marked unchanged or modified. Sprite edits can't be saved back to a `.sff` file yet, so export is blocked with a clear list of the pending sprite edits until they're resolved; a value a file's own format rejects blocks export the same way, naming the file and the problem, rather than producing a corrupt download.

## [0.8.0] - 2026-09-05

### Added

- Users can now view and edit a character's input commands: their input sequence, timing windows, and (optionally) which combat state they trigger. Add new commands, edit or remove existing ones, and map one to a target state defined in the state editor. An empty input sequence, a duplicate or blank command name, or a target state that doesn't exist shows a clear inline error instead of saving an invalid command. If no `.cmd` file was supplied, or it fails to parse, the screen still starts usable for creating commands from scratch.

## [0.7.0] - 2026-08-31

### Added

- Users can now create and edit animations: add, edit, remove, and reorder frames (sprite reference and duration), draw and adjust Clsn1/Clsn2 (hit/hurt) boxes on a live sprite preview by dragging, resizing, or typing exact coordinates, and preview the whole animation with play/pause/step controls. A frame referencing a sprite that no longer exists shows a clear inline warning instead of a blank frame, and removing a whole animation asks for confirmation first, showing how many frames it holds.

## [0.6.0] - 2026-08-28

### Added

- Users can now browse a character's states and edit their combat logic: add, edit, remove, and reorder each state's controllers, along with their trigger conditions and parameters, and create brand-new states. A controller whose type is missing from the loaded file is shown clearly flagged instead of being silently dropped or crashing the editor. Removing a whole state asks for confirmation first, showing how many controllers it holds.

## [0.5.0] - 2026-08-23

### Added

- Users can now edit a character's color palette: pick and recolor any of its 256 colors, start a new palette blank or as a copy of the current one, load an existing `.act` palette file to edit, and see the change reflected live on a chosen sprite preview. Index 0 is flagged as always fully transparent in-game, so editing it is never mistaken for a real color change. The edited palette can be saved as a `.act` file. Loading a file that isn't a valid palette shows a clear error instead of corrupting the editor.

## [0.4.0] - 2026-08-19

### Added

- Users can now browse every sprite of a loaded character, grouped and zoomable, import a new image as a sprite, replace an existing sprite's image, or delete a sprite. Deleting shows how many animation frames still reference it before asking to confirm. Picking a file that isn't a supported image shows a clear error instead of corrupting the sprite sheet. These edits aren't saved to a file yet — that lands in a later update.

## [0.3.0] - 2026-08-18

### Added

- Users can now edit a loaded character's name, author, referenced file paths, and its lists of state and palette files, right after loading it — a required name left empty, or a file-list entry left blank, shows a clear inline error instead of being silently accepted.

## [0.2.0] - 2026-08-17

### Added

- Adopted the shared `web-ui-kit` design system as the app's foundation: a styled toolbar frame showing the app title and version, and a light/dark theme toggle button. If an outdated `web-ui-kit` version is installed, the app now shows a clear, screen-reader-announced error instead of rendering unstyled.
- Users can now load a character to edit by selecting or dragging its `.def`, `.air`, `.sff`, and `.cns` files (required), optionally alongside its `.cmd`/`.zss` files, onto the file input. A missing required file or an unreadable/corrupt file shows a clear error naming the problem instead of a crash, and the loaded character's data stays available for the editors still to come.

### Fixed

- Fixed the GitHub Pages deployment failing on every push since the character file input landed, by fetching the `character` library's WebAssembly build before running the test suite in CI.

[Unreleased]: https://github.com/openkakutou/character-editor/compare/v0.28.0...HEAD
[0.28.0]: https://github.com/openkakutou/character-editor/compare/v0.27.0...v0.28.0
[0.27.0]: https://github.com/openkakutou/character-editor/compare/v0.26.0...v0.27.0
[0.26.0]: https://github.com/openkakutou/character-editor/compare/v0.25.0...v0.26.0
[0.25.0]: https://github.com/openkakutou/character-editor/compare/v0.24.0...v0.25.0
[0.24.0]: https://github.com/openkakutou/character-editor/compare/v0.23.0...v0.24.0
[0.23.0]: https://github.com/openkakutou/character-editor/compare/v0.22.0...v0.23.0
[0.22.0]: https://github.com/openkakutou/character-editor/compare/v0.21.0...v0.22.0
[0.21.0]: https://github.com/openkakutou/character-editor/compare/v0.20.1...v0.21.0
[0.20.1]: https://github.com/openkakutou/character-editor/compare/v0.20.0...v0.20.1
[0.20.0]: https://github.com/openkakutou/character-editor/compare/v0.19.1...v0.20.0
[0.19.1]: https://github.com/openkakutou/character-editor/compare/v0.19.0...v0.19.1
[0.19.0]: https://github.com/openkakutou/character-editor/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/openkakutou/character-editor/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/openkakutou/character-editor/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/openkakutou/character-editor/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/openkakutou/character-editor/compare/v0.14.1...v0.15.0
[0.14.1]: https://github.com/openkakutou/character-editor/compare/v0.14.0...v0.14.1
[0.14.0]: https://github.com/openkakutou/character-editor/compare/v0.13.0...v0.14.0
[0.13.0]: https://github.com/openkakutou/character-editor/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/openkakutou/character-editor/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/openkakutou/character-editor/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/openkakutou/character-editor/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/openkakutou/character-editor/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/openkakutou/character-editor/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/openkakutou/character-editor/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/openkakutou/character-editor/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/openkakutou/character-editor/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/openkakutou/character-editor/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/openkakutou/character-editor/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/openkakutou/character-editor/releases/tag/v0.2.0
