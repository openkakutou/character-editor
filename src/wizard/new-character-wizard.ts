import { t } from "../i18n/i18n.ts";
import type { CharacterInputResult } from "../input/character-file-input.ts";
// The new-character wizard's DOM-free logic (backlog item 010): builds a
// minimal character from scratch -- either a blank template or the "basic"
// preset (one animation, one state) -- and produces the exact same
// `{character, files}` shape the character file input already does, so a
// wizard-created character is indistinguishable from an imported one
// everywhere else in the app. See
// .vibe/decisions/013-new-character-wizard-round-trips-through-wasm.md for
// why this round-trips through the real `character` WASM save/load calls
// rather than hand-writing `.def`/`.air`/`.cns`/`.cmd` text.
import { defaultFetchBlankSffBytes } from "../wasm/blank-sheet.ts";
import {
  loadCharacter,
  loadCmd,
  saveAir,
  saveCns,
  saveDef,
} from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
import type {
  Animation,
  CharacterInfoFields,
  StateDef,
} from "../wasm/types.ts";
import { COMMAND_TEXT } from "./command-template.ts";
import { CONSTANTS_TEXT } from "./constants-template.ts";

/** "blank" starts with no animations/states at all; "basic" seeds one of each so the editors show real content immediately. */
export type WizardTemplate = "blank" | "basic";

export interface CreateCharacterOptions extends WasmBridgeOptions {
  /**
   * Fetches the bundled placeholder `.sff` every wizard-created character
   * starts with -- there is no WASM encode path for `.sff` yet (see
   * `.vibe/decisions/013`), so this is a real, committed asset rather than
   * something synthesized here. Defaults to the real fetch; injectable for
   * testing.
   */
  fetchBlankSffBytes?: () => Promise<Uint8Array>;
}

/** A URL-safe, lowercase token derived from `name` for the generated referenced file paths (e.g. "sprite = my-fighter.sff"). Never empty. */
function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug === "" ? "character" : slug;
}

/** The `.def` `[Info]`/`[Files]` fields a wizard-created character starts with. */
export function buildCharacterInfo(name: string): CharacterInfoFields {
  const slug = slugify(name);
  return {
    name,
    author: "",
    spriteFile: `${slug}.sff`,
    animationFile: `${slug}.air`,
    // No sound file is made: a `.def` that names one the folder lacks is a file the game looks for in vain.
    soundFile: "",
    model: "",
    commandFile: `${slug}.cmd`,
    constantsFile: `${slug}.cns`,
    // Without `stcommon` the common states are found, but the walk and the jump do not run (seen in the game).
    stateCommonFile: "common1.cns",
    // Ikemen GO reads the states of a `.cns` only when the `.def` also lists it as `st`: the constants file is the states file.
    stateFiles: [`${slug}.cns`],
    palettes: [],
  };
}

/** The starting animations for `template` -- none for "blank", one minimal idle-style animation for "basic". */
export function buildAnimations(template: WizardTemplate): Animation[] {
  if (template === "blank") return [];
  return [
    {
      number: 0,
      loopStart: 0,
      frames: [
        {
          group: 0,
          image: 0,
          x: 0,
          y: 0,
          time: -1,
          flip: "",
          blend: "",
          clsn1: [],
          clsn2: [],
        },
      ],
    },
  ];
}

/**
 * The starting StateDefs: none, for both templates. The common states (stand,
 * walk, jump, crouch...) come from the game; a `[Statedef 0]` of the character
 * replaces the common one whole, and an empty one makes the character stand
 * without ever changing its animation.
 */
export function buildStateDefs(_template: WizardTemplate): StateDef[] {
  return [];
}

/**
 * Builds a minimal character from `template`, named `name`, and loads it
 * back through the same WASM `loadCharacter` call the file-input path uses
 * -- so the result is provably "loadable by the editors", not just
 * assumed so. Blocks on (and reports) the first failure, the same
 * all-or-nothing contract `character-export.ts`'s multi-part save already
 * uses (`.vibe/decisions/009`), rather than ever handing back a partial
 * result. Never throws: any error from the WASM bridge or the blank sprite
 * sheet fetch is caught and reported as a typed result instead.
 */
export async function createCharacterFromWizard(
  name: string,
  template: WizardTemplate,
  options: CreateCharacterOptions = {},
): Promise<CharacterInputResult> {
  const trimmedName = name.trim();
  if (trimmedName === "") {
    return {
      status: "bridge-error",
      message: t(
        "wizard.nameRequiredToCreate",
        "A name is required to create a new character.",
      ),
    };
  }

  const fetchBlankSffBytes =
    options.fetchBlankSffBytes ?? (() => defaultFetchBlankSffBytes(options));
  const empty = new Uint8Array(0);

  try {
    const sffBytes = await fetchBlankSffBytes();

    const defResult = await saveDef(
      empty,
      buildCharacterInfo(trimmedName),
      options,
    );
    if (!defResult.ok) {
      return { status: "bridge-error", message: defResult.error };
    }

    const airResult = await saveAir(empty, buildAnimations(template), options);
    if (!airResult.ok) {
      return { status: "bridge-error", message: airResult.error };
    }

    const cnsResult = await saveCns(
      new Uint8Array(new TextEncoder().encode(CONSTANTS_TEXT)),
      buildStateDefs(template),
      options,
    );
    if (!cnsResult.ok) {
      return { status: "bridge-error", message: cnsResult.error };
    }

    // The starter `.cmd` is text written for this app: read by the library at once, so that a mistake in it shows here and not in the game.
    const cmdBytes = new Uint8Array(new TextEncoder().encode(COMMAND_TEXT));
    const cmdResult = await loadCmd(cmdBytes, options);
    if (!cmdResult.ok) {
      return { status: "bridge-error", message: cmdResult.error };
    }

    const loadResult = await loadCharacter(
      defResult.bytes,
      airResult.bytes,
      sffBytes,
      cnsResult.bytes,
      options,
    );
    if (!loadResult.ok) {
      return { status: "bridge-error", message: loadResult.error };
    }

    return {
      status: "success",
      character: loadResult.character,
      files: {
        def: defResult.bytes,
        air: airResult.bytes,
        sff: sffBytes,
        cns: cnsResult.bytes,
        cmd: cmdBytes,
        defFileName: `${slugify(trimmedName)}.def`,
        sffIsNew: true,
      },
    };
  } catch (err) {
    return {
      status: "bridge-error",
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
