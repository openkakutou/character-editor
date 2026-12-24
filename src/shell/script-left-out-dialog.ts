// The question asked before saving when a `.zss` script would be left out
// because its text does not read (item 022): the creator must not believe the
// work is saved. It names each file, the line and why, and tells that the
// other files are saved. Go back is the focused default.
import { onLocaleChange, t } from "../i18n/i18n.ts";
import type { LeftOutFile } from "../save/character-export.ts";

export interface ScriptLeftOutDialog {
  readonly element: HTMLElement;
  /** Opens the dialog naming `files`; resolves `true` to save the others, `false` on go back. */
  confirm(files: readonly LeftOutFile[]): Promise<boolean>;
  destroy(): void;
}

interface DialogElement extends HTMLElement {
  showModal(): void;
  close(): void;
}

function actionButton(
  action: string,
  variant: "primary" | "secondary",
): HTMLElement {
  const el = document.createElement("wuik-button");
  el.setAttribute("variant", variant);
  el.dataset.action = action;
  return el;
}

export function createScriptLeftOutDialog(): ScriptLeftOutDialog {
  const dialog = document.createElement("wuik-dialog") as DialogElement;
  dialog.className = "script-left-out-dialog";
  dialog.setAttribute("role", "alertdialog");

  const heading = document.createElement("h2");
  heading.slot = "heading";
  const explanation = document.createElement("p");
  const list = document.createElement("ul");
  const consequence = document.createElement("p");
  const actions = document.createElement("div");
  actions.className = "leave-dialog__actions";
  // Going back to the text is the advised choice: it is the highlighted one, and the one that has the focus.
  const cancel = actionButton("script-left-out-cancel", "primary");
  cancel.setAttribute("autofocus", "");
  const proceed = actionButton("script-left-out-proceed", "secondary");
  actions.append(cancel, proceed);
  heading.id = "script-left-out-title";
  explanation.id = "script-left-out-body";
  dialog.setAttribute("aria-labelledby", heading.id);
  dialog.setAttribute("aria-describedby", explanation.id);
  dialog.append(heading, explanation, list, consequence, actions);

  let shown: readonly LeftOutFile[] = [];
  let resolveChoice: ((proceed: boolean) => void) | undefined;

  function renderText(): void {
    heading.textContent = t(
      "scriptLeftOut.title",
      "Some scripts cannot be saved",
    );
    explanation.textContent = t(
      "scriptLeftOut.body",
      "These files will not be saved: their text does not read.",
    );
    list.replaceChildren(
      ...shown.map((file) => {
        const item = document.createElement("li");
        item.textContent = `${file.fileName}: ${file.message}`;
        return item;
      }),
    );
    consequence.textContent = t(
      "scriptLeftOut.consequence",
      "The other files are saved; these stay as they are in the folder.",
    );
    cancel.textContent = t("scriptLeftOut.cancel", "Go back");
    proceed.textContent = t("scriptLeftOut.confirm", "Save the others");
  }
  renderText();

  function finish(value: boolean): void {
    const resolve = resolveChoice;
    resolveChoice = undefined;
    dialog.close();
    resolve?.(value);
  }

  cancel.addEventListener("click", () => finish(false));
  proceed.addEventListener("click", () => finish(true));
  // Escape and backdrop close the dialog itself: that is going back.
  dialog.addEventListener("wuik-close", () => {
    const resolve = resolveChoice;
    resolveChoice = undefined;
    resolve?.(false);
  });

  const stopLocale = onLocaleChange(renderText);

  return {
    element: dialog,
    confirm(files) {
      shown = files;
      renderText();
      return new Promise<boolean>((resolve) => {
        resolveChoice = resolve;
        dialog.showModal();
      });
    },
    destroy() {
      stopLocale();
      dialog.remove();
    },
  };
}
