import { t } from "../i18n/i18n.ts";
// "2. Attacks": a name, a button, a strength, the pictures; the app makes the
// animation, the state, the command and what leads from one to the other.
import { createHelpHint } from "../ui/help-hint.ts";
import type { ClsnBox } from "../wasm/types.ts";
import {
  BUTTONS,
  type Button,
  type KnownAttack,
  MOTIONS,
  type Motion,
  STRENGTHS,
  type Strength,
  knownAttacks,
  nextAttackNumber,
} from "./attack.ts";
import { readPictureBoxes } from "./box-assignment.ts";
import {
  type Picture,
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
  makeThumbnail,
} from "./fighter-context.ts";
import {
  buttonName,
  kindName,
  motionName,
  strengthName,
} from "./fighter-text.ts";
import { ATTACK_KINDS, type AttackKind, type PictureRef } from "./places.ts";
import { refKey } from "./roster.ts";

/** What the maker chose; what is absent follows the pictures. */
interface Draft {
  kind?: AttackKind;
  name?: string;
  number?: number;
  button: Button;
  motion: Motion;
  strength: Strength;
  /** The pictures ticked or unticked by hand. */
  ticked: Map<string, boolean>;
  /** The picture named as the blow. */
  blow?: string;
}

function emptyDraft(): Draft {
  return {
    button: "x",
    motion: "none",
    strength: "light",
    ticked: new Map(),
  };
}

