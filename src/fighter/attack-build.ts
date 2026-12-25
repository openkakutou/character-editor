// The states and the animations of an attack (backlog items 037 and 038), by
// its kind. What each must hold was read in Ikemen GO (@54d4148a) and is said
// where it is written; see .vibe/decisions/029.
import type { Animation, Controller, Frame, StateDef } from "../wasm/types.ts";
import {
  type AttackPlan,
  type Flight,
  STRENGTH_VALUES,
  attackFrames,
  bodyFrame,
} from "./attack-plan.ts";
import { type AttackKind, plainFrame } from "./places.ts";

/** The first is the one the command leads to; the others follow from it. */
export interface AttackParts {
  states: [StateDef, ...StateDef[]];
  animations: [Animation, ...Animation[]];
}

/** The numbers an attack takes, counted from its own: a throw is four states, a projectile three animations. */
export const THROWER = 1;
const HELD = 2;
const THROWN = 3;
const FLYING = 1;
const FADING = 2;
export const NUMBERS_TAKEN: Readonly<Record<AttackKind, number>> = {
  punch: 1,
  kick: 1,
  special: 1,
  crouching: 1,
  air: 1,
  throw: THROWN + 1,
  projectile: FADING + 1,
};

const STANDING_STATE = "0";
const CROUCHING_STATE = "11";
/** The game's own falling and "hit the ground" states, of whoever is thrown. */
const FALLING_STATE = "5050";
const GROUND_STATE = "5100";
/** Every character has it: the first picture of a light hit. */
const HIT_ANIMATION = "5000";
const FALL_ANIMATION = "5050";

/** A throw cannot be blocked: it takes more than a blow. */
const THROW_DAMAGE = { light: 60, medium: 90, heavy: 130 } as const;
const GRAB_TIME = 14;
const HOLD_TIME = 8;
const LET_GO_TIME = 20;
/** Closer than this, the two bodies would be drawn one over the other. */
const HOLD_DISTANCE = 30;

const PROJECTILE_SPEED = 4;
const FLIGHT_TIME = 4;
const FADE_TIME = 3;
/** Shown twice, half gone, then almost: Ikemen GO and MUGEN 1.1 draw `ASxDy` as x of 256 of the picture over y of 256 of the stage. */
const FADE_BLENDS = ["AS170D86", "AS85D171"] as const;

const GUARD_FLAGS = { any: "MA", standing: "HA", crouching: "L" } as const;
const FROM = { standing: "S", crouching: "C", air: "A" } as const;

type Ground = keyof typeof FROM;

function madeFrom(kind: AttackKind): Ground {
  if (kind === "crouching") return "crouching";
  if (kind === "air") return "air";
  return "standing";
}

function attackState(
  plan: AttackPlan,
  number: number,
  controllers: Controller[],
): StateDef {
  const letter = FROM[madeFrom(plan.kind)];
  return {
    number,
    type: letter,
    moveType: "A",
    physics: letter,
    anim: number,
    ctrl: false,
    powerAdd: 0,
    juggle: 0,
    faceP2: false,
    hitDefPersist: false,
    moveHitPersist: false,
    hitCountPersist: false,
    sprPriority: 2,
    // Without a `ctrl = 0` line the player keeps control and cuts the attack.
    written: { ctrl: "0" },
    controllers,
  };
}

function endIn(state: string): Controller {
  return {
    type: "ChangeState",
    triggers: ["AnimTime = 0"],
    parameters: { value: state, ctrl: "1" },
  };
}

/** N for a blow, S for one with a motion: who a character's invincibility lets through. */
function rank(plan: AttackPlan): string {
  return plan.motion === "none" ? "N" : "S";
}

