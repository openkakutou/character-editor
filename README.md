# character-editor

A read+write web editor for [OpenKakutou](https://github.com/openkakutou) (MUGEN/Ikemen GO-compatible) characters: create and modify a character's characteristics, sprites, palettes, animations, state/combat logic, and commands, then save/export the result. It reads and writes character data (`.def`/`.sff`/`.air`/`.cns`/`.cmd`/`.zss`) via WebAssembly modules built from the sibling [`character`](https://github.com/openkakutou/character) and [`sff`](https://github.com/openkakutou/sff) Go libraries. Separate app from the read-only [`character-viewer-web`](https://github.com/openkakutou/character-viewer-web).

<!-- vibe:begin:features -->
This project is in early-stage development. Available now:

- Built on the shared `web-ui-kit` design system: a styled app frame with the app title/version, and a light/dark theme toggle.
- Load a character for editing by picking or dragging in its whole folder — no need to pick each file one by one. If the folder has more than one character definition, you're asked which one to load; otherwise it's picked automatically, and its sprite, animation, and combat-logic files are found automatically even in a subfolder. A file the character needs but that can't be found in the folder shows a clear error naming exactly which one is missing.
- Edit a loaded character's name, author, referenced file paths, and its lists of state and palette files, right after loading it — a required name left empty, or a file-list entry left blank, shows a clear inline error instead of being silently accepted.
- Browse every sprite, grouped and zoomable; import a new one, replace an existing one's image, or delete one — deleting warns how many animation frames still reference it first, and picking an unsupported file shows a clear error instead of corrupting the sprite sheet. These edits aren't saved to a file yet.
- Edit a character's color palette: pick and recolor any of its 256 colors, start a new palette blank or as a copy of the current one, or load an existing `.act` palette file to edit, with the change reflected live on a chosen sprite preview. The color at index 0 is flagged as always fully transparent in-game, so editing it is never mistaken for a real color change. Save the edited palette as a `.act` file — loading a file that isn't a valid palette shows a clear error instead of corrupting the editor.
- Browse a character's states and edit their combat logic: add, edit, remove, and reorder each state's controllers along with their trigger conditions and parameters, and create brand-new states. A controller type missing from the loaded file is clearly flagged instead of being silently dropped or crashing the editor. Removing a whole state asks for confirmation first.
- Create and edit animations: add, edit, remove, and reorder each frame's sprite reference and duration, draw and adjust hit/hurt boxes on a live sprite preview by dragging, resizing, or typing exact coordinates, and preview the whole animation with play/pause/step controls. A frame pointing at a sprite that no longer exists shows a clear warning instead of a blank frame. Removing a whole animation asks for confirmation first.
- Open a 3D character and work on its actions: a 3D frame shows the character's model in the pose it names, in the hit/hurt box editor and in playback, alongside the sprite frames of the same action. Pick the frame's clip from the model's animations and set its position in the clip in ticks; both are saved on export. Switch any frame between a sprite and a 3D pose, turn the model to face left (a half turn, never a mirror image), and preview each of the model's palettes. A missing or unreadable model is reported while the rest of the character still opens.
- View and edit a character's input commands: their input sequence, timing windows, and (optionally) which combat state they trigger. Add new commands, edit or remove existing ones, and map one to a target state from the state editor. An empty input sequence, a duplicate or blank command name, or a target state that doesn't exist shows a clear inline error instead of saving an invalid command. Starting without a `.cmd` file, or one that fails to read, still lets you create commands from scratch.
- Browse a character's sounds, grouped like its sprites, and play any of them with a click or Enter/Space (one at a time, with a clear Play/Stop state). A sound that can't be decoded stays listed with the reason while the others still play; a character without a sound file shows an explanatory empty state, and a missing or invalid sound file shows its cause without stopping the rest of the character from loading.
- Export the character back out as downloadable files, reflecting the characteristics, animation, state/combat logic, and command edits made across the app. A file that wasn't touched downloads byte-for-byte identical to the original. Download each file individually or all at once, each one clearly marked unchanged or modified. Pending sprite edits can't be saved to a file yet, so export is blocked with a clear list of them until resolved; a value a file's own format rejects blocks export the same way, naming the file and the problem, instead of producing a corrupt download.
- Undo and redo edits made across any editor screen, in the order they were actually made regardless of which screen they came from. Rapid successive edits to the same field, like typing a name, merge into a single undo step. Undo/redo is always safe, even with nothing left to undo or redo.
- Closing the tab or navigating away with unsaved changes shows a confirmation prompt; with nothing unsaved, it doesn't. A toolbar indicator also shows when there's something not yet saved, clearing once everything is downloaded via "Download all".
- Make a fighter from your pictures in the Fighter section, without knowing the format's numbers: choose them all at once, say what each one is (standing, walking, a punch…), and the animations the game asks for are made, a missing picture replaced by the nearest one and said as such. A plain background is cut out of all of them in one click, and pictures that look left are turned at once. An attack is made in one step from its kind (standing, crouching, in the air, a throw, a projectile), a name, a button (or a motion) and a strength; it can go on with another when it hits, and have a WAV for its swing and its hit; hurt and hit boxes are proposed from what is drawn, accepted in one click and moved by drag; the two portraits are cut out of a picture or a file. Everything stays an ordinary sprite, animation, state or command, open in the other sections.
- Start a new character from scratch instead of only ever editing an imported one: a blank template, or a "basic" template pre-populated with one starting animation and state, both loading into every editor exactly like an imported character would.
- See and rebind this app's keyboard shortcuts (Undo, Redo, Save/export, Add animation, Add StateDef, Add command) from a "Keyboard shortcuts" panel, visible even before a character is loaded. Rebound keys persist across reloads, and trying to bind a key already used by another action offers to swap the two instead of silently overwriting it. Shortcuts never fire while typing in a text field.
- Switch the app's language between English and French from a selector in the toolbar. The switch applies immediately, with no page reload, and the choice is remembered on later visits. On first visit, the app matches the browser's own language when it's supported, English otherwise. Switching language never loses an in-progress edit, a loaded character, or an expanded panel.
<!-- vibe:end:features -->

<!-- vibe:begin:install -->
Requires [Node.js](https://nodejs.org/) `^20.19.0` or `>=22.12.0`.

```sh
npm install
```

Verify the install worked by running the test suite:

```sh
npm test
```

To update dependencies to their latest allowed versions:

```sh
npm update
```

Download a specific version of the `character` library's WebAssembly build (needed to load a character):

```sh
npm run wasm:download -- v0.43.0
```

Download the `snd` library's WebAssembly build too (needed to import, replace and delete sounds):

```sh
npm run wasm:download -- v0.7.2 --repo openkakutou/snd --out public/wasm/snd
```
<!-- vibe:end:install -->

<!-- vibe:begin:usage -->
Start a local dev server with hot reload:

```sh
npm run dev
```

Build the static site for production (output in `dist/`):

```sh
npm run build
```

Preview a production build locally:

```sh
npm run preview
```

Run the test suite:

```sh
npm test
```

Run the linter/formatter (auto-fixes issues in place):

```sh
npm run lint
```

Run the visual-regression suite (compares real rendered screenshots against committed baselines):

```sh
npm run test:visual
```
<!-- vibe:end:usage -->

<!-- vibe:begin:docs-index -->
- [docs/architecture.md](docs/architecture.md) — how the app is put together: the main modules, how a character's files flow through them, and its WebAssembly dependency.
- [docs/development.md](docs/development.md) — local dev setup notes, including how to fetch the `character` library's WebAssembly build.
- [docs/testing.md](docs/testing.md) — how the test suite is structured, including how it exercises the real WebAssembly module and works around test-environment quirks.
- [docs/desktop.md](docs/desktop.md) — the native desktop app: where to download it, how to build it locally, and what it covers so far.
<!-- vibe:end:docs-index -->
