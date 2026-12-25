# 029 - Every kind of attack from its pictures, with its sounds

Date: 2026-12-25. Backlog item 038, after decision 028, which made one kind of attack: standing.

## The decision

The kind of an attack says where it is made from, in words: punch, kick or special move (standing), crouching attack, attack in the air, throw, projectile. The pictures wait under that same word in part 1, so the form of part 2 is already filled when the maker comes to it. The app gives each kind the states the game needs. Nothing is stored beside the character: the form of an attack, what it goes on with and its sounds are read back from its states and from state -1.

| Kind | States | Animations | What ends it |
|---|---|---|---|
| Standing | 200, 230, 1000... | the same | the end of the animation, to 0 |
| Crouching | 400... | the same | the end of the animation, to 11 (crouching), not 0 |
| In the air | 600... | the same, its last picture held | the landing alone |
| Throw | 800 reaches, 801 throws, 802 and 803 are for the one thrown | 800, 801 | the end of 801, to 0; the one thrown goes back to its own 5100 |
| Projectile | 1000... | 1000, 1001 the flight, 1002 the end | the fighter: the end of the animation; the projectile: what it hits, another projectile, or leaving the screen |

- **Its keys are told apart by place.** The same button can be a jab standing, a low kick crouching and a kick in the air. State -1 is read from the first line, so the lines go in this order: with a motion, then crouching and throw, then the buttons alone. A second attack with the same keys from the same place would never play: it is refused, naming the first. The button proposed is the first free one.
- **A throw's line asks for a near opponent on the ground who is not being hit** (`p2bodydist x` less than the reach of the grab, `p2statetype`, `p2movetype`), and `statetype = S`: it cannot be made in the air, and from afar the button plays its other attack, or nothing.
- **What follows is a line of its own**, `command = "low-kick" && stateno = 200 && movehit`, just before the line that starts the second attack. Refused: one more trigger on the existing line. The library numbers the triggers of a changed line `trigger1`, `trigger2`... and the `triggerall` of an opened character would be lost.
- **High or low** is a choice of the form, set by custom: an attack from the air is blocked standing (`HA`), one made crouching is blocked crouching (`L`).
- **A sound** goes in the group of the attack's number, 0 for the swing and 1 for the hit. The swing is a `PlaySnd` on the blow; the hit is the `hitsound` of the HitDef or the Projectile, with the letter S (without it the game reads its common file). A throw is heard when it lets go. A character with no `.snd` gets one in the same undo step.
- **A background** is the colour most corners have, cut from the edges inwards, with a tolerance and a preview before. A gap the drawing closes stays unless the maker asks: it may as well be an eye.
- **Facing**: every picture of the session is mirrored about its axis with its hurt boxes; a hit box that would end up behind stays in front.

## What was read in Ikemen GO (@54d4148a)

- `char.go` 12584: with physics A the game itself sends the fighter to 52 when it lands, whatever the state. So an attack in the air has no line that leaves it, and its last picture is held (-1).
- `char.go` 11592: `p2stateno` puts the one hit in the thrower's states (`p2getp1state`), with movetype H and no control.
- `bytecode.go` 5486 and 6029: `anim =` of a state and `ChangeAnim` both read the animations of the one who is in the state. So the thrown opponent shows its own 5000 and 5050, which every character has, and needs no picture from the thrower.
- `char.go` 13075: if the thrower is hit, the one it holds is sent to its own 5050. `!GetHitVar(isbound)` in 802 does the same if the hold is lost otherwise.
- `common1.cns.zss` 5100 to 5120: from the ground on, bounce, lying, getting up and defeat are the opponent's own.
- `char.go` 7958: `numprojid` counts the projectiles still flying, not one that is fading.
- `char.go` 3137: a projectile hits with its first box (Clsn1) and meets another with its second (Clsn2): both are the drawn box.
- `compiler_functions.go` 1863: a `hitsound` with no letter is the common file's.

## What was measured

Bolt again, with the app only, a script counting each click, choice or typed field (saving apart, as in 027 and 028). 21 pictures drawn by the script on a plain paper, facing left, named `IMG_01.png` and so on.

