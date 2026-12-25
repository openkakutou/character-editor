// Pure, DOM-free logic for the sound browser's in-memory edit overlay
// (backlog item 023): the pending add/replace/delete operations against the
// sounds `CharacterData.sounds` describes, a replay of which on the original
// `.snd` bytes (through the `snd` module) gives the file Export writes.
// Same shape as ../sprites/sprite-edits.ts. Kept off `CharacterData` itself
// -- that type mirrors the WASM JSON contract -- as
// `CharacterDocument.soundEdits`. Unlike sprite edits (a keyed overlay, only
// the latest edit per sprite matters), sound edits are an ordered log: it is
// replayed one edit after the other, so an add then a replace must stay two
// steps. See .vibe/decisions/021-sound-edits-overlay-replayed-through-snd-wasm.md.
import type { Controller, Sound, SoundGroup, StateDef } from "../wasm/types.ts";

/** An import or an audio replacement: carries the WAV to write and the decoded sound to preview. */
export interface AddOrReplaceSoundEdit {
  kind: "add" | "replace";
  group: number;
  sample: number;
  wav: Uint8Array;
  sound: Sound;
}

/** Removes a sound from the file. Controllers referencing it are left untouched. */
export interface DeleteSoundEdit {
  kind: "delete";
  group: number;
  sample: number;
}

export type SoundEdit = AddOrReplaceSoundEdit | DeleteSoundEdit;

export interface SoundRef {
  group: number;
  sample: number;
}

/** The `"group,sample"` text identifying a sound in the browser's DOM and state. */
export function soundKey(ref: SoundRef): string {
  return `${ref.group},${ref.sample}`;
}

/**
 * The groups the browser should display: `baseGroups` with every pending edit
 * replayed on top, in order -- a delete removes the sound (and its group, if
 * now empty), an add inserts it (creating the group), a replace swaps in the
 * new decoded sound. Groups and samples come back sorted by index so the
 * display order never depends on edit order.
 */
export function mergeSoundGroups(
  baseGroups: readonly SoundGroup[],
  edits: readonly SoundEdit[],
): SoundGroup[] {
  const byKey = new Map<string, Sound>();
  for (const group of baseGroups) {
    for (const sound of group.sounds) byKey.set(soundKey(sound), sound);
  }
  for (const edit of edits) {
    if (edit.kind === "delete") byKey.delete(soundKey(edit));
    else byKey.set(soundKey(edit), edit.sound);
  }

  const groups = new Map<number, Sound[]>();
  for (const sound of byKey.values()) {
    const list = groups.get(sound.group) ?? [];
    list.push(sound);
    groups.set(sound.group, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([index, sounds]) => ({
      index,
      sounds: sounds.sort((a, b) => a.sample - b.sample),
    }));
}

/** The smallest sample number not yet used in `group` (0 for a group that does not exist). */
export function nextFreeSample(
  groups: readonly SoundGroup[],
  group: number,
): number {
  const used = new Set(
    (groups.find((g) => g.index === group)?.sounds ?? []).map((s) => s.sample),
  );
  let sample = 0;
  while (used.has(sample)) sample++;
  return sample;
}

/** How many controllers use a sound, and how many might (their value is an expression). */
export interface SoundReferences {
  /** Controllers whose `value`, `hitsound` or `guardsound` names exactly this sound. */
  exact: number;
  /** Controllers whose sound is not two plain numbers: the one they play cannot be read statically. */
  unresolved: number;
}

const PLAIN_SOUND_VALUE = /^([sf]?)\s*(-?\d+)\s*(?:,\s*(-?\d+)\s*)?$/i;

/**
 * Reads a sound parameter. `"S5, 1"` addresses the character's own `.snd`,
 * `"F5, 1"` the common sound file; without a letter it is its own for a
 * `PlaySnd` and the common one for a `HitDef` (Ikemen GO `compiler_functions.go`
 * 1863 @ 54d4148a, `ffxDefault`), what `bare` says. Anything else (a variable,
 * an expression) cannot be resolved without running the state.
 */
export function readSoundValue(
  value: string | undefined,
  bare: "own" | "common",
): { kind: "own"; ref: SoundRef } | { kind: "common" | "none" | "unresolved" } {
  const text = (value ?? "").trim();
  if (text === "") return { kind: "none" };
  if (/^f\s*\d/i.test(text)) return { kind: "common" };
  const match = PLAIN_SOUND_VALUE.exec(text);
  if (!match) return { kind: "unresolved" };
  if (match[1] === "" && bare === "common") return { kind: "common" };
  // One number alone is a group, of its first sound.
  const sample = match[3] ?? "0";
  return {
    kind: "own",
    ref: {
      group: Number.parseInt(match[2], 10),
      sample: Number.parseInt(sample, 10),
    },
  };
}

/** The sounds a controller names: a `PlaySnd` by its value, a hit by the sounds it makes when it lands and when it is blocked. */
function soundValuesOf({ type, parameters }: Controller) {
  switch (type.trim().toLowerCase()) {
    case "playsnd": {
      const value = readSoundValue(parameters.value, "own");
      // A `PlaySnd` with no value says nothing of what it plays.
      if (value.kind === "none") return [{ kind: "unresolved" as const }];
      return [value];
    }
    case "hitdef":
    case "projectile":
    case "reversaldef":
      return [parameters.hitsound, parameters.guardsound].map((value) =>
        readSoundValue(value, "common"),
      );
    default:
      return [];
  }
}

/** Counts the controllers of `stateDefs` that use the sound `(group, sample)`, and those that might. */
export function countSoundReferences(
  stateDefs: readonly StateDef[],
  group: number,
  sample: number,
): SoundReferences {
  let exact = 0;
  let unresolved = 0;
  for (const controller of stateDefs.flatMap((def) => def.controllers)) {
    const values = soundValuesOf(controller);
    const names = values.some(
      (value) =>
        value.kind === "own" &&
        value.ref.group === group &&
        value.ref.sample === sample,
    );
    if (names) exact++;
    else if (values.some((value) => value.kind === "unresolved")) unresolved++;
  }
  return { exact, unresolved };
}
