// What each picture of a fighter is for, in the maker's words (backlog item
// 037), and the animations the game's own common states play from them.
//
// Which animations: read in Ikemen GO's `data/common1.cns.zss` (@54d4148a), every
// `anim:` of a state header and every `changeAnim` that no `selfAnimExist`
// guards. Left out on purpose: those the game does without when they are
// absent (44-46, 175, 190, 5035, 5051-5059, 5060, 5090, 5140, 5150, 5500), and
// 105, which its `data/common.air` copies from 43 (it does 100 from 20 too:
// 100 is made only from pictures of a run).
import type { Frame } from "../wasm/types.ts";

/** A sprite by its two numbers, group and image. */
export interface PictureRef {
  group: number;
  image: number;
}

export const PLACE_IDS = [
  "stand",
  "walk",
  "run",
  "crouch",
  "jump",
  "guard",
  "hit",
  "crouchHit",
  "fall",
  "lying",
  "getUp",
] as const;

export type PlaceId = (typeof PLACE_IDS)[number];

/** The kinds of attacks; the first three are made standing. */
export const ATTACK_KINDS = [
  "punch",
  "kick",
  "special",
  "crouching",
  "air",
  "throw",
  "projectile",
] as const;

export type AttackKind = (typeof ATTACK_KINDS)[number];

/** What a picture can wait for: an attack of the fighter, or to be what a projectile throws. */
export const WAITING_USES = [...ATTACK_KINDS, "flying"] as const;

export type WaitingUse = (typeof WAITING_USES)[number];

/** Where a picture waits: to be placed, or for its attack to be made. */
export const TO_PLACE_GROUP = 9900;
export const WAITING_GROUPS: Readonly<Record<WaitingUse, number>> = {
  punch: 9901,
  kick: 9902,
  special: 9903,
  crouching: 9904,
  air: 9905,
  throw: 9906,
  projectile: 9907,
  flying: 9908,
};

export function isWaitingGroup(group: number): boolean {
  if (group === TO_PLACE_GROUP) return true;
  return Object.values(WAITING_GROUPS).includes(group);
}

export interface Place {
  id: PlaceId;
  /** The sprite group its pictures go to. */
  group: number;
  /** The animation that shows all its pictures in their order: read back to know them. */
  main: number;
  /** The place whose picture stands in for it, and which one of them. */
  fallback?: { place: PlaceId; take: "all" | "first" | "last" };
  /** Made only from pictures of its own: the game does without it. */
  optional?: true;
}

// A place comes after the one it falls back on.
export const PLACES: readonly Place[] = [
  { id: "stand", group: 0, main: 0 },
  {
    id: "walk",
    group: 20,
    main: 20,
    fallback: { place: "stand", take: "all" },
  },
  {
    id: "run",
    group: 100,
    main: 100,
    fallback: { place: "walk", take: "all" },
    optional: true,
  },
  {
    id: "crouch",
    group: 10,
    main: 10,
    fallback: { place: "stand", take: "first" },
  },
  {
    id: "jump",
    group: 41,
    main: 41,
    fallback: { place: "stand", take: "first" },
  },
  {
    id: "guard",
    group: 130,
    main: 130,
    fallback: { place: "stand", take: "first" },
  },
  {
    id: "hit",
    group: 5000,
    main: 5005,
    fallback: { place: "stand", take: "first" },
  },
  {
    id: "crouchHit",
    group: 5020,
    main: 5025,
    fallback: { place: "crouch", take: "last" },
  },
  {
    id: "fall",
    group: 5030,
    main: 5050,
    fallback: { place: "hit", take: "last" },
  },
  {
    id: "lying",
    group: 5110,
    main: 5100,
    fallback: { place: "fall", take: "last" },
  },
  {
    id: "getUp",
    group: 5120,
    main: 5120,
    fallback: { place: "crouch", take: "last" },
  },
];

export function placeOf(id: PlaceId): Place {
  const place = PLACES.find((p) => p.id === id);
  if (place === undefined) throw new Error(`no place ${id}`);
  return place;
}

/** How one animation is made from the pictures of its place. */
export interface AnimationRecipe {
  number: number;
  place: PlaceId;
  use: "all" | "backwards" | "first" | "last";
  /** How long each picture shows, in ticks (1/60 s). */
  time: number;
  /** The last picture stays: the state, not the animation, says when it ends. */
  hold?: true;
}

function each(
  numbers: readonly number[],
  recipe: Omit<AnimationRecipe, "number">,
): AnimationRecipe[] {
  return numbers.map((number) => ({ number, ...recipe }));
}

