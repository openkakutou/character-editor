import { describe, expect, it } from "vitest";
import {
  PLACES,
  RECIPES,
  framesOf,
  placeFromFileName,
  placeOf,
} from "./places.ts";

const A = { group: 0, image: 0 };
const B = { group: 0, image: 1 };

function recipe(number: number) {
  const found = RECIPES.find((r) => r.number === number);
  if (found === undefined) throw new Error(`no recipe ${number}`);
  return found;
}

describe("the animations of the places", () => {
  // From `data/common1.cns.zss` of Ikemen GO: what its states ask for with no
  // `selfAnimExist` guard (100, 105 and 5300 come from its `common.air` when absent).
  it("cover every animation the common states ask for", () => {
    const asked = [
      0, 5, 6, 10, 11, 12, 20, 21, 40, 41, 42, 43, 47, 120, 121, 122, 130, 131,
      132, 140, 141, 142, 150, 151, 152, 170, 5000, 5001, 5002, 5005, 5006,
      5007, 5010, 5011, 5012, 5015, 5016, 5017, 5020, 5021, 5022, 5025, 5026,
      5027, 5030, 5040, 5050, 5070, 5080, 5100, 5110, 5120, 5160, 5170, 5200,
      5210,
    ];
    const made = RECIPES.map((r) => r.number);
    expect(asked.filter((number) => !made.includes(number))).toEqual([]);
    expect(new Set(made).size).toBe(made.length);
  });

  it("come to an end where a state waits for the end of its animation", () => {
    // States 10, 12, 40, 52, 120, 140, 5001, 5030, 5100, 5110, 5120.
    for (const number of [10, 12, 40, 47, 120, 140, 5000, 5030, 5100, 5120]) {
      expect(recipe(number).hold, String(number)).toBeUndefined();
    }
  });

  it("have each place after the one it falls back on", () => {
    const ids = PLACES.map((place) => place.id);
    for (const place of PLACES) {
      if (place.fallback === undefined) continue;
      expect(ids.indexOf(place.fallback.place)).toBeLessThan(
        ids.indexOf(place.id),
      );
    }
    expect(PLACES.filter((place) => place.fallback === undefined)).toEqual([
      placeOf("stand"),
    ]);
  });

  it("show the pictures in order, backwards for a walk back, held at the end", () => {
    expect(framesOf(recipe(20), [A, B]).map((f) => f.image)).toEqual([0, 1]);
    expect(framesOf(recipe(21), [A, B]).map((f) => f.image)).toEqual([1, 0]);
    expect(framesOf(recipe(41), [A, B]).map((f) => f.time)).toEqual([6, -1]);
    expect(framesOf(recipe(11), [A, B]).map((f) => f.image)).toEqual([1]);
    expect(framesOf(recipe(0), [])).toEqual([]);
  });
});

describe("what a file name says", () => {
  it.each([
    ["stand1.png", "stand"],
    ["Bolt_Walk_02.png", "walk"],
    ["marche-1.png", "walk"],
    ["Coup de poing 2.png", "punch"],
    ["crouch_punch.png", "crouching"],
    ["coup de pied accroupi.png", "crouching"],
    ["jump-kick2.png", "air"],
    ["throw1.png", "throw"],
    ["cast.png", "projectile"],
    ["fireball_2.png", "flying"],
    ["crouch-hit.png", "crouchHit"],
    ["stand_hit.png", "hit"],
    ["accroupi.png", "crouch"],
    ["relevé.png", "getUp"],
    ["touché.png", "hit"],
  ])("reads %s as %s", (name, place) => {
    expect(placeFromFileName(name)).toBe(place);
  });

  it.each([
    "IMG_0012.png",
    "white.png",
    "sprite-3.png",
    "brunette.png",
    "tired.png",
  ])("reads nothing in %s", (name) => {
    expect(placeFromFileName(name)).toBeNull();
  });
});
