---
status: done
---
# Adopt web-ui-kit components fully and run a UX pass

## Description
The product owner finds the viewer/editor apps ugly and hard to use. web-ui-kit item 012 found the main cause is under-adoption: bare native <button>/<input>/<select> where the kit offers styled components. Audit this app's screens, replace native controls with kit components (including the kit's select, tooltip and toast components, and the checkbox/switch once web-ui-kit 030 lands), fix layout hierarchy and spacing, and verify in the running app.

## Acceptance Criteria
- [ ] Every interactive control that has a kit equivalent uses it (list of exceptions justified in the item notes)
- [x] Screens checked in light and dark themes at desktop and narrow widths
- [x] Keyboard-only walkthrough of the main flow works with visible focus
- [x] Visual-regression baselines regenerated and reviewed

## Notes
Follow-up of web-ui-kit 012. Missing components discovered here become web-ui-kit backlog items, not per-app workarounds.

## Result (2026-12-23)
v0.20.0, decision .ux/005. The pass found that saving lost data: one edited command of Kung Fu Man removed 8 commands and 13 controllers. Fixed, and checked on the saved files. The first criterion is not fully met: number inputs, the choice among several .def files and the 3D model's selects are still native. That, and what else is left, is item 031; what the libraries still lose is item 032.