/** What a blow and a projectile do to the one they hit. */
function hitParameters(
  plan: AttackPlan,
  sparkHeight: number,
): Record<string, string> {
  const values = STRENGTH_VALUES[plan.strength];
  return {
    damage: String(values.damage),
    animtype: values.animType,
    guardflag: GUARD_FLAGS[plan.block],
    hitflag: "MAF",
    sparkno: String(values.spark),
    sparkxy: `-10, ${Math.round(sparkHeight)}`,
    // A low blow bends the one it hits forward, a high one back.
    "ground.type": plan.block === "crouching" ? "Low" : "High",
    "ground.slidetime": String(values.slide),
    "ground.hittime": String(values.hitTime),
    "ground.velocity": values.push,
    "air.velocity": `${values.push}, -4`,
  };
}

function strike(plan: AttackPlan): AttackParts {
  const { frames, element } = attackFrames(plan);
  const { pause } = STRENGTH_VALUES[plan.strength];
  const from = madeFrom(plan.kind);
  const middle = (plan.hitBox.top + plan.hitBox.bottom) / 2;
  const hit: Controller = {
    type: "HitDef",
    triggers: [`AnimElem = ${element}`],
    parameters: {
      attr: `${FROM[from]}, ${rank(plan)}A`,
      ...hitParameters(plan, middle),
      pausetime: `${pause}, ${pause}`,
    },
  };
  const controllers = [hit];
  // With the physics of the air the game lands the fighter by itself: state 52,
  // which gives the control back (`char.go` 12584, "Land from aerial physics").
  if (from === "standing") controllers.push(endIn(STANDING_STATE));
  if (from === "crouching") controllers.push(endIn(CROUCHING_STATE));
  return {
    states: [attackState(plan, plan.number, controllers)],
    animations: [{ number: plan.number, loopStart: 0, frames }],
  };
}

/** How near the opponent must be for a throw: where the grab reaches, less the front of the fighter, which `p2bodydist` starts from. */
export function grabRange(plan: AttackPlan): string {
  return `${plan.hitBox.right} - const(size.ground.front)`;
}

/**
 * A throw. The fighter reaches out; the one it grabs goes to a state of the
 * fighter's (`p2stateno`), held (`TargetBind`), then let go. That one shows its
 * own animations, those every character has, and falls back into its own states
 * (`SelfState`): it works on any opponent, who lies and gets up as usual.
 */
function throwParts(plan: AttackPlan): AttackParts {
  const { number } = plan;
  const reaching = attackFrames({
    ...plan,
    pictures: plan.pictures.slice(0, plan.blow + 1),
  });
  const grabbed = plan.pictures[plan.blow];
  const after = plan.pictures.slice(plan.blow + 1);
  const throwing = after.length > 0 ? after : [grabbed];
  const frames: Frame[] = [
    bodyFrame(plan, grabbed, GRAB_TIME),
    ...throwing.map((ref) => bodyFrame(plan, ref, HOLD_TIME)),
  ];
  frames[frames.length - 1].time = LET_GO_TIME;
  const letGo = frames.length;
  const distance = Math.max(HOLD_DISTANCE, plan.hitBox.right + 8);

  const grab: Controller = {
    type: "HitDef",
    triggers: [`AnimElem = ${reaching.element}`],
    parameters: {
      attr: `S, ${rank(plan)}T`,
      // Someone on the ground, and not one already being hit; no guardflag: it cannot be blocked.
      hitflag: "M-",
      priority: "1, Miss",
      sparkno: "-1",
      "guard.dist": "0",
      p2facing: "1",
      p1stateno: String(number + THROWER),
      p2stateno: String(number + HELD),
      fall: "1",
    },
  };
  const thrower = attackState(plan, number + THROWER, [
    {
      type: "TargetBind",
      triggers: [`AnimElemTime(${letGo}) < 0`],
      parameters: { pos: `${distance}, 0` },
    },
    {
      type: "TargetLifeAdd",
      triggers: [`AnimElem = ${letGo}`],
      parameters: { value: String(-THROW_DAMAGE[plan.strength]) },
    },
    {
      type: "TargetState",
      triggers: [`AnimElem = ${letGo}`],
      parameters: { value: String(number + THROWN) },
    },
    endIn(STANDING_STATE),
  ]);
  thrower.physics = "N";
  thrower.written = { ctrl: "0", velset: "0, 0" };

  return {
    states: [
      attackState(plan, number, [grab, endIn(STANDING_STATE)]),
      thrower,
      opponentState(number + HELD, "0, 0", [
        {
          type: "ChangeAnim",
          triggers: ["Time = 0"],
          parameters: { value: HIT_ANIMATION },
        },
        // Not held any more (the thrower was hit): it falls instead of staying there.
        {
          type: "SelfState",
          triggers: ["Time > 0 && !GetHitVar(isbound)"],
          parameters: { value: FALLING_STATE },
        },
      ]),
      // It faces the thrower: backwards is away.
      opponentState(number + THROWN, "-3, -6.5", [
        {
          type: "ChangeAnim",
          triggers: ["Time = 0"],
          parameters: { value: FALL_ANIMATION },
        },
        { type: "VelAdd", triggers: ["Time > 0"], parameters: { y: ".4" } },
        {
          type: "SelfState",
          triggers: ["Vel y > 0 && Pos y >= 0"],
          parameters: { value: GROUND_STATE },
        },
      ]),
    ],
    animations: [
      { number, loopStart: 0, frames: reaching.frames },
      { number: number + THROWER, loopStart: 0, frames },
    ],
  };
}