export function createAttacksPanel(context: FighterContext): FighterPanel {
  const panel = makePanel("attacks");
  const form = make("div", "fighter-attack");
  const status = make("p", "fighter-panel__status");
  status.setAttribute("role", "status");
  const known = make("ul", "fighter-attacks");
  panel.body.append(form, status, known);
  let draft = emptyDraft();

  function kindOf(waiting: readonly PictureRef[]): AttackKind {
    if (draft.kind !== undefined) return draft.kind;
    const withPictures = ATTACK_KINDS.find((kind) =>
      waiting.some((ref) => waitingUse(ref) === kind),
    );
    return withPictures ?? "punch";
  }

  function chosen(
    waiting: readonly PictureRef[],
    kind: AttackKind,
  ): PictureRef[] {
    return waiting.filter(
      (ref) => draft.ticked.get(refKey(ref)) ?? waitingUse(ref) === kind,
    );
  }

  /** The place of the blow among the chosen pictures: the maker's, else the one that reaches the furthest. */
  function blowAmong(pictures: readonly PictureRef[]): number {
    const named = pictures.findIndex((ref) => refKey(ref) === draft.blow);
    if (named !== -1) return named;
    const drawn = pictures.map((ref) => context.pictures.get(ref));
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
    field.setAttribute("value", draft.name ?? kindName(kind));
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

  function pictureChoice(
    waiting: readonly PictureRef[],
    pictures: readonly PictureRef[],
    blow: number,
  ): HTMLElement {
    const group = make("div", "fighter-attack__pictures");
    group.setAttribute("role", "group");
    const caption = make(
      "p",
      "fighter-attack__caption",
      t("fighter.attacks.pictures", "Its pictures, in order"),
    );
    caption.id = "fighter-attack-pictures";
    group.setAttribute("aria-labelledby", caption.id);
    const list = make("ul", "fighter-pictures");
    for (const ref of waiting) {
      const key = refKey(ref);
      const index = pictures.findIndex((other) => refKey(other) === key);
      const item = make("li", "fighter-picture");
      item.classList.toggle("fighter-picture--blow", index === blow);
      const tick = document.createElement("wuik-checkbox");
      tick.dataset.focus = `tick:${key}`;
      tick.dataset.picture = key;
      tick.toggleAttribute("checked", index !== -1);
      tick.setAttribute("label", context.nameOf(ref));
      tick.addEventListener("wuik-change", (event) => {
        const { checked } = (event as CustomEvent<{ checked: boolean }>).detail;
        draft.ticked.set(key, checked);
        rerender();
      });
      item.append(
        makeThumbnail(context.pictures.get(ref), context.drawPixels),
        tick,
      );
      list.append(item);
    }
    group.append(caption, list);
    return group;
  }

  function renderForm(reading: FighterReading): void {
    form.replaceChildren();
    const waiting = waitingPictures(reading.doc);
    if (waiting.length === 0) {
      form.append(
        make(
          "p",
          "fighter-panel__empty",
          t(
            "fighter.attacks.noPicture",
            "To make an attack, add its pictures in part 1 and say they are a punch, a kick or a special move.",
          ),
        ),
      );
      return;
    }
    const kind = kindOf(waiting);
    const pictures = chosen(waiting, kind);
    const blow = blowAmong(pictures);
    const { animations, stateDefs } = reading.doc.character;
    const number =
      draft.number ?? nextAttackNumber(kind, animations, stateDefs);

    const fields = make("div", "fighter-attack__fields");
    const kindSelect = makeSelect(
      "fighter-attack-kind",
      t("fighter.attacks.kind", "Kind"),
      ATTACK_KINDS.map((id) => [id, kindName(id)]),
      kind,
      (value) => {
        draft.kind = value as AttackKind;
        draft.number = undefined;
        draft.ticked.clear();
        rerender();
      },
    );
    kindSelect.dataset.focus = "attack-kind";
    const buttonSelect = makeSelect(
      "fighter-attack-button",
      t("fighter.attacks.button", "Button"),
      BUTTONS.map((id) => [id, buttonName(id)]),
      draft.button,
      (value) => {
        draft.button = value as Button;
      },
    );
    const motionSelect = makeSelect(
      "fighter-attack-motion",
      t("fighter.attacks.motion", "Motion before the button"),
      MOTIONS.map((id) => [id, motionName(id)]),
      draft.motion,
      (value) => {
        draft.motion = value as Motion;
      },
    );
    const strengthSelect = makeSelect(
      "fighter-attack-strength",
      t("fighter.attacks.strength", "Strength"),
      STRENGTHS.map((id) => [id, strengthName(id)]),
      draft.strength,
      (value) => {
        draft.strength = value as Strength;
      },
    );
    fields.append(
      kindSelect,
      nameField(kind),
      buttonSelect,
      motionSelect,
      strengthSelect,
    );
    if (pictures.length > 0) {
      const blowSelect = makeSelect(
        "fighter-attack-blow",
        t("fighter.attacks.blow", "The picture that hits"),
        pictures.map((ref) => [refKey(ref), context.nameOf(ref)]),
        refKey(pictures[blow]),
        (value) => {
          draft.blow = value;
          rerender();
        },
      );
      blowSelect.dataset.focus = "attack-blow";
      fields.append(blowSelect);
    }
    fields.append(numberField(number));

    const make_ = makeButton(
      "fighter-make-attack",
      "secondary",
      t("fighter.attacks.make", "Make the attack"),
    );
    make_.dataset.focus = "make-attack";
    make_.addEventListener("click", () =>
      createAttack(kind, pictures, blow, number),
    );
    const actions = make("div", "fighter-attack__actions");
    actions.append(
      make_,
      createHelpHint(
        t("fighter.attacks.helpLabel", "Help: what is made"),
        t(
          "fighter.attacks.help",
          "The animation with its boxes, the state that plays it, hits and comes back to standing, the command, and the line that leads from the command to the state. Each can be changed in its own section.",
        ),
      ),
    );
    form.append(pictureChoice(waiting, pictures, blow), fields, actions);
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

  function createAttack(
    kind: AttackKind,
    pictures: readonly PictureRef[],
    blow: number,
    number: number,
  ): void {
    const reading = context.read();
    if (reading === null) return;
    if (pictures.length === 0) {
      refuse(t("fighter.attacks.choose", "Tick at least one picture first."));
      return;
    }
    const { animations, stateDefs } = reading.doc.character;
    const taken =
      animations.some((a) => a.number === number) ||
      stateDefs.some((s) => s.number === number);
    if (taken) {
      refuse(
        t(
          "fighter.attacks.numberTaken",
          "Number {{number}} is already a state or an animation: choose another.",
          { number: String(number) },
        ),
      );
      return;
    }
    const picture = context.pictures.get(pictures[blow]);
    const [stand] = reading.roster.get("stand")?.own ?? [];
    const standing = stand === undefined ? null : context.pictures.get(stand);
    const hit = picture === null ? null : proposeHitBox(picture, standing);
    if (hit === null) {
      refuse(
        t(
          "fighter.attacks.nothingDrawn",
          "Nothing is drawn on the picture that hits: choose another.",
        ),
      );
      return;
    }
    const name = (draft.name ?? kindName(kind)).trim() || kindName(kind);
    const { change, attack } = makeAttack(reading.doc, {
      name,
      number,
      pictures,
      blow,
      hitBox: hit.box,
      bodyBox: bodyBoxes(reading),
      motion: draft.motion,
      button: draft.button,
      strength: draft.strength,
    });
    draft = emptyDraft();
    context.focusNext(`open-state:${number}`);
    context.apply(
      change,
      t("history.fighterAttack", "attack {{name}}", { name }),
    );
    const made = t(
      "fighter.attacks.made",
      "{{name}} is made: {{input}} plays it.",
      { name, input: attack.command.input },
    );
    const where = hit.reachesOut
      ? t(
          "fighter.attacks.boxFound",
          "Its hit box is where the picture reaches out: see it in part 3.",
        )
      : t(
          "fighter.attacks.boxGuessed",
          "The picture does not reach out more than standing: its hit box was put in front of the body, move it in part 3.",
        );
    status.textContent = `${made} ${where}`;
  }

  function attackRow({ state, commands }: KnownAttack): HTMLElement {
    const number = String(state.number);
    const row = make("li", "fighter-attacks__row");
    row.dataset.attack = number;
    const keys = commands.map((command) => command.input).join(" · ");
    const names = [...new Set(commands.map((command) => command.name))];
    const title = names.length > 0 ? names.join(", ") : `${number}`;
    row.append(
      make("strong", "fighter-attacks__name", title),
      make(
        "span",
        "fighter-attacks__keys",
        commands.length > 0
          ? keys
          : t("fighter.attacks.noCommand", "no command leads to it"),
      ),
    );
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

  function render(reading: FighterReading): void {
    // Drawn again on its own (a box ticked): the control that has the focus keeps it.
    const focused = (document.activeElement as HTMLElement | null)?.dataset
      ?.focus;
    const hadFocus = panel.element.contains(document.activeElement);
    panel.setText(
      t("fighter.attacks.title", "2. Attacks"),
      t(
        "fighter.attacks.hint",
        "Name the attack, choose its button and its strength: the app makes the rest.",
      ),
    );
    renderForm(reading);
    const attacks = knownAttacks(
      reading.doc.character.stateDefs,
      reading.doc.commandFile,
    );
    known.replaceChildren(...attacks.map(attackRow));
    known.hidden = attacks.length === 0;
    if (!hadFocus || focused === undefined) return;
    panel.element
      .querySelector<HTMLElement>(`[data-focus="${focused}"]`)
      ?.focus();
  }

  return { element: panel.element, render };
}