| Step | Gestures |
|---|---|
| New character | 3 |
| The files, and their background cut out (closed gaps too) | 3 |
| Turned to face right | 1 |
| Saying what each of the 21 pictures is | 21 |
| Jab | 2 |
| Crouching kick | 3 |
| Jump kick | 3 |
| Throw | 2 |
| Projectile | 3 |
| Jab goes on with the crouching kick | 2 |
| Two sounds | 2 |
| Boxes, portraits | 2 |
| **Total** | **47** |

Opening Fighter on Dizzy (29 MB sheet, 51 pictures shown), before and after, the two in turn:

| | Before | After |
|---|---|---|
| CPU time of the page's main thread, machine loaded at 25 to 29 for 8 cores | 1591, 1436, 1423 ms | 1014, 1006, 1023 ms |
| The same, load between 7 and 17 | 1084, 1303, 1069 ms | 946, 1017, 895 ms |
| From the click, load rising to 15 then 25: the section is on the screen | 1056, 1747, 4437 ms | 191, 460, 596 ms |
| The same: every picture is drawn | 1056, 1747, 4437 ms | 577, 1089, 1678 ms |

Under a second when the machine is not busy, not when it is. Most of what is left is the library reading the sheet (about 650 ms of the 1.0 s), now after the section is on the screen.

## What was seen in the game

Real Ikemen GO (docker `ikemen-record`, no network), Bolt against Kung Fu Man, the game's own dump tick by tick, and the picture of its screen.

| Move | Seen |
|---|---|
| Jab (`x`) | State 200, hits, Kung Fu Man 950 to 925, back to standing |
| Jab, then `a` | On a hit, 200 goes to 400 in the middle of the jab, both hit (925 to 900 to 875). On a blocked jab, `a` does nothing |
| Low kick (down + `a`) | State 400, 875 to 850, back to crouching (11) with down held, up when it is let go. Blocked crouching (no life lost), hits one who blocks standing (975 to 950) |
| Jump kick (`a` in the air) | State 600, 1000 to 975 on the way down, ended by the landing (52), then standing. Blocked standing, hits one who blocks crouching (890 to 865) |
| Throw (`y`, near) | 800, 801; Kung Fu Man held (802) then thrown (803), 850 to 790, falls (5100), bounces (5101), lies (5110), gets up (5120) and stands (0). The same when he was blocking (950 to 890) |
| Throw from afar, throw in the air | Nothing: Bolt stays as it is |
| Projectile (down, down-forward, forward + `x`) | State 1000, one projectile, 1000 to 950 on the hit, gone after it. The same keys while it flies play the jab, not a second one. Jumped over, it goes on and is removed past the edge of the screen |
| The sounds | The game's own sound output, written to a file by SDL in place of a sound card (`SDL_AUDIODRIVER=disk`): the swing alone is found at a correlation of 0.996 with the WAV on a jab in the void and on a blocked one, and the swing and the hit together on each of the three jabs that hit (0.68 and 0.73, one covering the other). The only other likeness is weak (0.40): the game's own thump when the thrown one lands. Nobody listened to it |

The projectile, the throw to the end (he gets up and stands) and the same life lost on a throw were also seen against two others: the 640-pixel Kung Fu Man (950 to 890; another resolution) and Dizzy, a MUGEN character that knows nothing of Ikemen GO (947 to 883, her defence being lower).

Not played: heavy and medium strengths but for the projectile's, a jump kick going on with another attack, a throw or projectile that knocks out, a thrower hit while it holds, two projectiles meeting, two or more pictures of what flies, "or is blocked" (`movecontact`).

## Not done

- A picture of its own for the end of a projectile: it fades. The Animations section changes it.
- Turning or cutting the pictures of an opened sheet: only those brought in the session can change pixels.
- A throw in the air, a throw that shows pictures of the opponent made by the thrower (`ChangeAnim2`), a projectile that goes up or falls.
- The `snd` library has no call that makes an empty file: the 24 bytes of its header are written in `src/sounds/empty-snd.ts`.
