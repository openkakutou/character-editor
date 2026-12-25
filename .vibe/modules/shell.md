# Module: shell
**Role:** The application shell (UX flow 001): `app-shell.ts` (toolbar, banner host, sectioned sidebar, one section visible at a time, status bar, drawer below 1024 px, polite and alert live regions), `home-view.ts` (Home with the folder input, New character and the blocking unsupported-version screen, plus its own alert region), `sections.ts`/`section-text.ts`/`section-icons.ts`, dialogs (`help-dialog.ts` with a shortcut table, `leave-dialog.ts` whose Export first can be cancelled, `export-confirm-dialog.ts` naming files left out of an export), `output-section.ts` (the Export section and its problem list), `shell-shortcuts.ts` (Alt+1…9, `?`), `theme-switch.ts`.
**Files:** `src/shell/*.ts`, `src/shell/shell.css`
**Exports:** `createAppShell`, `createHomeView`, `createHelpDialog`, `createLeaveDialog`, `createExportConfirmDialog`, `renderOutputSection`, `SECTION_IDS`, `SectionId`
**Depends on:** `modules/problems.md`, `modules/input.md`, `modules/wizard.md`, `modules/save.md`, `modules/i18n.md`

`script-left-out-dialog.ts` (item 022): the question before saving when a `.zss` would be left out, naming file, line and cause, Go back by default; asked from `main.ts` after `exportController.preview()`, with `exportController.leftOut`. A section's explanation is behind the "?" of its header; short labels (`COMPACT_QUERY`, 1279 px) keep the toolbar on one row at 1024 px.

- The script-left-out dialog has "Go back" as its primary, focused button; the output section shows the sheet size and a progress bar while the sheet is written (`sheet-progress.ts`).
