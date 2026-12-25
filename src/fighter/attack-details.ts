// Beside the list of attacks: the chosen one, its two sounds and what it goes
// on with (backlog item 038).
import type { CharacterDocument } from "../document/character-document.ts";
import { t } from "../i18n/i18n.ts";
import { readFileAsBytes } from "../input/character-file-input.ts";
import type { PrepareSoundEditResult } from "../sounds/sound-editing.ts";
import {
  type SoundRef,
  mergeSoundGroups,
  soundKey,
} from "../sounds/sound-edits.ts";
import type { CommandFile, Sound } from "../wasm/types.ts";
import {
  SOUND_ROLES,
  type SoundRole,
  nextSoundRef,
  readAttackSounds,
} from "./attack-sounds.ts";
import type { KnownAttack } from "./attack.ts";
import {
  CHAIN_MOMENTS,
  type Chain,
  type ChainMoment,
  addChain,
  chainTargets,
  readChains,
  removeChain,
  setChainOn,
} from "./chain.ts";
import { giveSound } from "./fighter-actions.ts";
import {
  type FighterContext,
  type FighterReading,
  make,
  makeButton,
  makeSelect,
  onceChosen,
} from "./fighter-context.ts";
import { momentName, soundRoleName } from "./fighter-text.ts";

export interface AttackDetails {
  readonly element: HTMLElement;
  render(
    reading: FighterReading,
    attack: KnownAttack,
    attacks: readonly KnownAttack[],
  ): void;
  destroy(): void;
}

/** The name of an attack: that of its command, else its number. */
export function titleOf({ state, commands }: KnownAttack): string {
  const names = [...new Set(commands.map((command) => command.name))];
  return names.length > 0 ? names.join(", ") : String(state.number);
}

