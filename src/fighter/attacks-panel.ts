// "2. Attacks": a kind, a name, a button, a strength, the pictures; the app
// makes the animations, the states, the command and what leads from one to the
// other. Under it, the attacks of the character, with the sounds of the chosen
// one and what it goes on with (attack-details.ts).
import { t } from "../i18n/i18n.ts";
import { createHelpHint } from "../ui/help-hint.ts";
import { createListRow } from "../ui/list-row.ts";
import type { ClsnBox } from "../wasm/types.ts";
import { createAttackDetails, titleOf } from "./attack-details.ts";
import {
  type AttackPlan,
  BLOCKS,
  BUTTONS,
  type Block,
  type Button,
  MOTIONS,
  type Motion,
  STRENGTHS,
  type Strength,
} from "./attack-plan.ts";
import {
  type AttackForm,
  type KnownAttack,
  attackInput,
  attackNumberIsFree,
  attackWithKeys,
  formOfKind,
  freeButton,
  knownAttacks,
  nextAttackNumber,
} from "./attack.ts";
import { readPictureBoxes } from "./box-assignment.ts";
import {
  type Picture,
  drawnBox,
  proposeBlow,
  proposeBodyBox,
  proposeHitBox,
} from "./boxes-from-pixels.ts";
import { makeAttack, waitingPictures, waitingUse } from "./fighter-actions.ts";
import {
  type FighterContext,
  type FighterPanel,
  type FighterReading,
  make,
  makeButton,
  makePanel,
  makeSelect,
} from "./fighter-context.ts";
import {
  attackName,
  blockName,
  buttonName,
  formName,
  motionName,
  strengthName,
} from "./fighter-text.ts";
import {
  ATTACK_KINDS,
  type AttackKind,
  type PictureRef,
  type WaitingUse,
} from "./places.ts";
import { refKey } from "./roster.ts";

/** A grab goes at least this far in front of the standing body. */
const GRAB_REACH = 20;

const MADE_TEXTS: Readonly<Record<AttackForm, string>> = {
  standing: "{{name}} is made: {{input}} plays it.",
  crouching: "{{name}} is made: {{input}} plays it while crouching.",
  air: "{{name}} is made: {{input}} plays it in the air.",
  throw:
    "{{name}} is made: {{input}} plays it near an opponent, both on the ground.",
  projectile: "{{name}} is made: {{input}} plays it, one at a time.",
};

/** What the maker chose; what is absent follows the pictures. */
interface Draft {
  kind?: AttackKind;
  name?: string;
  number?: number;
  button?: Button;
  motion?: Motion;
  strength: Strength;
  block?: Block;
  /** The pictures of the fighter ticked or unticked by hand. */
  ticked: Map<string, boolean>;
  /** The same for the pictures of what a projectile throws. */
  flying: Map<string, boolean>;
  /** The picture named as the blow. */
  blow?: string;
}

function emptyDraft(): Draft {
  return { strength: "light", ticked: new Map(), flying: new Map() };
}

/** An attack that throws something has a motion as a rule; a blow, its button alone. */
function usualMotion(kind: AttackKind): Motion {
  return kind === "projectile" ? "quarterForward" : "none";
}

/** A blow from the air comes from above, one made crouching is low: the custom of the genre. */
function usualBlock(kind: AttackKind): Block {
  if (kind === "air") return "standing";
  if (kind === "crouching") return "crouching";
  return "any";
}