/** A state of the fighter's that the opponent is put in. */
function opponentState(
  number: number,
  velocity: string,
  controllers: Controller[],
): StateDef {
  return {
    number,
    type: "A",
    moveType: "H",
    physics: "N",
    anim: 0,
    ctrl: false,
    powerAdd: 0,
    juggle: 0,
    faceP2: false,
    hitDefPersist: false,
    moveHitPersist: false,
    hitCountPersist: false,
    sprPriority: 0,
    // No `anim` line: its number would be read in the opponent's own animations.
    written: { velset: velocity },
    controllers,
  };
}

/** A projectile: the fighter lets it go on the blow, it flies with an animation and a box of its own, and fades where it ends. */
function projectileParts(plan: AttackPlan, flight: Flight): AttackParts {
  const { frames, element } = attackFrames(plan);
  const { pause } = STRENGTH_VALUES[plan.strength];
  const flying = plan.number + FLYING;
  const fading = String(plan.number + FADING);
  const [first] = flight.pictures;
  const drawn = flight.drawnBox(first);
  const middle = (drawn.top + drawn.bottom) / 2;
  const hand = (plan.hitBox.top + plan.hitBox.bottom) / 2;
  const release: Controller = {
    type: "Projectile",
    triggers: [`AnimElem = ${element}`],
    parameters: {
      // Its number says which it is: the command asks that none is flying.
      projid: String(plan.number),
      projanim: String(flying),
      projhitanim: fading,
      projremanim: fading,
      projcancelanim: fading,
      offset: `${plan.hitBox.right}, ${Math.round(hand - middle)}`,
      velocity: `${PROJECTILE_SPEED}, 0`,
      attr: `S, ${rank(plan)}P`,
      ...hitParameters(plan, middle),
      // Only the one hit stops: the fighter is far.
      pausetime: `0, ${pause}`,
    },
  };
  return {
    states: [attackState(plan, plan.number, [release, endIn(STANDING_STATE)])],
    animations: [
      { number: plan.number, loopStart: 0, frames },
      {
        number: flying,
        loopStart: 0,
        // The game reads what it hits in the first box, and what stops it (another projectile) in the second.
        frames: flight.pictures.map((ref) => ({
          ...plainFrame(ref, FLIGHT_TIME),
          clsn1: [flight.drawnBox(ref)],
          clsn2: [flight.drawnBox(ref)],
        })),
      },
      {
        number: plan.number + FADING,
        loopStart: 0,
        frames: FADE_BLENDS.map((blend) => ({
          ...plainFrame(flight.pictures[flight.pictures.length - 1], FADE_TIME),
          blend,
        })),
      },
    ],
  };
}

export function buildParts(plan: AttackPlan): AttackParts {
  if (plan.kind === "throw") return throwParts(plan);
  if (plan.kind === "projectile" && plan.flight !== undefined) {
    return projectileParts(plan, plan.flight);
  }
  return strike(plan);
}
