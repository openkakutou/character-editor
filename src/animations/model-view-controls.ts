// The two choices a 3D preview adds to the animation editor: which way the
// character faces and which palette slot the model wears. Both only change how
// the preview is drawn; nothing here is saved to the character.
import { t } from "../i18n/i18n.ts";
import type { Facing } from "../model3d/model-pose.ts";

export interface ModelViewControls {
  readonly element: HTMLElement;
  readonly facing: Facing;
  /** Palette slot, counting from 1. */
  readonly paletteSlot: number;
  /** Shows or hides the facing choice (only 3D frames can face left). */
  setFacingAvailable(available: boolean): void;
}

function selectField(
  field: string,
  labelText: string,
  options: readonly (readonly [string, string])[],
): { label: HTMLLabelElement; select: HTMLSelectElement } {
  const label = document.createElement("label");
  label.textContent = labelText;
  const select = document.createElement("select");
  select.className = "field-select";
  select.dataset.field = field;
  for (const [value, text] of options) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    select.append(option);
  }
  label.append(select);
  return { label, select };
}

/**
 * `onChange` runs after either choice changes. A facing choice that has been
 * hidden again goes back to right, so a hidden control never silently applies.
 */
export function createModelViewControls(
  slotCount: number,
  onChange: () => void,
): ModelViewControls {
  const element = document.createElement("div");
  element.className = "animation-editor__model-controls";

  const facingField = selectField(
    "preview-facing",
    t("animations.previewFacing", "Facing"),
    [
      ["1", t("animations.facingRight", "Right")],
      ["-1", t("animations.facingLeft", "Left")],
    ],
  );
  const slots: (readonly [string, string])[] = [];
  for (let slot = 1; slot <= slotCount; slot++) {
    slots.push([String(slot), String(slot)]);
  }
  const paletteField = selectField(
    "preview-palette",
    t("animations.previewPalette", "Palette"),
    slots,
  );
  element.append(facingField.label, paletteField.label);

  facingField.select.addEventListener("change", onChange);
  paletteField.select.addEventListener("change", onChange);

  return {
    element,
    get facing() {
      return facingField.select.value === "-1" ? -1 : 1;
    },
    get paletteSlot() {
      return Number(paletteField.select.value);
    },
    setFacingAvailable(available) {
      facingField.label.hidden = !available;
      if (!available) facingField.select.value = "1";
    },
  };
}
