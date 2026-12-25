# 028 - A fighter made from its pictures

Date: 2026-12-25. Backlog item 037, after the 356 gestures of decision 027.

## The decision

A ninth section, Fighter, where a new character opens: four parts on one page (pictures, attacks, boxes, portraits). A maker says in words what each picture is; the app gives the numbers, makes the animations, proposes the boxes from the pixels, and makes an attack or the portraits in one step.

- **A section, not a wizard.** A wizard is gone once closed; here a maker adds a picture the day after, and an opened character shows its places too. The other sections stay as they are: everything made is an ordinary sprite, animation, state or command.
- **Nothing is stored beside the character.** The pictures of a place are read from its main animation, and an animation counts as made by the app when it is exactly what its place's pictures give (boxes aside). So Undo, reopening the folder and a change made in another section need nothing more. Refused: a file or a comment of our own in the character, which another tool would lose or trip on; a list kept in memory, which an Undo and a reload would contradict.
- **Never over someone's work.** An animation changed by hand is not rewritten, and nothing missing is made in a character that has one, without a click that says so. A new picture is only added at the end of the animation that shows the place.
- **A missing picture falls back on the nearest**, by a fixed chain (lying → falling → hit → standing; getting up and hit while crouching → crouching → standing), and it is said.
- **Numbers follow the custom** (standing 0, walking 20, hit 5000, attacks 200, 230, 1000...). A picture takes them when it is placed, waiting until then in groups 9900 to 9903. Only a picture brought in the session can be renumbered: the library has no edit that renames a sprite, and other files may name those of an opened sheet.
- **A box belongs to a picture**, wherever it shows. The body is the columns with at least 35 % of the tallest column's pixels (arms and weapons fall out); the hit box goes from the front of the standing body to the furthest pixel, as high as the outer half of what sticks out. Simple rules, seen by the maker, moved when wrong.
- **An attack** is `HitDef` on the blow, `ChangeState` at the end, `ctrl = 0`; its line of state -1 asks for `statetype != A && ctrl`. With a motion it goes before the others: the first line that holds wins, and its button alone is another attack.
- **Portraits** are cut under a frame: a pixel repeated when enlarged, averaged when reduced, drawn or not, never half (a 256-colour sheet has no partial transparency). Axis (0, 0).

## The animations, and which are required

Read in Ikemen GO's `data/common1.cns.zss` (@54d4148a): every `anim:` and every `changeAnim` with no `selfAnimExist` guard, 56 of them, plus 5300 (dizzy). Left out: those the game tests for first (44-46, 175, 190, 5035, 5051-5059, 5060, 5090, 5140, 5150, 5500) and 100 and 105, which `data/common.air` copies from 20 and 43 (100 is made from pictures of a run). `src/fighter/places.test.ts` holds the list.

"Required" is for what is seen, not for the game to run: the same Bolt with only its animations 0 and 200, played in Ikemen GO, goes through every state without a message, but is drawn standing all along (walking, in the air, on the ground), and gets up in one tick (state 5120 waits for the end of an animation that is not there).

## What was measured and seen

The same Bolt (11 pictures, one punch, one command), files named `IMG_01.png` and so on, made with the app only by a script that counts each click, choice or typed field as one gesture, saving apart as in decision 027:

| Step | Before | Now |
|---|---|---|
| New character | 4 | 3 |
| Pictures | 23 | 12 (1 for the files, 11 to say what each is) |
| Animations | 119 | 0 |
| Boxes | 143 | 1 |
| The punch: state and command (and, now, its animation and hit box) | 67 | 4 (name, button, strength, make) |
| Portraits | not possible | 1 |
| **Total** | **356** | **21** |

With files named for what they are (`walk1.png`), the 11 choices go: 10. Every animation of the game has its hurt box, 58 animations instead of 21.

Played in the real Ikemen GO against Kung Fu Man (docker `ikemen-record`, no network, the game's own dump tick by tick), with the script of decision 027: walks (20, 21), jumps (40, 41, 47), crouches (10, 11, 12), punches and hits (state 200; Kung Fu Man 1000 to 975), is hit (5001, 5006; 943), falls to Kung Fu Palm (5030, 5050, 5100, 5160, 5170, 5110), gets up (5120) and stands with control. Its portraits show in the life bar and in the select screen (both). A second Bolt with a special move (quarter forward + X, heavy) and pictures of a run: the motion plays the special and not the punch that has the same button (state 1000, Kung Fu Man 1000 to 915, animation 5002), it runs (100, 100) and hops back (105, 105, landing on 47), blocks standing (120, 130, 150, no life lost) and takes its guard crouching (121, 131, 141), is hit in the air and lands (5020, 5040, 52), is tripped crouching (5070, 5110, 5170), is thrown and gets up (820, 5100 to 5120), turns round (5).

Not seen in the game: a hit taken crouching without a trip (5020 to 5027), a block in the air (122, 132, 142, 152), the recoveries (5200, 5210), a hit on the ground (5080), the defeat by time (170), dizziness (5300). They are made and read by the library; no match played them.

## Found on the way

- A new character could not run or hop back: its `.cmd` had `FF` and `BB` and no line leading from them. Added to the starting `.cmd`.
- A box dragged on a zoomed stage moved by the screen's pixels, in the Animations section as well. Both follow the pointer.
- On a closed list, an arrow key changes the value at once: placing a picture on each change made "Walking" unreachable from the keyboard. The choice waits for Enter or for the focus to leave.

## Not done

- A picture is not cut out of its background: one with no transparent part is said, no more.
- No attack from the air or crouching, no throw, no projectile, no sound: the States section.
- Pictures that look left are not turned.
