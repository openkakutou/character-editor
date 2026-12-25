# 027 - A character made with the app only, played in Ikemen GO

Date: 2026-12-24. The exercise the stage and lifebar editors went through.

## What was done

"Bolt": from New character to a saved folder, with the app only (a Playwright script that counts each click or typed field as one gesture): 11 pictures drawn by a script (never someone's sprites), 21 animations (stand 0, walk 20 and 21, crouch 10-12, jump 40-43 and 47, a punch 200 with a hit box, being hit 5000 and 5001, falling 5030-5050, lying 5100 and 5110, getting up 5120) with hurt boxes on the frames that need them, a punch state 200 with a HitDef and a ChangeState, a command `punch` leading to it: 356 gestures (146 for the sprites and animations without boxes). The folder was played in the real Ikemen GO (docker `ikemen-record`, no network) against Kung Fu Man with a scripted match.

## What stopped, worst first (each fixed here, with a test)

1. The number of an animation could not be chosen (next number only): no walk, no jump, no hit. Now a field.
2. The number and the header of a state could not be edited (type, move type, physics, animation, control). Now fields.
3. A new character's sheet was a picture of Ryu, and its `.def` was `character.def`, and its `.sff` was not in the save when no sprite was edited (the `.def` named a file the folder lacked). Now the library's empty sheet, `bolt.def`, sheet always written.
4. The `.cns` had no constants: walk speed 0, gravity 0. Now a template of usual values.
5. Imported pictures had axis (0, 0): drawn below the floor. Now bottom middle. And each import jumped to the next group: ten pictures meant typing the group ten times. Now the group is kept.
6. A command could not lead to a state added after the command screen was drawn ("No state 200 exists"). Now it reads the states as they are.
7. A command's line had no condition: it fired in a hit. Now `&& ctrl`.
8. The "Leads to" list could not say AND: a second trigger is another numbered group, which the game ORs (seen in the game: the punch fired from the first tick). One expression with `&&`.

## What was seen in the game, after the fixes

Bolt, made with the app only (356 gestures, 51 s scripted), played against Kung Fu Man in the real Ikemen GO: loads without a message, stands on the floor, walks forward (animation 20, speed 2.04) and back (21), jumps (states 40, 50, 52; animations 40, 41, 47), crouches (10, 11, 12), punches twice with `x` (state 200, animation 200) and hits (Kung Fu Man 1000 to 975 to 950), is hit (5000, 5001; 1000 to 943), is hit by Kung Fu Palm and falls (5030, 5035, 5050 in the air, 5100 and 5101 on the ground), lies (5110), gets up (5120) and stands again with control (state 0). Film and captures beside the editor's own screens: `ux-r7/film/` and `ux-r7/editor/`.

## What the walk that stayed still was (the dump of Kung Fu Man beside Bolt's, tick by tick)

Four things, none in the library, found one at a time with the game's own per-tick dump:
1. `stcommon` missing from the `.def`: with it (`stcommon = common1.cns`) the common walk, jump and crouch run; without it the game enters them and nothing moves, whatever the `.cmd` holds.
2. The states of a `.cns` are read by the game only when the `.def` also lists the file as `st` (`cns = x.cns` and `st = x.cns`, as the original sample character does): a state 200 in a `.cns` that is only `cns` was entered by the game as an empty state (no animation, no HitDef).
3. The `.cmd` must define `holdfwd`, `holdback`, `holdup`, `holddown` (blank in the game's common list). Written for this app in `src/wizard/command-template.ts`, with the buttons, `FF` and `BB` and a state -1 that holds comments only.
4. A `[Statedef 0]` in the character replaces the common stand whole: the template no longer has one.
(The first runs of the sprites in the wrong groups were the app: the group was typed again by the creator for each picture; now kept.) A `.cmd` that names a command it does not define crashes the game ("Command doesn't exist: punch").

## Still missing for a creator

No portrait: the select screen and the lifebar draw an empty box (the sprite 9000, 0 is not made by the app). The palette preview of a sprite imported in the same session says so in the page.

## Method note

The scripted match names its characters in the replay (`ikemen-trace replay` reads `match.json`): a character folder swapped under another name is not played. Pictures come from a framebuffer file of Xvfb (`-fbdir`), converted with ImageMagick: the `ikemen-record` image has no screenshot tool and the game has no screenshot call for a mod.
