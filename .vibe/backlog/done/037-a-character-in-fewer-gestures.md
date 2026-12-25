---
status: done
---
# A character in fewer gestures

## Description
Ten pictures, one punch and one command take 356 gestures: 146 for the pictures and the animations, 210 for the boxes, the punch's state and its command. The app has no way to give the portraits (sprites 9000,0 and 9000,1): the select screen and the lifebar draw an empty box. The .def names a .snd that does not exist.

## Acceptance Criteria
- [x] The same character in fewer than 120 gestures: several pictures at once, the animations a fighter needs proposed with their numbers, a body box proposed from the picture, an attack made in one step (animation, state, command, box)
- [x] A portrait is made from a picture or from a frame, seen in Ikemen GO's select screen and lifebar
- [x] No file is named that is not written

## Notes
2026-12-25: 21 gestures (356 before), played in Ikemen GO; how and what was seen in `.vibe/decisions/028`. To be closed at the release.

## Result (2026-12-25)
v0.27.0, with character v0.43.0 and web-ui-kit 0.29.5 (decision 028). Bolt takes 21 gestures instead of 356 and plays in the real Ikemen GO with both its portraits. Not done: a background to cut out, attacks in the air or crouching, throws, projectiles, sounds.
