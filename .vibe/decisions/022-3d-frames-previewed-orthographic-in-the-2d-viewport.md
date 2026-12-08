---
date: 2026-12-08
status: accepted
---
# 3D frames are previewed in orthographic projection inside the 2D viewport

**Context:** Backlog item 027 adds 3D frames (`Pose3D`, a glTF clip and a tick) to the animation editor, whose previews put the sprite and its hit and hurt boxes in one `<wuik-viewport>` (decision 007). The item names `web-ui-kit`'s 3D viewport as the display surface.

**Decision:** A 3D frame is drawn with three.js into a canvas that takes the sprite's place in the same 2D `<wuik-viewport>`. The camera is orthographic along the model's Z axis, and one character unit is one pixel. The hit and hurt boxes, the pan and zoom, and the playback preview stay the same for sprite and 3D frames. Facing `-1` rotates the model 180° around its vertical axis and mirrors the boxes, as in `character`'s extension spec, section 5. three.js is the renderer, as in `stage-viewer-web` and `stage-editor`.

**Reason:** The engine sees a 3D character through an orthographic projection along Z (spec, section 3), and the boxes are drawn in that plane. Orbiting the camera in the 3D viewport would move the model away from boxes that cannot follow it, so boxes edited there would be wrong. One surface also shows an action that mixes sprite and 3D frames without switching views.

**Rejected alternatives:** *`<wuik-viewport-3d>` for 3D frames*: its orbit camera breaks box alignment, and a mixed action would switch views from frame to frame. *A 3D viewport locked to the front view*: it would keep only the pan and zoom that the 2D viewport already provides, and add a second set of controls.
