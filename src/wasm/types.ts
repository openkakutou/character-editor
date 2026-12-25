// Typed mirror of the JSON contract published by the `character` WASM
// module (`OpenKakutouCharacter.load`). Field names and shapes match the
// Go-side `json:"..."` tags exactly (character.Character, character/def's
// CharacterInfo fields threaded onto it). Unlike character-viewer-web's own
// copy of this type (a read-only viewer that only ever displays `name`),
// this editor app's `CharacterData` mirrors every field the WASM module
// returns — including author and the referenced-file-path metadata — since
// the later editor items (003-008) need to read and eventually write all of
// it. These are pure data types: no parsing/decoding logic lives here.

/** A frame's mirroring axis, matching the tokens used in `.air` files. */
export type Flip = "" | "H" | "V" | "HV";

/**
 * A frame's blending mode token as found in `.air` files (e.g. "A" for
 * additive, "S" for subtractive). Empty string means normal blending.
 */
export type BlendMode = string;

/** A `.cns` [Statedef N] block's "type" parameter. */
export type StateType = "S" | "C" | "A" | "L" | "U";

/** A `.cns` [Statedef N] block's "movetype" parameter. */
export type MoveType = "A" | "I" | "H" | "U";

/** A `.cns` [Statedef N] block's "physics" parameter. */
export type PhysicsType = "S" | "C" | "A" | "N" | "U";

/** An axis-aligned collision box (Clsn1/Clsn2 coordinate system). */
export interface ClsnBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A single displayed image within an Animation. */
export interface Frame {
  group: number;
  image: number;
  x: number;
  y: number;
  time: number;
  flip: Flip;
  blend: BlendMode;
  clsn1: ClsnBox[];
  clsn2: ClsnBox[];
  /**
   * OpenKakutou 3D frame (`Pose3D: <clip>, <tick>, <duration>` in `.air`):
   * the glTF animation clip and the tick of it to display. Absent on a sprite
   * frame; a 3D frame has group and image -1. See `character`'s
   * docs/3d-character-extension.md, section 2.
   */
  pose?: { clip: string; tick: number };
}

/** One `.air` `[Begin Action N]` block. */
export interface Animation {
  number: number;
  frames: Frame[];
  loopStart: number;
}

/** One sprite within a `.sff` sprite group. */
export interface Sprite {
  group: number;
  image: number;
  width: number;
  height: number;
  axisX: number;
  axisY: number;
  palette: number;
}

/** A group of sprites sharing the same `.sff` group index. */
export interface SpriteGroup {
  index: number;
  sprites: Sprite[];
}

/**
 * One decoded `.snd` sound, keyed by `(group, sample)` the way a `.cns`
 * `PlaySnd` controller addresses it. `error` is set (and `pcm` empty) when
 * this single entry could not be decoded.
 */
export interface Sound {
  group: number;
  sample: number;
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  /** Interleaved signed 16-bit PCM, normalized regardless of the source bit depth. */
  pcm: number[];
  error?: string;
}

/** A group of sounds sharing the same `.snd` group index. */
export interface SoundGroup {
  index: number;
  sounds: Sound[];
}

/** A `.cns` state controller, stored as unevaluated trigger/parameter data. */
export interface Controller {
  type: string;
  triggers: string[];
  parameters: Record<string, string>;
}

/** One `.cns` `[Statedef N]` block plus its controllers. */
export interface StateDef {
  number: number;
  type: StateType;
  moveType: MoveType;
  physics: PhysicsType;
  anim: number;
  ctrl: boolean;
  powerAdd: number;
  juggle: number;
  faceP2: boolean;
  hitDefPersist: boolean;
  moveHitPersist: boolean;
  hitCountPersist: boolean;
  sprPriority: number;
  /** The header fields the file wrote, as it wrote them: the library keeps it for a state read from a file, and writes a zero field of a new state only when it names it. */
  written?: Record<string, string>;
  controllers: Controller[];
}

/**
 * The full character graph returned by `OpenKakutouCharacter.load`,
 * including the `.def` [Info]/[Files] metadata (`character`'s own
 * `LoadBytes`/item 038) that character-viewer-web's read-only `CharacterData`
 * copy doesn't yet expose.
 */
