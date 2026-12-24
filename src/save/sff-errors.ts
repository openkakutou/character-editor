// The refusals of `character`'s `saveSff` in words for a creator: which sprite,
// why, and what to do. The library names the sprite as `sprite (group G, image
// I): <reason>`; the reasons it has are in its `save_sff.go`, `save_sff_v1.go`
// and `save_sff_v2.go`. A reason this does not know is shown as the library
// worded it, behind the sprite's name.
import { t } from "../i18n/i18n.ts";

const NAMED = /^sprite \(group (-?\d+), image (-?\d+)\): ([\s\S]*)$/;

export function explainSffRefusal(message: string): string {
  const named = NAMED.exec(message);
  if (named === null) return message;
  const [, group, image, reason] = named;
  const sprite = { group, image };

  if (
    reason.includes("so its colours must be colours of the character's palette")
  ) {
    return t(
      "sffRefusal.characterPalette",
      "Sprite {{group}}, {{image}} is drawn with the character's palette (its palette files recolour it), and the new picture has colours that palette does not hold. Redraw it with the colours of the palette (an indexed PNG made with it), or import it under another sprite number.",
      sprite,
    );
  }
  if (
    reason.includes(
      "a palette the player chooses, so its colours must be colours of that palette",
    )
  ) {
    return t(
      "sffRefusal.chosenPalette",
      "Sprite {{group}}, {{image}} is drawn with a palette the player can choose, so its picture can only use the colours of that palette. Redraw it with them.",
      sprite,
    );
  }
  const colours = /^the image has (\d+) colours, a v1 sheet holds 255/.exec(
    reason,
  );
  if (colours !== null) {
    return t(
      "sffRefusal.tooManyColours",
      "Sprite {{group}}, {{image}}: the image has {{count}} colours and this sprite sheet holds 255 and a transparent one. Reduce its colours (an indexed PNG of at most 255 colours), then import it again.",
      { ...sprite, count: colours[1] },
    );
  }
  if (reason.startsWith("the image needs true colour")) {
    return t(
      "sffRefusal.trueColour",
      "Sprite {{group}}, {{image}}: the image needs true colour (semi-transparent pixels, or more than 255 colours) and this sprite sheet has none. Make every pixel opaque or fully transparent and keep at most 255 colours, then import it again.",
      sprite,
    );
  }
  const full = /^a v1 sheet holds at most (\d+) sprites/.exec(reason);
  if (full !== null) {
    return t(
      "sffRefusal.full",
      "Sprite {{group}}, {{image}}: this sprite sheet is full (at most {{count}} sprites). Delete a sprite first.",
      { ...sprite, count: full[1] },
    );
  }
  if (
    reason.startsWith("it cannot keep its picture after the edit") ||
    reason.startsWith("it cannot keep the palette it is drawn with") ||
    reason.startsWith("it cannot be drawn with the palette of the character") ||
    reason.includes("so its colours must be colours of that palette")
  ) {
    return t(
      "sffRefusal.sharedPalette",
      "Sprite {{group}}, {{image}} shares its palette with the sprite you changed, and cannot keep its picture after this change. Import the changed sprite with colours the sheet already uses, or leave it as it was.",
      sprite,
    );
  }
  return t("sffRefusal.other", "Sprite {{group}}, {{image}}: {{reason}}.", {
    ...sprite,
    reason,
  });
}
