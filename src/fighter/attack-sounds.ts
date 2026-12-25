// The two sounds of an attack (backlog item 038): the swing, played by a
// `PlaySnd` when the blow comes, and the hit, played by the game when it lands
// (`hitsound` of the HitDef or the Projectile). Read and written in the
// attack's own states: nothing is kept beside them.
import {
  type SoundRef,
  countSoundReferences,
  nextFreeSample,
  readSoundValue,
} from "../sounds/sound-edits.ts";
import type { Controller, SoundGroup, StateDef } from "../wasm/types.ts";
import { formOf, isController } from "./attack.ts";

export const SOUND_ROLES = ["swing", "hit"] as const;
export type SoundRole = (typeof SOUND_ROLES)[number];

export type AttackSounds = Record<SoundRole, SoundRef | null>;

function isBlow(controller: Controller): boolean {
  return (
    isController(controller, "hitdef") || isController(controller, "projectile")
  );
}

/** Where a sound of an attack is written: which of its states, and by which kind of line. */
interface SoundPlace {
  state: StateDef | undefined;
  by: "playsnd" | "hitsound";
}

function placeOfSound(
  states: readonly StateDef[],
  number: number,
  role: SoundRole,
): SoundPlace {
  const state = states.find((s) => s.number === number);
  if (state === undefined || role === "swing") return { state, by: "playsnd" };
  if (formOf(state) !== "throw") return { state, by: "hitsound" };
  // The grab hits no one: a throw is heard when the opponent is let go.
  const grab = state.controllers.find(
    (c) => c.parameters.p1stateno !== undefined,
  );
  const thrower = Number(grab?.parameters.p1stateno);
  return { state: states.find((s) => s.number === thrower), by: "playsnd" };
}

/** A `PlaySnd` of the character's own file, by two plain numbers. */
function ownSound(controller: Controller): SoundRef | null {
  if (!isController(controller, "playsnd")) return null;
  const value = readSoundValue(controller.parameters.value, "own");
  return value.kind === "own" ? value.ref : null;
}

function hitSound(controller: Controller): SoundRef | null {
  if (!isBlow(controller)) return null;
  const value = readSoundValue(controller.parameters.hitsound, "common");
  return value.kind === "own" ? value.ref : null;
}

export function readAttackSounds(
  states: readonly StateDef[],
  number: number,
): AttackSounds {
  const read = (role: SoundRole): SoundRef | null => {
    const { state, by } = placeOfSound(states, number, role);
    const reader = by === "playsnd" ? ownSound : hitSound;
    for (const controller of state?.controllers ?? []) {
      const ref = reader(controller);
      if (ref !== null) return ref;
    }
    return null;
  };
  return { swing: read("swing"), hit: read("hit") };
}

const ONCE = /^(animelem|time)\s*=\s*\d+$/i;

/** When the sound of a state starts: with its blow or its release, when that is one moment; else as it starts. */
function momentOf(state: StateDef): string {
  const blow = state.controllers.find(
    (c) => isBlow(c) || isController(c, "targetlifeadd"),
  );
  const [trigger, ...others] = blow?.triggers ?? [];
  if (trigger === undefined || others.length > 0) return "Time = 0";
  return ONCE.test(trigger.trim()) ? trigger : "Time = 0";
}

function withPlaySnd(state: StateDef, ref: SoundRef): StateDef {
  const value = `${ref.group}, ${ref.sample}`;
  const index = state.controllers.findIndex((c) => ownSound(c) !== null);
  const controllers = [...state.controllers];
  if (index === -1) {
    controllers.unshift({
      type: "PlaySnd",
      triggers: [momentOf(state)],
      parameters: { value },
    });
    return { ...state, controllers };
  }
  const line = controllers[index];
  controllers[index] = { ...line, parameters: { ...line.parameters, value } };
  return { ...state, controllers };
}

function withHitSound(state: StateDef, ref: SoundRef): StateDef {
  // The S says the character's own file: without it the game reads its common one.
  const hitsound = `S${ref.group}, ${ref.sample}`;
  return {
    ...state,
    controllers: state.controllers.map((c) =>
      isBlow(c) ? { ...c, parameters: { ...c.parameters, hitsound } } : c,
    ),
  };
}

/** The states once the attack `number` plays `ref`. Never mutates them. */
export function setAttackSound(
  states: readonly StateDef[],
  number: number,
  role: SoundRole,
  ref: SoundRef,
): StateDef[] {
  const { state, by } = placeOfSound(states, number, role);
  if (state === undefined) return [...states];
  const change = by === "playsnd" ? withPlaySnd : withHitSound;
  return states.map((s) => (s === state ? change(s, ref) : s));
}

/** The numbers a new sound of an attack takes: those of the one it replaces when nothing else plays that one, else free ones in the attack's group. */
export function nextSoundRef(
  states: readonly StateDef[],
  number: number,
  role: SoundRole,
  groups: readonly SoundGroup[],
): { ref: SoundRef; kind: "add" | "replace" } {
  const current = readAttackSounds(states, number)[role];
  const exists = (ref: SoundRef) =>
    groups.some(
      (g) =>
        g.index === ref.group && g.sounds.some((s) => s.sample === ref.sample),
    );
  if (current !== null && exists(current)) {
    const { exact, unresolved } = countSoundReferences(
      states,
      current.group,
      current.sample,
    );
    if (exact === 1 && unresolved === 0)
      return { ref: current, kind: "replace" };
  }
  const usual = { group: number, sample: SOUND_ROLES.indexOf(role) };
  const ref = exists(usual)
    ? { group: number, sample: nextFreeSample(groups, number) }
    : usual;
  return { ref, kind: "add" };
}
