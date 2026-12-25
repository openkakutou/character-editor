---
slug: fighter
title: Fighter
flow: 003
status: implemented
source: src/fighter/
---

# Fighter

## Purpose

Make a fighter that plays from a handful of pictures, without knowing the format's numbers, in as few gestures as possible; and leave everything it makes open to one who knows them.

## Layout

One page, four parts in the order of the work, each a title, one sentence and its controls. A new character opens here.

1. **Pictures**: a drop zone for all the files at once; when some have a plain background, a few of them before and after, how near the colour has to be, whether closed gaps go too, and "Cut it out of the N pictures"; "They face left: turn the N pictures"; the pictures to place, one card each (drawing, file name, numbers, "It is…"); then one card a place (Standing, Walking, Running, Crouching, Jumping, Blocking, Hit, Hit while crouching, Falling, Lying, Getting up) with its pictures, "Add pictures", and the numbers of the animations it makes, each a button to the Animations section.
2. **Attacks**: the pictures waiting for an attack, ticked (for a projectile, what flies in a second list); kind, name, button, motion, strength, how it is blocked, the picture that hits, grabs or lets go, the number; "Make the attack". Under it, the attacks of the character in a list, the last made chosen; beside it, the chosen one: its two sounds (listen, choose a WAV), what it goes on with and when, "Open its state" and "Open its animation".
3. **Boxes**: "Accept the proposed hurt boxes (N frames)"; the pictures in a list, the chosen one on a stage with its boxes, their numbers under it.
4. **Portraits**: what they are cut out of (a picture, or a file); the stage with the two frames; for each portrait what the character has and what the frame gives; "Use this one", "Use both portraits".

Three place cards across at 1440 px, two at 1024, one at 390; the list and what is beside it in parts 2, 3 and 4 stack under 768 px.

## States

| State | What the user sees |
|---|---|
| No picture | The drop zone; the places are not shown; parts 2 and 3 say what they wait for |
| Pictures to place | Their count and what to do; the focus is on the first list, and goes to the next as each is placed |
| Placed from file names | How many were, and to check them |
| A place with no picture of its own | Dashed card: "Made from Standing 1: give it its own picture." |
| Every picture placed, some for an attack | "Every picture is placed. These wait for their attack to be made, in part 2." |
| A file that cannot be read | Named under the drop zone with the cause; the others come in |
| A picture with no transparent part | Said: the game would draw its background; when it is plain, what cutting it gives is shown |
| Keys already used from the same place | The attack is not made, the one that has them is named |
| A throw on the button of a standing attack | Made, and what the button plays further away is said |
| A projectile with nothing to throw | "Tick the picture that flies first." |
| A sound the library refuses | Named under the list with the cause; nothing changes |
| The sound file could not be read at opening | Said in place of the sounds, with the section to see |
| No other attack to go on with | What to make for there to be one |
| A box not accepted yet | Dashed, and the line under the stage says so; moving it accepts it |
| A blow that does not reach out | Its hit box is put in front of the body, and it is said |
| An opened character | Its places are read from its animations; those changed by hand are named and left; "Make the N missing animations" and "Make them again from the pictures" are offered, never done unasked |

## Interactions

| Element | Action | Result |
|---|---|---|
| Drop zone | Drop or choose files | They come in, in order; a name that says it ("walk_2") places the picture |
| "It is…" | Choose | The picture takes the numbers of its place, the animations of both places follow; with the arrows on the closed list, Enter takes the choice |
| Picture card | Drag on a place | Same |
| Place card | Drop files, or Add pictures | They go there |
| ← on a picture | Click | Shown one step earlier |
| Change the numbers myself | Switch | Each card has its group and image to type; a number taken is refused in place |
| Cut it out | Click | Every plain background goes, one undo step |
| Turn the pictures | Click | Every picture of the session is mirrored with its boxes, one undo step |
| "Another attack…" | Choose | The chosen attack goes on with it when it hits; "or is blocked" is a second choice on its line; with the arrows, Enter takes it |
| Choose a WAV file | Choose | The sound is in the character and the attack plays it, one undo step |
| Make the attack | Click | Animations, states, command and the line that leads to it, one undo step; the focus goes to "Open its state" |
| A box, a frame | Drag; arrows (Shift: 10); `R` then arrows; the numbers | Moved or resized, one undo step; a portrait keeps its proportions |

## Accessibility

- Keyboard order is the reading order; every drag has a list, arrows or numbers doing the same.
- After an action everything is drawn again: the focus is found by a key (`data-focus`), and goes to what comes next when its control is gone.
- What an action did is said once in the shell's status region or in the part's own status line.
- Dashed or solid tells a proposal from a given box, with the sentence under the stage; never colour alone.
