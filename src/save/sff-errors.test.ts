import { beforeAll, describe, expect, it } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import { explainSffRefusal } from "./sff-errors.ts";

beforeAll(async () => {
  await initAppI18n();
});

describe("explainSffRefusal", () => {
  it("says what to do when the new colours are not those of the character's palette", () => {
    expect(
      explainSffRefusal(
        "sprite (group 0, image 0): a palette file replaces the palette of this sprite, so its colours must be colours of the character's palette",
      ),
    ).toBe(
      "Sprite 0, 0 is drawn with the character's palette (its palette files recolour it), and the new picture has colours that palette does not hold. Redraw it with the colours of the palette (an indexed PNG made with it), or import it under another sprite number.",
    );
  });

  it("gives the colour count and the limit when a version 1 sheet cannot hold the image", () => {
    expect(
      explainSffRefusal(
        "sprite (group 3, image 1): the image has 400 colours, a v1 sheet holds 255 and a transparent one (Ikemen GO does not read true colour in a v1 sheet): reduce its colours first",
      ),
    ).toBe(
      "Sprite 3, 1: the image has 400 colours and this sprite sheet holds 255 and a transparent one. Reduce its colours (an indexed PNG of at most 255 colours), then import it again.",
    );
  });

  it("says what to do about partial transparency in a sheet with no true colour", () => {
    expect(
      explainSffRefusal(
        "sprite (group 1, image 0): the image needs true colour (partial transparency or more than 255 colours) and a sheet of version 2.00 has none; MUGEN 1.0 reads no PNG sprite",
      ),
    ).toBe(
      "Sprite 1, 0: the image needs true colour (semi-transparent pixels, or more than 255 colours) and this sprite sheet has none. Make every pixel opaque or fully transparent and keep at most 255 colours, then import it again.",
    );
  });

  it("says that a palette the player chooses holds only its own colours", () => {
    expect(
      explainSffRefusal(
        "sprite (group 1, image 1): it is drawn with a palette the player chooses, so its colours must be colours of that palette",
      ),
    ).toBe(
      "Sprite 1, 1 is drawn with a palette the player can choose, so its picture can only use the colours of that palette. Redraw it with them.",
    );
  });

  it("says that a full sheet needs a sprite deleted first", () => {
    expect(
      explainSffRefusal(
        "sprite (group 9, image 9): a v1 sheet holds at most 65535 sprites",
      ),
    ).toBe(
      "Sprite 9, 9: this sprite sheet is full (at most 65535 sprites). Delete a sprite first.",
    );
  });

  it("says that a sprite sharing a palette cannot keep its picture", () => {
    expect(
      explainSffRefusal(
        "sprite (group 10, image 1): it cannot keep its picture after the edit",
      ),
    ).toBe(
      "Sprite 10, 1 shares its palette with the sprite you changed, and cannot keep its picture after this change. Import the changed sprite with colours the sheet already uses, or leave it as it was.",
    );
  });

  it("keeps the library's sentence, behind the sprite's name, for a refusal it does not know", () => {
    expect(explainSffRefusal("sprite (group 2, image 2): something new")).toBe(
      "Sprite 2, 2: something new.",
    );
    expect(explainSffRefusal("a sheet over 4 GiB")).toBe("a sheet over 4 GiB");
  });
});
