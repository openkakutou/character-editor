// The confirmation shown when saving while an animation is empty and a later
// one has frames (item 030): a file cannot keep it empty, so it plays the
// frames of the next animation that has some. It names each animation and what
// it will play, so the user can go back and add a frame instead. Go back is
// the focused default.
import type { ReplacedAnimation } from "../animations/animation-logic.ts";
import { onLocaleChange, t } from "../i18n/i18n.ts";

export interface EmptyAnimationDialog {
  readonly element: HTMLElement;
  /** Opens the dialog naming `replaced`; resolves `true` to save anyway, `false` on go back. */
  confirm(replaced: readonly ReplacedAnimation[]): Promise<boolean>;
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

export function createEmptyAnimationDialog(): EmptyAnimationDialog {
  const dialog = document.createElement("wuik-dialog") as DialogElement;
  dialog.className = "empty-animation-dialog";
  dialog.setAttribute("role", "alertdialog");

  const heading = document.createElement("h2");
  heading.slot = "heading";
  const explanation = document.createElement("p");
  const list = document.createElement("ul");
  const consequence = document.createElement("p");
  const actions = document.createElement("div");
  actions.className = "leave-dialog__actions";
  const cancel = actionButton("empty-animation-cancel", "secondary");
  // The safe choice gets the focus when the dialog opens.
  cancel.setAttribute("autofocus", "");
  const proceed = actionButton("empty-animation-proceed", "primary");
  actions.append(cancel, proceed);
  heading.id = "empty-animation-title";
  explanation.id = "empty-animation-body";
  dialog.setAttribute("aria-labelledby", heading.id);
  dialog.setAttribute("aria-describedby", explanation.id);
  dialog.append(heading, explanation, list, consequence, actions);

  let shown: readonly ReplacedAnimation[] = [];
  let resolveChoice: ((proceed: boolean) => void) | undefined;

  function renderText(): void {
    heading.textContent = t(
      "emptyAnimation.title",
      "Save with empty animations?",
    );
    explanation.textContent = t(
      "emptyAnimation.body",
      "A file cannot keep an animation empty: it plays the frames of the next one that has some.",
    );
    list.replaceChildren(
      ...shown.map((entry) => {
        const item = document.createElement("li");
        item.textContent = t(
          "emptyAnimation.entry",
          "Animation {{number}} will play animation {{plays}}.",
          { number: String(entry.number), plays: String(entry.plays) },
        );
        return item;
      }),
    );
    consequence.textContent = t(
      "emptyAnimation.consequence",
      "Saving anyway writes those frames in place of the empty animation.",
    );
    cancel.textContent = t("emptyAnimation.cancel", "Go back");
    proceed.textContent = t("emptyAnimation.confirm", "Save anyway");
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
    confirm(replaced) {
      shown = replaced;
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
