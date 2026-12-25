// The words around each section: title, one-sentence description (the novice
// help of the header card), optional contextual help and the group labels.
// Defaults are the English catalog entries.
import { t } from "../i18n/i18n.ts";
import type { SectionGroupId, SectionId } from "./sections.ts";

interface SectionDefaults {
  title: string;
  description: string;
  help?: string;
}

const DEFAULTS: Record<SectionId, SectionDefaults> = {
  identity: {
    title: "Identity",
    description: "Name, author and the files that make up the character.",
  },
  fighter: {
    title: "Fighter",
    description:
      "Make a fighter from your pictures: animations, boxes, attacks and portraits, with no number to know.",
    help: "Everything made here is an ordinary sprite, animation, state or command: you find it, and change it, in the other sections.",
  },
  sprites: {
    title: "Sprites",
    description: "Browse, import, replace and delete the character's images.",
  },
  sounds: {
    title: "Sounds",
    description:
      "Listen to the sounds the character can play, and import, replace or delete them.",
  },
  palettes: {
    title: "Palettes",
    description: "Recolour the character and save a palette file.",
  },
  states: {
    title: "States",
    description:
      "Describe what the character does in each state: standing, jumping, attacking.",
    help: "A state describes what the character does at a given moment. Its controllers run every frame while the character is in that state. In the files, a state is written as a StateDef.",
  },
  commands: {
    title: "Commands",
    description: "Define the button sequences that trigger moves.",
  },
  animations: {
    title: "Animations",
    description: "Edit frames and their collision boxes.",
    help: "A hit box is where an attack touches; a hurt box is where the character can be hit. In the files they are called Clsn1 and Clsn2.",
  },
  output: {
    title: "Save",
    description: "Review the problems found, then save the character files.",
  },
};

export function sectionTitle(id: SectionId): string {
  return t(`sections.${id}.title`, DEFAULTS[id].title);
}

export function sectionDescription(id: SectionId): string {
  return t(`sections.${id}.description`, DEFAULTS[id].description);
}

/** The contextual explanation shown behind the header's "?" button, if the section has one. */
export function sectionHelp(id: SectionId): string | undefined {
  const help = DEFAULTS[id].help;
  return help === undefined ? undefined : t(`sections.${id}.help`, help);
}

/** The label of the "?" button, naming what it explains. */
export function sectionHelpLabel(id: SectionId): string {
  return t("sections.helpLabel", "Help: {{section}}", {
    section: sectionTitle(id),
  });
}

const GROUP_DEFAULTS: Record<SectionGroupId, string> = {
  character: "Character",
  resources: "Resources",
  logic: "Logic",
  output: "Output",
};

export function groupLabel(id: SectionGroupId): string {
  return t(`nav.group.${id}`, GROUP_DEFAULTS[id]);
}