export interface CharacterData {
  name: string;
  author: string;
  spriteFile: string;
  animationFile: string;
  soundFile: string;
  /** The `.def` [Files] `model` path (a `.glb`); empty for a sprite-only character. */
  model: string;
  commandFile: string;
  constantsFile: string;
  /** The `.def` `stcommon`: the common states the character uses (`common1.cns`); empty when the `.def` names none. */
  stateCommonFile?: string;
  stateFiles: string[];
  palettes: string[];
  animations: Animation[];
  sprites: SpriteGroup[];
  stateDefs: StateDef[];
  /** The `.zss` state scripts the `.def` declares, in Ikemen GO's load order; absent for a character created here. */
  scripts?: ScriptFile[];
  /** Absent for a freshly created character (no `.snd` yet). */
  sounds?: SoundGroup[];
}

/**
 * Exactly the `def.CharacterInfo` fields the WASM `saveDef` call expects as
 * its `editedInfoJSON` argument — a subset of `CharacterData` (everything
 * except `animations`/`sprites`/`stateDefs`, which are serialized by
 * `saveAir`/`saveCns` instead, not `saveDef`).
 */
export type CharacterInfoFields = Pick<
  CharacterData,
  | "name"
  | "author"
  | "spriteFile"
  | "animationFile"
  | "soundFile"
  | "model"
  | "commandFile"
  | "constantsFile"
  | "stateCommonFile"
  | "stateFiles"
  | "palettes"
>;

/** A `.cmd` file's file-level command-recognition defaults (`[Defaults]`). */
export interface CommandDefaults {
  time: number;
  bufferTime: number;
}

/** A single `.cmd` `[Command]` section: a named input sequence a player can perform. */
export interface Command {
  name: string;
  /** The raw, unevaluated MUGEN/Ikemen input-sequence expression (e.g. `"~D, DF, F, a"`), stored verbatim. */
  input: string;
  /** This command's own recognition-window override; 0 means "not set" (falls back to `CommandFile.defaults.time`). */
  time: number;
  /** This command's own recognized-duration override; 0 means "not set" (falls back to `CommandFile.defaults.bufferTime`). */
  bufferTime: number;
}

/**
 * A MUGEN/Ikemen GO input command (`.cmd`) file: optional button remapping,
 * file-level recognition defaults, the input command definitions
 * themselves, and the linked "always" state (`[Statedef -1]` and its
 * `[State ...]` controllers) that reacts to a recognized command. `.cmd`
 * isn't wired into `CharacterData` (see `character`'s own `ParseCmd`/
 * `loadCmd` doc comments), so this is parsed separately via `loadCmd`.
 */
export interface CommandFile {
  /** Physical button -> remapped button (e.g. `{ x: "y" }`); empty when the file defines no remapping. */
  remap: Record<string, string>;
  defaults: CommandDefaults;
  commands: Command[];
  /** The `[Statedef -1]` block's StateDefs, parsed via the same model as `CharacterData.stateDefs`. */
  states: StateDef[];
}

/**
 * Result of the typed bridge wrapper: exactly one of `character`/`error` is
 * ever meaningful, mirroring the WASM module's own `{character, error}`
 * contract one level up in TypeScript, as a discriminated union instead of
 * a thrown exception.
 */
export type CharacterResult =
  | { ok: true; character: CharacterData }
  | { ok: false; error: string };

/** One top-level block of a `.zss` file: a `[Statedef N; ...]` or a `[Function Name(...) ret]` and its raw script text. */
export interface ScriptBlock {
  kind: "Statedef" | "Function";
  /** The state number of a plain integer Statedef; 0 otherwise. */
  number: number;
  /** The verbatim number token when it is not a plain integer (`const(StateDizzy)`, `+1`). */
  numberRaw?: string;
  /** A Statedef header's `key: value` fields, keyed by lowercase name. */
  headerParams: Record<string, string>;
  name?: string;
  params: string[];
  ret: string[];
  /** Every line between this header and the next, verbatim. */
  body: string;
}

/** A parsed `.zss` file: the text before its first block and its blocks in file order. */
export interface Script {
  preamble?: string;
  blocks: ScriptBlock[];
}

/** One `.zss` state script of the character, as `character` reads it. */
export interface ScriptFile {
  /** The name it was loaded under: the `.def` entry, or `<entry>.zss` for the fallback. */
  file: string;
  script: Script;
  /** Why the file could not be read or parsed; empty when it could. */
  error?: string;
}
