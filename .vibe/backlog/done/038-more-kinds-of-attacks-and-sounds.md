---
status: done
---
# More kinds of attacks, and sounds

## Description
The Fighter section (decision 028) makes one kind of attack: standing, from one or more pictures. A fighter of the genre also strikes crouching and in the air, throws, fires a projectile, chains its light attacks and makes noise. Pictures with a plain background are only warned about, and pictures that face left are used as they are.

## Acceptance Criteria
- [x] Crouching and air attacks, a throw and a projectile are each made in one step, seen in Ikemen GO
- [x] An attack can be cancelled into another when it hits, chosen in words
- [x] A sound file gives an attack its swing and its hit; the `.snd` is written, heard in Ikemen GO (its log or a recording)
- [x] A plain background is cut out in one gesture, and pictures facing left are turned at once
- [x] Opening Fighter on a large character (Dizzy, 29 MB) takes less than a second on a calm machine

## Result (2026-12-25)
v0.28.0 (decision 029). Bolt with a jab, a crouching kick, a jump kick, a throw, a projectile, a chain and two sounds takes 47 gestures, 21 of them to say what the pictures are; each move was played in the real Ikemen GO against Kung Fu Man.