export function createAttacksPanel(context: FighterContext): FighterPanel {
  const panel = makePanel("attacks");
  const form = make("div", "fighter-attack");
  const status = make("p", "fighter-panel__status");
  status.setAttribute("role", "status");
  const split = make("div", "fighter-attacks");
  const known = make("div", "fighter-attacks__list");
  const details = createAttackDetails(context, (message) => {
    status.textContent = message;
  });
  split.append(known, details.element);
  panel.body.append(form, status, split);
  let draft = emptyDraft();
  let selected: number | null = null;

  function kindOf(waiting: readonly PictureRef[]): AttackKind {
    if (draft.kind !== undefined) return draft.kind;
    const withPictures = ATTACK_KINDS.find((kind) =>
      waiting.some((ref) => waitingUse(ref) === kind),
    );
    return withPictures ?? "punch";
  }

  function chosen(
    waiting: readonly PictureRef[],
    use: WaitingUse,
  ): PictureRef[] {
    const ticked = use === "flying" ? draft.flying : draft.ticked;
    return waiting.filter(
      (ref) => ticked.get(refKey(ref)) ?? waitingUse(ref) === use,
    );
  }

  /** The place of the blow among the chosen pictures: the maker's, else the one that reaches the furthest; a throw ends on another picture than the one that grabs. */
  function blowAmong(
    pictures: readonly PictureRef[],
    kind: AttackKind,
  ): number {
    const named = pictures.findIndex((ref) => refKey(ref) === draft.blow);
    if (named !== -1) return named;
    const canGrab =
      kind === "throw" && pictures.length > 1
        ? pictures.slice(0, -1)
        : pictures;
    const drawn = canGrab.map((ref) => context.pictures.get(ref));
    if (drawn.some((picture) => picture === null)) return 0;
    return proposeBlow(drawn as Picture[]);
  }

  function rerender(): void {
    const reading = context.read();
    if (reading !== null) render(reading);
  }

  function nameField(kind: AttackKind): HTMLElement {
    const field = document.createElement("wuik-text-input");
    field.dataset.field = "fighter-attack-name";
    field.dataset.focus = "attack-name";
    field.setAttribute("label", t("fighter.attacks.name", "Name"));
    const name = draft.name ?? attackName(kind);
    field.setAttribute("value", name);
    field.addEventListener("wuik-input", (event) => {
      draft.name = (event as CustomEvent<{ value: string }>).detail.value;
    });
    return field;
  }

  function numberField(number: number): HTMLElement {
    const field = document.createElement("wuik-text-input");
    field.dataset.field = "fighter-attack-number";
    field.dataset.focus = "attack-number";
    field.setAttribute("type", "number");
    field.setAttribute("min", "0");
    field.setAttribute("step", "1");
    field.setAttribute(
      "label",
      t("fighter.attacks.number", "Number of its state and animation"),
    );
    field.setAttribute("value", String(number));
    field.addEventListener("wuik-change", (event) => {
      const { value } = (event as CustomEvent<{ value: string }>).detail;
      const parsed = Number(value);
      const isNumber =
        value.trim() !== "" && Number.isInteger(parsed) && parsed >= 0;
      draft.number = isNumber ? parsed : undefined;
      rerender();
    });
    return field;
  }

  /** The waiting pictures, those of the attack ticked: the fighter's, or those of what flies. */
  function pictureChoice(
    waiting: readonly PictureRef[],
    pictures: readonly PictureRef[],
    part: "fighter" | "flying",
    blow = -1,
  ): HTMLElement {
    const group = make("div", "fighter-attack__pictures");
    group.setAttribute("role", "group");
    const text =
      part === "flying"
        ? t("fighter.attacks.flying", "What flies, in order")
        : t("fighter.attacks.pictures", "Its pictures, in order");
    const caption = make("p", "fighter-attack__caption", text);
    caption.id = `fighter-attack-${part}`;
    const ticked = part === "flying" ? draft.flying : draft.ticked;
    group.setAttribute("aria-labelledby", caption.id);
    const list = make("ul", "fighter-pictures");
    for (const ref of waiting) {
      const key = refKey(ref);
      const index = pictures.findIndex((other) => refKey(other) === key);
      const item = make("li", "fighter-picture");
      const strikes = index !== -1 && index === blow;
      item.classList.toggle("fighter-picture--blow", strikes);
      const tick = document.createElement("wuik-checkbox");
      tick.dataset.focus = `tick:${part}:${key}`;
      tick.dataset.picture = key;
      tick.dataset.part = part;
      tick.toggleAttribute("checked", index !== -1);
      tick.setAttribute("label", context.nameOf(ref));
      tick.addEventListener("wuik-change", (event) => {
        const { checked } = (event as CustomEvent<{ checked: boolean }>).detail;
        ticked.set(key, checked);
        rerender();
      });
      item.append(context.thumbnail(ref), tick);
      list.append(item);
    }
    group.append(caption, list);
    return group;
  }

  /** A list of the form: choosing draws the form again, since what is proposed follows it. */
  function choiceField<T extends string>(
    name: string,
    label: string,
    options: readonly (readonly [T, string])[],
    value: T,
    take: (value: T) => void,
  ): HTMLElement {
    const select = makeSelect(
      `fighter-attack-${name}`,
      label,
      options,
      value,
      (chosenValue) => {
        take(chosenValue as T);
        rerender();
      },
    );
    select.dataset.focus = `attack-${name}`;
    return select;
  }

  /** What is chosen, or proposed, in the form. */
  interface Choice {
    kind: AttackKind;
    pictures: PictureRef[];
    flying: PictureRef[];
    blow: number;
    motion: Motion;
    button: Button;
    block: Block;
    number: number;
  }

  function readChoice(
    { doc }: FighterReading,
    waiting: readonly PictureRef[],
    attacks: readonly KnownAttack[],
  ): Choice {
    const kind = kindOf(waiting);
    const pictures = chosen(waiting, kind);
    const motion = draft.motion ?? usualMotion(kind);
    const { animations, stateDefs } = doc.character;
    return {
      kind,
      pictures,
      flying: kind === "projectile" ? chosen(waiting, "flying") : [],
      blow: blowAmong(pictures, kind),
      motion,
      button: draft.button ?? freeButton(attacks, kind, motion),
      block: draft.block ?? usualBlock(kind),
      number: draft.number ?? nextAttackNumber(kind, animations, stateDefs),
    };
  }

  function blowLabel(kind: AttackKind): string {
    switch (kind) {
      case "throw":
        return t("fighter.attacks.grab", "The picture that grabs");
      case "projectile":
        return t("fighter.attacks.letsGo", "The picture that lets it go");
      default:
        return t("fighter.attacks.blow", "The picture that hits");
    }
  }

  function fieldsOf(choice: Choice): HTMLElement {
    const { kind, pictures, blow } = choice;
    const fields = make("div", "fighter-attack__fields");
    fields.append(
      choiceField(
        "kind",
        t("fighter.attacks.kind", "Kind"),
        ATTACK_KINDS.map((id) => [id, attackName(id)]),
        kind,
        (value) => {
          // What was proposed for the other kind goes; the name typed stays.
          draft = { ...emptyDraft(), name: draft.name, kind: value };
        },
      ),
      nameField(kind),
      choiceField(
        "button",
        t("fighter.attacks.button", "Button"),
        BUTTONS.map((id) => [id, buttonName(id)]),
        choice.button,
        (value) => {
          draft.button = value;
        },
      ),
      choiceField(
        "motion",
        t("fighter.attacks.motion", "Motion before the button"),
        MOTIONS.map((id) => [id, motionName(id)]),
        choice.motion,
        (value) => {
          draft.motion = value;
        },
      ),
      choiceField(
        "strength",
        t("fighter.attacks.strength", "Strength"),
        STRENGTHS.map((id) => [id, strengthName(id)]),
        draft.strength,
        (value) => {
          draft.strength = value;
        },
      ),
    );
    if (kind !== "throw") {
      fields.append(
        choiceField(
          "block",
          t("fighter.attacks.block", "Blocked"),
          BLOCKS.map((id) => [id, blockName(id)]),
          choice.block,
          (value) => {
            draft.block = value;
          },
        ),
      );
    }
    if (pictures.length > 0) {
      fields.append(
        choiceField(
          "blow",
          blowLabel(kind),
          pictures.map((ref) => [refKey(ref), context.nameOf(ref)]),
          refKey(pictures[blow]),
          (value) => {
            draft.blow = value;
          },
        ),
      );
    }
    fields.append(numberField(choice.number));
    return fields;
  }

  function renderForm(
    reading: FighterReading,
    attacks: readonly KnownAttack[],
  ): void {
    form.replaceChildren();
    const waiting = waitingPictures(reading.doc);
    if (waiting.length === 0) {
      form.append(
        make(
          "p",
          "fighter-panel__empty",
          t(
            "fighter.attacks.noPicture",
            "To make an attack, add its pictures in part 1 and say what they are: a punch, a kick, a crouching attack, a throw, a projectile…",
          ),
        ),
      );
      return;
    }
    const choice = readChoice(reading, waiting, attacks);
    const button = makeButton(
      "fighter-make-attack",
      "secondary",
      t("fighter.attacks.make", "Make the attack"),
    );
    button.dataset.focus = "make-attack";
    button.addEventListener("click", () => createAttack(choice));
    const actions = make("div", "fighter-attack__actions");
    actions.append(
      button,
      createHelpHint(
        t("fighter.attacks.helpLabel", "Help: what is made"),
        t(
          "fighter.attacks.help",
          "The animation with its boxes, the states that play it, the command, and the line that leads from the command to the state. An attack ends as it began: standing, crouching, or by landing. A throw also has the state of the one thrown, who falls and gets up by its own means; a projectile, its flight and its end. Each can be changed in its own section.",
        ),
      ),
    );
    form.append(
      pictureChoice(waiting, choice.pictures, "fighter", choice.blow),
    );
    if (choice.kind === "projectile") {
      form.append(pictureChoice(waiting, choice.flying, "flying"));
    }
    form.append(fieldsOf(choice), actions);
  }

  function refuse(message: string): void {
    status.textContent = message;
  }

  /** The body box of a picture: the one it has elsewhere, else the one its pixels propose. */
  function bodyBoxes(reading: FighterReading): (ref: PictureRef) => ClsnBox[] {
    const held = new Map(
      readPictureBoxes(reading.doc.character.animations).map((entry) => [
        refKey(entry.ref),
        entry.clsn2,
      ]),
    );
    return (ref) => {
      const already = held.get(refKey(ref));
      if (already !== undefined && already.length > 0) return already;
      const picture = context.pictures.get(ref);
      const proposed = picture === null ? null : proposeBodyBox(picture);
      return proposed === null ? [] : [proposed];
    };
  }

  /** Why the attack cannot be made as it is chosen, or `null`. */
  function problemOf(
    { doc }: FighterReading,
    choice: Choice,
    known: readonly KnownAttack[],
  ): string | null {
    const { kind, number } = choice;
    if (choice.pictures.length === 0) {
      return t("fighter.attacks.choose", "Tick at least one picture first.");
    }
    if (kind === "projectile" && choice.flying.length === 0) {
      return t(
        "fighter.attacks.chooseFlying",
        "Tick the picture that flies first.",
      );
    }
    const { animations, stateDefs } = doc.character;
    if (!attackNumberIsFree(kind, number, animations, stateDefs)) {
      return t(
        "fighter.attacks.numberTaken",
        "Number {{number}} is already a state or an animation, or one of those after it this attack needs: choose another.",
        { number: String(number) },
      );
    }
    const input = attackInput(choice.motion, choice.button);
    const same = attackWithKeys(known, formOfKind(kind), input);
    if (same === undefined) return null;
    return t(
      "fighter.attacks.keysTaken",
      "{{input}} already plays {{name}} from the same place: choose another button or another motion.",
      { input, name: titleOf(same) },
    );
  }

  /** Where the blow reaches out, or `null` when nothing is drawn on it. A grab reaches a little further than a body, or no one would be near enough. */
  function hitBoxOf(reading: FighterReading, { kind, pictures, blow }: Choice) {
    const picture = context.pictures.get(pictures[blow]);
    const [stand] = reading.roster.get("stand")?.own ?? [];
    const standing = stand === undefined ? null : context.pictures.get(stand);
    const hit = picture === null ? null : proposeHitBox(picture, standing);
    if (hit === null || kind !== "throw") return hit;
    const right = Math.max(hit.box.right, hit.box.left + GRAB_REACH);
    return { ...hit, box: { ...hit.box, right } };
  }

  /** What flies, each picture hitting where it is drawn; `null` when one is empty. */
  function flightOf(
    flying: readonly PictureRef[],
  ): AttackPlan["flight"] | null {
    const boxes = new Map<string, ClsnBox>();
    for (const ref of flying) {
      const picture = context.pictures.get(ref);
      const box = picture === null ? null : drawnBox(picture);
      if (box === null) return null;
      boxes.set(refKey(ref), box);
    }
    return {
      pictures: flying,
      drawnBox: (ref) => {
        const box = boxes.get(refKey(ref));
        if (box === undefined) throw new Error(`no box for ${refKey(ref)}`);
        return box;
      },
    };
  }

  function madeText(form: AttackForm, name: string, input: string): string {
    return t(`fighter.made.${form}`, MADE_TEXTS[form], { name, input });
  }

  function createAttack(choice: Choice): void {
    const reading = context.read();
    if (reading === null) return;
    const { doc } = reading;
    const known = knownAttacks(doc.character.stateDefs, doc.commandFile);
    const problem = problemOf(reading, choice, known);
    if (problem !== null) {
      refuse(problem);
      return;
    }
    const { kind, number } = choice;
    const hit = hitBoxOf(reading, choice);
    const flight = kind === "projectile" ? flightOf(choice.flying) : undefined;
    if (hit === null || flight === null) {
      refuse(
        t(
          "fighter.attacks.nothingDrawn",
          "Nothing is drawn on one of the pictures: choose another.",
        ),
      );
      return;
    }
    const name = (draft.name ?? "").trim() || attackName(kind);
    const { change, attack } = makeAttack(doc, {
      kind,
      name,
      number,
      pictures: choice.pictures,
      blow: choice.blow,
      hitBox: hit.box,
      bodyBox: bodyBoxes(reading),
      motion: choice.motion,
      button: choice.button,
      strength: draft.strength,
      block: choice.block,
      flight,
    });
    draft = emptyDraft();
    selected = number;
    context.focusNext(`open-state:${number}`);
    context.apply(
      change,
      t("history.fighterAttack", "attack {{name}}", { name }),
    );
    const form = formOfKind(kind);
    const { input } = attack.command;
    const said = [madeText(form, name, input)];
    const far =
      form === "throw" ? attackWithKeys(known, "standing", input) : undefined;
    if (far !== undefined) {
      said.push(
        t(
          "fighter.attacks.farAway",
          "Further away, the same keys play {{name}}.",
          { name: titleOf(far) },
        ),
      );
    }
    said.push(boxText(kind, hit.reachesOut));
    status.textContent = said.join(" ");
  }

  function boxText(kind: AttackKind, reachesOut: boolean): string {
    if (kind === "projectile") {
      return t(
        "fighter.attacks.boxFlies",
        "What flies hits where it is drawn: see its box in part 3.",
      );
    }
    if (reachesOut) {
      return t(
        "fighter.attacks.boxFound",
        "Its hit box is where the picture reaches out: see it in part 3.",
      );
    }
    return t(
      "fighter.attacks.boxGuessed",
      "The picture does not reach out more than standing: its hit box was put in front of the body, move it in part 3.",
    );
  }

  /** The attack shown beside the list: the one chosen, else the last. */
  function shownAmong(attacks: readonly KnownAttack[]): KnownAttack {
    const chosenOne = attacks.find((a) => a.state.number === selected);
    return chosenOne ?? attacks[attacks.length - 1];
  }

  function attackRow(attack: KnownAttack, shown: KnownAttack): HTMLElement {
    const { state, form, commands } = attack;
    const row = createListRow({
      className: "fighter-attacks__row",
      text: titleOf(attack),
      selected: attack === shown,
    });
    row.dataset.attack = String(state.number);
    row.dataset.focus = `attack-row:${state.number}`;
    const keys =
      commands.length > 0
        ? commands.map((command) => command.input).join(" · ")
        : t("fighter.attacks.noCommand", "no command leads to it");
    const what = make("span", "", `${formName(form)} · ${keys}`);
    what.slot = "secondary";
    row.append(what);
    row.addEventListener("click", () => {
      selected = state.number;
      rerender();
      known
        .querySelector<HTMLElement>(`[data-attack="${state.number}"]`)
        ?.focus();
    });
    return row;
  }

  function renderKnown(attacks: readonly KnownAttack[]): void {
    split.hidden = attacks.length === 0;
    if (attacks.length === 0) {
      known.replaceChildren();
      return;
    }
    const shown = shownAmong(attacks);
    known.replaceChildren(...attacks.map((attack) => attackRow(attack, shown)));
    const reading = context.read();
    if (reading !== null) details.render(reading, shown, attacks);
  }

  function render(reading: FighterReading): void {
    // Drawn again on its own (a box ticked): the control that has the focus keeps it.
    const focused = (document.activeElement as HTMLElement | null)?.dataset
      ?.focus;
    const hadFocus = panel.element.contains(document.activeElement);
    panel.setText(
      t("fighter.attacks.title", "2. Attacks"),
      t(
        "fighter.attacks.hint",
        "Say what kind of attack it is, name it, choose its button and its strength: the app makes the rest.",
      ),
    );
    const attacks = knownAttacks(
      reading.doc.character.stateDefs,
      reading.doc.commandFile,
    );
    renderForm(reading, attacks);
    renderKnown(attacks);
    if (!hadFocus || focused === undefined) return;
    panel.element
      .querySelector<HTMLElement>(`[data-focus="${focused}"]`)
      ?.focus();
  }

  return {
    element: panel.element,
    render,
    // Only a picture waiting in the sheet for its attack is measured here.
    picturesCame(reading) {
      if (waitingPictures(reading.doc).length > 0) render(reading);
    },
    destroy: () => details.destroy(),
  };
}
