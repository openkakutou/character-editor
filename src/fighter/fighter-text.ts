// The maker's words of the Fighter section: places, attacks, keys, strengths.
import { t } from "../i18n/i18n.ts";
import type { Button, Motion, Strength } from "./attack.ts";
import type { AttackKind, PictureRef, PlaceId } from "./places.ts";
import type { PortraitId } from "./portrait.ts";
import type { Roster } from "./roster.ts";
import { sameRef } from "./roster.ts";

const PLACE_NAMES: Readonly<Record<PlaceId, string>> = {
  stand: "Standing",
  walk: "Walking",
  run: "Running",
  crouch: "Crouching",
  jump: "Jumping",
  guard: "Blocking",
  hit: "Hit",
  crouchHit: "Hit while crouching",
  fall: "Falling",
  lying: "Lying",
  getUp: "Getting up",
};

const KIND_NAMES: Readonly<Record<AttackKind, string>> = {
  punch: "Punch",
  kick: "Kick",
  special: "Special move",
};

const MOTION_NAMES: Readonly<Record<Motion, string>> = {
  none: "No motion: the button alone",
  quarterForward: "Down, down-forward, forward",
  quarterBack: "Down, down-back, back",
  dragon: "Forward, down, down-forward",
  forwardTwice: "Forward twice",
};

const STRENGTH_NAMES: Readonly<Record<Strength, string>> = {
  light: "Light",
  medium: "Medium",
  heavy: "Heavy",
};

const PORTRAIT_NAMES: Readonly<Record<PortraitId, string>> = {
  small: "Small portrait",
  large: "Large portrait",
};

export function placeName(id: PlaceId): string {
  return t(`fighter.place.${id}`, PLACE_NAMES[id]);
}

export function kindName(kind: AttackKind): string {
  return t(`fighter.kind.${kind}`, KIND_NAMES[kind]);
}

export function motionName(motion: Motion): string {
  return t(`fighter.motion.${motion}`, MOTION_NAMES[motion]);
}

export function strengthName(strength: Strength): string {
  return t(`fighter.strength.${strength}`, STRENGTH_NAMES[strength]);
}

export function portraitName(id: PortraitId): string {
  return t(`fighter.portrait.${id}`, PORTRAIT_NAMES[id]);
}

export function buttonName(button: Button): string {
  return button.toUpperCase();
}

export function numbersText(ref: PictureRef): string {
  return `${ref.group}, ${ref.image}`;
}

/** "Walking 2": the picture by the place it was given to, or `null` when it has none. */
export function pictureNameIn(roster: Roster, ref: PictureRef): string | null {
  for (const [id, reading] of roster) {
    const index = reading.own.findIndex((own) => sameRef(own, ref));
    if (index === -1) continue;
    return t("fighter.pictureName", "{{place}} {{index}}", {
      place: placeName(id),
      index: String(index + 1),
    });
  }
  return null;
}