// An animation is held (`hold`) only where its state does not wait for its end
// (`animTime = 0`): held, 40, 47 or 5120 would keep the fighter there for good.
export const RECIPES: readonly AnimationRecipe[] = [
  { number: 0, place: "stand", use: "all", time: 10 },
  { number: 5, place: "stand", use: "first", time: 4 },
  { number: 170, place: "stand", use: "first", time: 10, hold: true },
  { number: 20, place: "walk", use: "all", time: 8 },
  { number: 21, place: "walk", use: "backwards", time: 8 },
  { number: 100, place: "run", use: "all", time: 5 },
  { number: 10, place: "crouch", use: "all", time: 4 },
  { number: 11, place: "crouch", use: "last", time: 10, hold: true },
  { number: 12, place: "crouch", use: "backwards", time: 4 },
  { number: 6, place: "crouch", use: "last", time: 4 },
  { number: 40, place: "crouch", use: "last", time: 4 },
  { number: 47, place: "crouch", use: "last", time: 4 },
  ...each([41, 42, 43], { place: "jump", use: "all", time: 6, hold: true }),
  ...each([5200, 5210], { place: "jump", use: "first", time: 10, hold: true }),
  ...each([120, 140], { place: "guard", use: "first", time: 4 }),
  { number: 130, place: "guard", use: "all", time: 8, hold: true },
  { number: 150, place: "guard", use: "last", time: 10, hold: true },
  ...each([121, 141], { place: "crouch", use: "last", time: 4 }),
  ...each([131, 151], { place: "crouch", use: "last", time: 10, hold: true }),
  ...each([122, 142], { place: "jump", use: "last", time: 4 }),
  ...each([132, 152], { place: "jump", use: "last", time: 10, hold: true }),
  ...each([5000, 5001, 5002, 5010, 5011, 5012], {
    place: "hit",
    use: "first",
    time: 5,
  }),
  ...each([5005, 5006, 5007, 5015, 5016, 5017], {
    place: "hit",
    use: "all",
    time: 5,
    hold: true,
  }),
  { number: 5300, place: "hit", use: "all", time: 10 },
  ...each([5020, 5021, 5022], { place: "crouchHit", use: "first", time: 5 }),
  ...each([5025, 5026, 5027], {
    place: "crouchHit",
    use: "all",
    time: 5,
    hold: true,
  }),
  { number: 5030, place: "fall", use: "first", time: 5 },
  { number: 5040, place: "fall", use: "last", time: 10, hold: true },
  { number: 5050, place: "fall", use: "all", time: 6, hold: true },
  { number: 5070, place: "fall", use: "first", time: 10, hold: true },
  { number: 5160, place: "fall", use: "last", time: 10, hold: true },
  { number: 5080, place: "lying", use: "last", time: 10, hold: true },
  { number: 5100, place: "lying", use: "all", time: 4 },
  { number: 5170, place: "lying", use: "last", time: 4 },
  { number: 5110, place: "lying", use: "last", time: 10, hold: true },
  { number: 5120, place: "getUp", use: "all", time: 8 },
];

function picturesFor(
  recipe: AnimationRecipe,
  pictures: readonly PictureRef[],
): PictureRef[] {
  switch (recipe.use) {
    case "all":
      return [...pictures];
    case "backwards":
      return [...pictures].reverse();
    case "first":
      return pictures.slice(0, 1);
    case "last":
      return pictures.slice(-1);
  }
}

/** One frame, without boxes, at the axis of its picture. */
export function plainFrame(ref: PictureRef, time: number): Frame {
  return {
    group: ref.group,
    image: ref.image,
    x: 0,
    y: 0,
    time,
    flip: "",
    blend: "",
    clsn1: [],
    clsn2: [],
  };
}

/** The frames `recipe` makes from `pictures`, without boxes. */
export function framesOf(
  recipe: AnimationRecipe,
  pictures: readonly PictureRef[],
): Frame[] {
  const frames = picturesFor(recipe, pictures).map((ref) =>
    plainFrame(ref, recipe.time),
  );
  const last = frames.at(-1);
  if (recipe.hold && last !== undefined) last.time = -1;
  return frames;
}

/** The text in lower case, its letters without their accents. */
export function plainLetters(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

// Words a maker puts in a file name, in English and French, for each place; each
// starts a word ("white" is not a hit). Asked in this order: "stand_hit" is a
// hit.
const NAME_WORDS: readonly (readonly [PlaceId | WaitingUse, RegExp])[] = [
  ["flying", /(?<![a-z])(fire.?ball|ball|projectile|boule)/],
  ["projectile", /(?<![a-z])(cast|shoot|tir(?![a-z]))/],
  ["throw", /(?<![a-z])(throw(?!n)|grab|projection|prise)/],
  ["getUp", /(?<![a-z])(get.?up|wake.?up|releve)/],
  ["lying", /(?<![a-z])(lying|couche|allonge)/],
  ["fall", /(?<![a-z])(fall|tomb|chute)/],
  ["hit", /(?<![a-z])(hit|hurt|touche|blesse)/],
  ["guard", /(?<![a-z])(guard|block|garde|parade)/],
  ["punch", /(?<![a-z])(punch|poing)/],
  ["kick", /(?<![a-z])(kick|pied)/],
  ["special", /(?<![a-z])(special|super)/],
  ["stand", /(?<![a-z])(stand|idle|debout)/],
  ["walk", /(?<![a-z])(walk|march)/],
  ["run", /(?<![a-z])(run|cour[st])/],
  ["crouch", /(?<![a-z])(crouch|duck|accroupi)/],
  ["jump", /(?<![a-z])(jump|saut)/],
];

const CROUCH_WORDS = /(?<![a-z])(crouch|duck|accroupi)/;
const JUMP_WORDS = /(?<![a-z])(jump|air|saut)/;
const BLOWS: readonly (PlaceId | WaitingUse)[] = ["punch", "kick"];

/** What a file name says its picture is ("walk_2.png"), or `null` when it says nothing. */
export function placeFromFileName(name: string): PlaceId | WaitingUse | null {
  const plain = plainLetters(name).replace(/\.[a-z0-9]+$/, "");
  const found = NAME_WORDS.find(([, words]) => words.test(plain));
  if (found === undefined) return null;
  const [use] = found;
  if (use === "hit" && CROUCH_WORDS.test(plain)) return "crouchHit";
  if (!BLOWS.includes(use)) return use;
  // A blow is made from where its name says: "crouch_kick", "jump_punch".
  if (CROUCH_WORDS.test(plain)) return "crouching";
  if (JUMP_WORDS.test(plain)) return "air";
  return use;
}
