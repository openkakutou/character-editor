---
status: todo
---
# A character in fewer gestures

## Description
Ten pictures, one punch and one command take 356 gestures: 146 for the pictures and the animations, 210 for the boxes, the punch's state and its command. The app has no way to give the portraits (sprites 9000,0 and 9000,1): the select screen and the lifebar draw an empty box. The .def names a .snd that does not exist.

## Acceptance Criteria
- [ ] The same character in fewer than 120 gestures: several pictures at once, the animations a fighter needs proposed with their numbers, a body box proposed from the picture, an attack made in one step (animation, state, command, box)
- [ ] A portrait is made from a picture or from a frame, seen in Ikemen GO's select screen and lifebar
- [ ] No file is named that is not written
