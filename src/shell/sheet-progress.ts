import { t } from "../i18n/i18n.ts";

/** What is said while the sprite sheet is written: its size, and that it takes a few seconds. */
export function sheetProgressText(sheetBytes: number): string {
  const megabytes = Math.max(1, Math.round(sheetBytes / (1024 * 1024)));
  return t(
    "export.sheetWriting",
    "Writing the sprite sheet ({{size}} MB): this takes a few seconds, you can keep working.",
    { size: String(megabytes) },
  );
}
