import type { WuikTextInputElement } from "@openkakutou/web-ui-kit";

// A number in a table cell, named for assistive technology only (the column
// header says what, the name says which row): the kit's compact text input.
// Its value is read on `focusout`, which crosses the shadow boundary where
// `blur` does not.
export interface NumberCellOptions {
  field: string;
  /** The accessible name, "Frame 3 duration". */
  label: string;
  value: number;
  min?: number;
}

export function createNumberCell(
  options: NumberCellOptions,
): WuikTextInputElement {
  const cell = document.createElement(
    "wuik-text-input",
  ) as WuikTextInputElement;
  cell.setAttribute("compact", "");
  cell.setAttribute("type", "number");
  cell.setAttribute("step", "1");
  if (options.min !== undefined) cell.setAttribute("min", String(options.min));
  cell.setAttribute("aria-label", options.label);
  cell.setAttribute("value", String(options.value));
  cell.dataset.field = options.field;
  return cell;
}