export function createAttackDetails(
  context: FighterContext,
  say: (message: string) => void,
): AttackDetails {
  const element = make("div", "fighter-attacks__side");
  const failure = context.createError("fighter-sound", () => element.focus());
  const body = make("div", "fighter-attacks__details");
  element.tabIndex = -1;
  element.append(failure.element, body);
  let playing: string | null = null;
  let checking = false;

  function rerender(): void {
    const reading = context.read();
    if (reading !== null) last?.(reading);
  }
  let last: ((reading: FighterReading) => void) | null = null;

  // -- Sounds ----------------------------------------------------------------

  /** The sounds of the character as they stand, those of the session with them. */
  function soundGroups({ character, soundEdits }: CharacterDocument) {
    const { sounds = [] } = character;
    return mergeSoundGroups(sounds, soundEdits);
  }

  function findSound(doc: CharacterDocument, ref: SoundRef): Sound | undefined {
    return soundGroups(doc)
      .find((group) => group.index === ref.group)
      ?.sounds.find((sound) => sound.sample === ref.sample);
  }

  function listen(sound: Sound): void {
    const key = soundKey(sound);
    context.player.stop();
    const again = playing === key;
    playing = null;
    if (!again) start(sound, key);
    rerender();
  }

  function start(sound: Sound, key: string): void {
    try {
      context.player.play(sound, () => {
        playing = null;
        rerender();
      });
      playing = key;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      failure.show({ code: "import.sound", params: {}, detail });
    }
  }

  async function takeSound(
    attack: KnownAttack,
    role: SoundRole,
    file: File,
  ): Promise<void> {
    const before = context.read()?.doc;
    if (before === undefined || checking) return;
    checking = true;
    const { number } = attack.state;
    const { ref, kind } = nextSoundRef(
      before.character.stateDefs,
      number,
      role,
      soundGroups(before),
    );
    let result: PrepareSoundEditResult;
    try {
      const wav = await readFileAsBytes(file);
      result = await context.prepareSound(before, { kind, ...ref, wav });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result = { ok: false, error: message };
    } finally {
      checking = false;
    }
    if (!result.ok) {
      const detail = `${file.name}: ${result.error}`;
      failure.show({ code: "import.sound", params: {}, detail });
      return;
    }
    failure.clear();
    const doc = context.read()?.doc;
    if (doc === undefined || result.edit.kind === "delete") return;
    if (doc !== before) {
      // Checked against a file that is no longer: it may have this sound now.
      say(
        t(
          "sounds.changedMeanwhile",
          "The sounds changed while this was being checked. Try again.",
        ),
      );
      return;
    }
    const name = titleOf(attack);
    context.focusNext(`sound:${role}`);
    context.apply(
      giveSound(doc, number, role, result.edit),
      t("history.fighterSound", "sound of {{name}}", { name }),
    );
    say(
      t("fighter.sounds.given", "{{name}}, {{role}}: {{file}}.", {
        name,
        role: soundRoleName(role).toLowerCase(),
        file: file.name,
      }),
    );
  }

  function soundLine(
    doc: CharacterDocument,
    attack: KnownAttack,
    role: SoundRole,
    ref: SoundRef | null,
  ): HTMLElement {
    const line = make("div", "fighter-attacks__line");
    line.dataset.sound = role;
    const sound = ref === null ? undefined : findSound(doc, ref);
    const label = soundRoleName(role);
    line.append(make("span", "fighter-attacks__label", label));
    if (sound !== undefined) {
      const isPlaying = playing === soundKey(sound);
      const text = isPlaying
        ? t("fighter.sounds.stop", "Stop")
        : t("fighter.sounds.listen", "Listen");
      const play = makeButton("fighter-listen", "secondary", text);
      play.dataset.focus = `listen:${role}`;
      play.append(make("span", "visually-hidden", ` (${label})`));
      play.addEventListener("click", () => listen(sound));
      line.append(
        make("span", "fighter-picture__numbers", soundKey(sound)),
        play,
      );
    }
    const file = document.createElement("wuik-file-button");
    file.setAttribute("accept", ".wav,audio/wav,audio/x-wav");
    file.dataset.action = "fighter-give-sound";
    file.dataset.focus = `sound:${role}`;
    const choice =
      sound === undefined
        ? t("fighter.sounds.choose", "Choose a WAV file")
        : t("fighter.sounds.change", "Change it");
    file.append(choice, make("span", "visually-hidden", ` (${label})`));
    file.addEventListener("wuik-files-selected", (event) => {
      const { files } = (event as CustomEvent<{ files: File[] }>).detail;
      if (files[0] !== undefined) void takeSound(attack, role, files[0]);
    });
    line.append(file);
    return line;
  }

  function soundsOf({ doc }: FighterReading, attack: KnownAttack): HTMLElement {
    const block = make("div", "fighter-attacks__block");
    block.append(
      make(
        "h4",
        "fighter-attacks__heading",
        t("fighter.sounds.title", "Sounds"),
      ),
    );
    if (doc.files.sndIssue !== undefined) {
      block.append(
        make(
          "p",
          "fighter-panel__empty",
          t(
            "fighter.sounds.unreadable",
            "The sound file of this character could not be read: see the Sounds section.",
          ),
        ),
      );
      return block;
    }
    const sounds = readAttackSounds(
      doc.character.stateDefs,
      attack.state.number,
    );
    block.append(
      ...SOUND_ROLES.map((role) => soundLine(doc, attack, role, sounds[role])),
    );
    return block;
  }

  // -- What it goes on with --------------------------------------------------

  function changeCommands(commandFile: CommandFile, name: string): void {
    context.apply(
      { commandFile },
      t("history.fighterChain", "what follows {{name}}", { name }),
    );
  }

  function chainLine(
    file: CommandFile,
    attack: KnownAttack,
    chain: Chain,
    next: KnownAttack | undefined,
  ): HTMLElement {
    const line = make("div", "fighter-attacks__line");
    line.dataset.chain = String(chain.to);
    const name = next === undefined ? String(chain.to) : titleOf(next);
    const moment = makeSelect(
      "fighter-chain-on",
      "",
      CHAIN_MOMENTS.map((id) => [id, momentName(id)]),
      chain.on,
      () => {},
    );
    moment.removeAttribute("label");
    moment.setAttribute(
      "aria-label",
      t("fighter.chains.when", "When it can go on with {{name}}", { name }),
    );
    moment.dataset.focus = `chain-on:${chain.to}`;
    onceChosen(moment, (value) => {
      if (value === chain.on) return;
      changeCommands(
        setChainOn(file, chain, value as ChainMoment),
        titleOf(attack),
      );
    });
    const remove = makeButton(
      "fighter-remove-chain",
      "ghost",
      t("fighter.chains.remove", "Remove"),
    );
    remove.append(make("span", "visually-hidden", ` (${name})`));
    remove.addEventListener("click", () => {
      context.focusNext("chain-add");
      changeCommands(removeChain(file, chain), titleOf(attack));
    });
    line.append(make("span", "fighter-attacks__label", name), moment, remove);
    return line;
  }

  function chainsOf(
    { doc }: FighterReading,
    attack: KnownAttack,
    attacks: readonly KnownAttack[],
  ): HTMLElement | null {
    if (attack.form === "throw" || attack.form === "projectile") return null;
    const file = doc.commandFile;
    const chains = readChains(file, attack.state.number);
    const targets = chainTargets(attacks, attack, file);
    const block = make("div", "fighter-attacks__block");
    block.append(
      make(
        "h4",
        "fighter-attacks__heading",
        t("fighter.chains.title", "Goes on with"),
      ),
      ...chains.map((chain) =>
        chainLine(
          file,
          attack,
          chain,
          attacks.find((other) => other.state.number === chain.to),
        ),
      ),
    );
    if (targets.length === 0 && chains.length === 0) {
      block.append(
        make(
          "p",
          "fighter-panel__empty",
          t(
            "fighter.chains.none",
            "Make another attack from the same place, on the ground or in the air: this one can go on with it when it hits.",
          ),
        ),
      );
    }
    if (targets.length === 0) return block;
    const add = document.createElement("wuik-select");
    add.dataset.field = "fighter-chain-add";
    add.dataset.focus = "chain-add";
    add.setAttribute(
      "aria-label",
      t("fighter.chains.addLabel", "Another attack {{name}} goes on with", {
        name: titleOf(attack),
      }),
    );
    const none = document.createElement("option");
    none.value = "";
    none.textContent = t("fighter.chains.add", "Another attack…");
    add.append(none);
    for (const target of targets) {
      const option = document.createElement("option");
      option.value = String(target.state.number);
      option.textContent = `${titleOf(target)} (${target.commands[0].input})`;
      add.append(option);
    }
    add.setAttribute("value", "");
    onceChosen(add, (value) => {
      const target = targets.find((a) => String(a.state.number) === value);
      if (target === undefined) return;
      context.focusNext(`chain-on:${value}`);
      changeCommands(addChain(file, attack, target, "hit"), titleOf(attack));
      say(
        t(
          "fighter.chains.added",
          "When {{name}} hits, {{keys}} goes on with {{next}}.",
          {
            name: titleOf(attack),
            keys: target.commands[0].input,
            next: titleOf(target),
          },
        ),
      );
    });
    block.append(add);
    return block;
  }

  // -- The whole -------------------------------------------------------------

  function links({ state }: KnownAttack): HTMLElement {
    const row = make("div", "fighter-attacks__line");
    const number = String(state.number);
    const openState = makeButton(
      "fighter-open-state",
      "secondary",
      t("fighter.attacks.openState", "Open its state {{number}}", { number }),
    );
    openState.dataset.focus = `open-state:${number}`;
    openState.addEventListener("click", () => context.openState(state.number));
    const openAnimation = makeButton(
      "fighter-open-animation",
      "ghost",
      t("fighter.attacks.openAnimation", "Open its animation {{number}}", {
        number: String(state.anim),
      }),
    );
    openAnimation.addEventListener("click", () =>
      context.openAnimation(state.anim),
    );
    row.append(openState, openAnimation);
    return row;
  }

  return {
    element,
    render(reading, attack, attacks) {
      last = (now) => this.render(now, attack, attacks);
      const chains = chainsOf(reading, attack, attacks);
      body.replaceChildren(
        make("h3", "fighter-attacks__name", titleOf(attack)),
        soundsOf(reading, attack),
        links(attack),
      );
      if (chains !== null) body.lastElementChild?.before(chains);
    },
    destroy: () => failure.destroy(),
  };
}
